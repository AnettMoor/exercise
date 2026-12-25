// Turns a defanged source URL from the API back into the URL it came from (backend
// defangSourceUrl): hxxps[://]chat[.]example/1 -> https://chat.example/1. `[[]`, `[.]`, `[://]`,
// `[//]` and `[(]` are undone in one pass, so a literal `[` or `[.]` in the URL comes back as it was.
// Anything not in that form, or not http(s) afterwards, gives null, so a javascript: or data:
// source can never be opened.
export function refangUrl(defanged: string): string | null {
  const match = /^hxxp(s?)\[:\/\/\](.*)$/s.exec(defanged);
  if (!match) return null;
  const url = `http${match[1]}://${(match[2] ?? '').replace(/\[(\[|\.|:\/\/|\/\/|\()\]/g, '$1')}`;
  try {
    const parsed = new URL(url);
    // A URL the browser would write differently was not made by the server. Same check as the
    // backend's isHttpUrl (domain/normalize/source-url.ts) and isPlainUrl (mcp/results.ts).
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.href === url ? url : null;
  } catch {
    return null;
  }
}
