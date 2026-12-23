// Turns a defanged source URL from the API back into one the browser can open:
// hxxps[://]chat[.]example/1 -> https://chat.example/1. Anything that isn't http(s) afterwards
// gives null, so a javascript: or data: source can never be opened.
export function refangUrl(defanged: string): string | null {
  const url = defanged
    .trim()
    .replace(/^hxxp/i, 'http')
    .replace('[://]', '://')
    .replaceAll('[.]', '.');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}
