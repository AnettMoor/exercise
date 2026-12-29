import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rawDifferences } from '../../src/domain/search/differences.js';
import { mergeRanges, rangesFromMarkers, substringRanges } from '../../src/domain/search/highlight.js';
import { MAX_QUERY_LENGTH, parseQuery, queryProblem } from '../../src/domain/search/query.js';

test('a query is split into safe words, the whole text is kept for substring matching', () => {
  assert.deepEqual(parseQuery('  phishing   kit '), { text: 'phishing kit', words: ['phishing', 'kit'], phrases: [] });
  assert.deepEqual(parseQuery('198.51.100.'), { text: '198.51.100.', words: ['198', '51', '100'], phrases: [] });
  assert.deepEqual(parseQuery('IP-aadressilt'), { text: 'IP-aadressilt', words: ['IP', 'aadressilt'], phrases: [] });
});

test('quoted parts become phrases', () => {
  assert.deepEqual(parseQuery('"leaked chat" export'), { text: 'leaked chat export', words: ['export'], phrases: ['leaked chat'] });
  assert.deepEqual(parseQuery('""'), { text: '', words: [], phrases: [] });
});

test('operators and quotes never reach the query builder as words', () => {
  const parsed = parseQuery("x' OR 1=1 -- &|!:*() \\");
  assert.deepEqual(parsed.words, ['x', 'OR', '1']);
  for (const word of parsed.words) assert.match(word, /^[\p{L}\p{N}]+$/u);
});

test('repeated words are dropped, case-insensitively', () => {
  assert.deepEqual(parseQuery('Server server SERVER').words, ['Server']);
});

test('hidden characters are removed and the length is capped', () => {
  assert.equal(parseQuery('ser​ver\u0002').text, 'server');
  assert.equal(parseQuery('a'.repeat(1000)).text.length, MAX_QUERY_LENGTH);
});

test('a query over the limits is named, not shortened', () => {
  assert.equal(queryProblem('a'.repeat(MAX_QUERY_LENGTH)), null);
  assert.equal(queryProblem(`${'a'.repeat(MAX_QUERY_LENGTH)}   `), null, 'spaces around it do not count');
  assert.match(queryProblem('a'.repeat(MAX_QUERY_LENGTH + 1)) ?? '', /characters/);
  assert.equal(queryProblem('w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 W10'), null, 'repeated words count once');
  assert.match(queryProblem('w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11') ?? '', /words/);
  assert.match(queryProblem('"a" "b" "c" "d"') ?? '', /phrases/);
});

test('an empty or missing query is empty', () => {
  assert.deepEqual(parseQuery(undefined), { text: '', words: [], phrases: [] });
  assert.deepEqual(parseQuery('   '), { text: '', words: [], phrases: [] });
});

test('marker ranges point into the original text', () => {
  assert.deepEqual(rangesFromMarkers('\u0002Šifreeritud\u0003 fail leiti \u0002serverist\u0003.', 'Šifreeritud fail leiti serverist.'), [
    [0, 11],
    [23, 32],
  ]);
});

test('marked text that does not reduce to the original gives no ranges', () => {
  assert.deepEqual(rangesFromMarkers('\u0002a\u0003 b', 'a  b'), []);
});

test('substring ranges ignore case and accents', () => {
  assert.deepEqual(substringRanges('Öökull', 'ookull'), [[0, 6]]);
  assert.deepEqual(substringRanges('Kasutaja märgiti õngitsuskampaanias.', 'KAMPAANIA'), [[25, 34]]);
  assert.deepEqual(substringRanges('a.b a.b', 'a.b'), [[0, 3], [4, 7]]);
  assert.deepEqual(substringRanges('abc', 'x'), []);
  // Letters Unicode doesn't decompose, folded as Postgres unaccent does.
  assert.deepEqual(substringRanges('Seen in Łódź.', 'lodz'), [[8, 12]]);
  assert.deepEqual(substringRanges('Øster-Straße 5', 'strasse'), [[6, 12]]);
  assert.deepEqual(substringRanges('Æble', 'aeb'), [[0, 2]]);
  assert.deepEqual(substringRanges('Straße', 'strass'), [[0, 5]]);
});

test('overlapping and touching ranges are merged', () => {
  assert.deepEqual(mergeRanges([[5, 8]], [[0, 3], [2, 4]], [[8, 9]]), [[0, 4], [5, 9]]);
  assert.deepEqual(mergeRanges(), []);
});

test('raw differences show which fields a copy changed, ignoring the id', () => {
  const original = { id: 'F-10028', entity: 'a@b.test', observedAt: '2026-10-31T06:35:39Z', notes: 'x' };
  assert.deepEqual(rawDifferences(original, { ...original, id: 'F-20016', observedAt: 1793428539000 }), ['observedAt']);
  assert.deepEqual(rawDifferences(original, { ...original, id: 'F-20099' }), []);
  assert.deepEqual(rawDifferences(original, { id: 'F-1', entity: 'a@b.test', observedAt: '2026-10-31T06:35:39Z' }), ['notes']);
});
