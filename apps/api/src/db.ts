import pg from 'pg';
import { env } from './config.js';

const { Pool } = pg;

// Use the Neon pooled connection string for the running API. Use the direct
// connection string for one-off pg_dump/restore and database administration.
export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 8,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 12_000,
  allowExitOnIdle: true,
});

pool.on('error', (error) => {
  console.error('Unexpected idle PostgreSQL client error:', error.message);
});

export async function audit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  details: Record<string, unknown> = {},
  ipAddress?: string,
) {
  await pool.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [actorUserId, action, entityType, entityId ?? null, JSON.stringify(details), ipAddress ?? null],
  );
}
