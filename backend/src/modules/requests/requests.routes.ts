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
import * as workflow from './workflow.service.js';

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

/**
 * DELETE /api/v1/requests/:publicId — suppression définitive d'un dossier par un
 * agent du centre d'appels, confirmée par SON mot de passe (vérifié côté serveur).
 */
requestsRouter.delete(
  '/:publicId',
  requirePermission('request.view_all'),
  validate(z.object({ password: z.string().min(1).max(128) })),
  async (req, res) => {
    ok(res, await service.deleteRequest(actor(req), req.params.publicId, req.body.password));
  },
);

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

/** GET /api/v1/requests/:publicId — détail d'une demande (+ circuit de suivi) */
requestsRouter.get('/:publicId', async (req, res) => {
  const a = actor(req);
  const detail = await service.getRequest(a, req.params.publicId);
  // Le suivi client s'appuie sur les étapes réellement enregistrées : le
  // circuit est renvoyé avec le dossier afin d'afficher un avancement exact.
  const flow = await workflow.getRequestWorkflow(a, req.params.publicId).catch(() => null);
  ok(res, { ...detail, workflow: flow });
});

/** PATCH /api/v1/requests/:publicId — complétion du dossier par un agent habilité. */
requestsRouter.patch(
  '/:publicId',
  validate(
    z.object({
      title: z.string().trim().min(4).max(160).optional(),
      description: z.string().trim().min(10).max(5000).optional(),
      location: z.string().trim().min(2).max(200).optional(),
      budgetFcfa: z.number().int().positive().max(1_000_000_000).nullable().optional(),
      contactPhone: z.string().regex(/^\+?[0-9]{8,15}$/).nullable().optional(),
      desiredStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      desiredEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      constraintsText: z.string().max(1000).nullable().optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.updateRequestDetails(actor(req), req.params.publicId, req.body));
  },
);

/** GET /api/v1/requests/:publicId/workflow — circuit de validation et signatures. */
requestsRouter.get('/:publicId/workflow', async (req, res) => {
  ok(res, await workflow.getRequestWorkflow(actor(req), req.params.publicId));
});

/** POST /api/v1/requests/:publicId/workflow — transmission / validation signée. */
requestsRouter.post(
  '/:publicId/workflow',
  validate(
    z.object({
      stage: z.enum(['agent_review', 'ops_review', 'finance_review']),
      action: z.enum(['transmit', 'validate', 'reject', 'return', 'examine']),
      note: z.string().trim().max(1000).optional(),
      signatureName: z.string().trim().max(120).optional(),
      signatureImage: z.string().max(400_000).optional(),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await workflow.submitWorkflowStep(actor(req), req.params.publicId, {
        ...req.body,
        actorRoles: Array.from(req.auth?.roles ?? []),
      }),
      undefined,
      201,
    );
  },
);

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
