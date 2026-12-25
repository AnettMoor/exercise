import type { ReactNode } from 'react';

// A failed request: what went wrong, and a way to try again when that could help.
export function ErrorBox({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="error" role="alert">
      {children}{' '}
      {onRetry && (
        <button type="button" className="small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
