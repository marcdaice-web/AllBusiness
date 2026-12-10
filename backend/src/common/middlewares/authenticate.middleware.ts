import type { NextFunction, Request, Response } from 'express';
import { query, queryOne } from '../../config/database.js';
import { AppError } from '../errors/app-error.js';
import { verifyAccessToken } from '../utils/security.js';
import { audit } from '../utils/audit.js';
import { clientIp, type AuthUser } from './context.js';

/**
 * Authentification (§5.4) : 1) jeton valide 2) session non révoquée
 * 3) compte actif. Les permissions sont chargées depuis les rôles.
 */
interface UserRow {
  id: number;
  public_id: string;
  account_type: string;
  status: string;
  first_name: string | null;
  last_name: string | null;
  last_login: string | null;
}

export async function loadAuthUser(publicId: string, sid: string): Promise<AuthUser> {
  const user = await queryOne<UserRow>(
    'SELECT id, public_id, account_type, status, first_name, last_name, last_login FROM users WHERE public_id = ?',
    [publicId],
  );
  if (!user) throw AppError.unauthorized('Session invalide');

  // Mise à jour de la dernière connexion
  await query(`UPDATE users SET last_login = NOW() WHERE id = ?`, [user.id]);

  const session = await queryOne<{ id: number }>(
    `SELECT id FROM sessions
     WHERE public_id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > NOW()`,
    [sid, user.id],
  );
  if (!session) throw AppError.unauthorized('Session expirée ou révoquée');

  if (user.status === 'suspended') {
    throw AppError.forbidden('Compte suspendu');
  }
  if (user.status === 'deleted') {
    throw AppError.forbidden('Compte supprimé');
  }

  const roles = await query<{ code: string }[]>(
    'SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
    [user.id],
  );
  const permissions = await query<{ code: string }[]>(
    `SELECT DISTINCT p.code FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = ?`,
    [user.id],
  );

  return {
    id: user.id,
    publicId: user.public_id,
    accountType: user.account_type,
    status: user.status,
    firstName: user.first_name,
    lastName: user.last_name,
    lastLogin: user.last_login as string | null,
    roles: new Set(roles.map((r) => r.code)),
    permissions: new Set(permissions.map((p) => p.code)),
};

}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw AppError.unauthorized();
    const payload = verifyAccessToken(header.slice(7));
    req.auth = await loadAuthUser(payload.sub, payload.sid);
    next();
  } catch (err) {
    await audit({
      action: 'auth.access',
      result: 'denied',
      reason: err instanceof AppError ? err.message : 'Jeton invalide',
      ipAddress: clientIp(req),
      requestId: req.requestId,
    }).catch(() => undefined);
    next(err instanceof AppError ? err : AppError.unauthorized());
  }
}

/**
 * Alternative : session lue depuis le cookie httpOnly « ab_refresh »
 * pour le renouvellement (le jeton d'accès reste en mémoire côté client).
 */
export function extractRefreshCookie(req: Request): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'ab_refresh') return decodeURIComponent(v.join('='));
  }
  return null;
}
