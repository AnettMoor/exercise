import type { Range } from '@findings/types';

export interface Segment {
  text: string;
  marked: boolean;
}

// Splits text into plain and marked parts. Ranges that are out of bounds, empty or
// overlap an earlier one are skipped rather than trusted.
export function segments(text: string, ranges: readonly Range[]): Segment[] {
  const parts: Segment[] = [];
  let at = 0;
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < at || end <= start || end > text.length) continue;
    if (start > at) parts.push({ text: text.slice(at, start), marked: false });
    parts.push({ text: text.slice(start, end), marked: true });
    at = end;
  }
  if (at < text.length || parts.length === 0) parts.push({ text: text.slice(at), marked: false });
  return parts;
}
