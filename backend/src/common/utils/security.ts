import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env, isTest } from '../../config/env.js';

/** Hash de mot de passe — jamais de mot de passe en clair (§24.7). */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, isTest ? 4 : 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface AccessTokenPayload {
  sub: string; // public_id utilisateur
  sid: string; // session pub_id — révocation possible
}

/** Jeton d'accès court. Les secrets sont lus depuis l'environnement, jamais codés. */
export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    issuer: 'all-business',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET, { issuer: 'all-business' });
  if (typeof decoded === 'string') throw new Error('Jeton invalide');
  return decoded as AccessTokenPayload;
}

/** Jeton de renouvellement opaque : seul son hash est stocké en base. */
export function newRefreshToken(): { token: string; hash: string; expiresAt: Date } {
  const token = crypto.randomBytes(48).toString('base64url');
  const hash = hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  return { token, hash, expiresAt };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
