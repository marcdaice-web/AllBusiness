import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';

export interface AuthUser {
  id: number;
  publicId: string;
  accountType: string;
  status: string;
  firstName: string | null;
  lastName: string | null;
  /** Date de la dernière connexion (colonne `users.last_login`, migration 074). */
  lastLogin: string | null;
  roles: Set<string>;
  permissions: Set<string>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthUser;
      requestId?: string;
      ctx?: { ip?: string };
    }
  }
}

export function clientIp(req: Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  const ip =
    (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    null;
  return ip ?? null;
}

/** Identifiant de requête propagé dans les journaux et l'audit (§21.5). */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers['x-request-id'];
  req.requestId =
    (typeof header === 'string' && header.length <= 40 ? header : null) ||
    crypto.randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
}
