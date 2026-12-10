import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './payouts.service.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const payoutsRouter = Router();

payoutsRouter.use(authenticate);

/** POST /api/v1/payouts — préparation du reversement (§10.3) : dû calculé côté serveur. */
payoutsRouter.post(
  '/',
  requirePermission('payout.prepare'),
  validate(
    z.object({
      missionPublicId: z.string().min(3).max(40),
      amount: z.number().int().positive().optional(),
      method: z.enum(['mtn_momo', 'airtel_money', 'bank_transfer', 'cash', 'other']),
      externalReference: z.string().trim().min(3).max(80).optional(),
      proofFileId: z.string().max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.preparePayout(actor(req), req.body), undefined, 201);
  },
);

const listQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z.string().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/payouts — liste des reversements. */
payoutsRouter.get('/', validate(listQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;
  ok(res, await service.listPayouts(actor(req), filters));
});

const validationSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
});

/** POST /api/v1/payouts/:publicId/validate — double validation (R4). */
payoutsRouter.post(
  '/:publicId/validate',
  requirePermission('payout.validate'),
  validate(validationSchema),
  async (req, res) => {
    const { action, reason } = req.body;
    ok(res, await service.validatePayout(actor(req), req.params.publicId, action, reason));
  },
);

/** POST /api/v1/payouts/:publicId/examine — ouvre l'examen sans valider le reversement. */
payoutsRouter.post('/:publicId/examine', requirePermission('payout.validate'), async (req, res) => {
  ok(res, await service.examinePayout(actor(req), req.params.publicId));
});

/** POST /api/v1/payouts/:publicId/pay — exécution (§10.3) : trésorerie et dette diminuent ensemble.
 *  La référence de transaction confirme le paiement réellement effectué. */
payoutsRouter.post(
  '/:publicId/pay',
  validate(
    z.object({
      externalReference: z.string().trim().min(3).max(80).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.payPayout(actor(req), req.params.publicId, req.body.externalReference));
  },
);

/** POST /api/v1/payouts/:publicId/fail — échec tracé (§10.3). */
payoutsRouter.post(
  '/:publicId/fail',
  validate(z.object({ reason: z.string().trim().min(3).max(500) })),
  async (req, res) => {
    ok(res, await service.failPayout(actor(req), req.params.publicId, req.body.reason));
  },
);

/* ---------------- Remboursements (§10.4) — écritures de correction, jamais de suppression ---------------- */

/** POST /api/v1/payouts/refunds — préparation d'un remboursement. */
payoutsRouter.post(
  '/refunds',
  requirePermission('payment.refund'),
  validate(
    z.object({
      paymentPublicId: z.string().min(3).max(40),
      amount: z.number().int().positive().optional(),
      reason: z.string().trim().min(3).max(500),
    }),
  ),
  async (req, res) => {
    ok(res, await service.prepareRefund(actor(req), req.body), undefined, 201);
  },
);

/** GET /api/v1/payouts/refunds — liste des remboursements. */
payoutsRouter.get(
  '/refunds',
  validate(
    z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
    'query',
  ),
  async (req, res) => {
    const { page, pageSize } = (req as unknown as { validatedQuery: { page: number; pageSize: number } })
      .validatedQuery;
    ok(res, await service.listRefunds(actor(req), { page, pageSize }));
  },
);

/** POST /api/v1/payouts/refunds/:publicId/validate — double validation (R4). */
payoutsRouter.post(
  '/refunds/:publicId/validate',
  requirePermission('payment.validate'),
  validate(validationSchema),
  async (req, res) => {
    const { action, reason } = req.body;
    ok(res, await service.validateRefund(actor(req), req.params.publicId, action, reason));
  },
);

/** POST /api/v1/payouts/refunds/:publicId/process — exécution : écritures inverses liées (R6). */
payoutsRouter.post('/refunds/:publicId/process', async (req, res) => {
  ok(res, await service.processRefund(actor(req), req.params.publicId));
});
