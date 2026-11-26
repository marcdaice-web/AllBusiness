import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import path from 'node:path';
import fs from 'node:fs';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { upload } from '../../common/middlewares/upload.middleware.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import * as service from './requests.service.js';

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const requestsRouter = Router();

requestsRouter.use(authenticate);

const createSchema = z.object({
  categoryId: z.number().int().positive().optional(),
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(5000),
  location: z.string().trim().min(2).max(200),
  desiredStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  desiredEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  constraintsText: z.string().max(1000).optional(),
  /** Budget indicatif de la demande (FCFA entiers, obligatoire dans le parcours). */
  budgetFcfa: z.number({ invalid_type_error: 'Le budget doit être un nombre en FCFA' })
    .int('Le budget est exprimé en FCFA entiers')
    .positive('Le budget doit être supérieur à zéro')
    .max(1_000_000_000)
    .optional(),
  contactPhone: z.string().regex(/^\+?[0-9]{8,15}$/).optional(),
});

/** POST /api/v1/requests — création d'une demande (§8.1) */
requestsRouter.post('/', requirePermission('request.create'), validate(createSchema), async (req, res) => {
  ok(res, await service.createRequest(actor(req), req.body), undefined, 201);
});

const listQuerySchema = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z.enum(['submitted', 'in_review', 'assigned', 'mission_created', 'closed', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/requests — liste (propriété des données : own/all) */
requestsRouter.get('/', validate(listQuerySchema, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuerySchema> }).validatedQuery;
  ok(res, await service.listRequests(actor(req), filters));
});

/** POST /api/v1/requests/:publicId/attachments — pièce jointe ou image (Scénario 1). */
requestsRouter.post('/:publicId/attachments', upload.single('file'), async (req, res) => {
  const file = (req as unknown as {
    file?: { originalname: string; filename: string; mimetype: string; size: number };
  }).file;
  if (!file) throw AppError.badRequest('Aucun fichier fourni (champ « file »)');
  const a = actor(req);
  const filePublicId = await registerUploadedFile(a.id, 'other', file);
  await service.addRequestAttachment(a, req.params.publicId, filePublicId);
  ok(res, { filePublicId, originalName: file.originalname, mimeType: file.mimetype }, undefined, 201);
});

/** GET /api/v1/requests/:publicId/attachments/:filePublicId — lecture contrôlée. */
requestsRouter.get('/:publicId/attachments/:filePublicId', async (req, res) => {
  const info = await service.getRequestAttachment(
    actor(req),
    req.params.publicId,
    req.params.filePublicId,
  );
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.storagePath);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Pièce jointe introuvable');
  res.setHeader('Content-Type', info.mimeType);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${path.basename(info.originalName).replace(/["\\]/g, '')}"`,
  );
  res.sendFile(fullPath);
});

/** DELETE /api/v1/requests/:publicId/history — historique de la demande. */
requestsRouter.delete('/:publicId/history', requirePermission('request.view_all'), async (req, res) => {
  ok(res, await service.deleteRequestHistory(actor(req), req.params.publicId));
});

/** DELETE /api/v1/requests/:publicId/history/:historyId — une ligne. */
requestsRouter.delete('/:publicId/history/:historyId', requirePermission('request.view_all'), async (req, res) => {
  const historyId = Number(req.params.historyId);
  if (!Number.isInteger(historyId) || historyId <= 0) return ok(res, { deleted: 0 });
  ok(res, await service.deleteRequestHistory(actor(req), req.params.publicId, historyId));
});

/** GET /api/v1/requests/:publicId — détail d'une demande */
requestsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getRequest(actor(req), req.params.publicId));
});

/** PUT /api/v1/requests/:publicId/assign — affectation (§8.2) */
requestsRouter.put(
  '/:publicId/assign',
  requirePermission('request.assign'),
  validate(z.object({ agentPublicId: z.string().min(3).max(40), note: z.string().max(500).optional() })),
  async (req, res) => {
    ok(res, await service.assignRequest(actor(req), req.params.publicId, req.body.agentPublicId, req.body.note));
  },
);

/** PATCH /api/v1/requests/:publicId/status — transitions contrôlées (§3.5) */
requestsRouter.patch(
  '/:publicId/status',
  validate(
    z.object({
      status: z.enum(['in_review', 'assigned', 'mission_created', 'closed', 'cancelled']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.changeRequestStatus(actor(req), req.params.publicId, req.body.status, req.body.reason));
  },
);
