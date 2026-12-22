import type { Range } from '../finding.js';

// Marker characters wrapped around matches by the database. They can never occur in
// stored text, because the cleaner removes control characters.
export const MARK_START = '\u0002';
export const MARK_END = '\u0003';

// Turns marked text into ranges over the original. If the marked text doesn't reduce to
// the original exactly, no ranges are returned rather than wrong ones.
export function rangesFromMarkers(marked: string, original: string): Range[] {
  const ranges: Range[] = [];
  let plain = '';
  let start = -1;
  for (const char of marked) {
    if (char === MARK_START) {
      start = plain.length;
    } else if (char === MARK_END) {
      if (start >= 0 && plain.length > start) ranges.push([start, plain.length]);
      start = -1;
    } else {
      plain += char;
    }
  }
  return plain === original ? ranges : [];
}

// Lowercased, without diacritics, keeping a map back to positions in the original.
function fold(text: string): { folded: string; origin: number[] } {
  let folded = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const plain = (text[i] ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (const char of plain) {
      folded += char;
      origin.push(i);
    }
  }
  return { folded, origin };
}

// Every occurrence of `query` in `text`, ignoring case and accents (`ookull` in `Öökull`).
export function substringRanges(text: string, query: string): Range[] {
  const needle = fold(query).folded;
  if (needle.length < 2) return [];
  const { folded, origin } = fold(text);
  const ranges: Range[] = [];
  let from = folded.indexOf(needle);
  while (from !== -1) {
    const last = from + needle.length - 1;
    ranges.push([origin[from] ?? 0, (origin[last] ?? 0) + 1]);
    from = folded.indexOf(needle, from + needle.length);
  }
  return ranges;
}

// Sorted, with overlapping and touching ranges joined.
export function mergeRanges(...lists: Range[][]): Range[] {
  const sorted = lists.flat().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Range[] = [];
  for (const [start, end] of sorted) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}
