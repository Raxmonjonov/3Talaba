interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
let lastSweepMs = Date.now();

function sweepStaleBuckets(now: number, maxWindowMs: number) {
  if (now - lastSweepMs < 60_000) return;
  lastSweepMs = now;
  for (const [key, bucket] of buckets.entries()) {
    const filtered = bucket.timestamps.filter((t) => now - t < maxWindowMs);
    if (filtered.length === 0) {
      buckets.delete(key);
    } else {
      bucket.timestamps = filtered;
    }
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get("x-nf-client-connection-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1"
  );
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  now?: number;
}): RateLimitResult {
  const now = params.now ?? Date.now();
  sweepStaleBuckets(now, Math.max(params.windowMs, 15 * 60_000));

  const existing = buckets.get(params.key);
  const recent = existing
    ? existing.timestamps.filter((t) => now - t < params.windowMs)
    : [];

  if (recent.length >= params.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((params.windowMs - (now - oldest)) / 1000));
    buckets.set(params.key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  recent.push(now);
  buckets.set(params.key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, params.limit - recent.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
