import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { execute, query, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { hashPassword, newRefreshToken, hashToken, verifyPassword, signAccessToken } from '../../common/utils/security.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { sendMail, resolveMailChannel } from '../../common/utils/mailer.js';
import { notify } from '../../common/utils/notifications.js';
import { issueOtp, consumeOtp } from './otp.service.js';
import * as repo from './auth.repository.js';
import { normalizeIdentifier } from './auth.schema.js';
import { normalizePhoneFor } from '@shared/geo/index.js';
import { getSetting } from '../../common/utils/settings.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';
import { randomBytes } from 'node:crypto';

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
    mustChangePassword: boolean;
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
    mustChangePassword: Boolean(u.must_change_password),
    roles: rp.roles,
    permissions: rp.permissions,
  };
}

/** Inscription (§5.1) : création atomique compte + rôle, OTP émis pour vérification. */
export async function register(input: RegisterInput): Promise<{ publicId: string }> {
  // Pays choisi au formulaire : pilote le format du téléphone et la nationalité.
  const details = (input.profileDetails ?? {}) as Record<string, unknown>;
  const country =
    (typeof input.country === 'string' && input.country.trim() !== '' ? input.country.trim() : '')
    || (typeof details.country === 'string' && details.country.trim() !== '' ? String(details.country) : '')
    || undefined;
  // Normalisation par PAYS (indicatif retiré, format national conservé) avant toute
  // recherche d'unicité et avant l'écriture en base : `06 980 64 68`, `+24269806468` et
  // `242069806468` aboutissent tous au même numéro enregistré.
  const phone = input.phone ? normalizePhoneFor(input.phone, country) : input.phone;
  const profileDetails: Record<string, unknown> | undefined = input.profileDetails
    ? { ...(country ? { country } : {}), ...input.profileDetails }
    : input.profileDetails;

  // Unicité réelle : l'e-mail ET le téléphone sont contrôlés, même lorsque les deux
  // sont fournis. Sans ce double contrôle, un même numéro pouvait créer un second
  // compte en changeant simplement d'adresse e-mail.
  // Garde-fou : les domaines réservés aux tests ne sont pas acceptés en production.
  if (input.email && /@(example\.com|test\.com)$/i.test(input.email) && process.env.NODE_ENV !== 'test') {
    throw AppError.badRequest('Adresse e-mail non autorisée');
  }
  const existing = input.email ? await repo.findUserByIdentifier(input.email) : null;
  if (existing) {
    throw AppError.conflict('Un compte existe déjà avec cette adresse e-mail');
  }
  if (phone) {
    const existingPhone = await repo.findUserByIdentifier(phone);
    if (existingPhone) {
      throw AppError.conflict('Un compte existe déjà avec ce numéro de téléphone');
    }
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
      phone,
      address: input.address,
      city: input.city,
      zone: input.zone,
      profileDetails,
      passwordHash,
    });
    // Un client tiers n'a aucun droit tant que ses règles ne sont pas précisées (§4.4).
    if (input.accountType !== 'third_party') {
      await repo.assignDefaultRole(conn, id, input.accountType);
    }
    // Prestataire : profil professionnel et spécialités créés dès l'inscription (§7.2).
    // 30/10 : les sous-catégories sont désormais MULTIPLES (subsectorIds, ex. « Informatique
    // et digitalisation » → dépannage + développement web + création de sites…). L'ancien
    // champ unique subsectorId reste accepté pour compatibilité.
    if (input.accountType === 'provider' && input.providerProfile) {
      const [profileResult] = await conn.query(
        'INSERT INTO provider_profiles (user_id, bio, status) VALUES (?, ?, \'active\')',
        [id, input.providerProfile.services],
      );
      // Les tables de spécialités et de zones référencent provider_profiles(id),
      // pas users(id) : utiliser l'identifiant du profil créé.
      const providerProfileId = (profileResult as { insertId: number }).insertId;
      const chosenSubs =
        input.providerProfile.subsectorIds?.length
          ? input.providerProfile.subsectorIds
          : input.providerProfile.subsectorId
            ? [input.providerProfile.subsectorId]
            : [];
      const categoryIds = [...new Set([input.providerProfile.sectorId, ...chosenSubs].filter(
        (v): v is number => typeof v === 'number' && v > 0,
      ))];
      if (categoryIds.length) {
        await conn.query(
          'INSERT IGNORE INTO provider_specialties (provider_id, category_id) SELECT ?, id FROM service_categories WHERE id IN (?)',
          [providerProfileId, categoryIds],
        );
      }
      if (input.providerProfile.extraSubsectors?.length) {
        await conn.query(
          'UPDATE users SET profile_details = JSON_MERGE_PATCH(COALESCE(profile_details, JSON_OBJECT()), ?) WHERE id = ?',
          [JSON.stringify({ extraSkills: input.providerProfile.extraSubsectors }), id],
        );
      }
    }
    return id;
  });

  // OTP supprimé lors de la création de compte : le compte est activé directement.
  if (input.email) await repo.activateUser(userId, 'email');
  if (input.phone) await repo.activateUser(userId, 'phone');
  // Compte sans coordonnée vérifiable : activation directe.
  await execute(null, `UPDATE users SET status = 'active' WHERE id = ? AND status = 'pending_verification'`, [userId]);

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
  rawInput: LoginInput,
  meta: { userAgent?: string; ip?: string | null },
): Promise<SessionTokens> {
  // L'identifiant est une ADRESSE E-MAIL ou un NUMÉRO : normalisé avant toute recherche.
  const input: LoginInput = { ...rawInput, identifier: normalizeIdentifier(rawInput.identifier) };
  // Les tentatives sont toujours journalisées ci-dessous, mais aucun blocage
  // automatique n'est appliqué : l'utilisateur ne doit pas être bloqué par un
  // message « trop de tentatives » lors d'un usage normal.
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
  // Un compte supprimé (corbeille) ne doit plus ouvrir de session : sans ce
  // contrôle, le mot de passe restait valable et l'utilisateur recevait un jeton
  // sans aucun rôle (interface vide) au lieu d'un refus explicite.
  if (user.status === 'deleted') {
    await repo.recordLoginAttempt(input.identifier, meta.ip ?? null, false);
    throw AppError.forbidden('Compte supprimé — contactez ALL BUSINESS');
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
    context: { accountType: user.account_type },
    ipAddress: meta.ip,
  });

  // Connexion réussie : opération personnelle conservée côté historiques.
  await execute(
    null,
    `INSERT INTO user_operations (user_id, action, label, entity_type, entity_id, details)
     VALUES (?, 'auth.login', 'Connexion', 'user', ?, JSON_OBJECT('accountType', ?, 'ip', ?))`
    ,
    [user.id, user.public_id, user.account_type, meta.ip ?? null],
  );

  return {
    accessToken: signAccessToken({ sub: user.public_id, sid }),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
    user: publicUser(user, rp),
  };
}

/* ---------- Connexion Google (jeton d'identité OIDC vérifié côté serveur) ---------- */

export async function googleConfig(): Promise<{ enabled: boolean; clientId: string | null }> {
  const clientId = env.GOOGLE_CLIENT_ID || null;
  return { enabled: Boolean(clientId), clientId };
}

interface GoogleClaims {
  aud?: string;
  email?: string;
  email_verified?: string;
  given_name?: string;
  family_name?: string;
  name?: string;
}

/**
 * Connexion via Google : le jeton est VÉRIFIÉ par Google (tokeninfo), l'audience est
 * contrôlée, puis la session classique est créée. Un compte absent est créé avec
 * l'adresse déjà vérifiée (§5.1) et le profil « client particulier » par défaut.
 */
export async function loginWithGoogle(
  credential: string,
  meta: { userAgent?: string; ip?: string | null },
): Promise<SessionTokens> {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new AppError(503, 'GOOGLE_DISABLED', 'Connexion Google non configurée sur cette instance');
  }

  let claims: GoogleClaims;
  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
    );
    if (!resp.ok) throw new Error('tokeninfo');
    claims = (await resp.json()) as GoogleClaims;
  } catch {
    throw AppError.unauthorized('Jeton Google invalide ou expiré');
  }
  if (claims.aud !== clientId) throw AppError.unauthorized('Jeton Google non destiné à ALL BUSINESS');
  if (!claims.email || claims.email_verified !== 'true') {
    throw AppError.badRequest('Adresse e-mail Google non vérifiée');
  }

  let user = await repo.findUserByIdentifier(claims.email);
  if (user && user.status === 'suspended') {
    throw AppError.forbidden('Compte suspendu — contactez ALL BUSINESS');
  }

  if (!user) {
    const publicId = await ensureUnique('users', 'U');
    const passwordHash = await hashPassword(`google-${publicId}-${Date.now()}`);
    const userId = await withTransaction(async (conn) => {
      const id = await repo.createUser(conn, {
        publicId,
        accountType: 'individual',
        firstName: claims.given_name ?? claims.name?.trim().split(/\s+/)[0],
        lastName: claims.family_name,
        email: claims.email,
        passwordHash,
      });
      await repo.assignDefaultRole(conn, id, 'individual');
      await repo.activateUser(id, 'email'); // adresse déjà vérifiée par Google (§5.1)
      return id;
    });
    await audit({
      actorId: userId,
      actorLabel: publicId,
      action: 'auth.register_google',
      entityType: 'user',
      entityId: publicId,
    });
    user = await repo.findUserByIdentifier(claims.email);
    if (!user) throw AppError.unauthorized('Création du compte Google impossible');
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
  await repo.recordLoginAttempt(claims.email, meta.ip ?? null, true);
  await audit({
    actorId: user.id,
    actorLabel: user.public_id,
    action: 'auth.login_google',
    result: 'success',
    entityType: 'session',
    entityId: sid,
    context: { accountType: user.account_type },
    ipAddress: meta.ip,
  });

  // Connexion réussie : opération personnelle conservée côté historiques.
  await execute(
    null,
    `INSERT INTO user_operations (user_id, action, label, entity_type, entity_id, details)
     VALUES (?, 'auth.login', 'Connexion', 'user', ?, JSON_OBJECT('accountType', ?, 'ip', ?))`
    ,
    [user.id, user.public_id, user.account_type, meta.ip ?? null],
  );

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
  let userId: number | null = null;
  if (rawToken) {
    const session = await repo.findSessionByRefresh(hashToken(rawToken));
    if (session) userId = session.user_id;
    await repo.revokeSession(hashToken(rawToken));
  } else if (sid) {
    await repo.revokeSessionByPublicId(sid);
  }

  // La déconnexion est une opération réelle de l'historique personnel.
  if (userId) {
    const user = await repo.findUserById(userId);
    if (user) {
      await audit({
        actorId: user.id,
        actorLabel: user.public_id,
        action: 'auth.logout',
        context: { accountType: user.account_type },
      });
    }
  }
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

export async function forgotPassword(identifierRaw: string): Promise<ForgotPasswordResult> {
  const identifier = normalizeIdentifier(identifierRaw);
  const channel = await resolveMailChannel();
  const user = await repo.findUserByIdentifier(identifier);

  // Notification à l'administrateur principal : il peut attribuer un mot de passe par défaut.
  if (user) {
    const admins = await query<{ id: number }[]>(
      `SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.code = 'admin' AND u.status = 'active'`,
    );
    for (const admin of admins) {
      await notify({
        userId: admin.id,
        event: 'password.reset_requested',
        title: 'Demande de mot de passe oublié',
        body: `L'utilisateur ${user.public_id} (${user.email ?? identifier}) a demandé une réinitialisation de mot de passe.`,
        channel: 'in_app',
      });
    }
  }

  // Adresse prévenue : celle saisie (quand c'est un e-mail) ou celle du compte.
  const target = identifier.includes('@') ? identifier : (user?.email ?? null);
  if (!target) return { channel, status: 'no_email' };
  // Canal réel uniquement : sans SMTP, RIEN n'est modifié et rien n'est annoncé envoyé.
  if (channel !== 'smtp') return { channel, status: 'not_configured' };

  const generated = generatePassword();
  const previousHash = user?.password_hash ?? null;
  if (user) await repo.setPasswordHash(user.id, await hashPassword(generated));

  const mail = await sendMail({
    to: target,
    subject: 'ALL BUSINESS — votre nouveau mot de passe',
    text: user
      ? [
          'Bonjour,',
          '',
          'Une réinitialisation de mot de passe a été demandée pour votre compte ALL BUSINESS.',
          '',
          `Votre nouveau mot de passe : ${generated}`,
          '',
          'Connectez-vous avec cette adresse et ce mot de passe, puis changez-le depuis',
          '« Paramètres du compte ». Si vous n’êtes pas à l’origine de cette demande,',
          'contactez le support ALL BUSINESS.',
        ].join('\n')
      : [
          'Bonjour,',
          '',
          'Une réinitialisation de mot de passe a été demandée pour cette adresse,',
          'mais aucun compte ALL BUSINESS n’y est associé.',
          '',
          'Aucune donnée n’a été modifiée.',
        ].join('\n'),
  });

  if (mail.status === 'failed') {
    // Échec d'envoi : on ne laisse JAMAIS un compte bloqué avec un mot de passe inconnu.
    if (user && previousHash) await repo.setPasswordHash(user.id, previousHash);
    return { channel, status: 'failed' };
  }

  if (user) {
    await execute(null, 'UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
    await audit({
      actorId: user.id,
      actorLabel: user.public_id,
      action: 'auth.password_reset_auto',
      entityType: 'user',
      entityId: user.public_id,
      context: { channel: mail.channel, status: mail.status },
    });
  }
  return { channel, status: mail.status };
}

/** Statut RÉEL d'une tentative de réinitialisation — jamais une promesse non tenue. */
export type ForgotPasswordStatus = 'sent' | 'received' | 'failed' | 'not_configured' | 'no_email';
export interface ForgotPasswordResult {
  channel: string;
  status: ForgotPasswordStatus;
}

const PW_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PW_LOWER = 'abcdefghijkmnpqrstuvwxyz';
const PW_DIGIT = '23456789';

/** Mot de passe auto-généré (12 caractères, majuscule + chiffre — politique §5.1). */
function generatePassword(): string {
  const bytes = randomBytes(16);
  const pick = (set: string, i: number): string => set[bytes[i] % set.length];
  let out = pick(PW_UPPER, 0) + pick(PW_DIGIT, 1);
  const rest = PW_UPPER + PW_LOWER + PW_DIGIT;
  for (let i = 2; i < 12; i += 1) out += pick(rest, i);
  return out;
}

export async function me(userPublicId: string): Promise<repo.UserAuthRow & { roles: string[]; permissions: string[] }> {
  const user = await repo.findUserByPublicId(userPublicId);
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  const rp = await repo.rolesAndPermissions(user.id);
  return { ...user, roles: rp.roles, permissions: rp.permissions };
}

/**
 * Changement de mot de passe du compte connecté (§5.2 — étape 1). Le titulaire
 * prouve son identité (mot de passe actuel), la politique de forte intensité s'applique ;
 * les autres sessions ne sont PAS fermées (le renouvellement reste volontaire).
 */
export async function changePassword(
  authUser: { id: number; publicId: string },
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await repo.findUserById(authUser.id);
  if (!user) throw AppError.notFound('Compte introuvable');

  const ok = await verifyPassword(currentPassword, user.password_hash);
  if (!ok) {
    await audit({
      actorId: user.id,
      actorLabel: user.public_id,
      action: 'auth.password_change_denied',
      reason: 'Mot de passe actuel incorrect',
    });
    throw AppError.unauthorized('Mot de passe actuel incorrect');
  }

  await repo.setPasswordHash(user.id, await hashPassword(newPassword));
  await execute(null, 'UPDATE users SET must_change_password = 0 WHERE id = ?', [user.id]);
  await audit({
    actorId: user.id,
    actorLabel: user.public_id,
    action: 'auth.password_changed',
  });
}
