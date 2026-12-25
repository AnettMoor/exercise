import type { IssueFlag } from '../issues.js';
import { rawText, visibleText } from './text.js';

// Source URLs are never rendered as clickable links, whatever their scheme: an OSINT
// source can be a phishing page or exploit kit. They are shown as text to copy.
export interface ParsedSource {
  sourceUrl: string | null; // a well-formed http(s) URL, otherwise NULL
  sourceLabel: string | null; // URL host
  sourceRaw: string | null;
  canonical: string | null; // for the dedup key only
  issues: IssueFlag[];
}

export function parseSource(raw: unknown): ParsedSource {
  const sourceRaw = rawText(raw);
  const visible = visibleText(sourceRaw ?? '');
  const value = visible.text.trim();
  const hidden = visible.issues;
  if (!value) {
    return { sourceUrl: null, sourceLabel: null, sourceRaw, canonical: null, issues: [...hidden, 'missing_source_url'] };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // e.g. `forum.example/thread/88`. Not prefixed with a scheme: we can't verify what was meant.
    return { sourceUrl: null, sourceLabel: null, sourceRaw, canonical: value, issues: [...hidden, 'invalid_source_url'] };
  }

  if (!isHttpUrl(url)) {
    return { sourceUrl: null, sourceLabel: null, sourceRaw, canonical: value, issues: [...hidden, 'unsafe_source_url'] };
  }

  return { sourceUrl: value, sourceLabel: url.hostname, sourceRaw, canonical: canonicalUrl(url), issues: hidden };
}

export function isHttpUrl(url: URL): boolean {
  return url.protocol === 'http:' || url.protocol === 'https:';
}

// Tracking parameters and a trailing slash don't change which page a URL points to.
export function canonicalUrl(url: URL): string {
  const copy = new URL(url.href);
  for (const key of [...copy.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_')) copy.searchParams.delete(key);
  }
  if (copy.pathname.length > 1 && copy.pathname.endsWith('/')) {
    copy.pathname = copy.pathname.replace(/\/+$/, '');
  }
  return copy.href;
}
