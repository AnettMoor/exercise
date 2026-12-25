import { useSyncExternalStore } from 'react';

const NAVIGATE = 'app:navigate';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener('hashchange', onChange);
  window.addEventListener(NAVIGATE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener(NAVIGATE, onChange);
  };
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

// Routes inside the app. Anything else, such as a source URL, is never navigated to or linked.
export function isAppRoute(hash: string): boolean {
  return hash.startsWith('#/');
}

// `replace` updates the current history entry instead of adding one, so typing a query
// doesn't fill the back button with every letter.
export function navigate(hash: string, { replace = false } = {}): void {
  if (!isAppRoute(hash)) throw new Error(`Not an app route: ${hash}`);
  if (hash === window.location.hash) return;
  if (replace) window.history.replaceState(null, '', hash);
  else window.history.pushState(null, '', hash);
  window.dispatchEvent(new Event(NAVIGATE));
}
