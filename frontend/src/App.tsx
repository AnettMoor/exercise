import { useEffect, useState } from 'react';
import type { HealthResponse } from '@findings/types';

type Status = HealthResponse | 'loading' | 'unreachable';

export function App() {
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/healthz', { signal: controller.signal })
      .then((res) => res.json() as Promise<HealthResponse>)
      .then(setStatus)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error(error);
          setStatus('unreachable');
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>Findings search</h1>
      <p>API: {typeof status === 'string' ? status : `${status.status}, database ${status.db}`}</p>
    </main>
  );
}
