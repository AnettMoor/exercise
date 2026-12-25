import type { Range } from '../finding.js';
import { isHttpUrl } from './source-url.js';

// Breaks a URL so chat clients, editors and Markdown don't turn it into a live link or image:
// https://chat.example/1 -> hxxps[://]chat[.]example/1. A protocol-relative `//host` and the
// `](` of a Markdown link are broken too, wherever they are. Every source URL is defanged
// before it leaves the server (REST and MCP); the original stays in the database.
export function defangUrl(value: string): string {
  return value
    .replace(/^(\s*)http/i, (_, space: string) => `${space}hxxp`)
    .replace(/^(\s*[^:/\s]*):(\/\/)?/, (_, scheme: string, slashes?: string) => `${scheme}[:${slashes ?? ''}]`)
    .replace(/(?<!\[:)\/\//g, '[//]')
    .replaceAll('](', '] (')
    .replaceAll('.', '[.]');
}

// The defanged form of a well-formed http(s) source URL, which the UI turns back into the exact
// URL to open it (frontend lib/source.ts). It reads like defangUrl, but a literal `[` is written
// `[[]`, so every `[` in the result starts `[[]`, `[.]`, `[://]`, `[//]` or `[(]` and undoing it
// is never ambiguous. A URL inside the path or query loses its `://` too.
export function defangSourceUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return defangUrl(value);
  }
  if (!isHttpUrl(url)) return defangUrl(value);
  const rest = url.href.slice(url.protocol.length + 2);
  // Every `(` is written `[(]`, so a `]` is never followed by one, as in a Markdown link.
  return `hxxp${url.protocol === 'https:' ? 's' : ''}[://]${rest.replace(/\[|\.|:\/\/|\/\/|\(/g, (token) => `[${token}]`)}`;
}

// URLs inside free text: anything with a scheme and //, a protocol-relative //host,
// script-capable schemes without //, and www. hosts. Bare domains are left alone: they are what
// analysts search for, and markdown does not turn them into links.
const URL_IN_TEXT = /(?:\b(?:[a-z][a-z0-9+.-]*:\/\/|(?:javascript|vbscript|data):(?=\S)|www\.)|(?<![\w:/])\/\/(?=[^\s/]))[^\s<>"'`]*/gi;

export interface DefangedText {
  text: string;
  // Moves a [start, end) range of the original text onto the defanged text. A range that starts
  // or ends inside a URL is widened to the whole URL.
  mapRange: (range: Range) => Range;
}

// Defangs every URL inside a note or an entity, leaving the rest of the text as it is.
export function defangUrlsInText(text: string): DefangedText {
  const edits: { start: number; end: number; length: number }[] = [];
  const defanged = text.replace(URL_IN_TEXT, (url: string, start: number) => {
    const replacement = defangUrl(url);
    edits.push({ start, end: start + url.length, length: replacement.length });
    return replacement;
  });
  if (edits.length === 0) return { text, mapRange: (range) => range };

  const map = (offset: number, side: 'start' | 'end') => {
    let shift = 0;
    for (const edit of edits) {
      if (offset <= edit.start) break;
      if (offset < edit.end) return edit.start + shift + (side === 'start' ? 0 : edit.length);
      shift += edit.length - (edit.end - edit.start);
    }
    return offset + shift;
  };
  return { text: defanged, mapRange: ([start, end]) => [map(start, 'start'), map(end, 'end')] };
}
