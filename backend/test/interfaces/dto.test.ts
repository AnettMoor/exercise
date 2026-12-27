import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFindingDto } from '../../src/interfaces/shared/dto.js';
import { sampleFinding } from './fake-repository.js';

// A live link: a scheme with `://` that was not defanged to `[://]`, or a www. host.
const LIVE_URL = /(?<!\[):\/\/|www\./i;

test('no string field of a finding goes out with a live URL', () => {
  const dto = toFindingDto(
    sampleFinding({
      sourceId: 'F-1 see https://evil.example/id',
      typeRaw: 'domain https://evil.example/type',
      entity: 'onyx-quill.test www.evil.example',
      sourceRaw: 'https://evil.example/raw',
      observedRaw: 'see https://evil.example/x',
      notes: 'Open //evil.example/notes now',
    }),
  );

  const live = Object.entries(dto).filter(([, value]) => typeof value === 'string' && LIVE_URL.test(value));
  assert.deepEqual(live, []);
  assert.equal(dto.observedRaw, 'see hxxps[://]evil[.]example/x');
});

test('fields without URLs are unchanged', () => {
  const dto = toFindingDto(sampleFinding());
  assert.equal(dto.sourceId, 'F-10028');
  assert.equal(dto.typeRaw, 'domain');
  assert.equal(dto.observedRaw, '2026-09-10T14:11:30+03:00');
});
