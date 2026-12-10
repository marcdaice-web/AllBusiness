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

/** Fenêtre d'évolution affichée par les courbes du tableau de bord. */
const SERIES_DAYS = 14;

interface Evolution {
  labels: string[];
  values: number[];
  /** Cumul de la fenêtre précédente de même longueur (tendance réelle). */
  previous: number | null;
  total: number;
}

/** Date clé (AAAA-MM-JJ) des N derniers jours, du plus ancien à aujourd'hui. */
function dayKeys(days: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return keys;
}

function shortLabel(key: string): string {
  const [, m, d] = key.split('-');
  return `${d}/${m}`;
}

/**
 * Série quotidienne calculée depuis une table source (R9 : rien n'est saisi).
 * `select` vaut COUNT(*) ou SUM(<colonne>) ; la période précédente sert de comparaison.
 */
async function buildEvolution(opts: {
  table: string;
  dateColumn: string;
  select?: string;
  where?: string;
  days?: number;
}): Promise<Evolution> {
  const { table, dateColumn, select = 'COUNT(*)', where = '', days = SERIES_DAYS } = opts;
  const keys = dayKeys(days);
  const rows = await query<{ d: string; n: number | string }[]>(
    `SELECT DATE_FORMAT(${dateColumn}, '%Y-%m-%d') AS d, ${select} AS n
     FROM ${table}
     WHERE ${dateColumn} >= DATE_SUB(CURDATE(), INTERVAL ? DAY)${where ? ` AND ${where}` : ''}
     GROUP BY DATE_FORMAT(${dateColumn}, '%Y-%m-%d')`,
    [days - 1],
  );
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(r.d, Number(r.n));
  const values = keys.map((k) => byDay.get(k) ?? 0);

  // Comparaison sur la fenêtre précédente de même longueur : agrégat sûr
  // (COUNT(*) ou COALESCE(SUM(col), 0)) — jamais d'expression non agrégée.
  const previousSelect = select.startsWith('SUM(')
    ? `COALESCE(SUM(${select.slice(4, -1)}), 0)`
    : 'COUNT(*)';
  const previous = await queryOne<{ n: number | string }>(
    `SELECT ${previousSelect} AS n
     FROM ${table}
     WHERE ${dateColumn} >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       AND ${dateColumn} < DATE_SUB(CURDATE(), INTERVAL ? DAY)${where ? ` AND ${where}` : ''}`,
    [days * 2 - 1, days - 1],
  );

  return {
    labels: keys.map(shortLabel),
    values,
    previous: previous ? Number(previous.n) : null,
    total: values.reduce((a, b) => a + b, 0),
  };
}

/**
 * GET /api/v1/dashboard/operational — indicateurs CALCULÉS (§15.1, R9) :
 * aucun montant n'est saisi, tout vient des tables sources.
 */
dashboardRouter.get('/operational', requirePermission('dashboard.operational'), async (_req, res) => {
  const [requestsByStatus, missionsByStatus, kycByStatus, pendingTickets, providersEligible, late, requestsEvolution, missionsEvolution] =
    await Promise.all([
      countBy('SELECT status AS label, COUNT(*) AS n FROM service_requests GROUP BY status'),
      countBy('SELECT status AS label, COUNT(*) AS n FROM missions GROUP BY status'),
      countBy('SELECT status AS label, COUNT(*) AS n FROM kyc_cases GROUP BY status'),
      queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM support_tickets WHERE status IN ('open','in_progress')`),
      queryOne<{ n: number }>(
        `SELECT COUNT(DISTINCT m.provider_user_id) AS n FROM missions m
         WHERE m.status NOT IN ('cancelled','refused')`,
      ),
      queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM missions
         WHERE end_date < CURDATE() AND status NOT IN ('completed','closed','cancelled','refused')`,
      ),
      buildEvolution({ table: 'service_requests', dateColumn: 'created_at' }),
      buildEvolution({ table: 'missions', dateColumn: 'created_at' }),
    ]);

  ok(res, {
    requestsByStatus,
    missionsByStatus,
    kycByStatus,
    openTickets: Number(pendingTickets?.n ?? 0),
    activeProviders: Number(providersEligible?.n ?? 0),
    lateMissions: Number(late?.n ?? 0),
    evolution: { requests: requestsEvolution, missions: missionsEvolution },
    generatedAt: new Date().toISOString(),
  });
});

/**
 * GET /api/v1/dashboard/financial — indicateurs financiers (§15.2, R9) :
 * encaissements, commissions, reversements calculés depuis les écritures.
 */
dashboardRouter.get('/financial', requirePermission('dashboard.financial'), async (_req, res) => {
  const [indicators, volumeEvolution] = await Promise.all([
    financialIndicators(),
    buildEvolution({
      table: 'payments',
      dateColumn: 'COALESCE(confirmed_at, created_at)',
      select: 'SUM(amount)',
      where: "status IN ('confirmed','reconciled')",
    }),
  ]);
  const commissionRate = await getSetting('commission_rate_pct');
  const thresholdRaw = await getSetting('dual_validation_threshold');
  ok(res, {
    ...indicators,
    evolution: { volume: volumeEvolution },
    settings: {
      commissionRatePct: commissionRate ?? '5',
      dualValidationThreshold: thresholdRaw ?? '500000',
    },
    generatedAt: new Date().toISOString(),
  });
});


/**
 * GET /api/v1/dashboard/admin — indicateurs de l'administrateur principal.
 * Répartition des comptes, des demandes et des missions, suivi des acomptes
 * et activités récentes : tout est calculé depuis les tables sources (R9).
 */
dashboardRouter.get('/admin', requirePermission('users.manage'), async (req, res) => {
  const requestedDays = Number(req.query.days);
  const days = [7, 14, 30, 90].includes(requestedDays) ? requestedDays : SERIES_DAYS;
  const [usersByType, requestsByStatus, missionsByStatus, publications, depositSplit, recent, requestsEvolution, missionsEvolution] =
    await Promise.all([
      countBy("SELECT account_type AS label, COUNT(*) AS n FROM users u WHERE u.status <> 'deleted' AND NOT (u.account_type = 'internal' AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = 'admin')) GROUP BY account_type"),
      countBy('SELECT status AS label, COUNT(*) AS n FROM service_requests GROUP BY status'),
      countBy('SELECT status AS label, COUNT(*) AS n FROM missions GROUP BY status'),
      countBy('SELECT status AS label, COUNT(*) AS n FROM products GROUP BY status'),
      countBy(
        `SELECT CASE
                  WHEN EXISTS (
                    SELECT 1 FROM payments p
                    JOIN payment_schedules s ON s.id = p.schedule_id
                    WHERE p.mission_id = m.id AND p.status = 'confirmed' AND s.kind = 'deposit'
                  ) THEN 'settled'
                  ELSE 'pending'
                END AS label,
                COUNT(*) AS n
         FROM missions m
         WHERE m.deposit_amount > 0
         GROUP BY label`,
      ),
      query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.public_id AS actor_public_id
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.id DESC LIMIT 3`,
      ),
      buildEvolution({ table: 'service_requests', dateColumn: 'created_at', days }),
      buildEvolution({ table: 'missions', dateColumn: 'created_at', days }),
    ]);

  const totals = await queryOne<{
    users: number; requests: number; missions: number; providers: number;
    active: number; internal: number; suspended: number; kycPending: number; publicationsPending: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM users) AS users,
       (SELECT COUNT(*) FROM service_requests) AS requests,
       (SELECT COUNT(*) FROM missions) AS missions,
       (SELECT COUNT(*) FROM users WHERE account_type = 'provider') AS providers,
       (SELECT COUNT(*) FROM users WHERE status = 'active') AS active,
       (SELECT COUNT(*) FROM users u WHERE u.account_type = 'internal' AND u.status <> 'deleted'
         AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = 'admin')) AS internal,
       (SELECT COUNT(*) FROM users WHERE status = 'suspended') AS suspended,
       (SELECT COUNT(*) FROM internal_kyc_reviews WHERE status IN ('pending','in_review')) AS kycPending,
       (SELECT COUNT(*) FROM products WHERE status = 'pending_review') AS publicationsPending`,
  );

  ok(res, {
    totals: {
      users: Number(totals?.users ?? 0),
      requests: Number(totals?.requests ?? 0),
      missions: Number(totals?.missions ?? 0),
      providers: Number(totals?.providers ?? 0),
      activeUsers: Number(totals?.active ?? 0),
      internalUsers: Number(totals?.internal ?? 0),
      suspendedAccounts: Number(totals?.suspended ?? 0),
      kycPending: Number(totals?.kycPending ?? 0),
      publicationsPending: Number(totals?.publicationsPending ?? 0),
    },
    usersByType,
    requestsByStatus,
    missionsByStatus,
    publications,
    deposits: {
      settled: Number(depositSplit.settled ?? 0),
      pending: Number(depositSplit.pending ?? 0),
    },
    recent: (recent as unknown[]).map((row) => {
      const r = row as { id: number; action: string; entity_type: string | null; entity_id: string | null; created_at: string; actor_public_id: string | null };
      return {
        id: r.id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        createdAt: r.created_at,
        actorPublicId: r.actor_public_id,
      };
    }),
    evolution: { requests: requestsEvolution, missions: missionsEvolution },
    generatedAt: new Date().toISOString(),
  });
});
