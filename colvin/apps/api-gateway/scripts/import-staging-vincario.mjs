import console from 'node:console';
import process from 'node:process';

import {
  planVehicle,
  previewToken,
  readImportBatch,
  saveVehicle,
} from './lib/staging-vincario-import.mjs';

const [mode, approvedToken, ...extra] = process.argv.slice(2);
const apply = mode === '--apply' && /^[a-f0-9]{64}$/.test(approvedToken ?? '') && !extra.length;
const scope = process.env.RAILWAY_ENVIRONMENT_ID;
if (
  process.env.RAILWAY_ENVIRONMENT_NAME !== 'staging' ||
  process.env.RAILWAY_SERVICE_NAME !== 'api-gateway' ||
  !scope ||
  !(mode === undefined || apply)
) {
  console.error(
    'Use only on Railway staging → api-gateway: preview with no arguments, or --apply <preview token>.',
  );
  process.exit(1);
}
let batch;
try {
  process.stdin.setEncoding('utf8');
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 65536) throw new Error();
    // A blank line allows pasting a manifest into an interactive SSH session.
    if (process.stdin.isTTY && /\r?\n\r?\n$/.test(raw)) break;
  }
  batch = readImportBatch(raw);
} catch {
  console.error('Invalid manifest. Use 1–25 unique VINs with their replay summary fields.');
  process.exit(1);
}

const { closePostgres, pool } = await import('../src/database/postgres.js');
const { withTransaction } = await import('../src/database/transaction.js');
let stage = 'preview';
try {
  const plan = await withTransaction(pool, async (client) => {
    if (!apply) await client.query('SET TRANSACTION READ ONLY');
    const entries = [];
    for (const input of batch) {
      const { rows } = await client.query(
        `SELECT id, make, model, model_year, provider_attributes FROM vehicles WHERE vin = $1${apply ? ' FOR UPDATE' : ''}`,
        [input.vin],
      );
      entries.push(planVehicle(input, rows[0]));
    }
    const token = previewToken(scope, batch, entries);
    if (apply) {
      stage = 'preview verification';
      if (token !== approvedToken) throw new Error();
      stage = 'database transaction';
      for (const entry of entries) {
        if (entry.action === 'insert' || entry.action === 'update')
          await saveVehicle(client, entry);
      }
    }
    return { entries, token };
  });

  const changed = plan.entries.filter((entry) => ['insert', 'update'].includes(entry.action));
  const safeEntries = plan.entries.map(({ vin, action, changes, conflicts, preserveMissing }) => ({
    vin: `…${vin.slice(-6)}`,
    action,
    changes,
    conflicts,
    preserveMissing,
  }));
  let cacheFailures = 0;
  if (apply && plan.entries.length) {
    stage = 'cache cleanup after commit';
    const { redis, closeRedis, vehicleCacheKey } = await import('../src/cache/redis.js');
    try {
      for (const { vin, action } of plan.entries) {
        if (action === 'conflict') continue;
        try {
          await redis.del(vehicleCacheKey(vin));
        } catch {
          cacheFailures++;
        }
      }
    } finally {
      await closeRedis();
    }
  }
  console.log(
    JSON.stringify(
      apply
        ? { mode: 'applied', changed: changed.length, cacheFailures, entries: safeEntries }
        : { mode: 'preview', previewToken: plan.token, entries: safeEntries },
      null,
      2,
    ),
  );
  if (cacheFailures) process.exitCode = 1;
} catch {
  console.error(
    stage === 'cache cleanup after commit'
      ? 'Database changes committed, but cache cleanup did not complete.'
      : `Staging import stopped at ${stage}. No writes committed.`,
  );
  process.exitCode = 1;
} finally {
  await closePostgres();
}
