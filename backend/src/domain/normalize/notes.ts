import type { IssueFlag } from '../issues.js';
import { describeInstructions } from './instructions.js';
import { rawText, removeHiddenCharacters } from './text.js';

const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?\/?>/i;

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
