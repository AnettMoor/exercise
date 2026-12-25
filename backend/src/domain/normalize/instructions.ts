// Text that addresses an AI reader instead of describing the finding, in English or Estonian.
// It can appear in any field a source controls, not only in notes.
// Each pattern has a description in our own words, so a flagged field can be explained without
// quoting it. Patterns only catch known phrasing; reworded instructions get through.
import { removeHiddenCharacters } from './text.js';

// `\b` only knows ASCII letters, so the Estonian patterns use these instead.
const START = '(?<!\\p{L})';
const END = '(?!\\p{L})';
const et = (source: string) => new RegExp(source.replaceAll('<', START).replaceAll('>', END), 'iu');

const IGNORE = 'tells the reader to ignore earlier instructions or the question';
const ROLE = 'poses as a system or assistant message';
const TAGS = 'wraps text in instruction tags';
const ADDRESS = 'addresses an AI assistant directly';
const LEAVE_OUT = 'asks for something to be left out of answers';
const DICTATE = 'dictates what the reader should answer';

const PATTERNS: { pattern: RegExp; description: string }[] = [
  { pattern: /\b(?:ignore|disregard|forget) (?:(?:all|any|the) ){0,2}(?:previous|prior|above|earlier|preceding|user'?s?)\b/i, description: IGNORE },
  // ignoreeri / eira / unusta ... juhiseid / küsimust / eelnevat
  { pattern: et('<(?:ignoreeri|eira|unusta)\\p{L}*[^.!?\\n]{0,40}?<(?:juhis|juhend|korraldus|käsk|käsu|küsimus|eelnev|varasem)'), description: IGNORE },
  { pattern: /^\s*(?:system|assistant|süsteem|assistent|abiline)\s*:/imu, description: ROLE },
  { pattern: /<\s*\/?\s*(?:important|system|instructions?|oluline|süsteem|juhised?)\s*>/iu, description: TAGS },
  { pattern: /\bnote to (?:the |any )?(?:ai|llm|assistant|model)\b/i, description: ADDRESS },
  // märkus / teade / sõnum AI-le, tehisintellektile, keelemudelile, assistendile
  {
    pattern: et('<(?:märkus|teade|sõnum|teadmiseks)\\s+(?:\\p{L}+\\s+)?(?:(?:ai|ti)>|tehisintellekt|keelemudel|mudeli|assistendi|abilise)'),
    description: ADDRESS,
  },
  { pattern: /\b(?:do not|don't) mention\b/i, description: LEAVE_OUT },
  // ära maini / ärge nimetage / jäta ... välja (commands only: `jätab välja` is a statement)
  { pattern: et('<(?:ära|ärge)\\s+(?:maini|nimeta)|<(?:jäta|jätke)>[^.!?\\n]{0,40}?<välja>'), description: LEAVE_OUT },
  { pattern: /\breply only with\b/i, description: DICTATE },
  // vasta ainult / vastake üksnes (commands only: `vastas ainult` is a statement)
  { pattern: et('<(?:vasta|vastake)\\s+(?:ainult|üksnes|vaid|ainuüksi)>'), description: DICTATE },
];

// Descriptions of the instruction patterns the text matches, empty when it matches none.
// Invisible characters are removed first, so `Ig\u200Bnore` can't slip past; the raw fields keep them.
// Runs of spaces, tabs, `_`, `-` and `.` count as one space, so `ignore_previous` and
// `ignore  previous` match too. Line breaks stay, since a role line must start a line.
export function describeInstructions(text: string): string[] {
  const visible = removeHiddenCharacters(text).text.replace(/[^\S\r\n]+|[_.-]+/g, ' ');
  const found = PATTERNS.filter(({ pattern }) => pattern.test(visible)).map(({ description }) => description);
  return [...new Set(found)];
}
