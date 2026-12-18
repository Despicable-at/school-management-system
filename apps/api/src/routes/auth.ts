import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool, audit } from '../db.js';
import { env } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import type { AuthRequest } from '../types.js';

export const authRouter = Router();

const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) });

authRouter.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await pool.query(
      `SELECT id, full_name, email, password_hash, role, is_active
         FROM school_users WHERE lower(email) = lower($1) LIMIT 1`,
      [input.email],
    );
    const user = result.rows[0];
    if (!user || !user.is_active || !(await bcrypt.compare(input.password, user.password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const token = jwt.sign(
      { fullName: user.full_name, email: user.email, role: user.role },
      env.JWT_SECRET,
      { subject: user.id, expiresIn: '8h', issuer: 'green-leaf-school-api', audience: 'green-leaf-school-apps' },
    );
    await pool.query('UPDATE school_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    await audit(user.id, 'auth.login', 'school_user', user.id, {}, req.ip);
    return res.json({
      token,
      expiresIn: 28800,
      user: { id: user.id, fullName: user.full_name, email: user.email, role: user.role },
    });
  } catch (error) { next(error); }
});

authRouter.get('/me', authenticate, (req: AuthRequest, res) => res.json({ user: req.user }));
