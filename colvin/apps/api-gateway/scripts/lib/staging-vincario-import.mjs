import { createHash } from 'node:crypto';

const core = ['make', 'model', 'modelYear'];
const specs = ['engineCode', 'engineDisplacementCcm', 'trim'];
const fields = [...core, ...specs];

export function readImportBatch(raw) {
  const batch = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!Array.isArray(batch) || batch.length < 1 || batch.length > 25) throw new Error();
  const seen = new Set();
  return batch
    .map((input) => {
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some((key) => key !== 'vin' && !fields.includes(key))
      ) {
        throw new Error();
      }
      const vin = typeof input.vin === 'string' ? input.vin.trim().toUpperCase() : '';
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || seen.has(vin)) throw new Error();
      seen.add(vin);

      const data = {};
      for (const field of fields) {
        const value = input[field];
        if (value == null || value === '') continue;
        if (field === 'modelYear') {
          if (!Number.isInteger(value) || value < 1886 || value > 2100) throw new Error();
          data[field] = value;
        } else {
          if (
            typeof value !== 'string' ||
            value.length > 160 ||
            /\p{Cc}/u.test(value) ||
            /:\/\//.test(value)
          )
            throw new Error();
          if (!value.trim()) continue;
          if (field === 'engineDisplacementCcm' && !/^\d{1,6}(\.\d{1,3})?$/.test(value.trim())) {
            throw new Error();
          }
          data[field] = value.trim();
        }
      }
      if (!data.make || !data.model) throw new Error();
      return { vin, data };
    })
    .sort((a, b) => a.vin.localeCompare(b.vin));
}

export function planVehicle(input, row) {
  const existing = {
    make: row?.make,
    model: row?.model,
    modelYear: row?.model_year,
    ...Object.fromEntries(specs.map((field) => [field, row?.provider_attributes?.[field]])),
  };
  const changes = {};
  const conflicts = {};
  for (const field of fields) {
    const proposed = input.data[field];
    const saved = existing[field];
    if (proposed === undefined) continue;
    if (saved == null || (typeof saved === 'string' && !saved.trim())) {
      changes[field] = proposed;
    } else if (String(saved).trim().toLowerCase() !== String(proposed).trim().toLowerCase()) {
      conflicts[field] = { saved, proposed };
    }
  }
  const action = Object.keys(conflicts).length
    ? 'conflict'
    : Object.keys(changes).length
      ? row
        ? 'update'
        : 'insert'
      : 'unchanged';
  return {
    vin: input.vin,
    id: row?.id ?? null,
    action,
    changes: action === 'conflict' ? {} : changes,
    conflicts,
    preserveMissing: fields.filter(
      (field) => input.data[field] === undefined && existing[field] != null,
    ),
  };
}

export function previewToken(scope, batch, plan) {
  return createHash('sha256')
    .update(JSON.stringify([scope, batch, plan]))
    .digest('hex');
}

export async function saveVehicle(client, entry) {
  const { changes } = entry;
  const attributes = Object.fromEntries(
    specs.filter((field) => field in changes).map((field) => [field, changes[field]]),
  );
  const source = [
    {
      provider: 'vincario',
      kind: 'commercial-enriched',
      authoritative: false,
      fields: Object.keys(changes),
    },
  ];
  const values = [
    entry.vin,
    changes.make ?? null,
    changes.model ?? null,
    changes.modelYear ?? null,
    JSON.stringify(attributes),
    JSON.stringify(source),
  ];
  let result;
  if (entry.action === 'insert') {
    result = await client.query(
      `INSERT INTO vehicles (vin, make, model, model_year, provider_attributes, provider_sources,
          decoded_at, provider_refreshed_at)
        VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, now(), now())
        ON CONFLICT (vin) DO NOTHING`,
      values,
    );
  } else {
    result = await client.query(
      `UPDATE vehicles SET make = COALESCE($2, make), model = COALESCE($3, model),
          model_year = COALESCE($4, model_year), provider_attributes = provider_attributes || $5::jsonb,
          provider_sources = provider_sources || $6::jsonb, decoded_at = COALESCE(decoded_at, now()),
          provider_refreshed_at = now(), updated_at = now()
        WHERE vin = $1 AND id = $7`,
      [...values, entry.id],
    );
  }
  if (result.rowCount !== 1) throw new Error();
}
