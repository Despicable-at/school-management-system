import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config.js';
import { pool } from '../db.js';
import type { AuthRequest, UserRole } from '../types.js';

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'green-leaf-school-api',
      audience: 'green-leaf-school-apps',
    }) as jwt.JwtPayload & { sub: string };
    if (!decoded.sub) return res.status(401).json({ error: 'Your session is invalid. Please sign in again.' });

    const account = await pool.query(
      `SELECT id,full_name,email,role,is_active FROM school_users WHERE id=$1 LIMIT 1`,
      [decoded.sub],
    );
    const current = account.rows[0];
    if (!current || !current.is_active) {
      return res.status(401).json({ error: 'This account is inactive. Contact the school administrator.' });
    }

    // Use the current database role, not a possibly outdated role embedded in a JWT.
    req.user = { id: current.id, fullName: current.full_name, email: current.email, role: current.role };
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }
    next(error);
  }
}

export function allowRoles(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}
