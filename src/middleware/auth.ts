import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export const USER_ROLES = ['RESEARCHER', 'MENTOR', 'REVIEWER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function normalizeRole(raw: string | undefined | null): UserRole {
  if (raw === 'ADMIN' || raw === 'MENTOR' || raw === 'REVIEWER' || raw === 'RESEARCHER') {
    return raw;
  }
  return 'RESEARCHER';
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUserId?: number;
  dbUserRole?: UserRole;
  dbUserEmail?: string;
  dbUserStatus?: string;
  dbUserName?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.warn('Invalid Firebase ID token:', error instanceof Error ? error.message : 'unknown');
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const role = req.dbUserRole;
    if (!role || !allowedRoles.includes(role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
};
