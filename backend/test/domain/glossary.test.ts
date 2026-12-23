import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGlossary } from '../../src/domain/glossary.js';

test('concepts are read with terms trimmed and repeats removed', () => {
  const concepts = parseGlossary({
    concepts: [
      { et: [' rünnak ', 'intsident', 'rünnak'], en: ['incident'] },
      { et: ['õngitsuskomplekt'], en: ['phishing  kit'] },
      { et: ['IP-aadress'], en: ['IP address'] },
    ],
  });
  assert.deepEqual(concepts, [
    { et: ['rünnak', 'intsident'], en: ['incident'] },
    { et: ['õngitsuskomplekt'], en: ['phishing kit'] },
    { et: ['IP-aadress'], en: ['IP address'] },
  ]);
});

test('every problem is reported at once, with the concept position', () => {
  assert.throws(
    () =>
      parseGlossary({
        concepts: [
          { et: ['parool'] },
          { et: ['parool'], EN: ['password'] },
          { et: [], en: ['password'] },
          { et: ['"parool"'], en: ['pass:*'] },
          'parool',
        ],
      }),
    (error: Error) => {
      assert.match(error.message, /concept 1: needs terms in at least two languages/);
      assert.match(error.message, /concept 2: "EN" is not a two-letter language code/);
      assert.match(error.message, /concept 3: "et" must be a non-empty list of terms/);
      assert.match(error.message, /concept 4: "\\"parool\\"" is not a term/);
      assert.match(error.message, /concept 4: "pass:\*" is not a term/);
      assert.match(error.message, /concept 5: must be an object/);
      return true;
    },
  );
});

test('the file must have a concepts list', () => {
  assert.throws(() => parseGlossary([]), /"concepts" array/);
  assert.throws(() => parseGlossary(null), /"concepts" array/);
});
