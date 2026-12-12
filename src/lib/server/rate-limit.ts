// ClaimCheck AI — in-memory sliding-window rate limiter (per-process).
// Guards auth endpoints against brute-force and credential-stuffing floods.

type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();

// Periodic garbage collection so the map cannot grow unbounded.
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

function sweep(windowMs: number): void {
  const cutoff = Date.now() - windowMs;
  for (const [key, bucket] of buckets) {
    bucket.hits = bucket.hits.filter((t) => t > cutoff);
    if (bucket.hits.length === 0) buckets.delete(key);
  }
}

export interface RateLimitResult {
  ok: boolean;
  /** Human friendly seconds until the window frees up (0 when allowed). */
  retryAfterSec: number;
}

/** Consume one hit for `key`; returns ok=false once `limit` is exceeded inside `windowMs`. */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  // Rate-limit the rate limiter's own housekeeping.
  if (buckets.size > 5000 && Math.random() < 0.1) sweep(windowMs);

  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => t > cutoff);

  if (bucket.hits.length >= limit) {
    buckets.set(key, bucket);
    const oldest = bucket.hits[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { ok: false, retryAfterSec };
  }

  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { ok: true, retryAfterSec: 0 };
}

/** Probing variant — check without consuming a hit. */
export function peekRateLimit(key: string, limit: number, windowMs: number): boolean {
  const cutoff = Date.now() - windowMs;
  const bucket = buckets.get(key);
  const hits = (bucket?.hits ?? []).filter((t) => t > cutoff);
  return hits.length < limit;
}
