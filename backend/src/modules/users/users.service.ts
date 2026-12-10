import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { hashPassword, verifyPassword } from '../../common/utils/security.js';
import { randomBytes } from 'node:crypto';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { consumeOtp, issueOtp } from '../auth/otp.service.js';
import { publicId as makePublicId } from '../../common/utils/reference-generator.js';
import { toCamel } from '../../common/utils/normalize.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import { sendMail } from '../../common/utils/mailer.js';
import { getSetting } from '../../common/utils/settings.js';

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
  address: string | null;
  city: string | null;
  zone: string | null;
  avatar_url: string | null;
  profile_details: unknown;
  fonction: string | null;
  status: string;
  created_at: Date;
  last_login?: Date | null;
  role_codes: string | null;
}

function birthDateFromDetails(details: unknown): string | null {
  if (!details) return null;
  try {
    const parsed = typeof details === 'string' ? JSON.parse(details) : details;
    const value = (parsed as { birthDate?: unknown }).birthDate;
    return typeof value === 'string' && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function ageFromBirthDate(value: string | null): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  const month = now.getMonth() - date.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < date.getDate())) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export async function listUsers(
  actor: Actor,
  filters: { role?: string; status?: string; accountType?: string; search?: string; scope?: 'internal' | 'all'; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.role) {
    where.push('EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = ?)');
    params.push(filters.role);
  }
  if (filters.accountType) {
    where.push('u.account_type = ?');
    params.push(filters.accountType);
  }
  if (filters.status === 'inactive') {
    // « Inactif » = compte qui n'est plus en capacité de se connecter (suspendu ou
    // en attente de vérification). Les comptes supprimés restent exclus des listes.
    where.push("u.status IN ('suspended', 'pending_verification')");
  } else if (filters.status) {
    where.push('u.status = ?');
    params.push(filters.status);
  }
  if (filters.scope === 'internal') {
    where.push("u.account_type = 'internal'");
  } else if (filters.scope === 'all') {
    // « Utilisateurs inscrits » : comptes réellement inscrits, à l'exclusion
    // des agents internes (et de l'administrateur principal).
    where.push("u.account_type <> 'internal'");
    where.push(
      "NOT EXISTS (SELECT 1 FROM user_roles ur_admin JOIN roles r_admin ON r_admin.id = ur_admin.role_id WHERE ur_admin.user_id = u.id AND r_admin.code = 'admin')",
    );
  }
  if (filters.search) {
    where.push(
      '(u.email LIKE ? OR u.phone LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.business_name LIKE ? OR u.address LIKE ?)',
    );
    const like = `%${filters.search}%`;
    params.push(like, like, like, like, like, like);
  }
  // Un compte supprimé (statut « deleted ») n'apparaît plus dans les listes,
  // sauf demande explicite d'un filtre sur ce statut.
  if (!filters.status) {
    where.push("u.status <> 'deleted'");
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM users u ${whereSql}`,
    params,
  );
  const items = await query<UserRow[]>(
    `SELECT u.id, u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.address, u.city, u.zone, u.avatar_url, u.profile_details, u.fonction,
            u.status, u.created_at, u.last_login,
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
    items: items.map((u) => {
      const birthDate = birthDateFromDetails(u.profile_details);
      return {
        publicId: u.public_id,
        accountType: u.account_type,
        firstName: u.first_name,
        lastName: u.last_name,
        businessName: u.business_name,
        fonction: u.fonction,
        email: u.email,
        phone: u.phone,
        identifier: u.email || u.phone,
        address: [u.address, u.city, u.zone].filter(Boolean).join(', ') || null,
        addressLine: u.address,
        city: u.city,
        zone: u.zone,
        avatarUrl: u.avatar_url ? `/api/v1/users/${u.public_id}/avatar` : null,
        birthDate,
        age: ageFromBirthDate(birthDate),
        status: u.status,
        roles: u.role_codes ? u.role_codes.split(',') : [],
        createdAt: u.created_at,
        lastLogin: (u as UserRow & { last_login?: Date | null }).last_login ?? null,
      };
    }),
    total: Number(totalRow?.n ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

/** Création d'un compte interne (§4.13) — jamais auto-attribuable à l'acteur. */
export async function createInternalUser(
  actor: Actor,
  input: { email: string; phone?: string; firstName: string; lastName: string; password?: string; roles: string[]; fonction?: string },
) {
  await assertRolesAreInternal(input.roles);

  const existing = await queryOne('SELECT 1 AS x FROM users WHERE email = ?', [input.email]);
  if (existing) throw AppError.conflict('Un compte existe déjà avec cet e-mail');

  const publicId = await ensureUnique('users', 'U');
  // Mot de passe PROVISOIRE : jamais un mot de passe permanent en clair. Il est
  // généré par le serveur et doit être remplacé à la première connexion.
  const provisionalPassword = (input.password && input.password.trim()) || generateDefaultPassword();
  const passwordHash = await hashPassword(provisionalPassword);

  const id = await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO users (public_id, account_type, fonction, first_name, last_name, email, phone, password_hash, status, must_change_password, phone_verified_at, email_verified_at)
       VALUES (?, 'internal', ?, ?, ?, ?, ?, ?, 'active', 1, NOW(), NOW())`,
      [publicId, input.fonction ?? null, input.firstName, input.lastName, input.email, input.phone ?? null, passwordHash],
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

  // E-mail professionnel d'activation : identité, rôle, lien de connexion et
  // mot de passe provisoire à changer immédiatement.
  const roleRows = await query<{ label: string }[]>(
    'SELECT label FROM roles WHERE code IN (?) ORDER BY label',
    [input.roles],
  );
  const roleLabels = roleRows.map((r) => r.label).join(', ');
  const loginUrl = (await getSetting('platform.login_url'))
    || `${process.env.CORS_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:5170'}/login`;
  const mail = await sendMail({
    to: input.email,
    subject: 'Votre accès ALL BUSINESS — activation du compte',
    text: [
      `Bonjour ${input.firstName} ${input.lastName},`,
      '',
      'Un compte professionnel vient d’être créé pour vous sur ALL BUSINESS.',
      `Rôle : ${roleLabels || input.roles.join(', ')}`,
      `Lien de connexion : ${loginUrl}`,
      `Identifiant : ${input.email}`,
      `Mot de passe provisoire : ${provisionalPassword}`,
      '',
      'Ce mot de passe est provisoire et doit être remplacé à votre première connexion.',
      'ALL BUSINESS ne transmet jamais de mot de passe permanent par e-mail.',
      '',
      'L’équipe ALL BUSINESS',
    ].join('\n'),
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.create_internal',
    entityType: 'user',
    entityId: publicId,
    context: { roles: input.roles, fonction: input.fonction ?? null, emailStatus: mail.status },
  });

  return {
    publicId,
    userId: id,
    temporaryPassword: provisionalPassword,
    emailStatus: mail.status,
    emailChannel: mail.channel,
  };
}

/**
 * Transfert du rôle d'administrateur principal.
 * Confirmation par le mot de passe de l'administrateur en exercice, transfert
 * atomique, révocation immédiate des sessions de l'ancien titulaire et trace
 * dans l'historique. La plateforme conserve toujours un administrateur actif.
 */
export async function transferAdmin(
  actor: Actor,
  userPublicId: string,
  password: string,
  reason?: string,
) {
  const current = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [actor.id]);
  if (!current) throw AppError.notFound('Administrateur introuvable');
  const passwordOk = await verifyPassword(password, current.password_hash);
  if (!passwordOk) throw AppError.forbidden('Mot de passe administrateur incorrect');

  const target = await queryOne<{ id: number; account_type: string; status: string; email: string | null }>(
    'SELECT id, account_type, status, email FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!target) throw AppError.notFound('Utilisateur introuvable');
  if (target.id === actor.id) throw AppError.badRequest('Vous êtes déjà administrateur principal');
  if (target.account_type !== 'internal') {
    throw AppError.validation('Seul un compte interne peut devenir administrateur principal');
  }
  if (target.status !== 'active') {
    throw AppError.invalidTransition('Le compte nommé doit être actif');
  }

  await withTransaction(async (conn) => {
    await conn.query(
      "INSERT IGNORE INTO user_roles (user_id, role_id, granted_by) SELECT ?, id, ? FROM roles WHERE code = 'admin'",
      [target.id, actor.id],
    );
    // L'ancien titulaire perd le rôle administrateur et toutes ses sessions.
    await conn.query(
      "DELETE ur FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND r.code = 'admin'",
      [actor.id],
    );
    await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [actor.id]);

    // Aucun transfert ne doit laisser la plateforme sans administrateur actif.
    const [rows] = await conn.query(
      `SELECT COUNT(DISTINCT ur.user_id) AS n FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
       WHERE r.code = 'admin' AND u.status = 'active'`,
    );
    const activeAdmins = Number((rows as { n: number }[])[0]?.n ?? 0);
    if (activeAdmins < 1) {
      throw AppError.conflict('Transfert refusé : la plateforme conserverait aucun administrateur actif');
    }
  });

  const admins = await queryOne<{ n: number }>(
    `SELECT COUNT(DISTINCT ur.user_id) AS n FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
     WHERE r.code = 'admin' AND u.status = 'active'`,
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.admin_transferred',
    entityType: 'user',
    entityId: userPublicId,
    reason: reason ?? null,
    context: { from: actor.publicId, to: userPublicId, activeAdmins: Number(admins?.n ?? 0) },
  });
  await notifyUser(target.id, 'admin.transferred', 'Rôle administrateur principal',
    'Vous êtes désormais administrateur principal ALL BUSINESS. Les accès de votre prédécesseur ont été retirés.');
  return { publicId: userPublicId, transferred: true, activeAdmins: Number(admins?.n ?? 0) };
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

/**
 * Nomination d'un second administrateur principal.
 * Le compte nommé doit être un compte INTERNE actif ; les deux administrateurs
 * restent actifs. Si l'un est ensuite désactivé, l'administrateur qui a procédé
 * à la nomination reprend automatiquement ses dossiers ouverts (voir updateStatus).
 */
export async function nominateAdmin(
  actor: Actor,
  userPublicId: string,
  reason?: string,
) {
  const user = await queryOne<{ id: number; account_type: string; status: string; first_name: string | null; last_name: string | null }>(
    'SELECT id, account_type, status, first_name, last_name FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  if (user.id === actor.id) throw AppError.badRequest('Vous êtes déjà administrateur principal');
  if (user.account_type !== 'internal') {
    throw AppError.validation('Seul un compte interne peut recevoir le rôle administrateur principal');
  }
  if (user.status !== 'active') {
    throw AppError.invalidTransition('Le compte doit être actif avant sa nomination comme administrateur');
  }
  const already = await queryOne<{ found: number }>(
    `SELECT 1 AS found FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND r.code = 'admin'`,
    [user.id],
  );
  if (already) throw AppError.conflict('Ce compte possède déjà le rôle administrateur principal');

  await withTransaction(async (conn) => {
    await conn.query(
      "INSERT IGNORE INTO user_roles (user_id, role_id, granted_by) SELECT ?, id, ? FROM roles WHERE code = 'admin'",
      [user.id, actor.id],
    );
    // La nomination transfère le rôle administrateur principal : l'acteur perd
    // automatiquement tous ses accès d'administration (R8).
    await conn.query(
      "DELETE ur FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND r.code = 'admin'",
      [actor.id],
    );
  });
  const admins = await queryOne<{ n: number }>(
    `SELECT COUNT(DISTINCT ur.user_id) AS n FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
     WHERE r.code = 'admin' AND u.status = 'active'`,
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.admin_nominated',
    entityType: 'user',
    entityId: userPublicId,
    reason: reason ?? null,
    context: { activeAdmins: Number(admins?.n ?? 0) },
  });
  await notifyUser(user.id, 'admin.nominated', 'Nomination administrateur', 'Vous disposez désormais du rôle administrateur principal ALL BUSINESS.');
  return { publicId: userPublicId, roles: ['admin'], activeAdmins: Number(admins?.n ?? 0) };
}

/** Notification in-app minimale, sans dépendre du module de messagerie. */
async function notifyUser(userId: number, event: string, title: string, body: string): Promise<void> {
  await execute(
    null,
    `INSERT INTO notifications (user_id, event, title, body, channel, status)
     VALUES (?, ?, ?, ?, 'in_app', 'pending')`,
    [userId, event, title, body],
  );
}

/** Détail complet d'un compte (nom, prénom, âge, photo, coordonnées, rôles). */
export async function getUserDetails(actor: Actor, userPublicId: string) {
  void actor;
  const user = await queryOne<UserRow>(
    `SELECT u.id, u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.address, u.city, u.zone, u.avatar_url, u.profile_details, u.fonction,
            u.status, u.created_at,
            GROUP_CONCAT(r.code ORDER BY r.code SEPARATOR ',') AS role_codes
     FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id
     LEFT JOIN roles r ON r.id = ur.role_id
     WHERE u.public_id = ? GROUP BY u.id`,
    [userPublicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  const birthDate = birthDateFromDetails(user.profile_details);
  const documents = await query(
    `SELECT public_id, document_type, original_name, status, reason, created_at
     FROM user_documents WHERE user_id = ? ORDER BY document_type`,
    [user.id],
  );
  return {
    documents: toCamel(documents),
    publicId: user.public_id,
    accountType: user.account_type,
    firstName: user.first_name,
    lastName: user.last_name,
    businessName: user.business_name,
    fonction: user.fonction,
    email: user.email,
    phone: user.phone,
    identifier: user.email || user.phone,
    address: [user.address, user.city, user.zone].filter(Boolean).join(', ') || null,
    addressLine: user.address,
    city: user.city,
    zone: user.zone,
    birthDate,
    age: ageFromBirthDate(birthDate),
    avatarUrl: user.avatar_url ? `/api/v1/users/${user.public_id}/avatar` : null,
    status: user.status,
    roles: user.role_codes ? user.role_codes.split(',') : [],
    createdAt: user.created_at,
  };
}

/** Justificatif d'un compte consulté par l'administrateur (vérification des pièces). */
export async function getUserDocumentFile(userPublicId: string, documentPublicId: string) {
  const row = await queryOne<{ storage_path: string; original_name: string; mime_type: string }>(
    `SELECT f.storage_path, f.original_name, f.mime_type
     FROM user_documents d
     JOIN users u ON u.id = d.user_id
     JOIN stored_files f ON f.id = d.file_id
     WHERE d.public_id = ? AND u.public_id = ?`,
    [documentPublicId, userPublicId],
  );
  if (!row) throw AppError.notFound('Justificatif introuvable');
  return { path: row.storage_path, name: row.original_name, mime: row.mime_type };
}

/** Photo d'un compte consultée par l'administrateur (fichier privé, jamais public). */
export async function getUserAvatar(userPublicId: string) {
  const user = await queryOne<{ avatar_url: string | null }>(
    'SELECT avatar_url FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  if (!user.avatar_url) return null;
  const file = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    'SELECT storage_path, mime_type, original_name FROM stored_files WHERE public_id = ?',
    [user.avatar_url],
  );
  if (!file) return null;
  return { publicId: user.avatar_url, path: file.storage_path, mime: file.mime_type, name: file.original_name };
}

/**
 * Suppression définitive d'un compte interne, après vérification du mot de passe
 * de l'administrateur. Les références historiques sont réaffectées à l'acteur
 * afin qu'aucune donnée comptable ou opérationnelle ne disparaisse.
 */
export async function deleteUser(actor: Actor, userPublicId: string, password: string) {
  const admin = await queryOne<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = ?',
    [actor.id],
  );
  if (!admin) throw AppError.notFound('Administrateur introuvable');
  const ok = await verifyPassword(password, admin.password_hash);
  if (!ok) throw AppError.forbidden('Mot de passe administrateur incorrect');

  const target = await queryOne<{ id: number; account_type: string; status: string }>(
    'SELECT id, account_type, status FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!target) throw AppError.notFound('Utilisateur introuvable');
  if (target.id === actor.id) throw AppError.badRequest('Impossible de supprimer votre propre compte');
  if (target.account_type !== 'internal') {
    throw AppError.validation('La suppression définitive est réservée aux comptes internes');
  }
  const adminRole = await queryOne<{ found: number }>(
    `SELECT 1 AS found FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND r.code = 'admin'`,
    [target.id],
  );
  if (adminRole) {
    const count = await queryOne<{ n: number }>(
      `SELECT COUNT(DISTINCT ur.user_id) AS n FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
       WHERE r.code = 'admin' AND u.status = 'active'`,
    );
    if (Number(count?.n ?? 0) <= 1) {
      throw AppError.conflict('Le dernier administrateur actif ne peut pas être supprimé. Nommez un second administrateur au préalable.');
    }
  }

  await withTransaction(async (conn) => {
    // Suppression logique définitive : le compte perd immédiatement ses accès,
    // toutes ses sessions sont révoquées et ses rôles sont retirés. La ligne
    // utilisateur est conservée (statut « deleted ») pour préserver l'intégrité
    // référentielle de l'historique et éviter toute erreur serveur (500).
    await conn.query("UPDATE users SET status = 'deleted' WHERE id = ?", [target.id]);
    await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [target.id]);
    await conn.query('DELETE FROM user_roles WHERE user_id = ?', [target.id]);
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.deleted',
    entityType: 'user',
    entityId: userPublicId,
  });
  return { publicId: userPublicId, deleted: true };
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

  let tookOverRequests = 0;
  let tookOverTickets = 0;
  await withTransaction(async (conn) => {
    await conn.query('UPDATE users SET status = ? WHERE id = ?', [status, user.id]);
    if (status === 'suspended') {
      await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
      // Prise de relais automatique : les dossiers ouverts de l'agent désactivé
      // reviennent à l'administrateur qui a procédé à l'opération.
      const [requests] = await conn.query(
        `UPDATE service_requests SET assigned_agent_id = ?
         WHERE assigned_agent_id = ? AND status NOT IN ('closed', 'cancelled')`,
        [actor.id, user.id],
      );
      const [tickets] = await conn.query(
        `UPDATE support_tickets SET assigned_to = ?
         WHERE assigned_to = ? AND status IN ('open', 'in_progress')`,
        [actor.id, user.id],
      );
      tookOverRequests = Number((requests as { affectedRows?: number }).affectedRows ?? 0);
      tookOverTickets = Number((tickets as { affectedRows?: number }).affectedRows ?? 0);
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: status === 'suspended' ? 'users.suspended' : 'users.reactivated',
    entityType: 'user',
    entityId: userPublicId,
    reason: reason ?? null,
    context: { tookOverRequests, tookOverTickets },
  });
  return { publicId: userPublicId, status, tookOverRequests, tookOverTickets };
}

/**
 * Fiche utilisateur — le titulaire modifie ses propres informations (§5.1) :
 * prénom, nom, raison sociale, téléphone et préférences (thème). Validation stricte
 * côté serveur, unicité du téléphone contrôlée, chaque modification journalisée.
 */
/**
 * Suppression de son propre compte par l'utilisateur (client particulier,
 * entreprise ou vendeur) : confirmation par son mot de passe. Le compte passe
 * au statut « deleted », ses sessions sont révoquées et ses rôles retirés.
 */
export async function deleteOwnAccount(actor: Actor, password: string) {
  const user = await queryOne<{ id: number; account_type: string; password_hash: string }>(
    'SELECT id, account_type, password_hash FROM users WHERE id = ?',
    [actor.id],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  if (user.account_type === 'internal') {
    throw AppError.forbidden('Les comptes internes ne peuvent pas être supprimés depuis ce formulaire');
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw AppError.forbidden('Mot de passe incorrect');

  await withTransaction(async (conn) => {
    await conn.query("UPDATE users SET status = 'deleted' WHERE id = ?", [user.id]);
    await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
    await conn.query('DELETE FROM user_roles WHERE user_id = ?', [user.id]);
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.self_deleted',
    entityType: 'user',
    entityId: actor.publicId,
  });
  return { deleted: true };
}

export async function updateOwnProfile(
  actor: Actor,
  input: {
    firstName?: string;
    lastName?: string;
    businessName?: string;
    phone?: string;
    email?: string;
    theme?: 'light' | 'dark' | 'system';
    address?: string;
    city?: string;
    zone?: string;
    geolocation?: string;
    accessibility?: {
      largeText?: boolean;
      highContrast?: boolean;
      reduceMotion?: boolean;
      underlineLinks?: boolean;
    };
  },
) {
  const changes: string[] = [];
  const assignments: string[] = [];
  const params: unknown[] = [];

  if (input.theme !== undefined) {
    assignments.push('theme = ?');
    params.push(input.theme);
    changes.push('theme');
  }
  if (input.firstName !== undefined) {
    assignments.push('first_name = ?');
    params.push(input.firstName);
    changes.push('first_name');
  }
  if (input.lastName !== undefined) {
    assignments.push('last_name = ?');
    params.push(input.lastName);
    changes.push('last_name');
  }
  if (input.businessName !== undefined) {
    assignments.push('business_name = ?');
    params.push(input.businessName);
    changes.push('business_name');
  }
  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    const current = await queryOne<{ email: string | null }>(
      'SELECT email FROM users WHERE id = ?',
      [actor.id],
    );
    // Une adresse inchangée ne doit pas faire perdre le statut « vérifiée ».
    if ((current?.email ?? '').toLowerCase() !== email) {
      const duplicate = await queryOne<{ id: number }>(
        'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
        [email, actor.id],
      );
      if (duplicate) throw AppError.conflict('Cette adresse e-mail est déjà utilisée par un autre compte');
      assignments.push('email = ?', 'email_verified_at = NULL');
      params.push(email);
      changes.push('email');
    }
  }
  if (input.address !== undefined) {
    assignments.push('address = ?');
    params.push(input.address);
    changes.push('address');
  }
  if (input.city !== undefined) {
    assignments.push('city = ?');
    params.push(input.city);
    changes.push('city');
  }
  if (input.zone !== undefined) {
    assignments.push('zone = ?');
    params.push(input.zone);
    changes.push('zone');
  }
  if (input.geolocation !== undefined) {
    // Localisation de l'adresse (lien Google Maps) : conservée dans le détail
    // du profil pour ne pas modifier le schéma des utilisateurs.
    const current = await queryOne<{ profile_details: unknown }>(
      'SELECT profile_details FROM users WHERE id = ?',
      [actor.id],
    );
    let details: Record<string, unknown> = {};
    if (current?.profile_details) {
      try {
        details = typeof current.profile_details === 'string'
          ? (JSON.parse(current.profile_details) as Record<string, unknown>)
          : (current.profile_details as Record<string, unknown>);
      } catch {
        details = {};
      }
    }
    const geolocation = input.geolocation.trim();
    assignments.push('profile_details = ?');
    params.push(JSON.stringify({ ...details, ...(geolocation ? { geolocation } : {}), ...(geolocation ? {} : { geolocation: null }) }));
    changes.push('geolocation');
  }
  if (input.accessibility !== undefined) {
    // Préférences d'accessibilité enregistrées dans le détail du profil.
    const current = await queryOne<{ profile_details: unknown }>(
      'SELECT profile_details FROM users WHERE id = ?',
      [actor.id],
    );
    let details: Record<string, unknown> = {};
    if (current?.profile_details) {
      try {
        details = typeof current.profile_details === 'string'
          ? (JSON.parse(current.profile_details) as Record<string, unknown>)
          : (current.profile_details as Record<string, unknown>);
      } catch {
        details = {};
      }
    }
    assignments.push('profile_details = ?');
    params.push(JSON.stringify({ ...details, accessibility: input.accessibility }));
    changes.push('accessibility');
  }
  if (input.phone !== undefined) {
    // Normalisation : espaces/tirets retirés, format international conservé.
    const phone = input.phone.replace(/[\s().-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(phone)) {
      throw AppError.badRequest('Numéro de téléphone invalide (8 à 15 chiffres)');
    }
    const duplicate = await queryOne<{ id: number }>(
      'SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1',
      [phone, actor.id],
    );
    if (duplicate) throw AppError.conflict('Ce numéro de téléphone est déjà utilisé par un autre compte');
    assignments.push('phone = ?');
    params.push(phone);
    changes.push('phone');
  }

  if (!assignments.length) throw AppError.badRequest('Aucune modification fournie');

  await execute(null, `UPDATE users SET ${assignments.join(', ')} WHERE id = ?`, [...params, actor.id]);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.profile_updated',
    entityType: 'user',
    entityId: actor.publicId,
    context: { fields: changes },
  });

  return { updated: changes };
}

/**
 * Changement d'adresse e-mail (§5.2, étape 1) — demande :
 * le titulaire confirme son mot de passe actuel, le nouvel e-mail doit être libre.
 * Un code de vérification est envoyé sur le NOUVEL e-mail (canal e-mail, repli dev « log »).
 */
export async function requestEmailChange(
  actor: Actor,
  input: { currentPassword: string; newEmail: string },
) {
  const user = await queryOne<{ id: number; password_hash: string; email: string | null }>(
    'SELECT id, password_hash, email FROM users WHERE id = ?',
    [actor.id],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');

  const passwordOk = await verifyPassword(input.currentPassword, user.password_hash);
  if (!passwordOk) throw AppError.unauthorized('Mot de passe actuel incorrect');

  const newEmail = input.newEmail.trim().toLowerCase();
  const duplicate = await queryOne<{ id: number }>(
    'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
    [newEmail, actor.id],
  );
  if (duplicate) throw AppError.conflict('Un compte existe déjà avec cette adresse e-mail');

  // Le code de vérification part sur la NOUVELLE adresse : seul le propriétaire de
  // la boîte peut confirmer. Le consommateur du code est le compte courant.
  // L'adresse cible est conservée dans pending_email jusqu'à la confirmation.
  await execute(null, 'UPDATE users SET pending_email = ? WHERE id = ?', [newEmail, actor.id]);
  await issueOtp(actor.id, 'email_verify', 'email');

  // Adresse provisoire conservée uniquement pour l'audit : le compte ne change d'e-mail
  // qu'après confirmation du code, l'e-mail actuel reste utilisable pour se connecter.
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.email_change_requested',
    entityType: 'user',
    entityId: actor.publicId,
    // La nouvelle adresse n'est pas journalisée en clair (anti-énumération). ATTENTION :
    // le code OTP est dans le journal serveur uniquement en canal dev « log ».
    reason: 'Changement d adresse e-mail demandé — confirmation pendante',
  });

  return { requested: true, hint: 'Un code de vérification a été envoyé au nouvel e-mail.' };
}

/** Changement d'e-mail (§5.2) — confirmation : code reçu sur la nouvelle adresse. */
export async function confirmEmailChange(actor: Actor, code: string) {
  const check = await consumeOtp(actor.id, 'email_verify', code.trim());
  if (!check.ok) throw AppError.badRequest(check.reason ?? 'Code invalide');

  // L'adresse cible a été retenue au moment de la demande : elle provient du contexte
  // de la demande (le champ pending_email la conserve avant confirmation).
  const user = await queryOne<{ pending_email: string | null }>(
    'SELECT pending_email FROM users WHERE id = ?',
    [actor.id],
  );
  if (!user?.pending_email) {
    throw AppError.badRequest('Aucun changement d e-mail en attente — refaites la demande');
  }

  await execute(
    null,
    'UPDATE users SET email = ?, pending_email = NULL, email_verified_at = NOW() WHERE id = ?',
    [user.pending_email, actor.id],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.email_changed',
    entityType: 'user',
    entityId: actor.publicId,
  });

  return { changed: true, email: user.pending_email };
}

/**
 * Photo de profil (étape 1 — §5.1) : les informations du fichier privé conformées
 * au titulaire ; le fichier n'est JAMAIS servi publiquement (espace privé, §17.5).
 */
export async function getOwnAvatar(actor: Actor) {
  const user = await queryOne<{ avatar_url: string | null }>(
    'SELECT avatar_url FROM users WHERE id = ?',
    [actor.id],
  );
  if (!user?.avatar_url) return null;
  const file = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    'SELECT storage_path, mime_type, original_name FROM stored_files WHERE public_id = ?',
    [user.avatar_url],
  );
  if (!file) return null;
  return { publicId: user.avatar_url, path: file.storage_path, mime: file.mime_type, name: file.original_name };
}

/** Enregistre la référence du fichier téléversé comme photo de profil (journalisé). */
export async function setAvatar(actor: Actor, filePublicId: string) {
  await execute(null, 'UPDATE users SET avatar_url = ? WHERE id = ?', [filePublicId, actor.id]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.avatar_updated',
    entityType: 'user',
    entityId: actor.publicId,
  });
  return { publicId: filePublicId };
}

/** Suppression de la photo : la référence est retirée de la fiche (journalisé). */
export async function removeAvatar(actor: Actor) {
  const result = await execute(null, 'UPDATE users SET avatar_url = NULL WHERE id = ?', [actor.id]);
  const changed = (result as unknown as { affectedRows?: number }).affectedRows ?? 0;
  if (changed > 0) {
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'users.avatar_removed',
      entityType: 'user',
      entityId: actor.publicId,
    });
  }
  return { removed: changed > 0 };
}

/**
 * Justificatifs du titulaire (pièce d'identité, justificatif de domicile).
 * Le fichier reste dans le stockage privé : seule sa fiche est exposée.
 */
export async function listOwnDocuments(actor: Actor) {
  const rows = await query(
    `SELECT public_id, document_type, original_name, status, reason, created_at, updated_at
     FROM user_documents WHERE user_id = ? ORDER BY document_type`,
    [actor.id],
  );
  return toCamel(rows);
}

/** Dépose (ou remplace) un justificatif du titulaire. */
export async function addOwnDocument(
  actor: Actor,
  documentType:
    | 'identity_document'
    | 'identity_document_recto'
    | 'identity_document_verso'
    | 'proof_of_address',
  file: { originalname: string; filename: string; mimetype: string; size: number },
) {
  // « other » : destination autorisée par l'énumération existante de stored_files.
  const filePublicId = await registerUploadedFile(actor.id, 'other', file);
  const documentPublicId = makePublicId('UD');
  await withTransaction(async (conn) => {
    // Un seul justificatif actif par type : le dépôt remplace l'ancien.
    await conn.query('DELETE FROM user_documents WHERE user_id = ? AND document_type = ?', [actor.id, documentType]);
    await conn.query(
      `INSERT INTO user_documents (public_id, user_id, document_type, file_id, original_name, status)
       SELECT ?, ?, ?, id, ?, 'pending' FROM stored_files WHERE public_id = ?`,
      [documentPublicId, actor.id, documentType, file.originalname.slice(0, 255), filePublicId],
    );
  });
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'user.document_uploaded',
    entityType: 'user',
    entityId: actor.publicId,
    context: { documentType },
  });
  return { publicId: documentPublicId, documentType, status: 'pending' };
}

/** Retire un justificatif du titulaire (le document redevient à déposer). */
export async function removeOwnDocument(actor: Actor, documentPublicId: string) {
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM user_documents WHERE public_id = ? AND user_id = ?',
    [documentPublicId, actor.id],
  );
  if (!existing) throw AppError.notFound('Justificatif introuvable');
  await execute(null, 'DELETE FROM user_documents WHERE id = ?', [existing.id]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'user.document_removed',
    entityType: 'user',
    entityId: actor.publicId,
    context: { documentPublicId },
  });
  return { removed: true };
}

/** Fichier privé d'un justificatif, réservé à son titulaire. */
export async function getOwnDocumentFile(actor: Actor, documentPublicId: string) {
  const row = await queryOne<{ storage_path: string; original_name: string; mime_type: string }>(
    `SELECT f.storage_path, f.original_name, f.mime_type
     FROM user_documents d JOIN stored_files f ON f.id = d.file_id
     WHERE d.public_id = ? AND d.user_id = ?`,
    [documentPublicId, actor.id],
  );
  if (!row) throw AppError.notFound('Justificatif introuvable');
  return { path: row.storage_path, name: row.original_name, mime: row.mime_type };
}

/**
 * Réinitialisation du mot de passe par l'administrateur principal.
 * Attribue un mot de passe par défaut (généré si non fourni) et révoque les sessions.
 */
export async function resetUserPassword(
  actor: Actor,
  userPublicId: string,
  newPassword?: string,
) {
  const user = await queryOne<{ id: number; status: string; email: string | null }>(
    'SELECT id, status, email FROM users WHERE public_id = ?',
    [userPublicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');

  const password = (newPassword && newPassword.trim()) || generateDefaultPassword();

  await withTransaction(async (conn) => {
    await conn.query('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', [
      await hashPassword(password),
      user.id,
    ]);
    await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'users.password_reset_by_admin',
    entityType: 'user',
    entityId: userPublicId,
  });
  await notifyUser(user.id, 'password.reset_by_admin', 'Mot de passe réinitialisé', 'Votre mot de passe a été réinitialisé par l\'administrateur ALL BUSINESS. Connectez-vous avec le nouveau mot de passe transmis.');

  return { publicId: userPublicId, password };
}

function generateDefaultPassword(): string {
  const bytes = randomBytes(16);
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digit = '23456789';
  const pick = (set: string, i: number) => set[bytes[i] % set.length];
  let out = pick(upper, 0) + pick(digit, 1);
  const rest = upper + lower + digit;
  for (let i = 2; i < 12; i += 1) out += pick(rest, i);
  return out;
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
