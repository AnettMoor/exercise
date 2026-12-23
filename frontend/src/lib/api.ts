import { useEffect, useState } from 'react';
import type { ErrorResponse } from '@findings/types';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { Accept: 'application/json' } });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body as ErrorResponse | null)?.error;
    // Validation details say what to change, e.g. "query too long: at most 10 different words".
    const message = error?.details?.length ? error.details.map((detail) => detail.message).join('; ') : (error?.message ?? `request failed (${res.status})`);
    throw new ApiError(res.status, message);
  }
  return body as T;
}

interface Loaded<T> {
  path: string | null;
  data?: T;
  error?: Error;
}

// Loads `path` and reloads when it changes. The previous data stays while the next
// request runs, so results don't flash empty while typing. A newer request cancels
// the older one, so a slow response can't overwrite a newer one.
export function useApi<T>(path: string | null) {
  const [loaded, setLoaded] = useState<Loaded<T>>({ path: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    getJson<T>(path, controller.signal).then(
      (data) => setLoaded({ path, data }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded((previous) => ({ path, data: previous.data, error: error instanceof Error ? error : new Error(String(error)) }));
      },
    );
    return () => controller.abort();
  }, [path, attempt]);

  const current = loaded.path === path;
  return {
    data: loaded.data,
    error: current ? loaded.error : undefined,
    loading: path !== null && (!current || (loaded.data === undefined && loaded.error === undefined)),
    retry: () => setAttempt((n) => n + 1),
  };
}
