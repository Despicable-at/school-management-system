import { Router } from 'express';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool, audit } from '../db.js';
import { env } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import type { AuthRequest } from '../types.js';
import { PostgresRateLimitStore } from '../services/postgres-rate-limit-store.js';

export const authRouter = Router();

const loginWindowMs = 15 * 60 * 1000;
const loginRateLimitHandler = (_req: Request, res: import('express').Response) => {
  res.status(429).json({ error: 'Too many unsuccessful sign-in attempts. Please wait 15 minutes before trying again.' });
};

// These counters are stored in Neon so they are shared by all Vercel instances.
const loginIpLimiter = rateLimit({
  windowMs: loginWindowMs,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: new PostgresRateLimitStore(pool, env.JWT_SECRET, 'admin-login-ip'),
  handler: loginRateLimitHandler,
});

const loginAccountLimiter = rateLimit({
  windowMs: loginWindowMs,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: new PostgresRateLimitStore(pool, env.JWT_SECRET, 'admin-login-account'),
  keyGenerator: (req) => {
    const body = req.body as { email?: unknown } | undefined;
    return typeof body?.email === 'string'
      ? body.email.trim().toLowerCase().slice(0, 254) || 'missing-email'
      : 'missing-email';
  },
  handler: loginRateLimitHandler,
});

// A dummy hash makes unknown-email and wrong-password paths both perform a
// bcrypt comparison, reducing account-enumeration timing differences.
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);

const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) });

authRouter.post('/login', loginIpLimiter, loginAccountLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await pool.query(
      `SELECT id, full_name, email, password_hash, role, is_active
         FROM school_users WHERE lower(email) = lower($1) LIMIT 1`,
      [input.email],
    );
    const user = result.rows[0];
    const hashToCompare = user?.password_hash ?? await dummyPasswordHash;
    const passwordMatches = await bcrypt.compare(input.password, hashToCompare);
    if (!user || !user.is_active || !passwordMatches) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const token = jwt.sign(
      { fullName: user.full_name, email: user.email, role: user.role },
      env.JWT_SECRET,
      { subject: user.id, expiresIn: '4h', algorithm: 'HS256', issuer: 'green-leaf-school-api', audience: 'green-leaf-school-apps' },
    );
    await pool.query('UPDATE school_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    await audit(user.id, 'auth.login', 'school_user', user.id, {}, req.ip);
    return res.json({
      token,
      expiresIn: 14400,
      user: { id: user.id, fullName: user.full_name, email: user.email, role: user.role },
    });
  } catch (error) { next(error); }
});

authRouter.get('/me', authenticate, (req: AuthRequest, res) => res.json({ user: req.user }));
