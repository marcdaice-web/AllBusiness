// Historique des opérations — journal personnel des acteurs internes (09/11).
// Chaque compte ne consulte et ne supprime QUE ses propres opérations : le
// filtrage par utilisateur est fait côté serveur, jamais depuis l'interface.
// La suppression retire la ligne de l'espace de l'agent, mais une copie part dans
// la corbeille administrateur (30 jours) : la traçabilité de la plateforme est
// conservée conformément à la consigne de décembre 2026.
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { toCamel } from '../../common/utils/normalize.js';
import { moveToTrash } from '../../common/utils/trash.js';
import { operationDescription, operationLabel } from '../../common/utils/audit.js';
import { formatPeriod, renderOperationsPdf } from './operations.pdf.js';

export const operationsRouter = Router();
operationsRouter.use(authenticate);

const operationTypeSchema = z.enum(['validation', 'suivi', 'envoi', 'autre']);

const filtersSchema = z.object({
  mode: z.enum(['day', 'month', 'all']).default('day'),
  /** Jour au format AAAA-MM-JJ (mode « day »). */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Mois au format AAAA-MM (mode « month »). */
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  /** Corbeille : opérations supprimées par le titulaire. */
  trash: z.enum(['0', '1']).optional(),
  /** Type métier (Validation, Suivi, Envoi, Autre). */
  type: operationTypeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
});

type Filters = z.infer<typeof filtersSchema>;

const today = (): string => new Date().toISOString().slice(0, 10);
const currentMonth = (): string => new Date().toISOString().slice(0, 7);

function buildWhere(userId: number, filters: Filters): { sql: string; params: unknown[] } {
  const where = ['user_id = ?'];
  const params: unknown[] = [userId];
  where.push(filters.trash === '1' ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL');
  if (filters.mode === 'day') {
    where.push('DATE(created_at) = ?');
    params.push(filters.date ?? today());
  } else if (filters.mode === 'month') {
    where.push("DATE_FORMAT(created_at, '%Y-%m') = ?");
    params.push(filters.month ?? currentMonth());
  }
  return { sql: where.join(' AND '), params };
}

/** Alias de colonnes pour la requête JOIN (les filtres visent la table o). */
function joinedWhere(sql: string): string {
  return sql
    .replace(/\buser_id\b/g, 'o.user_id')
    .replace(/\bdeleted_at\b/g, 'o.deleted_at')
    .replace(/\bcreated_at\b/g, 'o.created_at');
}

const DATE_ONLY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' });
const TIME_ONLY = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value: unknown): string {
  const date = asDate(value);
  return date ? DATE_ONLY.format(date) : String(value ?? '');
}

function formatTime(value: unknown): string {
  const date = asDate(value);
  return date ? TIME_ONLY.format(date) : '';
}

type OperationType = 'validation' | 'suivi' | 'envoi' | 'autre';

const TYPE_LABELS: Record<OperationType, string> = {
  validation: 'Validation',
  suivi: 'Suivi',
  envoi: 'Envoi',
  autre: 'Autre',
};

function typeOf(action: string): OperationType {
  if (/(validate|approv|accept|confirm|decision|paid|resolved)/.test(action)) return 'validation';
  if (/(status|assign|update|observ|comment|follow|created|uploaded|removed)/.test(action)) return 'suivi';
  if (/(send|transmit|mail|notify|outbox|export|order_sent)/.test(action)) return 'envoi';
  return 'autre';
}

function withDescriptions(rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return rows.map((row) => ({
    ...row,
    description: operationDescription(
      String(row.action ?? ''),
      (row.entity_type as string | null) ?? null,
      (row.entity_id as string | null) ?? null,
      row.details,
    ),
  }));
}

/** GET /api/v1/operations — mes opérations (ou ma corbeille), filtrables. */
operationsRouter.get('/', validate(filtersSchema, 'query'), async (req, res) => {
  const auth = req.auth!;
  const filters = (req as unknown as { validatedQuery: Filters }).validatedQuery;
  const { sql, params } = buildWhere(auth.id, filters);
  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM user_operations WHERE ${sql}`,
    params,
  );
  const items = await query(
    `SELECT o.id, o.action, o.label, o.entity_type, o.entity_id, o.details, o.created_at,
            o.deleted_at,
            u.public_id AS actor_public_id,
            COALESCE(NULLIF(u.business_name, ''), NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS actor_name
     FROM user_operations o
     LEFT JOIN users u ON u.id = o.user_id
     WHERE ${joinedWhere(sql)}
     ORDER BY o.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  const allRows = withDescriptions(items as Array<Record<string, unknown>>);
  const rows = filters.type
    ? allRows.filter((row) => typeOf(String(row.action ?? '')) === filters.type)
    : allRows;
  ok(res, {
    items: toCamel(rows),
    total: filters.type ? rows.length : Number(totalRow?.n ?? 0),
    mode: filters.mode,
    date: filters.date ?? today(),
    month: filters.month ?? currentMonth(),
    trash: filters.trash === '1',
  });
});

/** DELETE /api/v1/operations/trash — vidage complet de ma corbeille. */
operationsRouter.delete('/trash', async (req, res) => {
  const auth = req.auth!;
  const result = await execute(
    null,
    'DELETE FROM user_operations WHERE user_id = ? AND deleted_at IS NOT NULL',
    [auth.id],
  );
  ok(res, { deleted: result.affectedRows });
});

/** Archive une opération dans la corbeille administrateur avant suppression. */
async function archiveOperation(id: number, actorId: number): Promise<void> {
  const snapshot = await queryOne<Record<string, unknown>>('SELECT * FROM user_operations WHERE id = ?', [id]);
  if (!snapshot) return;
  await moveToTrash({
    table: 'user_operations',
    entityType: 'user_operation',
    entityId: String(id),
    label: `Opération « ${String(snapshot.label ?? id)} »`,
    row: snapshot,
    actorId,
  });
}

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
  await archiveOperation(id, auth.id);
  await execute(null, 'DELETE FROM user_operations WHERE id = ? AND user_id = ?', [id, auth.id]);
  ok(res, { deleted: true, permanent: true, id });
});

/** DELETE /api/v1/operations/:id/permanent — suppression définitive (opérations). */
operationsRouter.delete('/:id/permanent', async (req, res) => {
  const auth = req.auth!;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest('Identifiant invalide');
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM user_operations WHERE id = ? AND user_id = ?',
    [id, auth.id],
  );
  if (!existing) throw AppError.notFound('Opération introuvable');
  await archiveOperation(id, auth.id);
  await execute(null, 'DELETE FROM user_operations WHERE id = ? AND user_id = ?', [id, auth.id]);
  ok(res, { deleted: true, permanent: true, id });
});

/** POST /api/v1/operations/:id/restore — restauration depuis ma corbeille. */
operationsRouter.post('/:id/restore', async (req, res) => {
  const auth = req.auth!;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest('Identifiant invalide');
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM user_operations WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
    [id, auth.id],
  );
  if (!existing) throw AppError.notFound('Opération introuvable dans la corbeille');
  await execute(null, 'UPDATE user_operations SET deleted_at = NULL WHERE id = ? AND user_id = ?', [id, auth.id]);
  ok(res, { restored: true, id });
});

/** DELETE /api/v1/operations — purge de MES opérations (ancienne action conservée). */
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
    `SELECT o.label, o.action, o.details, o.entity_type, o.entity_id, o.created_at,
            COALESCE(NULLIF(u.business_name, ''), NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS actor_name
     FROM user_operations o
     LEFT JOIN users u ON u.id = o.user_id
     WHERE ${joinedWhere(sql)}
     ORDER BY o.id DESC`,
    params,
  );

  const visible = filters.type
    ? rows.filter((row) => typeOf(String(row.action ?? '')) === filters.type)
    : rows;

  const period = formatPeriod(filters.mode, filters.date, filters.month);

  const holder = await queryOne<{ name: string | null }>(
    `SELECT COALESCE(NULLIF(CONCAT_WS(' ', first_name, last_name), ''), business_name, email) AS name
     FROM users WHERE id = ?`,
    [auth.id],
  );
  const ownerName = holder?.name?.trim() || auth.publicId;

  const ROLE_LABELS: Record<string, string> = {
    client: 'Client particulier',
    client_company: 'Client entreprise',
    client_tier: 'Client tiers',
    provider: 'Prestataire de services',
    vendeur: 'Vendeur',
    agent_call: 'Agent du centre d’appels',
    supervisor_call: 'Superviseur du centre d’appels',
    agent_kyc: 'Agent KYC',
    agent_finance: 'Agent financier',
    ops_manager: 'Responsable des opérations',
    finance_validator: 'Responsable financier',
    admin: 'Administrateur',
  };

  const pdf = await renderOperationsPdf({
    ownerName,
    ownerRole: ROLE_LABELS[auth.accountType] ?? 'Compte utilisateur',
    period,
    filterLabel: filters.type ? `Filtre : ${TYPE_LABELS[filters.type]}` : 'Tous les types d’opération',
    entries: visible.map((r) => {
      const type = typeOf(String(r.action ?? ''));
      const label = operationLabel(String(r.action ?? ''));
      const reference = String(r.entity_id ?? r.entity_type ?? '');
      return {
        action: label,
        description: operationDescription(
          String(r.action ?? ''),
          (r.entity_type as string | null) ?? null,
          (r.entity_id as string | null) ?? null,
          r.details,
        ),
        reference,
        date: formatDate(r.created_at),
        time: formatTime(r.created_at),
        kind: type,
      };
    }),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="all-business-operations-${(filters.mode === 'month' ? filters.month : filters.date) ?? today()}.pdf"`,
  );
  res.send(pdf);
});
