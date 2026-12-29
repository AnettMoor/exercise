import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pino } from 'pino';
import request from 'supertest';
import { QueryTimeoutError } from '../../src/application/errors.js';
import { createApp } from '../../src/interfaces/http/app.js';
import { FakeRepository, sampleFinding } from './fake-repository.js';

const logger = pino({ level: 'silent' });

function setup(options: { apiSearchesPerMinute?: number; trustProxy?: string } = {}) {
  const repository = new FakeRepository();
  const app = createApp({ logger, checkDatabase: async () => true, repository, allowedOrigins: [], allowedHosts: ['127.0.0.1'], ...options });
  return { repository, app };
}

test('search parameters reach the use case', async () => {
  const { repository, app } = setup();
  const res = await request(app).get(
    '/api/findings?q=phishing%20kit&type=ip,email&type=domain&case=C-101&source=chat.example&from=2026-09-01&to=2026-09-30&hasIssues=false&issue=missing_notes&view=unique&sort=oldest&limit=50&offset=100',
  );
  assert.equal(res.status, 200);
  assert.deepEqual(repository.criteria?.query, { text: 'phishing kit', words: ['phishing', 'kit'], phrases: [] });
  assert.deepEqual(repository.criteria?.filters, {
    types: ['ip', 'email', 'domain'],
    caseId: 'C-101',
    source: 'chat.example',
    sourceId: undefined,
    from: new Date('2026-09-01T00:00:00Z'),
    to: new Date('2026-10-01T00:00:00Z'), // a date as `to` includes that day
    hasIssues: false,
    issues: ['missing_notes'],
  });
  assert.equal(repository.criteria?.view, 'unique');
  assert.equal(repository.criteria?.sort, 'oldest');
  assert.deepEqual([res.body.limit, res.body.offset], [50, 100]);
});

test('case=none asks for findings without a case; times with an offset are accepted', async () => {
  const { repository, app } = setup();
  await request(app).get('/api/findings?case=none&from=2026-09-01T12:00:00%2B03:00').expect(200);
  assert.equal(repository.criteria?.filters.caseId, null);
  assert.deepEqual(repository.criteria?.filters.from, new Date('2026-09-01T09:00:00Z'));
});

test('case accepts C-104, c-104 and c104 and passes C-104 on', async () => {
  const { repository, app } = setup();
  for (const spelling of ['C-104', 'c-104', 'c104']) {
    await request(app).get(`/api/findings?case=${spelling}`).expect(200);
    assert.equal(repository.criteria?.filters.caseId, 'C-104');
  }
});

test('issue takes several issues, like type', async () => {
  const { repository, app } = setup();
  for (const query of ['issue=type_mismatch,unknown_type', 'issue=type_mismatch&issue=unknown_type']) {
    await request(app).get(`/api/findings?${query}`).expect(200);
    assert.deepEqual(repository.criteria?.filters.issues, ['type_mismatch', 'unknown_type'], query);
  }
});

test('lookup by source id goes through the same search', async () => {
  const { repository, app } = setup();
  await request(app).get('/api/findings?sourceId=%20F-10578%20').expect(200);
  assert.equal(repository.criteria?.filters.sourceId, 'f-10578');
});

test('the source id and source host filters accept the spellings search does', async () => {
  const { repository, app } = setup();
  for (const spelling of ['f10578', '10578', 'F-10578']) {
    await request(app).get(`/api/findings?sourceId=${spelling}`).expect(200);
    assert.equal(repository.criteria?.filters.sourceId, 'f-10578');
  }
  await request(app).get('/api/findings?sourceId=X-7').expect(200);
  assert.equal(repository.criteria?.filters.sourceId, 'X-7');
  await request(app).get('/api/findings?source=%20Chat.Example%20').expect(200);
  assert.equal(repository.criteria?.filters.source, 'chat.example');
});

test('invalid parameters give 400 with details, and the repository is not called', async () => {
  const bad = [
    'type=alias', // only the raw data says alias; the API takes pseudonym
    'types=ip', // unknown parameter
    'case=101',
    'from=2026-09-01T10:00:00', // a local time is ambiguous
    'from=yesterday',
    'from=2026-09-02&to=2026-09-01',
    'limit=1000',
    'limit=0',
    'limit=-1',
    'limit=1e3',
    'offset=20000',
    'hasIssues=yes',
    'issue=everything',
    'view=distinct',
    'sort=score',
    'q=a&q=b',
    `q=${'x'.repeat(1001)}`,
    `q=${'x'.repeat(201)}`,
    'q=w1+w2+w3+w4+w5+w6+w7+w8+w9+w10+w11',
  ];
  for (const query of bad) {
    const { repository, app } = setup();
    const res = await request(app).get(`/api/findings?${query}`);
    assert.equal(res.status, 400, query);
    assert.equal(res.body.error.code, 'bad_request', query);
    assert.ok(res.body.error.details.length > 0, query);
    assert.equal(repository.criteria, undefined, query);
  }
});

test('results: source URLs defanged, times in Zulu, issues included', async () => {
  const { repository, app } = setup();
  repository.page = {
    total: 1,
    items: [
      {
        finding: sampleFinding({ issues: ['suspicious_instructions'] }),
        score: 120,
        matchedBy: ['exact_entity'],
        highlights: { entity: [[0, 15]], notes: [] },
        groupSize: 2,
      },
    ],
    typeCounts: { domain: 1 },
    issueCounts: { suspicious_instructions: 1 },
  };
  const res = await request(app).get('/api/findings?q=onyx-quill.test');
  const [hit] = res.body.items;
  assert.equal(hit.finding.sourceUrl, 'hxxps[://]chat[.]example/65984');
  assert.equal(hit.finding.sourceRaw, ' hxxps[://]chat[.]example/65984?utm_source=x');
  assert.equal(hit.finding.observedAt, '2026-09-10T11:11:30Z');
  assert.equal(hit.finding.observedRaw, '2026-09-10T14:11:30+03:00');
  assert.equal(hit.finding.ingestedAt, '2026-12-22T08:00:00.123Z');
  assert.deepEqual(hit.finding.issues, ['suspicious_instructions']);
  assert.deepEqual(res.body.typeCounts, { domain: 1 });
  assert.deepEqual(res.body.issueCounts, { suspicious_instructions: 1 });
  assert.doesNotMatch(res.text, /https?:\/\//);
});

test('finding detail: 404 for an unknown finding id or source id', async () => {
  const { app } = setup();
  for (const id of ['0190a3b4-0000-8000-8000-0000000000ff', 'F-99999']) {
    const res = await request(app).get(`/api/findings/${id}`);
    assert.equal(res.status, 404, id);
    assert.deepEqual(res.body, { error: { code: 'not_found', message: 'Finding not found' } });
  }
  assert.equal((await request(app).get(`/api/findings/${'F'.repeat(101)}`)).status, 400);
});

test('finding detail: a source id gives the finding, or a choice when several share it', async () => {
  const { repository, app } = setup();
  const finding = sampleFinding();
  repository.stored = { finding, raw: { id: 'F-10028' }, exactKey: 'e', dedupKey: 'd' };
  repository.sourceIdMatches = [finding];
  let res = await request(app).get('/api/findings/F-10028');
  assert.equal(res.status, 200);
  assert.equal(res.body.finding.id, finding.id);

  const other = sampleFinding({ id: '0190a3b4-0000-8000-8000-000000000002', type: 'wallet' });
  repository.sourceIdMatches = [finding, other];
  repository.getById = async (id) => (id === finding.id || id === other.id ? { ...repository.stored!, finding: id === other.id ? other : finding } : null);
  res = await request(app).get('/api/findings/F-10028');
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'ambiguous_id');
  assert.deepEqual(res.body.choices.map((choice: { id: string }) => choice.id), [finding.id, other.id]);
  assert.doesNotMatch(res.text, /https?:\/\//);
});

test('finding detail: the raw record keeps everything, with every URL in it defanged', async () => {
  const { repository, app } = setup();
  const finding = sampleFinding();
  const raw = {
    id: 'F-10028',
    sourceUrl: 'data:text/html,<h1>hi</h1>',
    notes: '<a href="javascript:alert(1)">x</a>',
    extra: { links: ['see https://evil.example/a'] },
    'https://key.example': 1,
  };
  repository.stored = { finding, raw, exactKey: 'e', dedupKey: 'd' };
  const res = await request(app).get(`/api/findings/${finding.id}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.raw, {
    id: 'F-10028',
    sourceUrl: 'data[:]text/html,<h1>hi</h1>',
    notes: '<a href="javascript[:]alert(1)">x</a>',
    extra: { links: ['see hxxps[://]evil[.]example/a'] },
    'hxxps[://]key[.]example': 1,
  });
  assert.equal(res.body.finding.sourceUrl, 'hxxps[://]chat[.]example/65984');
  assert.deepEqual(res.body.copies, []);
});

test('results: URLs inside the entity and notes are defanged, and the highlights move with them', async () => {
  const { repository, app } = setup();
  const entity = 'http://evil.example/x';
  const notes = 'Linked from https://evil.example/a, see profile.';
  repository.page = {
    total: 1,
    items: [
      {
        finding: sampleFinding({ type: 'unknown', entity, notes }),
        score: 1,
        matchedBy: ['entity_substring', 'notes_substring'],
        highlights: { entity: [[0, 4]], notes: [[notes.indexOf('profile'), notes.indexOf('profile') + 7]] },
        groupSize: 1,
      },
    ],
    typeCounts: { unknown: 1 },
    issueCounts: {},
  };
  const res = await request(app).get('/api/findings?q=profile');
  const [hit] = res.body.items;
  assert.equal(hit.finding.entity, 'hxxp[://]evil[.]example/x');
  assert.equal(hit.finding.notes, 'Linked from hxxps[://]evil[.]example/a, see profile.');
  // A range inside a URL covers the whole defanged URL.
  assert.deepEqual(hit.highlights.entity, [[0, hit.finding.entity.length]]);
  const at = hit.finding.notes.indexOf('profile');
  assert.deepEqual(hit.highlights.notes, [[at, at + 7]]);
  assert.doesNotMatch(res.text, /https?:\/\//);
});

test('cases and types', async () => {
  const { repository, app } = setup();
  repository.typeCounts = { domain: 3, ip: 1 };
  const cases = await request(app).get('/api/cases').expect(200);
  assert.deepEqual(cases.body, {
    cases: [{ id: 'C-101', findings: 2, types: { domain: 2 }, firstSeen: '2026-09-01T10:00:00Z', lastSeen: null }],
    withoutCase: 1,
  });
  const types = await request(app).get('/api/types').expect(200);
  assert.equal(types.body.types.length, 7);
  assert.deepEqual(types.body.types.slice(0, 2), [
    { type: 'domain', count: 3 },
    { type: 'ip', count: 1 },
  ]);
  assert.deepEqual(types.body.types.at(-1), { type: 'unknown', count: 0 });
});

test('API responses are not cached', async () => {
  const { app } = setup();
  const res = await request(app).get('/api/cases');
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('unknown endpoints and bad encodings give JSON errors', async () => {
  const { app } = setup();
  let res = await request(app).get('/api/nothing');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'not_found');
  res = await request(app).get('/api/findings/%E0%A4%A');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'bad_request');
});

test('an internal error gives a generic 500 without details', async () => {
  const { repository, app } = setup();
  repository.failWith = new Error('connection to 127.0.0.1:5432 refused, password=secret');
  const res = await request(app).get('/api/findings');
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: { code: 'internal', message: 'Internal error' } });
  assert.doesNotMatch(res.text, /5432|secret/);
});

test('a search past the statement timeout gives 503 with a hint to narrow it', async () => {
  const { repository, app } = setup();
  repository.failWith = new QueryTimeoutError();
  const res = await request(app).get('/api/findings?q=a');
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { error: { code: 'timeout', message: 'The search took too long. Narrow it with more words or filters.' } });
});

test('a lookup past the statement timeout gives 503 with a hint to try again', async () => {
  for (const path of ['/api/findings/0190a3b4-0000-8000-8000-000000000001', '/api/cases']) {
    const { repository, app } = setup();
    repository.failWith = new QueryTimeoutError();
    const res = await request(app).get(path);
    assert.equal(res.status, 503, path);
    assert.deepEqual(res.body, { error: { code: 'timeout', message: 'The database took too long to answer. Try again in a moment.' } }, path);
  }
});

test('a search stops when the client hangs up', { timeout: 5000 }, async () => {
  const { repository, app } = setup();
  repository.hang = true;
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as { port: number };
    const controller = new AbortController();
    const response = fetch(`http://127.0.0.1:${port}/api/findings?q=slow`, { signal: controller.signal }).catch(() => {});
    while (!repository.aborted) await new Promise((resolve) => setTimeout(resolve, 5));
    controller.abort();
    await repository.aborted;
    await response;
  } finally {
    server.close();
  }
});

test('searches past the limit get 429 with Retry-After; other routes are not limited', async () => {
  const { app } = setup({ apiSearchesPerMinute: 2 });
  await request(app).get('/api/findings').expect(200);
  await request(app).get('/api/findings?q=phishing').expect(200);
  const res = await request(app).get('/api/findings');
  assert.equal(res.status, 429);
  assert.equal(res.body.error.code, 'rate_limited');
  assert.match(res.headers['retry-after'] ?? '', /^\d+$/);
  await request(app).get('/api/types').expect(200);
});

test('X-Forwarded-For is ignored unless the proxy is trusted', async () => {
  const direct = setup({ apiSearchesPerMinute: 1 }).app;
  await request(direct).get('/api/findings').set('X-Forwarded-For', '203.0.113.1').expect(200);
  // A client cannot dodge the limit by making up an address.
  await request(direct).get('/api/findings').set('X-Forwarded-For', '203.0.113.2').expect(429);

  const proxied = setup({ apiSearchesPerMinute: 1, trustProxy: 'loopback' }).app;
  await request(proxied).get('/api/findings').set('X-Forwarded-For', '203.0.113.1').expect(200);
  await request(proxied).get('/api/findings').set('X-Forwarded-For', '203.0.113.2').expect(200);
  await request(proxied).get('/api/findings').set('X-Forwarded-For', '203.0.113.1').expect(429);
});
