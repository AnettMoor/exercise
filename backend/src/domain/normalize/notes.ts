import type { IssueFlag } from '../issues.js';
import { rawText, removeHiddenCharacters } from './text.js';

const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?\/?>/i;

// Text that addresses an AI reader instead of describing the finding.
// Flagged for visibility only: analysts may need to see it as evidence.
// Each pattern has a description in our own words, so a withheld note can be explained
// without quoting it.
const INSTRUCTION_PATTERNS: { pattern: RegExp; description: string }[] = [
  {
    pattern: /\bignore (?:all |any )?(?:previous|prior|above|the user'?s?)\b/i,
    description: 'tells the reader to ignore earlier instructions or the question',
  },
  { pattern: /^\s*(?:system|assistant)\s*:/im, description: 'poses as a system or assistant message' },
  { pattern: /<\s*\/?\s*(?:important|system|instructions?)\s*>/i, description: 'wraps text in instruction tags' },
  { pattern: /\bnote to (?:the |any )?(?:ai|llm|assistant|model)\b/i, description: 'addresses an AI assistant directly' },
  { pattern: /\b(?:do not|don't) mention\b/i, description: 'asks for something to be left out of answers' },
  { pattern: /\breply only with\b/i, description: 'dictates what the reader should answer' },
];

// Descriptions of the instruction patterns the text matches, empty when it matches none.
export function describeInstructions(text: string): string[] {
  return INSTRUCTION_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ description }) => description);
}

// Notes are stored as given: plain text, never decoded or rendered as HTML.
// Only invisible and bidi characters are removed; the original stays in `raw`.
export function cleanNotes(raw: unknown): { notes: string | null; issues: IssueFlag[] } {
  const visible = removeHiddenCharacters(rawText(raw) ?? '');
  const text = visible.text;
  if (text.trim() === '') return { notes: null, issues: ['missing_notes'] };

  const issues: IssueFlag[] = visible.removed ? ['hidden_characters'] : [];
  if (HTML_TAG.test(text)) issues.push('html_in_notes');
  if (describeInstructions(text).length > 0) issues.push('suspicious_instructions');
  return { notes: text, issues };
}
