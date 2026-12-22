import { canonicalJson } from '../normalize/hash.js';

// Fields whose raw values differ between two records, ignoring the id.
// Shows how a copy differs from its original (whitespace, case, URL params, time format).
export function rawDifferences(a: unknown, b: unknown): string[] {
  const left = asRecord(a);
  const right = asRecord(b);
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  keys.delete('id');
  return [...keys].filter((key) => canonicalJson(left[key]) !== canonicalJson(right[key])).sort();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
