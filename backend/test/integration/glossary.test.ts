// Loading the translation glossary from a file, and what the loaded terms do in search.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { importFindings } from '../../src/application/import-findings.js';
import { importGlossary } from '../../src/application/import-glossary.js';
import type { FindingSource, GlossarySource } from '../../src/application/ports.js';
import { searchFindings } from '../../src/application/search-findings.js';
import type { GlossaryConcept } from '../../src/domain/glossary.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { JsonGlossarySource } from '../../src/infrastructure/json-glossary-source.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { PostgresGlossaryRepository } from '../../src/infrastructure/postgres/glossary-repository.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let glossary: PostgresGlossaryRepository;

before(async () => {
  db = await createMigratedDatabase();
  glossary = new PostgresGlossaryRepository(db.pool);
});

after(async () => {
  await db.drop();
});

const fromList = (concepts: GlossaryConcept[]): GlossarySource => ({ read: async () => ({ location: 'list', concepts }) });
const load = (concepts: GlossaryConcept[]) => importGlossary({ source: fromList(concepts), repository: glossary });
const loadFile = () => importGlossary({ source: new JsonGlossarySource(loadConfig().glossaryPath), repository: glossary });

async function translations(words: string[]): Promise<Record<string, string[]>> {
  const result: Record<string, string[]> = {};
  for (const word of words) {
    const { rows } = await db.pool.query<{ term: string }>('SELECT term FROM translate_term($1) ORDER BY term', [word]);
    result[word] = rows.map((r) => r.term);
  }
  return result;
}

const tsquery = async (words: string[], phrases: string[]) =>
  (await db.pool.query<{ q: string }>('SELECT search_tsquery($1, $2)::text AS q', [words, phrases])).rows[0]?.q ?? '';

test('the glossary file translates exactly like the pairs the migration moved over', async () => {
  const file = await new JsonGlossarySource(loadConfig().glossaryPath).read();
  const words = [
    ...file.concepts.flatMap((concept) => Object.values(concept).flat()),
    'rünnakut', 'registreeriti', 'õngitsuskampaanias', 'sisselogimisi', 'Incidents', 'phished', 'username', 'beaconing',
  ];
  const migrated = await translations(words);
  const report = await loadFile();
  assert.deepEqual([report.concepts, report.terms, report.skipped, report.incomplete], [23, 49, [], []]);
  assert.deepEqual(await translations(words), migrated);
});

test('loading replaces the whole glossary', async () => {
  await load([{ et: ['parool'], en: ['password'] }]);
  assert.deepEqual(await translations(['parool', 'phishing']), { parool: ['password'], phishing: [] });
  await loadFile();
});

test('stopwords are left out and reported, with the concepts they leave incomplete', async () => {
  const report = await load([
    { et: ['parool'], en: ['password'] },
    { et: ['kogu'], en: ['the'] },
  ]);
  assert.deepEqual(report.skipped, [{ lang: 'en', term: 'the' }]);
  assert.deepEqual([report.concepts, report.incomplete], [1, [2]]);
  await loadFile();
});

test('an unknown language rejects the whole file and keeps the stored glossary', async () => {
  await assert.rejects(load([{ et: ['parool'], ru: ['пароль'] }]), /Unknown glossary language: ru\. Known: en, et\./);
  assert.deepEqual(await translations(['parool']), { parool: ['password'] });
});

test('a hyphenated term is keyed by the whole word, not by one of its parts', async () => {
  const { rows } = await db.pool.query<{ term: string; key: string }>(
    `SELECT t AS term, glossary_key('fs_en', t) AS key FROM unnest(ARRAY['e-mail', 'ip-address', 'password']) t`,
  );
  assert.deepEqual(rows.map((r) => [r.term, r.key]), [['e-mail', 'e-mail'], ['ip-address', 'ip-address'], ['password', 'password']]);

  await load([{ et: ['IP-aadress'], en: ['ip-address'] }, { et: ['aadress'], en: ['address'] }]);
  // `address` used to translate through the key of `ip-address` as well.
  assert.deepEqual(await translations(['address']), { address: ['aadress'] });
  assert.match(await tsquery([], ['ip-address']), /ip-aadress/);
  await loadFile();
});

test('a term of several words is searched as a phrase, and a quoted phrase is translated whole', async () => {
  await load([{ et: ['õngitsuskomplekt'], en: ['phishing kit'] }]);
  assert.match(await tsquery(['õngitsuskomplekt'], []), /'phish' <-> 'kit'/);
  assert.match(await tsquery([], ['phishing kit']), /'ongitsuskomplek'/);
  // A single word is not looked up among the phrases.
  assert.doesNotMatch(await tsquery(['phishing'], []), /ongitsuskomplek/);

  const repository = new PostgresFindingRepository(db.pool);
  const records = [
    { id: 'F-1', type: 'domain', entity: 'onyx-quill.test', caseId: 'C-101', observedAt: '2026-09-01T10:00:00Z', notes: 'Seen in phishing kit config.' },
    { id: 'F-2', type: 'domain', entity: 'ember-raven.test', caseId: 'C-101', observedAt: '2026-09-01T10:00:00Z', notes: 'Seen in a phishing campaign.' },
  ];
  const source: FindingSource = { read: async () => ({ location: 'fixture', declaredCount: null, records }) };
  await importFindings({ source, repository });
  const page = await searchFindings(repository, { query: 'õngitsuskomplekt' });
  assert.deepEqual(page.items.map((h) => h.finding.sourceId), ['F-1']);
  const notes = page.items[0]?.finding.notes ?? '';
  assert.deepEqual(page.items[0]?.highlights.notes.map(([a, b]) => notes.slice(a, b)), ['phishing', 'kit']);
  await loadFile();
});
