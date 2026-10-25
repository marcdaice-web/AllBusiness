import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './missions.service.js';

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const missionsRouter = Router();

missionsRouter.use(authenticate);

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
  commissionRatePct: z.number().min(0).max(100).optional(),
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

/** GET /api/v1/missions/:publicId — dossier complet (§3.1) */
missionsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getMissionDetail(actor(req), req.params.publicId));
});

const orderAction = z.object({ reason: z.string().trim().max(500).optional() });

/** POST /api/v1/missions/:publicId/send-order — envoi de l'ordre (§8.3) */
missionsRouter.post(
  '/:publicId/send-order',
  requirePermission('mission.send_order'),
  async (req, res) => {
    ok(res, await service.sendOrder(actor(req), req.params.publicId));
  },
);

/** POST /api/v1/missions/:publicId/respond — acceptation / refus (§8.4) */
missionsRouter.post(
  '/:publicId/respond',
  validate(z.object({ decision: z.enum(['accept', 'decline']), reason: z.string().trim().max(500).optional() })),
  async (req, res) => {
    const { decision, reason } = req.body;
    ok(res, await service.respondToOrder(actor(req), req.params.publicId, decision, reason));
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
