import type { Language } from '../finding.js';

// Rule-based on purpose: notes are one short sentence, which statistical detectors get
// wrong, and rules can be checked against every note template in the data.
// Words that exist in both languages (on, see, ei/et as abbreviations) are left out.
const ESTONIAN_WORDS = new Set([
  'ja', 'ning', 'ega', 'või', 'aga', 'kui', 'et', 'ka', 'ei', 'mis', 'kes', 'kus', 'mida', 'oli', 'olid',
  'olnud', 'pole', 'enne', 'pärast', 'kolm', 'kaks', 'üks', 'ühe', 'ühelt', 'sama', 'samalt', 'päeva',
  'öösel', 'vajab', 'leiti', 'saadeti', 'näitas', 'märgiti', 'registreeriti', 'kasutaja', 'allikas',
  'kontrolli', 'ebakindel', 'fail', 'sõnum', 'domeen',
]);

const ENGLISH_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'to', 'for', 'from', 'with', 'by', 'at', 'as', 'is', 'was', 'were', 'be',
  'been', 'and', 'or', 'not', 'this', 'that', 'it', 'its', 'you', 'your', 'all', 'any', 'only', 'every',
  'same', 'another', 'before', 'after', 'single', 'low', 'high', 'two', 'three', 'days', 'twice', 'known',
  'seen', 'observed', 'linked', 'mentioned', 'registered', 'appears', 'resolved', 'source', 'confidence',
]);

const ESTONIAN_LETTERS = /[õäöüšž]/i;
// Native Estonian words don't use these letters.
const NON_ESTONIAN_LETTERS = /[cqwxy]/i;

export function detectLanguage(notes: string | null, entity: string): Language {
  if (!notes) return 'unknown';
  // An entity such as `Öökull` in the note says nothing about the note's language.
  const text = entity ? notes.replace(new RegExp(escapeRegExp(entity), 'gi'), ' ') : notes;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];

  let estonian = words.filter((word) => ESTONIAN_WORDS.has(word)).length;
  let english = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (ESTONIAN_LETTERS.test(text)) estonian += 1;
  if (NON_ESTONIAN_LETTERS.test(text)) english += 1;

  if (estonian > english) return 'et';
  if (english > estonian) return 'en';
  return 'unknown';
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
