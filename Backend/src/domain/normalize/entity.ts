import type { FindingType } from '../finding.js';
import { rawText } from './text.js';

export function trimEntity(raw: unknown): { entity: string; entityRaw: string } {
  const entityRaw = rawText(raw) ?? '';
  return { entity: entityRaw.normalize('NFC').trim(), entityRaw };
}

// Emails, domains and wallets are case-insensitive, so they are stored lowercase.
// Aliases and handles keep their case for display; search matches them case-insensitively.
export function displayEntity(entity: string, type: FindingType): string {
  return type === 'email' || type === 'domain' || type === 'wallet' ? entity.toLowerCase() : entity;
}
