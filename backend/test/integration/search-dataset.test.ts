// The searches from the plan, against the real dataset. Skipped when the file is not present.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { importFindings } from '../../src/application/import-findings.js';
import type { SearchHit } from '../../src/application/ports.js';
import { searchFindings, type SearchRequest } from '../../src/application/search-findings.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { JsonFindingSource } from '../../src/infrastructure/json-finding-source.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

const config = loadConfig();
const skip = existsSync(config.dataPath) ? false : `dataset not found at ${config.dataPath}`;

const marked = (text: string, ranges: [number, number][]) => ranges.map(([a, b]) => text.slice(a, b));

describe('search on the real dataset', { skip }, () => {
  let db: TestDatabase;
  let repository: PostgresFindingRepository;

  before(async () => {
    db = await createMigratedDatabase();
    repository = new PostgresFindingRepository(db.pool);
    await importFindings({ source: new JsonFindingSource(config.dataPath), repository });
  });

  after(async () => {
    await db?.drop();
  });

  const search = (query: string, extra: SearchRequest = {}) => searchFindings(repository, { query, limit: 100, ...extra });
  const notesOf = (hit: SearchHit | undefined) => marked(hit?.finding.notes ?? '', hit?.highlights.notes ?? []);

  test('Estonian inflection: serverile finds serverist', async () => {
    const page = await search('serverile');
    assert.equal(page.total, 64);
    assert.deepEqual(notesOf(page.items[0]), ['serverist']);
  });

  test('accents: ookull finds all 18 Öökull, sifreeritud finds Šifreeritud', async () => {
    assert.equal((await search('ookull', { filters: { types: ['pseudonym'] } })).total, 18);
    const page = await search('sifreeritud');
    assert.equal(page.total, 64);
    assert.deepEqual(notesOf(page.items[0]), ['Šifreeritud']);
  });

  test('compound word: kampaania inside õngitsuskampaanias', async () => {
    const page = await search('kampaania');
    assert.equal(page.total, 64);
    assert.deepEqual(notesOf(page.items[0]), ['kampaania']);
  });

  test('several words with a compound: phishing kampaania finds all 64 Estonian notes', async () => {
    const page = await search('phishing kampaania');
    assert.equal(page.total, 64);
    for (const hit of page.items) assert.equal(hit.finding.lang, 'et');
    assert.deepEqual(notesOf(page.items[0]), ['õngitsuskampaanias']);
  });

  test('cross-language: phishing finds English and Estonian notes', async () => {
    const page = await search('phishing', { limit: 100 });
    assert.equal(page.total, 127);
    const estonian = page.items.filter((h) => h.finding.lang === 'et');
    assert.ok(estonian.length > 0);
    assert.deepEqual(notesOf(estonian[0]), ['õngitsuskampaanias']);
  });

  test('IP fragment: 198.51.100. finds only IPs in that range', async () => {
    const page = await search('198.51.100.');
    assert.ok(page.total > 0);
    for (const hit of page.items) {
      assert.equal(hit.finding.type, 'ip');
      assert.ok(hit.finding.entity.startsWith('198.51.100.'), hit.finding.entity);
      assert.deepEqual(marked(hit.finding.entity, hit.highlights.entity), ['198.51.100.']);
    }
  });

  test('domain fragment: the literal fragment ranks first', async () => {
    const [first] = (await search('harbor-drift')).items;
    assert.ok(first?.finding.entity.includes('harbor-drift'));
  });

  test('a full email in another case is an exact match, no near-miss noise', async () => {
    const page = await search('HARBOR.SABLE@RAVEN-TUNDRA.TEST');
    assert.ok(page.total > 0);
    for (const hit of page.items) {
      assert.equal(hit.finding.entity, 'harbor.sable@raven-tundra.test');
      assert.ok(hit.matchedBy.includes('exact_entity'));
    }
  });

  test('wallet prefix', async () => {
    const page = await search('0xc008');
    assert.equal(page.total, 1);
    assert.ok(page.items[0]?.finding.entity.startsWith('0xc00857d6'));
  });

  test('source id: the start of an id while typing, the whole id first', async () => {
    const typing = await search('F-1040');
    assert.equal(typing.total, 11);
    assert.ok(typing.items.every((h) => h.finding.sourceId.startsWith('F-1040') && h.matchedBy.includes('source_id')));

    // F-10401 is used by two unrelated findings, both are returned
    for (const query of ['F-10401', 'f-10401', ' F-10401 ']) {
      const whole = await search(query);
      assert.equal(whole.total, 2, query);
      assert.deepEqual(new Set(whole.items.map((h) => h.finding.type)), new Set(['ip', 'username']));
    }

    const short = await search('F-');
    assert.ok(short.items.every((h) => !h.matchedBy.includes('source_id')));
  });

  test('source id without the F-: the number alone or with f finds the same records', async () => {
    for (const query of ['10618', 'f10618', 'F10618', 'f-10618']) {
      const page = await search(query);
      const byId = page.items.filter((h) => h.matchedBy.includes('source_id'));
      assert.deepEqual(byId.map((h) => h.finding.sourceId), ['F-10618'], query);
      assert.equal(page.items[0]?.finding.sourceId, 'F-10618', query);
    }

    const typing = await search('1040');
    const byId = typing.items.filter((h) => h.matchedBy.includes('source_id'));
    assert.equal(byId.length, 11);
    assert.ok(byId.every((h) => h.finding.sourceId.startsWith('F-1040')));

    // Fewer than three digits only match a whole id, so a short number doesn't list every finding.
    for (const query of ['1', '10']) {
      const page = await search(query);
      assert.ok(page.items.every((h) => !h.matchedBy.includes('source_id')), query);
    }
  });

  test('case id: whole id in any spelling, the same records as the case filter', async () => {
    const filtered = await search('', { filters: { caseId: 'C-104' } });
    assert.equal(filtered.total, 28);
    for (const query of ['C-104', 'c-104', 'c104', ' C104 ']) {
      const page = await search(query);
      assert.equal(page.total, 28, query);
      assert.ok(page.items.every((h) => h.finding.caseIds.includes('C-104') && h.matchedBy.includes('case')));
    }
    assert.ok((await search('C-10')).items.every((h) => !h.matchedBy.includes('case')));
  });

  test('typos: beaconnig and shokolaadimees', async () => {
    const beacon = await search('beaconnig');
    assert.equal(beacon.total, 93);
    assert.ok(beacon.items.every((h) => h.finding.notes === 'Observed beaconing every 300s.'));
    const pseudonym = await search('shokolaadimees');
    assert.ok(pseudonym.total > 0);
    assert.ok(pseudonym.items.every((h) => h.finding.entity === 'Šokolaadimees'));
  });

  test('search as you type: phis already finds all phishing findings, then narrows', async () => {
    const phishing = (await search('phishing', { view: 'unique' })).total;
    assert.equal((await search('phis', { view: 'unique' })).total, phishing);
    const kit = (await search('phishing kit', { view: 'unique' })).total;
    assert.equal((await search('phishing ki', { view: 'unique' })).total, kit);
    assert.ok(kit < phishing);
  });

  test('a phrase must match in order', async () => {
    assert.equal((await search('"leaked chat"')).total, 93);
    assert.equal((await search('"chat leaked"')).total, 0);
  });

  test('unique view hides the 30 copies', async () => {
    assert.equal((await search('')).total, 1032);
    assert.equal((await search('', { view: 'unique' })).total, 1002);
  });

  test('stopwords in a query are left out, not required', async () => {
    for (const [withStopwords, without] of [
      ['file on the server', 'file server'],
      ['registered before the incident', 'registered before incident'],
      ['the', ''],
    ]) {
      const page = await search(withStopwords!);
      assert.ok(page.items.every((hit) => !hit.matchedBy.includes('fuzzy')), withStopwords);
      if (without) assert.equal(page.total, (await search(without)).total, withStopwords);
    }
    assert.equal((await search('file on the server')).total, 64);
  });

  test('filter combination: phishing + type ip + a case', async () => {
    const page = await search('phishing', { filters: { types: ['ip'] } });
    assert.ok(page.items.every((h) => h.finding.type === 'ip'));
    assert.equal(page.total, page.typeCounts.ip);
    const inCase = await search('phishing', { filters: { types: ['ip'], caseId: page.items[0]!.finding.caseIds[0]! } });
    assert.ok(inCase.total >= 1 && inCase.total <= page.total);
  });

  test('the total matches the results under a type filter, also when only typos match', async () => {
    for (const query of ['salt-drift.test', 'harbor_drift95', 'drift_salt46', 'shokolaadimees', 'beaconnig']) {
      for (const type of ['domain', 'username', 'email', 'pseudonym'] as const) {
        const page = await search(query, { filters: { types: [type] } });
        assert.equal(page.total, page.items.length, `${query} / ${type}`);
      }
    }
  });

  test('prompt-injection notes are findable and flagged', async () => {
    const page = await search('', { filters: { issues: ['suspicious_instructions'] } });
    assert.equal(page.total, 4);
  });

  // The UI's "Type problem" filter: 5 contradicting types and F-10142's `url`.
  test('a type problem is either a mismatch or a type that is not recognised', async () => {
    const page = await search('', { filters: { issues: ['type_mismatch', 'unknown_type'] } });
    assert.equal(page.total, 6);
    assert.ok(page.items.some((hit) => hit.finding.sourceId === 'F-10142'));
    // What the UI shows next to the filter, whether it is ticked or not.
    for (const counts of [page.issueCounts, (await search('')).issueCounts]) {
      assert.equal(counts.type_mismatch, 5);
      assert.equal(counts.unknown_type, 1);
    }
  });
});
