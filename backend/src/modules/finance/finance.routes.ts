import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './finance.service.js';
import { renderTablePdf } from '../exports/exports.render.js';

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

/** GET /api/v1/finance/commission-rates — barème officiel des commissions, en lecture
 *  seule pour tous les comptes connectés (le vendeur consulte le taux applicable). */
financeRouter.get('/commission-rates', async (_req, res) => {
  ok(res, await service.listCommissionRates());
});

const commissionRateSchema = z.object({
  sector: z.string().trim().min(1).max(120),
  category: z.string().trim().max(120).optional().nullable(),
  subcategory: z.string().trim().max(120).optional().nullable(),
  ratePct: z.number().min(0).max(100),
  minAmount: z.number().int().min(0).optional().nullable(),
  maxAmount: z.number().int().min(0).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  status: z.enum(['active', 'inactive']).optional(),
});

/** POST /api/v1/finance/commission-rates — ajout d'une ligne du barème. */
financeRouter.post(
  '/commission-rates',
  requirePermission('commission.manage'),
  validate(commissionRateSchema),
  async (req, res) => {
    ok(res, await service.createCommissionRate(req.body), undefined, 201);
  },
);

/** PATCH /api/v1/finance/commission-rates/:id — modification d'une ligne du barème. */
financeRouter.patch(
  '/commission-rates/:id',
  requirePermission('commission.manage'),
  validate(commissionRateSchema),
  async (req, res) => {
    ok(res, await service.updateCommissionRate(Number(req.params.id), req.body));
  },
);

/** DELETE /api/v1/finance/commission-rates/:id — retrait d'une ligne du barème. */
financeRouter.delete('/commission-rates/:id', requirePermission('commission.manage'), async (req, res) => {
  ok(res, await service.deleteCommissionRate(Number(req.params.id)));
});

/** GET /api/v1/finance/commission-rates/model.pdf — modèle PDF du barème. */
financeRouter.get('/commission-rates/model.pdf', requirePermission('commission.manage'), async (req, res) => {
  const sectorFilter = req.query.sector === 'prestataires' ? 'Prestataires' : req.query.sector === 'vendeurs' ? 'Vendeurs' : undefined;
  const rows = (await service.listCommissionRates()) as Record<string, unknown>[];
  const filtered = sectorFilter ? rows.filter((r) => String(r.sector ?? '') === sectorFilter) : rows;
  const table = {
    title: `Modèle de barème — ${sectorFilter ?? 'Tous'}`,
    subtitle: `Généré le ${new Date().toLocaleString('fr-FR')} — ALL BUSINESS`,
    headers: ['N°', 'Secteur', 'Sous-secteur', 'Commission / tarif', 'Description et conditions', 'Statut'],
    rows: filtered.map((r, index) => [
      index + 1,
      r.sector,
      r.subcategory ?? r.category ?? '',
      `${Number(r.rate_pct ?? r.ratePct ?? 0)} %`,
      r.notes ?? '',
      r.status ?? 'active',
    ]),
  };
  const pdf = await renderTablePdf(table as never);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="modele-bareme-${sectorFilter ?? 'tous'}.pdf"`);
  res.send(pdf);
});

/** GET /api/v1/finance/indicators — indicateurs calculés (§12.8, R9) : jamais saisis. */
financeRouter.get('/indicators', requirePermission('dashboard.financial'), async (_req, res) => {
  ok(res, await service.financialIndicators());
});
