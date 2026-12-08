import assert from 'node:assert/strict';
import test from 'node:test';

import {
  planVehicle,
  previewToken,
  readImportBatch,
  saveVehicle,
} from '../scripts/lib/staging-vincario-import.mjs';

const vin = 'SB1AA00A00A000001';
const batch = readImportBatch(
  JSON.stringify([
    { vin, make: 'Toyota', model: 'Avensis', modelYear: 2003, engineCode: null, trim: 'EX01' },
  ]),
);
const row = {
  id: 'row-1',
  make: 'Toyota',
  model: 'Avensis',
  model_year: null,
  provider_attributes: { engineCode: 'KEEP' },
};

test('fills gaps but preserves an engine code missing from the source', async () => {
  const plan = planVehicle(batch[0], row);
  assert.deepEqual(plan.changes, { modelYear: 2003, trim: 'EX01' });
  assert.deepEqual(plan.preserveMissing, ['engineCode']);
  await saveVehicle(
    {
      async query(sql, values) {
        assert.match(sql, /^UPDATE vehicles/);
        assert.doesNotMatch(sql, /vehicle_history/);
        assert.deepEqual(JSON.parse(values[4]), { trim: 'EX01' });
        assert.equal(values[6], row.id);
        return { rowCount: 1 };
      },
    },
    plan,
  );
});

test('skips an entire conflicting vehicle and invalidates a stale approval', () => {
  const before = planVehicle(batch[0], row);
  const after = planVehicle(batch[0], { ...row, model: 'Corolla' });
  assert.equal(after.action, 'conflict');
  assert.deepEqual(after.changes, {});
  assert.notEqual(
    previewToken('staging', batch, [before]),
    previewToken('staging', batch, [after]),
  );
});

test('rejects duplicate VINs and raw provider responses', () => {
  const record = { vin, make: 'Toyota', model: 'Avensis' };
  assert.throws(() => readImportBatch(JSON.stringify([record, record])));
  assert.throws(() => readImportBatch(JSON.stringify({ decode: [] })));
});
