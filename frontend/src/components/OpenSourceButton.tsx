import { refangUrl } from '../lib/source';

// The only place a source can be opened (lint enforces this). The analyst confirms first, and the
// page opens in a new tab without a referrer or a handle back to this one.
export function OpenSourceButton({ defangedUrl }: { defangedUrl: string }) {
  const url = refangUrl(defangedUrl);
  if (!url) return null;

  function open() {
    if (!url) return;
    const host = new URL(url).hostname;
    if (!confirm(`You are opening an external source on ${host}:\n${url}\nIt may be dangerous. Continue?`)) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <button type="button" className="small" onClick={open}>
      Open source
    </button>
  );
}
