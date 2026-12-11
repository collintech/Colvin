import assert from 'node:assert/strict';
import test from 'node:test';

import { zodResolver } from '@hookform/resolvers/zod';

import { z } from 'zod';

test('Zod resolver returns field errors and preserves the trimmed invite code', async () => {
  const resolve = zodResolver(
    z.object({
      email: z.string().email(),
      inviteCode: z.string().trim().optional(),
    }),
  );
  const options = { fields: {}, shouldUseNativeValidation: false };
  const invalid = await resolve({ email: 'invalid' }, {}, options);
  assert.ok(invalid.errors.email?.message);
  const valid = await resolve({ email: 'test@example.com', inviteCode: ' code ' }, {}, options);
  assert.deepEqual(valid, {
    errors: {},
    values: { email: 'test@example.com', inviteCode: 'code' },
  });
});
