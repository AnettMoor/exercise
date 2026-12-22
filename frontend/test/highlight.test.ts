import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segments } from '../src/lib/highlight.ts';

const marked = (text: string, ranges: [number, number][]) =>
  segments(text, ranges)
    .map((s) => (s.marked ? `[${s.text}]` : s.text))
    .join('');

test('ranges become marked parts', () => {
  assert.equal(marked('Šifreeritud fail leiti serverist.', [[0, 11], [23, 32]]), '[Šifreeritud] fail leiti [serverist].');
  assert.equal(marked('Öökull', [[0, 6]]), '[Öökull]');
  assert.equal(marked('abc', []), 'abc');
  assert.equal(marked('', []), '');
});

test('unsorted ranges are sorted', () => {
  assert.equal(marked('a b c', [[4, 5], [0, 1]]), '[a] b [c]');
});

test('bad ranges are skipped, the text is never lost or duplicated', () => {
  assert.equal(marked('abcdef', [[0, 3], [2, 4]]), '[abc]def'); // overlap
  assert.equal(marked('abc', [[2, 10]]), 'abc'); // past the end
  assert.equal(marked('abc', [[2, 2], [-1, 1], [1.5, 2]]), 'abc');
});

test('markup in the text stays text', () => {
  const parts = segments('<mark>already highlighted</mark> by the scraper', [[6, 13]]);
  assert.deepEqual(parts, [
    { text: '<mark>', marked: false },
    { text: 'already', marked: true },
    { text: ' highlighted</mark> by the scraper', marked: false },
  ]);
});
