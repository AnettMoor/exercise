import type { IssueFlag } from '../issues.js';
import { rawText, removeHiddenCharacters } from './text.js';

const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?\/?>/i;

// Text that addresses an AI reader instead of describing the finding.
// Flagged for visibility only: analysts may need to see it as evidence.
const INSTRUCTION_PATTERNS = [
  /\bignore (?:all |any )?(?:previous|prior|above|the user'?s?)\b/i,
  /^\s*(?:system|assistant)\s*:/im,
  /<\s*\/?\s*(?:important|system|instructions?)\s*>/i,
  /\bnote to (?:the |any )?(?:ai|llm|assistant|model)\b/i,
  /\b(?:do not|don't) mention\b/i,
  /\breply only with\b/i,
];

// Notes are stored as given: plain text, never decoded or rendered as HTML.
// Only invisible and bidi characters are removed; the original stays in `raw`.
export function cleanNotes(raw: unknown): { notes: string | null; issues: IssueFlag[] } {
  const visible = removeHiddenCharacters(rawText(raw) ?? '');
  const text = visible.text;
  if (text.trim() === '') return { notes: null, issues: ['missing_notes'] };

  const issues: IssueFlag[] = visible.removed ? ['control_characters'] : [];
  if (HTML_TAG.test(text)) issues.push('html_in_notes');
  if (INSTRUCTION_PATTERNS.some((pattern) => pattern.test(text))) issues.push('suspicious_instructions');
  return { notes: text, issues };
}
