// Historique des opérations — journal personnel des acteurs internes (09/11).
// Chaque compte ne consulte et ne supprime QUE ses propres opérations : le
// filtrage par utilisateur est fait côté serveur, jamais depuis l'interface.
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { toCamel } from '../../common/utils/normalize.js';
import { renderTablePdf } from '../exports/exports.render.js';

export const operationsRouter = Router();
operationsRouter.use(authenticate);

const filtersSchema = z.object({
  mode: z.enum(['day', 'month', 'all']).default('day'),
  /** Jour au format AAAA-MM-JJ (mode « day »). */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Mois au format AAAA-MM (mode « month »). */
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
});

type Filters = z.infer<typeof filtersSchema>;

const today = (): string => new Date().toISOString().slice(0, 10);
const currentMonth = (): string => new Date().toISOString().slice(0, 7);

function buildWhere(userId: number, filters: Filters): { sql: string; params: unknown[] } {
  const where = ['user_id = ?'];
  const params: unknown[] = [userId];
  if (filters.mode === 'day') {
    where.push('DATE(created_at) = ?');
    params.push(filters.date ?? today());
  } else if (filters.mode === 'month') {
    where.push("DATE_FORMAT(created_at, '%Y-%m') = ?");
    params.push(filters.month ?? currentMonth());
  }
  return { sql: where.join(' AND '), params };
}

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatDate(value: unknown): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : DATE_TIME.format(date);
}

/** GET /api/v1/operations — mes opérations, filtrables par jour ou par mois. */
operationsRouter.get('/', validate(filtersSchema, 'query'), async (req, res) => {
  const auth = req.auth!;
  const filters = (req as unknown as { validatedQuery: Filters }).validatedQuery;
  const { sql, params } = buildWhere(auth.id, filters);
  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM user_operations WHERE ${sql}`,
    params,
  );
  const items = await query(
    `SELECT id, action, label, entity_type, entity_id, details, created_at
     FROM user_operations WHERE ${sql}
     ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  ok(res, {
    items: toCamel(items),
    total: Number(totalRow?.n ?? 0),
    mode: filters.mode,
    date: filters.date ?? today(),
    month: filters.month ?? currentMonth(),
  });
});

/** DELETE /api/v1/operations/:id — suppression d'une de MES opérations. */
operationsRouter.delete('/:id', async (req, res) => {
  const auth = req.auth!;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest('Identifiant invalide');
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM user_operations WHERE id = ? AND user_id = ?',
    [id, auth.id],
  );
  if (!existing) throw AppError.notFound('Opération introuvable');
  await execute(null, 'DELETE FROM user_operations WHERE id = ? AND user_id = ?', [id, auth.id]);
  ok(res, { deleted: true, id });
});

/** DELETE /api/v1/operations — purge de MES opérations (après confirmation UI). */
operationsRouter.delete('/', async (req, res) => {
  const auth = req.auth!;
  const result = await execute(null, 'DELETE FROM user_operations WHERE user_id = ?', [auth.id]);
  ok(res, { deleted: result.affectedRows });
});

/** GET /api/v1/operations/pdf — export PDF de MON historique filtré. */
operationsRouter.get('/pdf', async (req: Request, res: Response) => {
  const auth = req.auth!;
  const parsed = filtersSchema.safeParse(req.query);
  if (!parsed.success) throw AppError.badRequest('Filtres invalides');
  const filters = parsed.data;
  const { sql, params } = buildWhere(auth.id, filters);
  const rows = await query<Record<string, unknown>[]>(
    `SELECT label, entity_type, entity_id, details, created_at
     FROM user_operations WHERE ${sql} ORDER BY id DESC`,
    params,
  );

  const period =
    filters.mode === 'day'
      ? `Journée du ${filters.date ?? today()}`
      : filters.mode === 'month'
        ? `Mois de ${filters.month ?? currentMonth()}`
        : 'Toutes les opérations';

  const pdf = await renderTablePdf({
    title: 'Historique des opérations',
    subtitle: `${auth.publicId} · ${period} · ${rows.length} opération(s) · Généré le ${new Date().toLocaleString('fr-FR')}`,
    headers: ['Date', 'Opération', 'Ressource', 'Référence', 'Détail'],
    rows: rows.map((r) => {
      let detail = '';
      try {
        const parsedDetails = r.details ? JSON.parse(String(r.details)) as { reason?: string | null; context?: unknown } : null;
        detail = parsedDetails?.reason ?? (parsedDetails?.context ? JSON.stringify(parsedDetails.context) : '');
      } catch {
        detail = String(r.details ?? '');
      }
      return [formatDate(r.created_at), r.label, r.entity_type, r.entity_id, detail];
    }),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="all-business-operations-${(filters.mode === 'month' ? filters.month : filters.date) ?? today()}.pdf"`);
  res.send(pdf);
});
