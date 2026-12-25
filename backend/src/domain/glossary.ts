import { collapseSpaces } from './normalize/text.js';
import { isRecord } from './values.js';

// A glossary concept: its terms per language code, e.g. { et: ['rünnak', 'intsident'], en: ['incident'] }.
// Terms of the same concept in different languages translate to each other.
export type GlossaryConcept = Record<string, string[]>;

const LANGUAGE_CODE = /^[a-z]{2}$/;
// Letters and digits, words joined by single spaces or hyphens. Nothing that means something
// in a full-text query (quotes, operators), so a term can be handed to the query builder as is.
const TERM = /^[\p{L}\p{N}]+([ -][\p{L}\p{N}]+)*$/u;

// Checks the glossary file contents and returns its concepts with each term trimmed,
// spaces collapsed and repeats within a language removed. Every problem is reported at once,
// with the concept's position in the file.
export function parseGlossary(data: unknown): GlossaryConcept[] {
  const list = (data as { concepts?: unknown } | null)?.concepts;
  if (!Array.isArray(list)) throw new Error('The glossary must be an object with a "concepts" array');

  const errors: string[] = [];
  const concepts: GlossaryConcept[] = [];
  list.forEach((item: unknown, index) => {
    const where = `concept ${index + 1}`;
    if (!isRecord(item)) {
      errors.push(`${where}: must be an object of language code to terms`);
      return;
    }
    const concept: GlossaryConcept = {};
    for (const [lang, terms] of Object.entries(item)) {
      if (!LANGUAGE_CODE.test(lang)) errors.push(`${where}: "${lang}" is not a two-letter language code`);
      if (!Array.isArray(terms) || terms.length === 0) {
        errors.push(`${where}: "${lang}" must be a non-empty list of terms`);
        continue;
      }
      const cleaned = new Set<string>();
      for (const term of terms) {
        const text = typeof term === 'string' ? collapseSpaces(term) : '';
        if (TERM.test(text)) cleaned.add(text);
        else errors.push(`${where}: ${JSON.stringify(term)} is not a term (letters and digits, separated by spaces or hyphens)`);
      }
      concept[lang] = [...cleaned];
    }
    if (Object.keys(concept).length < 2) errors.push(`${where}: needs terms in at least two languages`);
    concepts.push(concept);
  });

  if (errors.length) throw new Error(`Invalid glossary:\n${errors.join('\n')}`);
  return concepts;
}
