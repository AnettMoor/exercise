import type { ReactNode } from 'react';

// The only place that renders a computed href (lint enforces this). It only accepts app
// routes, so a source URL can never end up as a link.
export function InternalLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  if (!to.startsWith('#/')) throw new Error(`not an app route: ${to}`);
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
}
