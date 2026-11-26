import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { avatarUpload } from '../../common/middlewares/upload.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import * as service from './users.service.js';
import {
  assignRolesSchema,
  createUserSchema,
  deleteUserSchema,
  emailChangeConfirmSchema,
  emailChangeRequestSchema,
  listUsersQuerySchema,
  nominateAdminSchema,
  resetUserPasswordSchema,
  updateProfileSchema,
  updateStatusSchema,
} from './users.schema.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const usersRouter = Router();

usersRouter.use(authenticate);

/** GET /api/v1/users — liste filtrable des comptes (§4.13) */
usersRouter.get(
  '/',
  requirePermission('users.manage', 'audit.view', 'kyc.view_queue'),
  validate(listUsersQuerySchema, 'query'),
  async (req, res) => {
    const filters = (req as unknown as { validatedQuery: Parameters<typeof service.listUsers>[1] })
      .validatedQuery;
    ok(res, await service.listUsers(actor(req), filters));
  },
);

/** POST /api/v1/users — création d'un compte interne */
usersRouter.post('/', requirePermission('users.manage'), validate(createUserSchema), async (req, res) => {
  ok(res, await service.createInternalUser(actor(req), req.body), undefined, 201);
});

/** PATCH /api/v1/users/me — fiche utilisateur : prénom, nom, raison sociale, téléphone, thème (§5.1) */
usersRouter.patch('/me', validate(updateProfileSchema), async (req, res) => {
  ok(res, await service.updateOwnProfile(actor(req), req.body));
});

/** POST /api/v1/users/me/avatar — téléversement de la photo de profil (images ≤ 3 Mo) */
usersRouter.post('/me/avatar', avatarUpload.single('file'), async (req, res) => {
  const file = (req as unknown as { file?: { originalname: string; filename: string; mimetype: string; size: number } }).file;
  if (!file) throw AppError.badRequest('Aucun fichier fourni (champ « file »)');
  const a = actor(req);
  const filePublicId = await registerUploadedFile(a.id, 'avatar', file);
  ok(res, await service.setAvatar(a, filePublicId), undefined, 201);
});

/** GET /api/v1/users/me/avatar — le fichier privé n'est servi qu'à son titulaire (§17.5) */
usersRouter.get('/me/avatar', async (req, res) => {
  const a = actor(req);
  const info = await service.getOwnAvatar(a);
  if (!info) throw AppError.notFound('Aucune photo de profil');
  // Même résolution que le KYC : STORAGE_DIR relait au répertoire de travail du backend.
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.path);
  res.setHeader('Content-Type', info.mime);
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(info.name).replace(/["\\]/g, '')}"`);
  res.sendFile(fullPath, (err) => {
    if (err && !res.headersSent) throw AppError.notFound('Fichier de photo introuvable');
  });
});

/** DELETE /api/v1/users/me/avatar — suppression de la photo de profil */
usersRouter.delete('/me/avatar', async (req, res) => {
  ok(res, await service.removeAvatar(actor(req)));
});

/** POST /api/v1/users/me/email/request — changement d'adresse : mot de passe + code au nouvel e-mail */
usersRouter.post('/me/email/request', validate(emailChangeRequestSchema), async (req, res) => {
  ok(res, await service.requestEmailChange(actor(req), req.body));
});

/** POST /api/v1/users/me/email/confirm — confirmation par le code reçu sur le nouvel e-mail */
usersRouter.post('/me/email/confirm', validate(emailChangeConfirmSchema), async (req, res) => {
  ok(res, await service.confirmEmailChange(actor(req), req.body.code));
});

/** GET /api/v1/users/:publicId — fiche détaillée (nom, prénom, âge, photo, coordonnées). */
usersRouter.get(
  '/:publicId',
  requirePermission('users.manage'),
  async (req, res) => {
    ok(res, await service.getUserDetails(actor(req), req.params.publicId));
  },
);

/** GET /api/v1/users/:publicId/avatar — photo privée consultée par l'administrateur. */
usersRouter.get(
  '/:publicId/avatar',
  requirePermission('users.manage'),
  async (req, res) => {
    const info = await service.getUserAvatar(req.params.publicId);
    if (!info) throw AppError.notFound('Aucune photo de profil');
    const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.path);
    if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier de photo introuvable');
    res.setHeader('Content-Type', info.mime);
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(info.name).replace(/["\\]/g, '')}"`);
    res.sendFile(fullPath);
  },
);

/** POST /api/v1/users/:publicId/nominate-admin — nomination d'un second administrateur. */
usersRouter.post(
  '/:publicId/nominate-admin',
  requirePermission('users.manage'),
  validate(nominateAdminSchema),
  async (req, res) => {
    ok(res, await service.nominateAdmin(actor(req), req.params.publicId, req.body.reason));
  },
);

/** POST /api/v1/users/:publicId/reset-password — mot de passe par défaut attribué par l'admin. */
usersRouter.post(
  '/:publicId/reset-password',
  requirePermission('users.manage'),
  validate(resetUserPasswordSchema),
  async (req, res) => {
    ok(res, await service.resetUserPassword(actor(req), req.params.publicId, req.body?.password));
  },
);

/** DELETE /api/v1/users/:publicId — suppression définitive après mot de passe admin. */
usersRouter.delete(
  '/:publicId',
  requirePermission('users.manage'),
  validate(deleteUserSchema),
  async (req, res) => {
    ok(res, await service.deleteUser(actor(req), req.params.publicId, req.body.password));
  },
);

/** PUT /api/v1/users/:publicId/roles — attribution des rôles */
usersRouter.put(
  '/:publicId/roles',
  requirePermission('roles.assign'),
  validate(assignRolesSchema),
  async (req, res) => {
    ok(res, await service.assignRoles(actor(req), req.params.publicId, req.body.roles));
  },
);

/** PUT /api/v1/users/:publicId/status — suspension / réactivation */
usersRouter.put(
  '/:publicId/status',
  requirePermission('users.manage'),
  validate(updateStatusSchema),
  async (req, res) => {
    const { status, reason } = req.body;
    ok(res, await service.updateStatus(actor(req), req.params.publicId, status, reason));
  },
);

export const rolesRouter = Router();
rolesRouter.use(authenticate);

/** GET /api/v1/roles — rôles et effectifs */
rolesRouter.get('/', requirePermission('roles.assign', 'users.manage'), async (_req, res) => {
  ok(res, await service.listRoles());
});

/** GET /api/v1/roles/permissions — permissions unitaires (§5.3) */
rolesRouter.get('/permissions', requirePermission('roles.assign'), async (_req, res) => {
  ok(res, await service.listPermissions());
});
