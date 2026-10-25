import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './payments.service.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const paymentsRouter = Router();

paymentsRouter.use(authenticate);

const registerSchema = z.object({
  missionPublicId: z.string().min(3).max(40),
  scheduleId: z.number().int().positive().optional(),
  amount: z.number().int().positive(),
  method: z.enum(['mtn_momo', 'airtel_money', 'bank_transfer', 'cash', 'other']),
  externalReference: z.string().trim().min(3).max(80).optional(),
  beneficiary: z.enum(['platform', 'provider']).optional(),
  beneficiaryPublicId: z.string().min(3).max(40).optional(),
  proofFileId: z.string().max(40).optional(),
  payerPublicId: z.string().min(3).max(40).optional(),
});

/** POST /api/v1/payments — enregistrement (§9.3) : réf. interne unique, réf. externe anti-doublon. */
paymentsRouter.post('/', requirePermission('payment.register'), validate(registerSchema), async (req, res) => {
  ok(res, await service.registerPayment(actor(req), req.body), undefined, 201);
});

const listQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z.enum(['initiated', 'pending', 'confirmed', 'failed', 'cancelled', 'refunded', 'reconciled']).optional(),
  missionPublicId: z.string().min(3).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/payments — liste (propriété des données respectée, portée « all » si permission). */
paymentsRouter.get('/', validate(listQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;
  ok(res, await service.listPayments(actor(req), filters));
});

/** GET /api/v1/payments/:publicId — détail (validations, commissions, reçus). */
paymentsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getPaymentDetail(actor(req), req.params.publicId));
});

/** POST /api/v1/payments/:publicId/validate — double validation (§4.11, R4) : créateur ≠ second valideur. */
paymentsRouter.post(
  '/:publicId/validate',
  requirePermission('payment.validate'),
  validate(
    z.object({
      action: z.enum(['approve', 'reject']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    const { action, reason } = req.body;
    ok(res, await service.validatePayment(actor(req), req.params.publicId, action, reason));
  },
);

/** POST /api/v1/payments/:publicId/confirm — confirmation atomique (§9.6, R10). */
paymentsRouter.post(
  '/:publicId/confirm',
  requirePermission('payment.confirm'),
  validate(
    z.object({
      mode: z.enum(['automatic', 'manual']).optional(),
      note: z.string().trim().max(1000).optional(),
    }),
  ),
  async (req, res) => {
    const { mode, note } = req.body;
    ok(res, await service.confirmPayment(actor(req), req.params.publicId, { mode, note }));
  },
);

/** POST /api/v1/payments/:publicId/fail — échec / annulation (§9.4) : jamais comptabilisé. */
paymentsRouter.post(
  '/:publicId/fail',
  validate(
    z.object({
      reason: z.string().trim().min(3).max(500),
      target: z.enum(['failed', 'cancelled']).optional(),
    }),
  ),
  async (req, res) => {
    const { reason, target } = req.body;
    ok(res, await service.failPayment(actor(req), req.params.publicId, reason, target ?? 'failed'));
  },
);

/**
 * POST /api/v1/payments/provider-events — événement opérateur SIMULÉ (§9.5).
 * Aucune intégration MTN/Airtel réelle n'est branchée : cette route rejoue un
 * événement pour valider l'idempotence (R5). Elle n'est jamais présentée comme
 * une intégration marchande réelle.
 */
paymentsRouter.post(
  '/provider-events',
  requirePermission('payment.register'),
  validate(
    z.object({
      provider: z.enum(['mtn', 'airtel', 'manual']),
      externalEventId: z.string().trim().min(3).max(80),
      externalReference: z.string().trim().min(3).max(80),
      amount: z.number().int().positive(),
      status: z.enum(['success', 'failure']),
    }),
  ),
  async (req, res) => {
    ok(res, await service.handleProviderEvent(req.body));
  },
);
