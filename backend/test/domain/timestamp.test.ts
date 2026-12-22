import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTimestamp } from '../../src/domain/normalize/timestamp.js';

const iso = (raw: unknown) => parseTimestamp(raw).observedAt?.toISOString() ?? null;

test('Zulu, offset and epoch ms forms of the same moment give the same instant', () => {
  // F-10028 and its re-ingested copy F-20016
  assert.equal(iso('2026-10-31T06:35:39Z'), '2026-10-31T06:35:39.000Z');
  assert.equal(iso(1793428539000), '2026-10-31T06:35:39.000Z');
  assert.equal(iso('2026-10-31T08:35:39+02:00'), '2026-10-31T06:35:39.000Z');
});

test('offsets are applied (F-10327, Estonian summer time)', () => {
  assert.equal(iso('2026-09-10T14:11:30+03:00'), '2026-09-10T11:11:30.000Z');
});

test('fractional seconds are accepted', () => {
  assert.equal(iso('2026-09-10T14:11:30.250Z'), '2026-09-10T14:11:30.250Z');
});

test('the raw value is kept as text', () => {
  assert.equal(parseTimestamp(1793428539000).observedRaw, '1793428539000');
  assert.equal(parseTimestamp('2026-09-10T14:11:30+03:00').observedRaw, '2026-09-10T14:11:30+03:00');
});

for (const raw of [
  '2026-09-10 14:11', // no offset: would be read as server local time
  '2026-09-10T14:11:30', // no offset
  '2026-09-10', // date only
  '10.09.2026',
  '09/10/2026',
  'yesterday',
  '2026-02-30T10:00:00Z', // rolls over to March
  '2026-09-10T25:00:00Z',
  '2026-09-10T10:00:00+15:00',
  1789082402, // epoch seconds
  1789082402000.5,
  '1789082402000', // numeric string: unit unknown
  true,
]) {
  test(`rejects ${JSON.stringify(raw)}`, () => {
    const result = parseTimestamp(raw);
    assert.equal(result.observedAt, null);
    assert.deepEqual(result.issues, ['invalid_timestamp']);
  });
}

test('missing values are flagged as missing, not invalid', () => {
  for (const raw of [null, undefined, '']) {
    assert.deepEqual(parseTimestamp(raw).issues, ['missing_timestamp']);
  }
});
