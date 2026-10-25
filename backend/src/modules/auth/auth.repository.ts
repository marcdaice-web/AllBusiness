import type { PoolConnection } from '../../config/database.js';
import { execute, query, queryOne } from '../../config/database.js';

export interface UserAuthRow {
  id: number;
  public_id: string;
  account_type: string;
  status: string;
  email: string | null;
  phone: string | null;
  password_hash: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  phone_verified_at: Date | null;
  email_verified_at: Date | null;
}

export async function findUserByIdentifier(identifier: string): Promise<UserAuthRow | null> {
  return queryOne<UserAuthRow>(
    `SELECT id, public_id, account_type, status, email, phone, password_hash,
            first_name, last_name, business_name, phone_verified_at, email_verified_at
     FROM users WHERE email = ? OR phone = ? LIMIT 1`,
    [identifier, identifier],
  );
}

export async function findUserById(id: number): Promise<UserAuthRow | null> {
  return queryOne<UserAuthRow>(
    `SELECT id, public_id, account_type, status, email, phone, password_hash,
            first_name, last_name, business_name, phone_verified_at, email_verified_at
     FROM users WHERE id = ?`,
    [id],
  );
}

export async function findUserByPublicId(publicId: string): Promise<UserAuthRow | null> {
  return queryOne<UserAuthRow>(
    `SELECT id, public_id, account_type, status, email, phone, password_hash,
            first_name, last_name, business_name, phone_verified_at, email_verified_at
     FROM users WHERE public_id = ?`,
    [publicId],
  );
}

export async function createUser(
  conn: PoolConnection,
  data: {
    publicId: string;
    accountType: string;
    firstName?: string;
    lastName?: string;
    businessName?: string;
    email?: string;
    phone?: string;
    passwordHash: string;
  },
): Promise<number> {
  const [res] = await conn.query(
    `INSERT INTO users (public_id, account_type, first_name, last_name, business_name, email, phone, password_hash, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_verification')`,
    [
      data.publicId,
      data.accountType,
      data.firstName ?? null,
      data.lastName ?? null,
      data.businessName ?? null,
      data.email ?? null,
      data.phone ?? null,
      data.passwordHash,
    ],
  );
  return (res as { insertId: number }).insertId;
}

/** Rôle attribué à l'inscription (§5.1) ; aucun rôle interne ne peut s auto-attribuer. */
const DEFAULT_ROLE: Record<string, string> = {
  individual: 'client',
  company: 'client_company',
  provider: 'provider',
  third_party: 'client_tier',
};

export async function assignDefaultRole(conn: PoolConnection, userId: number, accountType: string): Promise<void> {
  const code = DEFAULT_ROLE[accountType] ?? 'client';
  await conn.query(
    'INSERT IGNORE INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = ?',
    [userId, code],
  );
}

export async function createSession(
  conn: PoolConnection,
  data: { publicId: string; userId: number; refreshHash: string; expiresAt: Date; userAgent?: string; ip?: string | null },
): Promise<string> {
  const sessionPublicId = `S-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
  await conn.query(
    `INSERT INTO sessions (public_id, user_id, refresh_token_hash, user_agent, ip_address, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionPublicId, data.userId, data.refreshHash, data.userAgent?.slice(0, 255) ?? null, data.ip ?? null, data.expiresAt],
  );
  return sessionPublicId;
}

export async function findSessionByRefresh(hash: string): Promise<{ id: number; public_id: string; user_id: number } | null> {
  return queryOne(
    `SELECT id, public_id, user_id FROM sessions
     WHERE refresh_token_hash = ? AND revoked_at IS NULL AND expires_at > NOW()`,
    [hash],
  );
}

export async function revokeSession(hash: string): Promise<void> {
  await execute(null, 'UPDATE sessions SET revoked_at = NOW() WHERE refresh_token_hash = ? AND revoked_at IS NULL', [hash]);
}

export async function revokeSessionByPublicId(sid: string): Promise<void> {
  await execute(null, 'UPDATE sessions SET revoked_at = NOW() WHERE public_id = ?', [sid]);
}

export async function recordLoginAttempt(identifier: string, ip: string | null, success: boolean): Promise<void> {
  await execute(null, 'INSERT INTO login_attempts (identifier, ip_address, success) VALUES (?, ?, ?)', [
    identifier,
    ip,
    success ? 1 : 0,
  ]);
}

/** Tentatives échouées récentes pour ce compte (§21.1 — limitation des tentatives). */
export async function recentFailures(identifier: string, windowMinutes = 15): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'SELECT COUNT(*) AS n FROM login_attempts WHERE identifier = ? AND success = 0 AND created_at > NOW() - INTERVAL ? MINUTE',
    [identifier, windowMinutes],
  );
  return Number(row?.n ?? 0);
}

export async function setPasswordHash(userId: number, hash: string, conn: PoolConnection | null = null): Promise<void> {
  await execute(conn, 'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [hash, userId]);
}

export async function activateUser(userId: number, field: 'phone' | 'email'): Promise<void> {
  const col = field === 'phone' ? 'phone_verified_at' : 'email_verified_at';
  await execute(null, `UPDATE users SET ${col} = NOW() WHERE id = ?`, [userId]);
  // Compte actif (§5.1) : une coordonnée FOURNIE vérifiée suffit — le téléphone
  // (OTP) n'est requis que pour les opérations qui l'exigent (§5.1).
  await execute(
    null,
    `UPDATE users SET status = 'active'
     WHERE id = ?
       AND ((email IS NOT NULL AND email_verified_at IS NOT NULL)
         OR (email IS NULL AND phone IS NOT NULL AND phone_verified_at IS NOT NULL))`,
    [userId],
  );
}

export async function rolesAndPermissions(userId: number): Promise<{ roles: string[]; permissions: string[] }> {
  const roles = await query<{ code: string }[]>(
    'SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
    [userId],
  );
  const permissions = await query<{ code: string }[]>(
    `SELECT DISTINCT p.code FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id WHERE ur.user_id = ?`,
    [userId],
  );
  return { roles: roles.map((r) => r.code), permissions: permissions.map((p) => p.code) };
}
