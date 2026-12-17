import assert from 'node:assert/strict';
import test from 'node:test';

import { withDecodeBudget } from '../src/services/vin-decode-budget.js';

test('a failed upstream request consumes its reservation and the cap blocks the next call', async () => {
  let attempts = 0;
  let calls = 0;
  const decode = withDecodeBudget(
    async () => {
      calls++;
      throw new Error('simulated upstream timeout');
    },
    async (_sql, [cap]) => {
      if (attempts >= cap) return { rowCount: 0 };
      attempts++;
      return { rowCount: 1 };
    },
    1,
  );

  await assert.rejects(decode('sample'), /simulated upstream timeout/);
  await assert.rejects(decode('sample'), { code: 'VIN_LIVE_DECODE_UNAVAILABLE' });
  assert.equal(calls, 1);
});

test('a broken budget store prevents calls to the decoder', async () => {
  const decode = withDecodeBudget(
    () => assert.fail('decoder must not be called'),
    async () => {
      throw new Error('simulated database outage');
    },
    1,
  );

  await assert.rejects(decode('sample'), { code: 'VIN_LIVE_DECODE_UNAVAILABLE', statusCode: 503 });
});
