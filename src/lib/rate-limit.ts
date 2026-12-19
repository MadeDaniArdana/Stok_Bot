import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';

export class RateLimitError extends Error {
  constructor(readonly retryAfter: number) {
    super('Batas permintaan tercapai.');
    this.name = 'RateLimitError';
  }
}

export interface RateLimitBucket {
  key: string;
  limit: number;
  windowMs: number;
}

/**
 * Sliding-window rate limit terpusat memakai tabel LoginAttemptBucket di PostgreSQL
 * sehingga berlaku lintas instance (Vercel serverless maupun Docker/PM2).
 */
export async function consumeRateLimit(buckets: RateLimitBucket[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    for (const bucket of buckets) {
      const key = createHash('sha256').update(bucket.key).digest('hex');
      const expiresAt = new Date(now.getTime() + bucket.windowMs);
      const [result] = await tx.$queryRaw<{ count: number; expiresAt: Date }[]>`
        INSERT INTO "LoginAttemptBucket" ("key", "count", "expiresAt")
        VALUES (${key}, 1, ${expiresAt})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "LoginAttemptBucket"."expiresAt" <= ${now}
            THEN 1 ELSE "LoginAttemptBucket"."count" + 1 END,
          "expiresAt" = CASE WHEN "LoginAttemptBucket"."expiresAt" <= ${now}
            THEN ${expiresAt} ELSE "LoginAttemptBucket"."expiresAt" END
        RETURNING "count", "expiresAt"
      `;
      if (result.count > bucket.limit) {
        throw new RateLimitError(Math.max(1, Math.ceil((result.expiresAt.getTime() - now.getTime()) / 1000)));
      }
    }
  });
}
