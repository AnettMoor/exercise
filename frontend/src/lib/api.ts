import { useEffect, useState } from 'react';
import type { AmbiguousIdResponse, ErrorResponse, FindingDto } from '@findings/types';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown; // the parsed response, for errors that carry more than a message
  constructor(status: number, message: string, body: unknown = null) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { Accept: 'application/json' } });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body as ErrorResponse | null)?.error;
    // Validation details say what to change, e.g. "Query too long: at most 10 different words".
    const message = error?.details?.length ? error.details.map((detail) => detail.message).join('; ') : (error?.message ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, message, body);
  }
  return body as T;
}

export function findingPath(id: string): string {
  return `/api/findings/${encodeURIComponent(id)}`;
}

// `.` and `..` survive encodeURIComponent, and the browser reads them as path segments:
// /api/findings/. would ask the search endpoint instead. No finding has such an id.
export function isRequestableId(id: string): boolean {
  return id !== '.' && id !== '..';
}

// The findings to pick from when a finding link used a source id that several findings share.
export function ambiguousChoices(error: Error | undefined): FindingDto[] | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body as AmbiguousIdResponse | null;
  return body?.error?.code === 'ambiguous_id' && Array.isArray(body.choices) ? body.choices : null;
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
