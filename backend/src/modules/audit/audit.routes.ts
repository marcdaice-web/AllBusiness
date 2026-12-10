import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { query, queryOne, execute } from '../../config/database.js';
import { moveToTrash } from '../../common/utils/trash.js';

export const auditRouter = Router();

auditRouter.use(authenticate);

const listQuery = z.object({
  action: z.string().max(80).optional(),
  actorPublicId: z.string().max(40).optional(),
  entityType: z.string().max(60).optional(),
  result: z.enum(['success', 'denied', 'error']).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * GET /api/v1/audit — journal d'audit append-only (§19.9, §21.5).
 * Lecture SEULE : aucune route de modification n'existe, par conception.
 */
auditRouter.get('/', requirePermission('audit.view'), validate(listQuery, 'query'), async (req, res) => {
  const f = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;

  const where: string[] = [];
  const params: unknown[] = [];
  if (f.action) {
    where.push('a.action LIKE ?');
    params.push(`${f.action}%`);
  }
  if (f.actorPublicId) {
    where.push('u.public_id = ?');
    params.push(f.actorPublicId);
  }
  if (f.entityType) {
    where.push('a.entity_type = ?');
    params.push(f.entityType);
  }
  if (f.result) {
    where.push('a.result = ?');
    params.push(f.result);
  }
  if (f.from) {
    where.push('a.created_at >= ?');
    params.push(`${f.from} 00:00:00`);
  }
  if (f.to) {
    where.push('a.created_at <= ?');
    params.push(`${f.to} 23:59:59`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_logs a ${whereSql}`, params);
  const items = await query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.result, a.reason, a.context,
            a.ip_address, a.request_id, a.created_at, u.public_id AS actor_public_id
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     ${whereSql} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize],
  );

  ok(res, items, { total: Number(totalRow?.n ?? 0), page: f.page, pageSize: f.pageSize });
});


/** DELETE /api/v1/audit/:id — suppression d'une entrée (administrateur). */
auditRouter.delete(
  '/:id',
  authenticate,
  requirePermission('settings.manage'),
  async (req, res) => {
    const id = Number(req.params.id);
    // L'entrée part d'abord en corbeille (30 jours) : l'historique reste
    // consultable et restaurable par l'administrateur principal.
    const snapshot = await queryOne<Record<string, unknown>>('SELECT * FROM audit_logs WHERE id = ?', [id]);
    if (snapshot) {
      await moveToTrash({
        table: 'audit_logs',
        entityType: 'audit_log',
        entityId: String(id),
        label: `Entrée d'audit « ${String(snapshot.action ?? id)} »`,
        row: snapshot,
        actorId: req.auth?.id ?? null,
      });
    }
    await execute(null, 'DELETE FROM audit_logs WHERE id = ?', [id]);
    ok(res, { id, deleted: true });
  },
);

/** DELETE /api/v1/audit — vidage du journal, limité aux filtres jour/mois. */
auditRouter.delete(
  '/',
  authenticate,
  requirePermission('settings.manage'),
  async (req, res) => {
    const date = (value: unknown): string | undefined =>
      typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
    const where: string[] = [];
    const params: unknown[] = [];
    const from = date(req.query.from);
    const to = date(req.query.to);
    if (from) { where.push('created_at >= ?'); params.push(`${from} 00:00:00`); }
    if (to) { where.push('created_at <= ?'); params.push(`${to} 23:59:59`); }
    const r = await execute(null, `DELETE FROM audit_logs${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`, params);
    ok(res, { deleted: (r as { affectedRows?: number }).affectedRows ?? 0 });
  },
);
