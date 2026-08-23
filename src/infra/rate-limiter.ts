export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetInMs: number;
};

type RedisLike = {
  incr(key: string): Promise<number>;
  pexpire(key: string, ms: number): Promise<number>;
};

const RedisFactory = (
  (await import('ioredis')) as unknown as { default: new (connectionString: string) => RedisLike }
).default;

const redisClient = process.env.REDIS_URL === undefined || process.env.REDIS_URL === '' ? null : new RedisFactory(process.env.REDIS_URL);
const memoryBuckets = new Map<string, { count: number; windowStart: number }>();

export class RateLimiter {
  static async allow(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();

    if (redisClient === null) {
      const bucket = memoryBuckets.get(key);

      if (bucket === undefined || now - bucket.windowStart >= windowMs) {
        memoryBuckets.set(key, { count: 1, windowStart: now });
        return { allowed: true, remaining: limit - 1, resetInMs: windowMs };
      }

      if (bucket.count >= limit) {
        return { allowed: false, remaining: 0, resetInMs: Math.max(0, windowMs - (now - bucket.windowStart)) };
      }

      bucket.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, limit - bucket.count),
        resetInMs: Math.max(0, windowMs - (now - bucket.windowStart)),
      };
    }

    const bucketKey = `${key}:${Math.floor(now / windowMs)}`;
    const count = await redisClient.incr(bucketKey);

    if (count === 1) {
      await redisClient.pexpire(bucketKey, windowMs);
    }

    const remaining = Math.max(0, limit - count);
    return {
      allowed: count <= limit,
      remaining,
      resetInMs: Math.max(0, windowMs - (now % windowMs)),
    };
  }
}

export const loginRateLimiter = RateLimiter;
export const bookingRateLimiter = RateLimiter;
