import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config.js';
import type { AuthRequest, UserRole } from '../types.js';

export function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload & {
      sub: string; fullName: string; email: string; role: UserRole;
    };
    req.user = { id: decoded.sub, fullName: decoded.fullName, email: decoded.email, role: decoded.role };
    next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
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
