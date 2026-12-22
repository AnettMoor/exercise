// Any input value as text, for the *_raw columns. null/undefined stay null.
export function rawText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}
