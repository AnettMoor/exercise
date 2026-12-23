// Counts tool calls per client in fixed one-minute windows, in memory. Enough for one instance
// on localhost; several instances would need a shared store such as Postgres or Redis.
export interface RateLimiter {
  // Records one call by `key` and says whether it is within the limit.
  take(key: string): { allowed: boolean; retryAfterSeconds: number };
}

export function createRateLimiter(perMinute: number, now: () => number = Date.now): RateLimiter {
  const windowMs = 60_000;
  let windowStart = now();
  let counts = new Map<string, number>();
  return {
    take(key) {
      const time = now();
      // A new window forgets every client, so the map never grows past one minute of callers.
      if (time - windowStart >= windowMs) {
        windowStart = time;
        counts = new Map();
      }
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { allowed: count <= perMinute, retryAfterSeconds: Math.ceil((windowStart + windowMs - time) / 1000) };
    },
  };
}
