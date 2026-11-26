import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './missions.service.js';
import { renderMissionOrderPdf } from './missions.pdf.js';
import { readActiveTemplate, renderTemplateWord, saveTemplate } from './mission-template.service.js';

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const missionsRouter = Router();

missionsRouter.use(authenticate);

const templateSchema = z.object({
  intro: z.string().trim().min(10).max(2000),
  paymentTerms: z.string().trim().min(5).max(2000),
  obligations: z.string().trim().min(5).max(2000),
  startConditions: z.string().trim().min(5).max(2000),
  closureConditions: z.string().trim().min(5).max(2000),
  incidentTerms: z.string().trim().min(5).max(2000),
  footerNote: z.string().trim().min(5).max(1000),
  agentBlockTitle: z.string().trim().min(3).max(160),
  agentSignatureLabel: z.string().trim().min(3).max(160),
  providerBlockTitle: z.string().trim().min(3).max(160),
  providerSignatureLabel: z.string().trim().min(3).max(160),
});

/** Modèle d'ordre de mission — lecture par les acteurs habilités. */
missionsRouter.get(
  '/order-template',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    ok(res, await readActiveTemplate());
  },
);

/** Modèle Word (.doc) — ouvrable et modifiable dans Microsoft Word. */
missionsRouter.get(
  '/order-template/word',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    const current = await readActiveTemplate();
    const file = renderTemplateWord(current);
    res.setHeader('Content-Type', 'application/msword; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="modele-ordre-mission-all-business.doc"');
    res.send(file);
  },
);

/** Enregistrement du modèle complété par le responsable des opérations. */
missionsRouter.put(
  '/order-template',
  requirePermission('mission.manage_template'),
  validate(templateSchema),
  async (req, res) => {
    ok(res, await saveTemplate(actor(req), req.body));
  },
);

const createSchema = z.object({
  requestPublicId: z.string().min(3).max(40),
  providerPublicId: z.string().min(3).max(40),
  title: z.string().trim().min(4).max(160).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  location: z.string().trim().min(2).max(200).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  amount: z.number().int().positive(),
  depositAmount: z.number().int().min(0).optional(),
  depositPct: z.number().min(0).max(100).optional(),
  // Commission ALL BUSINESS : de 5 % à 30 % maximum, par pas de 5 % (consigne 08/11).
  commissionRatePct: z
    .number()
    .min(5, 'La commission minimale est de 5 %')
    .max(30, 'La commission maximale est de 30 %')
    .refine((value) => value % 5 === 0, 'La commission doit être un multiple de 5 %')
    .optional(),
  obligations: z.string().max(2000).optional(),
  paymentTerms: z.string().max(2000).optional(),
  startConditions: z.string().max(2000).optional(),
  closureConditions: z.string().max(2000).optional(),
  incidentTerms: z.string().max(2000).optional(),
});

/** POST /api/v1/missions — création de l'ordre de mission (§8.3, R1) */
missionsRouter.post('/', validate(createSchema), async (req, res) => {
  ok(res, await service.createMission(actor(req), req.body), undefined, 201);
});

const listQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z
    .enum([
      'draft_order', 'order_sent', 'accepted', 'refused', 'deposit_pending', 'in_progress',
      'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed', 'cancelled',
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/missions — liste selon la propriété des données */
missionsRouter.get('/', validate(listQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;
  ok(res, await service.listMissions(actor(req), filters));
});

/** GET /api/v1/missions/orders — registre lisible des ordres et signatures. */
missionsRouter.get('/orders', async (req, res) => {
  ok(res, await service.listMissionOrders(actor(req)));
});

/** GET /api/v1/missions/:publicId/order.pdf — ordre de mission PDF (scénario 3). */
missionsRouter.get('/:publicId/order.pdf', async (req, res) => {
  const document = await service.getMissionOrderDocument(actor(req), req.params.publicId);
  const pdf = await renderMissionOrderPdf(document as never);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="ordre-mission-${req.params.publicId}.pdf"`,
  );
  res.send(pdf);
});

/** GET /api/v1/missions/:publicId — dossier complet (§3.1) */
missionsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getMissionDetail(actor(req), req.params.publicId));
});

const orderAction = z.object({ reason: z.string().trim().max(500).optional() });

/** POST /api/v1/missions/:publicId/send-order — envoi de l'ordre (§8.3) */
missionsRouter.post(
  '/:publicId/send-order',
  requirePermission('mission.send_order'),
  validate(z.object({ signatureName: z.string().trim().min(3).max(160) })),
  async (req, res) => {
    ok(res, await service.sendOrder(actor(req), req.params.publicId, req.body.signatureName));
  },
);

/** POST /api/v1/missions/:publicId/respond — acceptation / refus (§8.4) */
missionsRouter.post(
  '/:publicId/respond',
  validate(
    z.object({
      decision: z.enum(['accept', 'decline']),
      reason: z.string().trim().max(500).optional(),
      signatureName: z.string().trim().min(3).max(160).optional(),
    }),
  ),
  async (req, res) => {
    const { decision, reason, signatureName } = req.body;
    ok(res, await service.respondToOrder(actor(req), req.params.publicId, decision, reason, signatureName));
  },
);

/** POST /api/v1/missions/:publicId/start — démarrage bloqué sans acompte (§8.5, R2) */
missionsRouter.post('/:publicId/start', validate(z.object({ note: z.string().max(2000).optional() })), async (req, res) => {
  ok(res, await service.startMission(actor(req), req.params.publicId, req.body.note));
});

/** POST /api/v1/missions/:publicId/evidences — preuves d'exécution (§8.6) */
missionsRouter.post(
  '/:publicId/evidences',
  validate(
    z.object({
      kind: z.enum(['progress', 'issue', 'end_proof']),
      note: z.string().max(2000).optional(),
      storedFileId: z.string().max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.addEvidence(actor(req), req.params.publicId, req.body), undefined, 201);
  },
);

/** POST /api/v1/missions/:publicId/end — fin de prestation (§8.6) */
missionsRouter.post('/:publicId/end', async (req, res) => {
  ok(res, await service.endMission(actor(req), req.params.publicId));
});

/** POST /api/v1/missions/:publicId/confirm — confirmation client (§8.7) */
missionsRouter.post(
  '/:publicId/confirm',
  validate(
    z.object({
      outcome: z.enum(['confirmed', 'issue']),
      note: z.string().trim().max(2000).optional(),
    }),
  ),
  async (req, res) => {
    const { outcome, note } = req.body;
    ok(res, await service.confirmExecution(actor(req), req.params.publicId, outcome, note));
  },
);

/** DELETE /api/v1/missions/:publicId/history — vider l'historique (supervision). */
missionsRouter.delete(
  '/:publicId/history',
  requirePermission('mission.view_all'),
  async (req, res) => {
    ok(res, await service.deleteMissionHistory(actor(req), req.params.publicId));
  },
);

/** DELETE /api/v1/missions/:publicId/history/:historyId — supprimer une ligne. */
missionsRouter.delete(
  '/:publicId/history/:historyId',
  requirePermission('mission.view_all'),
  async (req, res) => {
    const historyId = Number(req.params.historyId);
    if (!Number.isInteger(historyId) || historyId <= 0) return ok(res, { deleted: 0 });
    ok(res, await service.deleteMissionHistory(actor(req), req.params.publicId, historyId));
  },
);

/** PATCH /api/v1/missions/:publicId/status — attente / annulation / clôture (§8.8) */
missionsRouter.patch(
  '/:publicId/status',
  validate(
    z.object({
      status: z.enum(['on_hold', 'cancelled', 'closed', 'in_progress']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    const { status, reason } = req.body;
    ok(res, await service.changeMissionStatus(actor(req), req.params.publicId, status, reason));
  },
);
