import { createHmac } from 'node:crypto';
import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from 'express-rate-limit';
import type { Pool } from 'pg';

/**
 * A shared rate-limit store for Vercel's horizontally scaled function instances.
 * Raw IP addresses and email addresses are never stored: keys are HMAC-SHA256
 * digests derived with the server-only JWT secret and a per-limiter prefix.
 */
export class PostgresRateLimitStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;
  private windowMs = 60_000;
  private cleanupCounter = 0;

  constructor(
    private readonly pool: Pool,
    private readonly secret: string,
    prefix: string,
  ) {
    this.prefix = prefix;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private digest(key: string): string {
    return createHmac('sha256', this.secret)
      .update(`${this.prefix}:${key}`)
      .digest('hex');
  }

  private window(): { start: Date; reset: Date } {
    const startMs = Math.floor(Date.now() / this.windowMs) * this.windowMs;
    return {
      start: new Date(startMs),
      reset: new Date(startMs + this.windowMs),
    };
  }

  async increment(key: string): Promise<IncrementResponse> {
    const { start, reset } = this.window();
    const result = await this.pool.query<{ hit_count: number }>(
      `INSERT INTO api_rate_limit_counters (key_hash, window_start, hit_count, reset_at)
       VALUES ($1, $2, 1, $3)
       ON CONFLICT (key_hash, window_start)
       DO UPDATE SET hit_count = api_rate_limit_counters.hit_count + 1
       RETURNING hit_count`,
      [this.digest(key), start, reset],
    );

    this.cleanupCounter += 1;
    if (this.cleanupCounter >= 128) {
      this.cleanupCounter = 0;
      // Bound table growth without adding a cleanup query to every request.
      void this.pool.query(
        `DELETE FROM api_rate_limit_counters
          WHERE reset_at < NOW() - INTERVAL '1 hour'`,
      ).catch(() => undefined);
    }

    return { totalHits: Number(result.rows[0]?.hit_count ?? 1), resetTime: reset };
  }

  async decrement(key: string): Promise<void> {
    const { start } = this.window();
    await this.pool.query(
      `UPDATE api_rate_limit_counters
          SET hit_count = GREATEST(hit_count - 1, 0)
        WHERE key_hash = $1 AND window_start = $2`,
      [this.digest(key), start],
    );
  }

  async resetKey(key: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM api_rate_limit_counters WHERE key_hash = $1',
      [this.digest(key)],
    );
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const { start } = this.window();
    const result = await this.pool.query<{ hit_count: number; reset_at: Date | string }>(
      `SELECT hit_count, reset_at
         FROM api_rate_limit_counters
        WHERE key_hash = $1 AND window_start = $2 AND reset_at > NOW()
        LIMIT 1`,
      [this.digest(key), start],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    return { totalHits: Number(row.hit_count), resetTime: new Date(row.reset_at) };
  }
}
