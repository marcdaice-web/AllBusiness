import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { hashPassword } from '../../common/utils/security.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

interface UserRow {
  id: number;
  public_id: string;
  account_type: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  created_at: Date;
  role_codes: string | null;
}

export async function listUsers(
  actor: Actor,
  filters: { role?: string; status?: string; search?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.role) {
    where.push('EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = ?)');
    params.push(filters.role);
  }
  if (filters.status) {
    where.push('u.status = ?');
    params.push(filters.status);
  }
  if (filters.search) {
    where.push('(u.email LIKE ? OR u.phone LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.business_name LIKE ?)');
    const like = `%${filters.search}%`;
    params.push(like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM users u ${whereSql}`,
    params,
  );
  const items = await query<UserRow[]>(
    `SELECT u.id, u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.status, u.created_at,
            GROUP_CONCAT(r.code ORDER BY r.code SEPARATOR ',') AS role_codes
     FROM users u
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     LEFT JOIN roles r ON r.id = ur.role_id
     ${whereSql}
     GROUP BY u.id
     ORDER BY u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return {
    items: items.map((u) => ({
      publicId: u.public_id,
      accountType: u.account_type,
      firstName: u.first_name,
      lastName: u.last_name,
      businessName: u.business_name,
      email: u.email,
      phone: u.phone,
      status: u.status,
      roles: u.role_codes ? u.role_codes.split(',') : [],
      createdAt: u.created_at,
    })),
    total: Number(totalRow?.n ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

/** Création d'un compte interne (§4.13) — jamais auto-attribuable à l'acteur. */
export async function createInternalUser(
  actor: Actor,
  input: { email: string; phone?: string; firstName: string; lastName: string; password: string; roles: string[] },
) {
  await assertRolesAreInternal(input.roles);

  const existing = await queryOne('SELECT 1 AS x FROM users WHERE email = ?', [input.email]);
  if (existing) throw AppError.conflict('Un compte existe déjà avec cet e-mail');

  const publicId = await ensureUnique('users', 'U');
  const passwordHash = await hashPassword(input.password);

  const id = await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO users (public_id, account_type, first_name, last_name, email, phone, password_hash, status, phone_verified_at, email_verified_at)
       VALUES (?, 'internal', ?, ?, ?, ?, ?, 'active', NOW(), NOW())`,
      [publicId, input.firstName, input.lastName, input.email, input.phone ?? null, passwordHash],
    );
    const userId = (res as { insertId: number }).insertId;
    for (const roleCode of input.roles) {
      await conn.query(
        'INSERT IGNORE INTO user_roles (user_id, role_id, granted_by) SELECT ?, id, ? FROM roles WHERE code = ?',
        [userId, actor.id, roleCode],
      );
    }
    return userId;
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.create_internal',
    entityType: 'user',
    entityId: publicId,
    context: { roles: input.roles },
  });

  return { publicId, userId: id };
}

async function assertRolesAreInternal(roleCodes: string[]): Promise<void> {
  const rows = await query<{ code: string; is_internal: number }[]>(
    'SELECT code, is_internal FROM roles WHERE code IN (?)',
    [roleCodes],
  );
  const found = new Set(rows.map((r) => r.code));
  const missing = roleCodes.filter((c) => !found.has(c));
  if (missing.length) throw AppError.badRequest(`Rôles inconnus: ${missing.join(', ')}`);
  const external = rows.filter((r) => !r.is_internal && r.code !== 'client' && r.code !== 'client_company');
  if (external.length) {
    throw AppError.badRequest(
      `Attribution réservée aux rôles internes: ${external.map((r) => r.code).join(', ')}`,
    );
  }
}

export async function assignRoles(actor: Actor, userPublicId: string, roles: string[]) {
  await assertRolesAreInternal(roles);
  const user = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [userPublicId]);
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  if (user.id === actor.id && !roles.includes('admin')) {
    throw AppError.badRequest('Vous ne pouvez pas retirer votre propre rôle admin');
  }

  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM user_roles WHERE user_id = ?', [user.id]);
    for (const roleCode of roles) {
      await conn.query(
        'INSERT IGNORE INTO user_roles (user_id, role_id, granted_by) SELECT ?, id, ? FROM roles WHERE code = ?',
        [user.id, actor.id, roleCode],
      );
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.roles_assigned',
    entityType: 'user',
    entityId: userPublicId,
    context: { roles },
  });
  return { roles };
}

/** Suspension / réactivation (§5.2) : la suspension ferme les sessions. */
export async function updateStatus(
  actor: Actor,
  userPublicId: string,
  status: 'active' | 'suspended',
  reason?: string,
) {
  const user = await queryOne<{ id: number; status: string }>(
    'SELECT id, status FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  if (user.id === actor.id) throw AppError.badRequest('Impossible de suspendre son propre compte');

  await execute(null, 'UPDATE users SET status = ? WHERE id = ?', [status, user.id]);
  if (status === 'suspended') {
    await execute(null, 'UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: status === 'suspended' ? 'users.suspended' : 'users.reactivated',
    entityType: 'user',
    entityId: userPublicId,
    reason: reason ?? null,
  });
  return { publicId: userPublicId, status };
}

export async function listRoles() {
  return query(
    `SELECT r.code, r.label, r.description, r.is_internal, COUNT(ur.user_id) AS users_count
     FROM roles r LEFT JOIN user_roles ur ON ur.role_id = r.id
     GROUP BY r.id ORDER BY r.is_internal DESC, r.code`,
  );
}

export async function listPermissions() {
  return query('SELECT code, description FROM permissions ORDER BY code');
}
