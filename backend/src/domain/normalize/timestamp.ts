import type { IssueFlag } from '../issues.js';
import { rawText } from './text.js';

// Only ISO 8601 with an explicit offset. Without one the time zone is unknown, and
// `new Date()` would silently read it as the server's local time.
const ISO_WITH_OFFSET = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

// Epoch milliseconds from 2001-09-09 to 2286-11-20. Smaller numbers are most likely seconds.
const MIN_EPOCH_MS = 1e12;
const MAX_EPOCH_MS = 1e13;

export interface ParsedTimestamp {
  observedAt: Date | null;
  observedRaw: string | null;
  issues: IssueFlag[];
}

export function parseTimestamp(raw: unknown): ParsedTimestamp {
  const observedRaw = rawText(raw);
  if (raw === null || raw === undefined || raw === '') {
    return { observedAt: null, observedRaw, issues: ['missing_timestamp'] };
  }

  const observedAt =
    typeof raw === 'number' ? fromEpochMs(raw) : typeof raw === 'string' ? fromIso(raw.trim()) : null;
  return { observedAt, observedRaw, issues: observedAt ? [] : ['invalid_timestamp'] };
}

function fromEpochMs(value: number): Date | null {
  if (!Number.isSafeInteger(value) || value < MIN_EPOCH_MS || value >= MAX_EPOCH_MS) return null;
  return new Date(value);
}

function fromIso(value: string): Date | null {
  const match = ISO_WITH_OFFSET.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const sign = match[7] === '-' ? -1 : 1;
  const offsetHours = Number(match[8] ?? 0);
  const offsetMinutes = Number(match[9] ?? 0);
  if (offsetHours > 14 || offsetMinutes > 59) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  // Reject dates that Date would roll over, such as 2026-02-30 or 25:00:00.
  const local = new Date(date.getTime() + sign * (offsetHours * 60 + offsetMinutes) * 60_000);
  const sameFields =
    local.getUTCFullYear() === year &&
    local.getUTCMonth() + 1 === month &&
    local.getUTCDate() === day &&
    local.getUTCHours() === hour &&
    local.getUTCMinutes() === minute &&
    local.getUTCSeconds() === second;
  return sameFields ? date : null;
}
