// Characters that are invisible or change how surrounding text is displayed:
// C0/C1 controls (except tab and newlines), DEL, bidi overrides and isolates (which can
// make `moc.live` read as `evil.com`), zero-width spaces and the BOM. Removing them also
// guarantees the control characters used as highlight markers never occur in stored text.
import type { IssueFlag } from '../issues.js';

// eslint-disable-next-line no-control-regex -- matching control characters is the point
const HIDDEN_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

export function removeHiddenCharacters(text: string): { text: string; removed: boolean } {
  const cleaned = text.replace(HIDDEN_CHARACTERS, '');
  return { text: cleaned, removed: cleaned.length !== text.length };
}

// The text without hidden characters, flagged when there were any.
export function visibleText(text: string): { text: string; issues: IssueFlag[] } {
  const visible = removeHiddenCharacters(text);
  return { text: visible.text, issues: visible.removed ? ['hidden_characters'] : [] };
}

// Runs of whitespace, line breaks included, become one space, and the ends are trimmed.
export function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

// Any input value as text, for the *_raw columns. null/undefined stay null.
export function rawText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}
