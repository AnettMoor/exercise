import { MAX_QUERY_LENGTH } from '@findings/types';
import { collapseSpaces, removeHiddenCharacters } from '../normalize/text.js';

// The frontend limits the search box to the same length, so it lives in @findings/types.
export { MAX_QUERY_LENGTH } from '@findings/types';
export const MAX_WORDS = 10;
export const MAX_PHRASES = 3;

export interface ParsedQuery {
  text: string; // the whole query, cleaned: used for exact, substring and fuzzy matching
  words: string[]; // letters and digits only: safe to hand to the full-text query builder
  phrases: string[]; // "quoted parts", matched as phrases
}

function tokenize(input: string): ParsedQuery {
  const text = collapseSpaces(removeHiddenCharacters(input.normalize('NFC')).text);

  const phrases: string[] = [];
  const rest = text.replace(/"([^"]*)"/g, (_, phrase: string) => {
    const cleaned = phrase.trim();
    if (cleaned) phrases.push(cleaned);
    return ' ';
  });

  const words: string[] = [];
  const seen = new Set<string>();
  for (const word of rest.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const key = word.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      words.push(word);
    }
  }

  return { text: text.replace(/"/g, '').trim(), words, phrases };
}

// Why a query is over the limits, or null. The entry points reject such a query rather than
// search a shortened one: every word must match, so a dropped word would widen the results.
export function queryProblem(input: string): string | null {
  const { text, words, phrases } = tokenize(input);
  if (text.length > MAX_QUERY_LENGTH) return `at most ${MAX_QUERY_LENGTH} characters`;
  if (words.length > MAX_WORDS) return `at most ${MAX_WORDS} different words`;
  if (phrases.length > MAX_PHRASES) return `at most ${MAX_PHRASES} quoted phrases`;
  return null;
}

// Caps a query that was not checked with queryProblem, so the database never gets more.
export function parseQuery(input: string | undefined): ParsedQuery {
  const { text, words, phrases } = tokenize(input ?? '');
  return { text: text.slice(0, MAX_QUERY_LENGTH), words: words.slice(0, MAX_WORDS), phrases: phrases.slice(0, MAX_PHRASES) };
}
