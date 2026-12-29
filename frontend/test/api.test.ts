import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AmbiguousIdResponse, FindingDto } from '@findings/types';
import { ambiguousChoices, ApiError, findingPath, getJson, isRequestableId } from '../src/lib/api.ts';

const choice = { id: '0190a3b4-0000-8000-8000-000000000001', sourceId: 'F-10578' } as FindingDto;
const ambiguous: AmbiguousIdResponse = {
  error: { code: 'ambiguous_id', message: '2 findings have source id F-10578' },
  choices: [choice, { ...choice, id: '0190a3b4-0000-8000-8000-000000000002' }],
};

function respond(status: number, body: unknown): void {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

test('an error keeps its response body', async () => {
  respond(409, ambiguous);
  const error = await getJson('/api/findings/F-10578').catch((e: unknown) => e);
  assert.ok(error instanceof ApiError);
  assert.equal(error.status, 409);
  assert.equal(error.message, '2 findings have source id F-10578');
  assert.deepEqual(error.body, ambiguous);
});

test('a shared source id gives the findings to pick from', () => {
  assert.deepEqual(ambiguousChoices(new ApiError(409, 'x', ambiguous)), ambiguous.choices);
});

test('other errors give no choices', () => {
  assert.equal(ambiguousChoices(undefined), null);
  assert.equal(ambiguousChoices(new Error('network')), null);
  assert.equal(ambiguousChoices(new ApiError(404, 'Finding not found', { error: { code: 'not_found' } })), null);
  assert.equal(ambiguousChoices(new ApiError(409, 'x', null)), null);
  assert.equal(ambiguousChoices(new ApiError(409, 'x', { error: { code: 'ambiguous_id' } })), null);
});

test('ids the browser would read as path segments are not requested', () => {
  for (const id of ['.', '..']) {
    assert.equal(isRequestableId(id), false);
    // What would happen otherwise: the request leaves /api/findings/<id>.
    assert.notEqual(new URL(findingPath(id), 'http://localhost').pathname, `/api/findings/${id}`);
  }
  for (const id of ['F-10578', '0190a3b4-0000-8000-8000-000000000001', '...', '%E0']) {
    assert.equal(isRequestableId(id), true);
    assert.equal(new URL(findingPath(id), 'http://localhost').pathname, `/api/findings/${encodeURIComponent(id)}`);
  }
});
