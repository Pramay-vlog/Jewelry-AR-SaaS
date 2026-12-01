export interface RateLimitRule {
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  consume: (bucketKey: string, rule: RateLimitRule, nowMs?: number) => RateLimitDecision;
  reset: () => void;
}

export const DEFAULT_RATE_LIMITS = {
  auth: { maxRequests: 30, windowMs: 60_000 } satisfies RateLimitRule,
  aiGeneration: { maxRequests: 15, windowMs: 60_000 } satisfies RateLimitRule,
  publicApi: { maxRequests: 180, windowMs: 60_000 } satisfies RateLimitRule,
  generalApi: { maxRequests: 240, windowMs: 60_000 } satisfies RateLimitRule,
};

export function createSlidingWindowRateLimiter(): RateLimiter {
  const buckets = new Map<string, number[]>();

  return {
    consume(bucketKey, rule, nowMs = Date.now()): RateLimitDecision {
      const windowStart = nowMs - rule.windowMs;
      const existing = buckets.get(bucketKey) ?? [];
      const active = existing.filter((ts) => ts > windowStart);

      if (active.length >= rule.maxRequests) {
        const oldestActive = active[0] ?? nowMs;
        const retryMs = Math.max(1000, oldestActive + rule.windowMs - nowMs);
        buckets.set(bucketKey, active);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryMs / 1000),
        };
      }

      active.push(nowMs);
      buckets.set(bucketKey, active);
      return {
        allowed: true,
        remaining: Math.max(0, rule.maxRequests - active.length),
        retryAfterSeconds: 0,
      };
    },

    reset() {
      buckets.clear();
    },
  };
}
