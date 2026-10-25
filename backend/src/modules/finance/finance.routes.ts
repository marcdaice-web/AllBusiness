import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './finance.service.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const financeRouter = Router();

financeRouter.use(authenticate);

/** GET /api/v1/finance/treasury — comptes de trésorerie + soldes calculés (§12.2, R9). */
financeRouter.get('/treasury', requirePermission('finance.balances'), async (req, res) => {
  ok(res, await service.listTreasuryAccounts(actor(req)));
});

const journalQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  missionPublicId: z.string().min(3).max(40).optional(),
  accountId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/** GET /api/v1/finance/journal — journal équilibré débit/crédit (§12.3). */
financeRouter.get('/journal', requirePermission('finance.journal'), validate(journalQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof journalQuery> }).validatedQuery;
  ok(res, await service.listJournal(actor(req), filters));
});

/** POST /api/v1/finance/transfers — dépôt / retrait (§12.6) : double validation au-dessus du seuil. */
financeRouter.post(
  '/transfers',
  requirePermission('finance.transfer'),
  validate(
    z.object({
      fromAccountCode: z.string().trim().max(20).optional(),
      toAccountCode: z.string().trim().max(20).optional(),
      amount: z.number().int().positive(),
      motif: z.string().trim().min(3).max(500),
      proofFileId: z.string().max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.prepareTransfer(actor(req), req.body), undefined, 201);
  },
);

/** GET /api/v1/finance/transfers — historique des dépôts / retraits. */
financeRouter.get('/transfers', requirePermission('finance.transfer'), async (req, res) => {
  ok(res, await service.listTransfers(actor(req)));
});

/** POST /api/v1/finance/transfers/:publicId/validate — double validation (R4). */
financeRouter.post(
  '/transfers/:publicId/validate',
  requirePermission('finance.transfer'),
  validate(
    z.object({
      action: z.enum(['approve', 'reject']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    const { action, reason } = req.body;
    ok(res, await service.validateTransfer(actor(req), req.params.publicId, action, reason));
  },
);

/** POST /api/v1/finance/transfers/:publicId/execute — exécution : écritures équilibrées (§12.6). */
financeRouter.post('/transfers/:publicId/execute', requirePermission('finance.transfer'), async (req, res) => {
  ok(res, await service.executeTransfer(actor(req), req.params.publicId));
});

/** POST /api/v1/finance/reconciliations — rapprochement (§12.7) : l'écart est conservé. */
financeRouter.post(
  '/reconciliations',
  requirePermission('finance.reconcile'),
  validate(
    z.object({
      accountCode: z.string().trim().min(1).max(20),
      observedBalance: z.number().int(),
      observations: z.string().trim().max(1000).optional(),
      proofFileId: z.string().max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.reconcile(actor(req), req.body), undefined, 201);
  },
);

/** GET /api/v1/finance/reconciliations — historique des rapprochements. */
financeRouter.get('/reconciliations', requirePermission('finance.reconcile'), async (_req, res) => {
  ok(res, await service.listReconciliations());
});

/** GET /api/v1/finance/indicators — indicateurs calculés (§12.8, R9) : jamais saisis. */
financeRouter.get('/indicators', requirePermission('dashboard.financial'), async (_req, res) => {
  ok(res, await service.financialIndicators());
});
