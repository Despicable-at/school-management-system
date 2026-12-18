import type { Request } from 'express';

export type UserRole = 'super_admin' | 'admin' | 'headteacher' | 'teacher' | 'exams_officer';
export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}
export interface AuthRequest extends Request {
  user?: AuthUser;
}
