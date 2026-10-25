import { AppError } from '../../common/errors/app-error.js';
import { execute, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { hashPassword, newRefreshToken, hashToken, verifyPassword, signAccessToken } from '../../common/utils/security.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { issueOtp, consumeOtp } from './otp.service.js';
import * as repo from './auth.repository.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: {
    publicId: string;
    accountType: string;
    status: string;
    firstName: string | null;
    lastName: string | null;
    businessName: string | null;
    email: string | null;
    phone: string | null;
    phoneVerified: boolean;
    emailVerified: boolean;
    roles: string[];
    permissions: string[];
  };
}

function publicUser(u: repo.UserAuthRow, rp: { roles: string[]; permissions: string[] }) {
  return {
    publicId: u.public_id,
    accountType: u.account_type,
    status: u.status,
    firstName: u.first_name,
    lastName: u.last_name,
    businessName: u.business_name,
    email: u.email,
    phone: u.phone,
    phoneVerified: u.phone_verified_at !== null,
    emailVerified: u.email_verified_at !== null,
    roles: rp.roles,
    permissions: rp.permissions,
  };
}

/** Inscription (§5.1) : création atomique compte + rôle, OTP émis pour vérification. */
export async function register(input: RegisterInput): Promise<{ publicId: string }> {
  const existing = input.email
    ? await repo.findUserByIdentifier(input.email)
    : input.phone
      ? await repo.findUserByIdentifier(input.phone)
      : null;
  if (existing) {
    throw AppError.conflict('Un compte existe déjà avec ces coordonnées');
  }

  const publicId = await ensureUnique('users', 'U');
  const passwordHash = await hashPassword(input.password);

  const userId = await withTransaction(async (conn) => {
    const id = await repo.createUser(conn, {
      publicId,
      accountType: input.accountType,
      firstName: input.firstName,
      lastName: input.lastName,
      businessName: input.businessName,
      email: input.email,
      phone: input.phone,
      passwordHash,
    });
    // Un client tiers n'a aucun droit tant que ses règles ne sont pas précisées (§4.4).
    if (input.accountType !== 'third_party') {
      await repo.assignDefaultRole(conn, id, input.accountType);
    }
    return id;
  });

  if (input.phone) await issueOtp(userId, 'phone_verify', 'log');
  if (input.email) await issueOtp(userId, 'email_verify', 'log');

  await audit({
    actorId: userId,
    actorLabel: publicId,
    action: 'auth.register',
    entityType: 'user',
    entityId: publicId,
    context: { accountType: input.accountType },
  });

  return { publicId };
}

/** Connexion (§5.2) : tentatives limitées, session créée, jetons renouvelés. */
export async function login(
  input: LoginInput,
  meta: { userAgent?: string; ip?: string | null },
): Promise<SessionTokens> {
  const failures = await repo.recentFailures(input.identifier);
  if (failures >= 5) {
    await audit({
      action: 'auth.login',
      result: 'denied',
      reason: 'Trop de tentatives échouées',
      context: { identifier: '[masqué]' },
      ipAddress: meta.ip,
    });
    throw AppError.forbidden('Trop de tentatives de connexion, réessayez dans 15 minutes');
  }

  const user = await repo.findUserByIdentifier(input.identifier);
  const passwordOk = user ? await verifyPassword(input.password, user.password_hash) : false;

  if (!user || !passwordOk) {
    await repo.recordLoginAttempt(input.identifier, meta.ip ?? null, false);
    await audit({
      actorId: user?.id ?? null,
      actorLabel: user?.public_id ?? null,
      action: 'auth.login',
      result: 'denied',
      reason: 'Identifiants incorrects',
      ipAddress: meta.ip,
    });
    throw AppError.unauthorized('Identifiants incorrects');
  }

  if (user.status === 'suspended') {
    await repo.recordLoginAttempt(input.identifier, meta.ip ?? null, false);
    throw AppError.forbidden('Compte suspendu — contactez ALL BUSINESS');
  }

  const refresh = newRefreshToken();
  const rp = await repo.rolesAndPermissions(user.id);

  const sid = await withTransaction(async (conn) =>
    repo.createSession(conn, {
      publicId: user.public_id,
      userId: user.id,
      refreshHash: refresh.hash,
      expiresAt: refresh.expiresAt,
      userAgent: meta.userAgent,
      ip: meta.ip,
    }),
  );

  await repo.recordLoginAttempt(input.identifier, meta.ip ?? null, true);
  await audit({
    actorId: user.id,
    actorLabel: user.public_id,
    action: 'auth.login',
    result: 'success',
    entityType: 'session',
    entityId: sid,
    ipAddress: meta.ip,
  });

  return {
    accessToken: signAccessToken({ sub: user.public_id, sid }),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
    user: publicUser(user, rp),
  };
}

/** Renouvellement sécurisé de session (§5.2) via jeton opaque haché. */
export async function refresh(rawToken: string): Promise<{ accessToken: string; sid: string; userId: number }> {
  const session = await repo.findSessionByRefresh(hashToken(rawToken));
  if (!session) throw AppError.unauthorized('Session expirée ou révoquée');
  const user = await repo.findUserById(session.user_id);
  if (!user || user.status === 'suspended') throw AppError.unauthorized('Compte indisponible');
  return {
    accessToken: signAccessToken({ sub: user.public_id, sid: session.public_id }),
    sid: session.public_id,
    userId: user.id,
  };
}

export async function logout(rawToken: string | null, sid?: string): Promise<void> {
  if (rawToken) await repo.revokeSession(hashToken(rawToken));
  else if (sid) await repo.revokeSessionByPublicId(sid);
}

export async function verifyOtp(
  identifier: string,
  code: string,
  purpose: 'phone_verify' | 'email_verify' | 'password_reset',
): Promise<{ activated: boolean }> {
  const user = await repo.findUserByIdentifier(identifier);
  if (!user) throw AppError.notFound('Compte introuvable');
  const result = await consumeOtp(user.id, purpose, code);
  if (!result.ok) throw AppError.badRequest(result.reason ?? 'Code invalide');

  if (purpose === 'phone_verify') {
    await repo.activateUser(user.id, 'phone');
    await audit({ actorId: user.id, actorLabel: user.public_id, action: 'auth.phone_verified' });
    return { activated: true };
  }
  if (purpose === 'email_verify') {
    await repo.activateUser(user.id, 'email');
    await audit({ actorId: user.id, actorLabel: user.public_id, action: 'auth.email_verified' });
    return { activated: true };
  }
  return { activated: false }; // password_reset : le code est consommé au reset
}

export async function forgotPassword(identifier: string): Promise<void> {
  const user = await repo.findUserByIdentifier(identifier);
  // Réponse identique que le compte existe ou non (pas d'énumération de comptes).
  if (!user) return;
  await issueOtp(user.id, 'password_reset', 'log');
  await audit({ actorId: user.id, actorLabel: user.public_id, action: 'auth.password_reset_requested' });
}

export async function resetPassword(identifier: string, code: string, newPassword: string): Promise<void> {
  const user = await repo.findUserByIdentifier(identifier);
  if (!user) throw AppError.notFound('Compte introuvable');
  const result = await consumeOtp(user.id, 'password_reset', code);
  if (!result.ok) throw AppError.badRequest(result.reason ?? 'Code invalide');

  await repo.setPasswordHash(user.id, await hashPassword(newPassword));
  // Réinitialisation = toutes les sessions fermées (§5.2).
  await execute(null, 'UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
  await audit({ actorId: user.id, actorLabel: user.public_id, action: 'auth.password_reset' });
}

export async function me(userPublicId: string): Promise<repo.UserAuthRow & { roles: string[]; permissions: string[] }> {
  const user = await repo.findUserByPublicId(userPublicId);
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  const rp = await repo.rolesAndPermissions(user.id);
  return { ...user, ...rp };
}
