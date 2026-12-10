import { Router, type Request, type Response } from 'express';
import { extractRefreshCookie } from '../../common/middlewares/authenticate.middleware.js';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { loginRateLimit } from '../../common/middlewares/rate-limit.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { clientIp } from '../../common/middlewares/context.js';
import { AppError } from '../../common/errors/app-error.js';
import * as service from './auth.service.js';
import * as repo from './auth.repository.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  verifyOtpSchema,
} from './auth.schema.js';

export const authRouter = Router();

const REFRESH_COOKIE = 'ab_refresh';

/** Recherche par identifiant (e-mail OU téléphone), identique côté frontend. */
function normalizeAuthIdentifier(raw: string): string {
  const value = raw.trim();
  return value.includes('@') ? value.toLowerCase() : value;
}

function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Expires=${expiresAt.toUTCString()}${secure}`,
  );
}

/** POST /api/v1/auth/register — inscription (§5.1) */
authRouter.post('/register', validate(registerSchema), async (req: Request, res: Response) => {
  const result = await service.register(req.body);
  ok(res, result, undefined, 201);
});

/** POST /api/v1/auth/login — connexion (§5.2, tentatives limitées). */
authRouter.post('/login', loginRateLimit, validate(loginSchema), async (req: Request, res: Response) => {
  const tokens = await service.login(req.body, {
    userAgent: req.headers['user-agent'],
    ip: clientIp(req),
  });
  setRefreshCookie(res, tokens.refreshToken, tokens.refreshTokenExpiresAt);
  ok(res, { accessToken: tokens.accessToken, user: tokens.user });
});

/** POST /api/v1/auth/me — identifiant authentifié. */
authRouter.get('/me', authenticate, async (req: Request, res: Response) => {
  const publicId = req.auth!.publicId;
  const user = await service.me(publicId);
  ok(res, {
    publicId: user.public_id,
    accountType: user.account_type,
    status: user.status,
    firstName: user.first_name,
    lastName: user.last_name,
    businessName: user.business_name,
    address: user.address,
    city: user.city,
    zone: user.zone,
    email: user.email,
    phone: user.phone,
    phoneVerified: Boolean(user.phone_verified_at),
    emailVerified: Boolean(user.email_verified_at),
    avatarUrl: user.avatar_url ?? null,
    profilePhoto: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { profilePhoto?: unknown }).profilePhoto;
        return typeof value === 'string' && value.startsWith('data:image/') ? value : null;
      } catch {
        return null;
      }
    })(),
    geolocation: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { geolocation?: unknown }).geolocation;
        return typeof value === 'string' && value.trim() ? value : null;
      } catch {
        return null;
      }
    })(),
    accessibility: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { accessibility?: unknown }).accessibility;
        return value && typeof value === 'object' ? value : null;
      } catch {
        return null;
      }
    })(),
    theme: user.theme ?? null,
    roles: user.roles,
    permissions: user.permissions,
  });
});

/** POST /api/v1/auth/refresh — renouvellement sécurisé de session */
authRouter.post('/refresh', async (req: Request, res: Response) => {
  const raw = extractRefreshCookie(req) ?? (req.body?.refreshToken as string | undefined);
  if (!raw) throw AppError.unauthorized('Aucune session à renouveler');
  const result = await service.refresh(raw);
  ok(res, { accessToken: result.accessToken });
});

/** POST /api/v1/auth/logout — déconnexion (révocation de session) */
authRouter.post('/logout', async (req: Request, res: Response) => {
  await service.logout(extractRefreshCookie(req));
  res.setHeader('Set-Cookie', `${REFRESH_COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  ok(res, { loggedOut: true });
});

/** GET /api/v1/auth/google/config — état de la connexion Google (activée si GOOGLE_CLIENT_ID) */
authRouter.get('/google/config', async (_req: Request, res: Response) => {
  ok(res, await service.googleConfig());
});

/** POST /api/v1/auth/google — connexion par jeton Google vérifié côté serveur (§5.2) */
authRouter.post('/google', loginRateLimit, async (req: Request, res: Response) => {
  const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
  if (!credential) throw AppError.badRequest('Jeton Google manquant');
  const tokens = await service.loginWithGoogle(credential, {
    userAgent: req.headers['user-agent'],
    ip: clientIp(req),
  });
  setRefreshCookie(res, tokens.refreshToken, tokens.refreshTokenExpiresAt);
  ok(res, { accessToken: tokens.accessToken, user: tokens.user });
});

/** POST /api/v1/auth/verify-otp — vérification téléphone / e-mail */
authRouter.post('/verify-otp', validate(verifyOtpSchema), async (req: Request, res: Response) => {
  const { identifier, code, purpose } = req.body;
  if (purpose === 'password_reset') {
    throw AppError.badRequest('La réinitialisation passe par /auth/password/forgot (nouveau mot de passe envoyé par e-mail)');
  }
  const result = await service.verifyOtp(identifier, code, purpose);
  ok(res, result);
});

/**
 * POST /api/v1/auth/password/forgot — l'utilisateur renseigne son e-mail : un NOUVEAU
 * mot de passe est généré et envoyé automatiquement par e-mail (§5.2). Aucune saisie de
 * code, aucune intervention de l'administrateur. La réponse est identique que le compte
 * existe ou non (pas d'énumération) et décrit l'état RÉEL de l'envoi.
 */
authRouter.post('/password/forgot', loginRateLimit, validate(forgotPasswordSchema), async (req: Request, res: Response) => {
  const result = await service.forgotPassword(req.body.identifier);
  ok(res, { requested: true, channel: result.channel, status: result.status });
});

/** POST /api/v1/auth/password/change — changement de mot de passe connecté (§5.2, étape 1) */
authRouter.post('/password/change', authenticate, validate(changePasswordSchema), async (req: Request, res: Response) => {
  const a = req.auth!;
  await service.changePassword({ id: a.id, publicId: a.publicId }, req.body.currentPassword, req.body.password);
  ok(res, { changed: true });
});

/** GET /api/v1/auth/me — profil + rôles + permissions de l'utilisateur connecté */
authRouter.get('/me', authenticate, async (req: Request, res: Response) => {
  const user = await service.me(req.auth!.publicId);
  ok(res, {
    publicId: user.public_id,
    accountType: user.account_type,
    status: user.status,
    firstName: user.first_name,
    lastName: user.last_name,
    businessName: user.business_name,
    address: user.address,
    city: user.city,
    zone: user.zone,
    email: user.email,
    phone: user.phone,
    phoneVerified: Boolean(user.phone_verified_at),
    emailVerified: Boolean(user.email_verified_at),
    avatarUrl: user.avatar_url ?? null,
    profilePhoto: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { profilePhoto?: unknown }).profilePhoto;
        return typeof value === 'string' && value.startsWith('data:image/') ? value : null;
      } catch {
        return null;
      }
    })(),
    geolocation: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { geolocation?: unknown }).geolocation;
        return typeof value === 'string' && value.trim() ? value : null;
      } catch {
        return null;
      }
    })(),
    accessibility: (() => {
      const details = user.profile_details;
      if (!details) return null;
      try {
        const parsed = typeof details === 'string' ? JSON.parse(details) : details;
        const value = (parsed as { accessibility?: unknown }).accessibility;
        return value && typeof value === 'object' ? value : null;
      } catch {
        return null;
      }
    })(),
    theme: user.theme ?? null,
    roles: user.roles,
    permissions: user.permissions,
  });
});
