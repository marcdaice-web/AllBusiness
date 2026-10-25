import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { query, queryOne } from '../../config/database.js';
import { financialIndicators } from '../finance/finance.service.js';
import { getSetting } from '../../common/utils/settings.js';

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

const countBy = async (sql: string, params: unknown[] = []): Promise<Record<string, number>> => {
  const rows = await query<{ label: string; n: number }[]>(sql, params);
  const out: Record<string, number> = {};
  for (const r of rows) out[r.label] = Number(r.n);
  return out;
};

/**
 * GET /api/v1/dashboard/operational — indicateurs CALCULÉS (§15.1, R9) :
 * aucun montant n'est saisi, tout vient des tables sources.
 */
dashboardRouter.get('/operational', requirePermission('dashboard.operational'), async (_req, res) => {
  const [requestsByStatus, missionsByStatus, kycByStatus, pendingTickets, providersEligible] = await Promise.all([
    countBy('SELECT status AS label, COUNT(*) AS n FROM service_requests GROUP BY status'),
    countBy('SELECT status AS label, COUNT(*) AS n FROM missions GROUP BY status'),
    countBy('SELECT status AS label, COUNT(*) AS n FROM kyc_cases GROUP BY status'),
    queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM support_tickets WHERE status IN ('open','in_progress')`),
    queryOne<{ n: number }>(
      `SELECT COUNT(DISTINCT m.provider_user_id) AS n FROM missions m
       WHERE m.status NOT IN ('cancelled','refused')`,
    ),
  ]);

  ok(res, {
    requestsByStatus,
    missionsByStatus,
    kycByStatus,
    openTickets: Number(pendingTickets?.n ?? 0),
    activeProviders: Number(providersEligible?.n ?? 0),
    generatedAt: new Date().toISOString(),
  });
});

/**
 * GET /api/v1/dashboard/financial — indicateurs financiers (§15.2, R9) :
 * encaissements, commissions, reversements calculés depuis les écritures.
 */
dashboardRouter.get('/financial', requirePermission('dashboard.financial'), async (_req, res) => {
  const indicators = await financialIndicators();
  const commissionRate = await getSetting('commission_rate_pct');
  const thresholdRaw = await getSetting('dual_validation_threshold');
  ok(res, {
    ...indicators,
    settings: {
      commissionRatePct: commissionRate ?? '5',
      dualValidationThreshold: thresholdRaw ?? '500000',
    },
    generatedAt: new Date().toISOString(),
  });
});
