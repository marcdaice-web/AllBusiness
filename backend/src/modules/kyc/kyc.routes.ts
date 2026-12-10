import { Router } from 'express';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { upload } from '../../common/middlewares/upload.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { audit } from '../../common/utils/audit.js';
import * as service from './kyc.service.js';

const actor = (req: {
  auth?: { id: number; publicId: string; accountType?: string; permissions: Set<string> };
}): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const kycRouter = Router();

const submitSchema = z.object({
  /** Conservé pour compatibilité : le TYPE DE DOSSIER est déduit côté serveur du compte
   *  authentifié (§6.2) — un client ne peut pas se déclarer « entreprise » par une requête. */
  accountType: z.enum(['individual', 'company', 'provider']).optional(),
  documents: z
    .array(
      z.object({
        documentType: z.string().trim().min(2).max(60),
        filePublicId: z.string().trim().min(3).max(60).optional(),
      }),
    )
    .max(10)
    .optional(),
  /** Variante entreprise (§6.2) : RCCM et NIU exigés pour un dossier de société. */
  rccm: z.string().trim().min(4).max(60).optional(),
  niu: z.string().trim().min(6).max(60).optional(),
  /** Métadonnées de la pièce d'identité (client particulier). */
  identity: z
    .object({
      documentType: z.string().trim().min(2).max(60),
      documentNumber: z.string().trim().min(2).max(60),
      issuedAt: z.string().trim().max(20).optional(),
      expiresAt: z.string().trim().max(20).optional(),
      country: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      address: z.string().trim().max(200).optional(),
    })
    .optional(),
});

/** POST /api/v1/kyc/submit — soumission d'un dossier (§6.2) */
kycRouter.post('/submit', authenticate, requirePermission('kyc.submit'), validate(submitSchema), async (req, res) => {
  ok(res, await service.submitCase(actor(req), req.body), undefined, 201);
});

/** GET /api/v1/kyc/me — statut de son dossier (§4.5, §4.2) */
kycRouter.get('/me', authenticate, async (req, res) => {
  ok(res, await service.getOwnCase(actor(req)));
});

/** GET /api/v1/kyc/queue — file des dossiers à examiner (§4.8) */
kycRouter.get(
  '/queue',
  authenticate,
  requirePermission('kyc.view_queue'),
  validate(
    z.object({
      status: z.enum(['pending', 'in_review', 'awaiting_documents', 'approved', 'rejected']).optional(),
      caseType: z.enum(['individual', 'company', 'provider']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
    'query',
  ),
  async (req, res) => {
    const filters = (req as unknown as { validatedQuery: { status?: string; caseType?: string; page: number; pageSize: number } })
      .validatedQuery;
    ok(res, await service.listQueue(filters));
  },
);

/** GET /api/v1/kyc/cases/:publicId — détail + historique des versions (§4.8) */
kycRouter.get('/cases/:publicId', authenticate, async (req, res) => {
  ok(res, await service.getCaseDetail(actor(req), req.params.publicId));
});

const decideSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'awaiting_documents', 'in_review']),
  reason: z.string().trim().max(500).optional(),
});

/** POST /api/v1/kyc/cases/:publicId/decision — accepter / refuser / demander pièces */
kycRouter.post(
  '/cases/:publicId/decision',
  authenticate,
  requirePermission('kyc.review'),
  validate(decideSchema),
  async (req, res) => {
    const { decision, reason } = req.body;
    ok(res, await service.decide(actor(req), req.params.publicId, decision, reason));
  },
);

const observationSchema = z.object({
  note: z.string().trim().min(3).max(1000),
});

/** POST /api/v1/kyc/cases/:publicId/observations — observation interne de l'examinateur */
kycRouter.post(
  '/cases/:publicId/observations',
  authenticate,
  requirePermission('kyc.review'),
  validate(observationSchema),
  async (req, res) => {
    ok(res, await service.addObservation(actor(req), req.params.publicId, req.body.note), undefined, 201);
  },
);

/** POST /api/v1/kyc/cases/:publicId/take-charge — prise en charge par un agent. */
kycRouter.post(
  '/cases/:publicId/take-charge',
  authenticate,
  requirePermission('kyc.review'),
  async (req, res) => {
    ok(res, await service.takeCharge(actor(req), req.params.publicId));
  },
);

/** POST /api/v1/kyc/cases/:publicId/resume — reprise d'un dossier rejeté (§6.4). */
kycRouter.post('/cases/:publicId/resume', authenticate, requirePermission('kyc.submit'), async (req, res) => {
  ok(res, await service.resumeRejectedCase(actor(req), req.params.publicId));
});

/** POST /api/v1/kyc/documents — téléversement vers le stockage privé (§6.5, §21.3) */
kycRouter.post(
  '/documents',
  authenticate,
  upload.single('file'),
  async (req, res) => {
    if (!req.file) throw AppError.validation('Aucun fichier reçu');
    const purpose = String(req.body?.purpose ?? 'kyc');
    if (!['kyc', 'payment_proof', 'mission_evidence'].includes(purpose)) {
      throw AppError.validation('Destination de fichier non autorisée');
    }
    const filePublicId = await service.registerUploadedFile(req.auth!.id, purpose, req.file);
    ok(res, { filePublicId }, undefined, 201);
  },
);

/**
 * GET /api/v1/kyc/files/:fileId — accès contrôlé aux documents (§6.5).
 * La simple connaissance de l'identifiant ne suffit pas (§19.2).
 */
kycRouter.get('/files/:fileId', authenticate, async (req, res) => {
  const auth = req.auth!;
  const file = await service.getStoredFile(req.params.fileId);

  const isOwner = file.ownerId === auth.id;
  const allowed =
    isOwner ||
    auth.permissions.has('kyc.view_queue') ||
    auth.permissions.has('audit.view');
  // Un prestataire ne peut voir QUE ses propres pièces : kyc.view_queue reste requis
  // pour les agents ; l'auditeur consulte sans modifier (§4.16).
  if (!allowed) throw AppError.forbidden('Accès au document refusé');

  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', file.path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier manquant sur le stockage privé');

  // Chaque consultation sensible est journalisée (§4.8).
  await audit({
    actorId: auth.id,
    actorLabel: auth.publicId,
    action: 'kyc.document_accessed',
    entityType: 'stored_file',
    entityId: req.params.fileId,
  });

  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.name)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(fullPath);
});
