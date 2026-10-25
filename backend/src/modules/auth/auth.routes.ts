import { Router, type Request, type Response } from 'express';
import { extractRefreshCookie } from '../../common/middlewares/authenticate.middleware.js';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { loginRateLimit } from '../../common/middlewares/rate-limit.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { clientIp } from '../../common/middlewares/context.js';
import { AppError } from '../../common/errors/app-error.js';
import * as service from './auth.service.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from './auth.schema.js';

export const authRouter = Router();

const REFRESH_COOKIE = 'ab_refresh';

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

/** POST /api/v1/auth/login — connexion (§5.2, tentatives limitées) */
authRouter.post('/login', loginRateLimit, validate(loginSchema), async (req: Request, res: Response) => {
  const tokens = await service.login(req.body, {
    userAgent: req.headers['user-agent'],
    ip: clientIp(req),
  });
  setRefreshCookie(res, tokens.refreshToken, tokens.refreshTokenExpiresAt);
  ok(res, { accessToken: tokens.accessToken, user: tokens.user });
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

/** POST /api/v1/auth/verify-otp — vérification téléphone / e-mail */
authRouter.post('/verify-otp', validate(verifyOtpSchema), async (req: Request, res: Response) => {
  const { identifier, code, purpose } = req.body;
  if (purpose === 'password_reset') throw AppError.badRequest('Utilisez /auth/password/reset');
  const result = await service.verifyOtp(identifier, code, purpose);
  ok(res, result);
});

/** POST /api/v1/auth/password/forgot */
authRouter.post('/password/forgot', loginRateLimit, validate(forgotPasswordSchema), async (req: Request, res: Response) => {
  await service.forgotPassword(req.body.identifier);
  // Réponse identique si le compte n'existe pas (pas d'énumération).
  ok(res, { requested: true });
});

/** POST /api/v1/auth/password/reset */
authRouter.post('/password/reset', loginRateLimit, validate(resetPasswordSchema), async (req: Request, res: Response) => {
  const { identifier, code, password } = req.body;
  await service.resetPassword(identifier, code, password);
  ok(res, { reset: true });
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
    email: user.email,
    phone: user.phone,
    phoneVerified: Boolean(user.phone_verified_at),
    emailVerified: Boolean(user.email_verified_at),
    roles: user.roles,
    permissions: user.permissions,
  });
});
