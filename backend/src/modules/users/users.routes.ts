import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { avatarUpload, upload } from '../../common/middlewares/upload.middleware.js';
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
  transferAdminSchema,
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

/** GET /api/v1/users/call-center/clients — annuaire clients du centre d'appels (agents uniquement) */
usersRouter.get('/call-center/clients', requirePermission('request.view_all'), async (req, res) => {
  const roles = (req as unknown as { auth?: { roles?: Set<string> } }).auth?.roles;
  const allowed = roles && ['agent_call', 'supervisor_call', 'ops_manager', 'admin'].some((r) => roles.has(r));
  if (!allowed) throw AppError.forbidden('Annuaire clients réservé au centre d\'appels');
  const a = actor(req);
  const [particuliers, entreprises] = await Promise.all([
    service.listUsers(a, { role: 'client', status: 'active', page: 1, pageSize: 200 }),
    service.listUsers(a, { role: 'client_company', status: 'active', page: 1, pageSize: 200 }),
  ]);
  const items = [...particuliers.items, ...entreprises.items].sort((x, y) =>
    `${x.lastName ?? ''} ${x.firstName ?? ''} ${x.businessName ?? ''}`.localeCompare(
      `${y.lastName ?? ''} ${y.firstName ?? ''} ${y.businessName ?? ''}`,
    ),
  );
  ok(res, { items, total: items.length, page: 1, pageSize: items.length });
});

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

/** DELETE /api/v1/users/me — suppression de son propre compte (client/entreprise/vendeur), confirmée par mot de passe. */
usersRouter.delete('/me', validate(deleteUserSchema), async (req, res) => {
  ok(res, await service.deleteOwnAccount(actor(req), (req.body as { password: string }).password));
});

/** GET /api/v1/users/me/documents — justificatifs du titulaire et leur statut. */
usersRouter.get('/me/documents', async (req, res) => {
  ok(res, await service.listOwnDocuments(actor(req)));
});

/** POST /api/v1/users/me/documents — dépôt ou remplacement d'un justificatif. */
usersRouter.post('/me/documents', upload.single('file'), async (req, res) => {
  const file = (req as unknown as { file?: { originalname: string; filename: string; mimetype: string; size: number } }).file;
  if (!file) throw AppError.validation('Aucun fichier fourni (champ « file »)');
  const documentType = String((req.body as { documentType?: string })?.documentType ?? '');
  const allowed = ['identity_document', 'identity_document_recto', 'identity_document_verso', 'proof_of_address'];
  if (!allowed.includes(documentType)) {
    throw AppError.validation('Type de justificatif invalide');
  }
  ok(
    res,
    await service.addOwnDocument(
      actor(req),
      documentType as
        | 'identity_document'
        | 'identity_document_recto'
        | 'identity_document_verso'
        | 'proof_of_address',
      file,
    ),
    undefined,
    201,
  );
});

/** GET /api/v1/users/me/documents/:publicId/file — consultation privée du justificatif. */
usersRouter.get('/me/documents/:publicId/file', async (req, res) => {
  const info = await service.getOwnDocumentFile(actor(req), req.params.publicId);
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier introuvable');
  res.setHeader('Content-Type', info.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(info.name)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(fullPath);
});

/** DELETE /api/v1/users/me/documents/:publicId — retrait d'un justificatif. */
usersRouter.delete('/me/documents/:publicId', async (req, res) => {
  ok(res, await service.removeOwnDocument(actor(req), req.params.publicId));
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

/** GET /api/v1/users/:publicId/documents/:documentPublicId/file — justificatif vérifié par l'admin. */
usersRouter.get(
  '/:publicId/documents/:documentPublicId/file',
  requirePermission('users.manage'),
  async (req, res) => {
    const info = await service.getUserDocumentFile(req.params.publicId, req.params.documentPublicId);
    const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.path);
    if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier introuvable');
    res.setHeader('Content-Type', info.mime);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(info.name)}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fullPath);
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

/** POST /api/v1/users/:publicId/transfer-admin — transfert du rôle administrateur principal. */
usersRouter.post(
  '/:publicId/transfer-admin',
  requirePermission('users.manage'),
  validate(transferAdminSchema),
  async (req, res) => {
    ok(
      res,
      await service.transferAdmin(actor(req), req.params.publicId, req.body.password, req.body.reason),
    );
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
