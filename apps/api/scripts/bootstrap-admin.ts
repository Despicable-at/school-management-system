import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const { Pool } = pg;
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Green Leaf Administrator';
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing in apps/api/.env');
if (!email || !password || password.length < 12 || password === 'replace-before-creating-admin') {
  throw new Error('Set BOOTSTRAP_ADMIN_EMAIL and a unique BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters in apps/api/.env.');
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const existing = await pool.query('SELECT id FROM school_users WHERE lower(email)=lower($1)',[email]);
  if (existing.rowCount) throw new Error(`A user with ${email} already exists. No account was changed.`);
  const hash = await bcrypt.hash(password,12);
  const result = await pool.query(
    `INSERT INTO school_users(full_name,email,password_hash,role) VALUES($1,$2,$3,'super_admin') RETURNING id,email,role`,
    [name,email,hash],
  );
  console.log('Administrator account created:',result.rows[0]);
  console.log('Remove BOOTSTRAP_ADMIN_PASSWORD from the environment after securely storing it.');
} finally { await pool.end(); }
