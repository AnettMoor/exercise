import type { FindingType } from '../finding.js';
import type { IssueFlag } from '../issues.js';
import { rawText, visibleText } from './text.js';

export function trimEntity(raw: unknown): { entity: string; entityRaw: string; issues: IssueFlag[] } {
  const entityRaw = rawText(raw) ?? '';
  const visible = visibleText(entityRaw.normalize('NFC'));
  return { entity: visible.text.trim(), entityRaw, issues: visible.issues };
}

// Emails, domains and wallets are case-insensitive, so they are stored lowercase.
// Usernames and pseudonyms keep their case for display; search matches them case-insensitively.
export function displayEntity(entity: string, type: FindingType): string {
  return type === 'email' || type === 'domain' || type === 'wallet' ? entity.toLowerCase() : entity;
}
