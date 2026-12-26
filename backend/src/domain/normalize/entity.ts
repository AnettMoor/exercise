import type { FindingType } from '../finding.js';
import type { IssueFlag } from '../issues.js';
import { rawText, visibleText } from './text.js';
import { isCaseInsensitiveWallet } from './type.js';

export function trimEntity(raw: unknown): { entity: string; entityRaw: string; issues: IssueFlag[] } {
  const entityRaw = rawText(raw) ?? '';
  const visible = visibleText(entityRaw.normalize('NFC'));
  return { entity: visible.text.trim(), entityRaw, issues: visible.issues };
}

// Emails, domains and most wallets are case-insensitive, so they are stored lowercase. Bitcoin
// base58 addresses are not, and keep their case like usernames and pseudonyms. Search matches all
// of them case-insensitively.
export function displayEntity(entity: string, type: FindingType): string {
  const lower = type === 'email' || type === 'domain' || (type === 'wallet' && isCaseInsensitiveWallet(entity));
  return lower ? entity.toLowerCase() : entity;
}
