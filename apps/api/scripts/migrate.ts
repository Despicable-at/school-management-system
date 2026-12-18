import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is missing in apps/api/.env');
const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 15000 });
const here = path.dirname(fileURLToPath(import.meta.url));
const migrationDir = path.resolve(here, '../../../db/migrations');

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const files = (await readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1',[name]);
    if (applied.rowCount) { console.log(`Already applied: ${name}`); continue; }
    const sql = await readFile(path.join(migrationDir,name),'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name) VALUES($1)',[name]);
      await client.query('COMMIT');
      console.log(`Applied: ${name}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  console.log('Database migrations complete.');
} finally { await pool.end(); }
