import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../../src/interfaces/shared/rate-limit.js';

test('allows the limit per client per minute, then refuses until the window ends', () => {
  let time = 0;
  const limiter = createRateLimiter(2, () => time);
  assert.equal(limiter.take('a').allowed, true);
  assert.equal(limiter.take('a').allowed, true);
  time = 15_000;
  assert.deepEqual(limiter.take('a'), { allowed: false, retryAfterSeconds: 45 });
  assert.equal(limiter.take('b').allowed, true, 'clients are counted separately');
  time = 60_000;
  assert.equal(limiter.take('a').allowed, true, 'a new window starts from zero');
});
