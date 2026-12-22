import { removeHiddenCharacters } from '../normalize/text.js';

export const MAX_QUERY_LENGTH = 200;
const MAX_WORDS = 10;
const MAX_PHRASES = 3;

export interface ParsedQuery {
  text: string; // the whole query, cleaned: used for exact, substring and fuzzy matching
  words: string[]; // letters and digits only: safe to hand to the full-text query builder
  phrases: string[]; // "quoted parts", matched as phrases
}

export function parseQuery(input: string | undefined): ParsedQuery {
  const text = removeHiddenCharacters((input ?? '').normalize('NFC'))
    .text.replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);

  const phrases: string[] = [];
  const rest = text.replace(/"([^"]*)"/g, (_, phrase: string) => {
    const cleaned = phrase.trim();
    if (cleaned && phrases.length < MAX_PHRASES) phrases.push(cleaned);
    return ' ';
  });

  const words: string[] = [];
  const seen = new Set<string>();
  for (const word of rest.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const key = word.toLowerCase();
    if (!seen.has(key) && words.length < MAX_WORDS) {
      seen.add(key);
      words.push(word);
    }
  }

  return { text: text.replace(/"/g, '').trim(), words, phrases };
}
