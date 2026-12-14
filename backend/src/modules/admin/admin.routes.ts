// Espace administrateur principal — modules transverses :
// historique centralisé, corbeille avec restauration, sanctions et vérification
// KYC des comptes internes. Toute action est journalisée dans l'audit (R8/R11).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit, operationLabel } from '../../common/utils/audit.js';
import { publicId as makePublicId } from '../../common/utils/reference-generator.js';
import { moveToTrash, purgeExpiredTrash, restoreTrashRow } from '../../common/utils/trash.js';
import { toCamel } from '../../common/utils/normalize.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { renderTablePdf, type ExportTable } from '../exports/exports.render.js';
import { recentServerErrors } from '../../common/utils/error-buffer.js';

export const adminRouter = Router();

adminRouter.use(authenticate);
adminRouter.use(requirePermission('users.manage', 'audit.view'));

const auth = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }) => {
  if (!req.auth) throw new Error('auth manquant');
  return req.auth;
};

/* ------------------------------------------------------------------------- *
 * 1. Historique centralisé par catégorie d'acteur interne
 * ------------------------------------------------------------------------- */

const HISTORY_ROLES: Record<string, string> = {
  admin: 'admin',
  agent_call: 'agent_call',
  ops_manager: 'ops_manager',
  finance_validator: 'finance_validator',
};

const historyQuery = z.object({
  category: z.enum(['all', 'admin', 'agent_call', 'ops_manager', 'finance_validator']).default('admin'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  day: z.coerce.number().int().min(1).max(31).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  actionType: z.enum(['all', 'login', 'logout', 'create', 'update', 'delete']).default('all'),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

type HistoryQuery = z.infer<typeof historyQuery>;

/** Filtres communs à la liste et à l'export PDF de l'historique. */
function historyWhere(f: HistoryQuery): { whereSql: string; params: unknown[] } {
  const where: string[] = ['a.actor_id IS NOT NULL'];
  const params: unknown[] = [];

  if (f.category !== 'all') {
    const role = HISTORY_ROLES[f.category];
    where.push(
      `EXISTS (SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
               WHERE urf.user_id = a.actor_id AND rf.code = ?)`,
    );
    params.push(role);
  }
  if (f.from) {
    where.push('a.created_at >= ?');
    params.push(`${f.from} 00:00:00`);
  }
  if (f.to) {
    where.push('a.created_at <= ?');
    params.push(`${f.to} 23:59:59`);
  }
  if (f.day) {
    where.push('DAY(a.created_at) = ?');
    params.push(f.day);
  }
  if (f.month) {
    where.push('MONTH(a.created_at) = ?');
    params.push(f.month);
  }

  const patterns: Record<string, string[]> = {
    login: ['%login%', '%connexion%', '%signed_in%', '%auth.session%'],
    logout: ['%logout%', '%deconnexion%', '%signed_out%'],
    create: ['%create%', '%created%', '%opened%', '%register%', '%insert%'],
    update: ['%update%', '%modif%', '%change%', '%status%', '%decide%', '%assign%', '%validate%', '%activate%', '%lift%', '%forward%'],
    delete: ['%delete%', '%remove%', '%purge%', '%cancel%'],
  };
  const actionPatterns = patterns[f.actionType];
  if (actionPatterns) {
    where.push(`(${actionPatterns.map(() => 'a.action LIKE ?').join(' OR ')})`);
    params.push(...actionPatterns);
  }
  if (f.search) {
    where.push('(a.action LIKE ? OR a.entity_id LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)');
    const like = `%${f.search}%`;
    params.push(like, like, like, like, like);
  }

  return { whereSql: `WHERE ${where.join(' AND ')}`, params };
}

async function historyRows(f: HistoryQuery, limit: number, offset: number) {
  const { whereSql, params } = historyWhere(f);
  return query<Record<string, unknown>[]>(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.result, a.reason, a.context, a.created_at,
            u.public_id AS actor_public_id,
            TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))) AS actor_name,
            u.email AS actor_email,
            (SELECT GROUP_CONCAT(DISTINCT r.code ORDER BY r.code SEPARATOR ',')
               FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id) AS actor_roles
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     ${whereSql}
     ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
}

function historyItem(row: Record<string, unknown>) {
  const r = row as {
    id: number; action: string; entity_type: string | null; entity_id: string | null;
    result: string; reason: string | null; context: string | null; created_at: Date;
    actor_public_id: string | null; actor_name: string | null; actor_email: string | null;
    actor_roles: string | null;
  };
  let details: Record<string, unknown> | null = null;
  if (r.context) {
    try { details = JSON.parse(r.context) as Record<string, unknown>; } catch { details = null; }
  }
  return {
    id: r.id,
    action: r.action,
    label: operationLabel(r.action),
    entityType: r.entity_type,
    entityId: r.entity_id,
    result: r.result,
    reason: r.reason,
    details,
    createdAt: r.created_at,
    actorPublicId: r.actor_public_id,
    actorName: r.actor_name || r.actor_email || 'Agent ALL BUSINESS',
    actorEmail: r.actor_email,
    actorRoles: r.actor_roles ? r.actor_roles.split(',') : [],
  };
}

/** GET /api/v1/admin/history — opérations de toute la plateforme, par catégorie. */
adminRouter.get('/history', validate(historyQuery, 'query'), async (req, res) => {
  const f = (req as unknown as { validatedQuery: HistoryQuery }).validatedQuery;
  const { whereSql, params } = historyWhere(f);
  const total = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${whereSql}`,
    params,
  );
  const rows = await historyRows(f, f.pageSize, (f.page - 1) * f.pageSize);
  ok(res, rows.map(historyItem), { total: Number(total?.n ?? 0), page: f.page, pageSize: f.pageSize });
});

/** GET /api/v1/admin/history.pdf — export PDF strictement limité aux filtres affichés. */
adminRouter.get('/history.pdf', validate(historyQuery, 'query'), async (req, res) => {
  const f = (req as unknown as { validatedQuery: HistoryQuery }).validatedQuery;
  const rows = (await historyRows(f, 5000, 0)).map(historyItem);
  const categoryLabel: Record<string, string> = {
    all: 'Tous les acteurs',
    admin: 'Administrateur',
    agent_call: "Agent du centre d'appel",
    ops_manager: 'Responsable des opérations',
    finance_validator: 'Responsable financier',
  };
  const actionLabel: Record<string, string> = {
    all: 'Toutes les actions', login: 'Connexions', logout: 'Déconnexions',
    create: 'Créations', update: 'Modifications', delete: 'Suppressions',
  };
  const table: ExportTable = {
    title: "Historique d'activités — administration ALL BUSINESS",
    subtitle: [categoryLabel[f.category], actionLabel[f.actionType],
      f.day ? `Jour ${f.day}` : '', f.month ? `Mois ${f.month}` : '',
      f.from ? `Du ${f.from}` : '', f.to ? `Au ${f.to}` : '',
      `Généré le ${new Date().toLocaleString('fr-FR')}`].filter(Boolean).join(' · '),
    headers: ['Date', 'Opération', 'Catégorie', 'Acteur', 'Ressource', 'Détails', 'Statut'],
    rows: rows.map((r) => [
      new Date(r.createdAt).toLocaleString('fr-FR'), r.label,
      r.actorRoles.join(', ') || '—', r.actorName, r.entityType ?? '—',
      r.reason ?? '',
      r.result === 'success' ? 'Réussie' : r.result === 'denied' ? 'Refusée' : r.result,
    ]),
  };
  const pdf = await renderTablePdf(table);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="all-business-historique-${stamp}.pdf"`);
  res.send(pdf);
});

/* ------------------------------------------------------------------------- *
 * 1b. Suppression d'une opération d'historique (archivage 30 jours)
 * ------------------------------------------------------------------------- */

/** DELETE /api/v1/admin/history/:id — déplace l'opération dans l'archivage. */
adminRouter.delete('/history/:id', async (req, res) => {
  const a = auth(req);
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) throw AppError.validation('Identifiant d’opération invalide');
  const row = await queryOne<Record<string, unknown>>(
    'SELECT * FROM audit_logs WHERE id = ?',
    [id],
  );
  if (!row) throw AppError.notFound('Opération introuvable');

  const isOwner = Number(row.actor_id) === a.id;
  if (!isOwner && !a.permissions.has('users.manage')) {
    throw AppError.forbidden('Vous ne pouvez supprimer que vos propres opérations');
  }

  await moveToTrash({
    table: 'audit_logs',
    entityType: String(row.entity_type ?? 'operation'),
    entityId: String(row.entity_id ?? id),
    label: operationLabel(String(row.action ?? '')) || String(row.action ?? 'Opération'),
    row,
    actorId: a.id,
  });
  await execute(null, 'DELETE FROM audit_logs WHERE id = ?', [id]);
  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: 'admin.history_deleted',
    entityType: 'audit_log',
    entityId: String(id),
    reason: `Suppression de l’opération ${id}`,
  });
  ok(res, { id, deleted: true });
});

/* ------------------------------------------------------------------------- *
 * 2. Corbeille (30 jours) : consultation, restauration, purge manuelle
 * ------------------------------------------------------------------------- */

/** GET /api/v1/admin/trash — éléments supprimés encore restaurables. */
adminRouter.get('/trash', async (_req, res) => {
  await purgeExpiredTrash();
  const rows = await query(
    `SELECT t.id, t.public_id, t.entity_type, t.entity_id, t.label, t.deleted_at,
            t.purge_after, u.public_id AS author_public_id,
            TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))) AS author_name,
            u.email AS author_email
     FROM trash_items t LEFT JOIN users u ON u.id = t.deleted_by
     WHERE t.restored_at IS NULL AND t.purge_after >= NOW()
     ORDER BY t.deleted_at DESC LIMIT 300`,
  );
  ok(res, toCamel(rows));
});

/** POST /api/v1/admin/trash/:publicId/restore — restauration d'un élément. */
adminRouter.post('/trash/:publicId/restore', async (req, res) => {
  const a = auth(req);
  const item = await queryOne<{
    id: number; table_name: string; payload: string; label: string; entity_type: string; entity_id: string;
  }>(
    `SELECT id, table_name, payload, label, entity_type, entity_id FROM trash_items
     WHERE public_id = ? AND restored_at IS NULL`,
    [req.params.publicId],
  );
  if (!item) throw AppError.notFound('Élément de corbeille introuvable ou déjà restauré');

  let payload: { row?: Record<string, unknown> } | null = null;
  try {
    // mysql2 peut renvoyer une colonne JSON déjà désérialisée (objet) ou en texte.
    payload = (typeof item.payload === 'string'
      ? JSON.parse(item.payload)
      : item.payload) as { row?: Record<string, unknown> };
  } catch { payload = null; }
  const row = payload?.row;
  if (!row) throw AppError.validation('Contenu de corbeille illisible');

  const restored = await restoreTrashRow(item.table_name, row);
  if (!restored) throw AppError.conflict('Restauration impossible : un élément identique existe déjà');

  await execute(null, 'UPDATE trash_items SET restored_at = NOW(), restored_by = ? WHERE id = ?', [a.id, item.id]);
  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: 'admin.trash_restored',
    entityType: item.entity_type,
    entityId: item.entity_id,
    reason: `Restauration de « ${item.label} »`,
  });
  ok(res, { publicId: req.params.publicId, restored: true });
});

/** DELETE /api/v1/admin/trash/:publicId — purge définitive d'un élément. */
adminRouter.delete('/trash/:publicId', async (req, res) => {
  const a = auth(req);
  const item = await queryOne<{ id: number; entity_type: string; entity_id: string }>(
    'SELECT id, entity_type, entity_id FROM trash_items WHERE public_id = ?',
    [req.params.publicId],
  );
  if (!item) throw AppError.notFound('Élément de corbeille introuvable');
  await execute(null, 'DELETE FROM trash_items WHERE id = ?', [item.id]);
  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: 'admin.trash_purged',
    entityType: item.entity_type,
    entityId: item.entity_id,
  });
  ok(res, { publicId: req.params.publicId, deleted: true });
});

/* ------------------------------------------------------------------------- *
 * 3. Gestion des sanctions
 * ------------------------------------------------------------------------- */

const sanctionCreateSchema = z.object({
  userPublicId: z.string().trim().min(3).max(40),
  sanctionType: z.enum(['warning', 'suspension', 'permanent']),
  reason: z.string().trim().min(5).max(2000),
  contactMessage: z.string().trim().max(2000).optional(),
  conditions: z.string().trim().max(2000).optional(),
  durationDays: z.coerce.number().int().min(1).max(3650).optional(),
  notifyUser: z.boolean().default(true),
});

const sanctionDecisionSchema = z.object({
  decision: z.enum(['active', 'permanent']),
  reason: z.string().trim().max(500).optional(),
});

const sanctionLiftSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

/** GET /api/v1/admin/sanctions — dossiers de sanction avec badges numérotés. */
adminRouter.get('/sanctions', async (_req, res) => {
  const rows = await query(
    `SELECT s.id, s.public_id, s.sanction_type, s.status, s.reason, s.contact_message,
            s.conditions_text, s.duration_days, s.ends_at, s.forwarded_to, s.forwarded_at,
            s.decision_reason, s.created_at, s.decided_at, s.lifted_at, s.lift_reason,
            u.public_id AS target_public_id,
            TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))) AS target_name,
            u.email AS target_email, u.account_type AS target_account_type, u.status AS target_status,
            (SELECT GROUP_CONCAT(DISTINCT r.code ORDER BY r.code SEPARATOR ',')
               FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS target_roles
     FROM sanctions s JOIN users u ON u.id = s.target_user_id
     ORDER BY s.id DESC LIMIT 300`,
  );
  const items = (rows as Record<string, unknown>[]).map((row) => {
    const r = row as Record<string, string | null>;
    return {
      ...toCamel(row) as Record<string, unknown>,
      label: operationLabel('sanction.created'),
      targetRoles: r.target_roles ? r.target_roles.split(',') : [],
    };
  });
  ok(res, items);
});

/** POST /api/v1/admin/sanctions — ouverture d'un dossier de sanction. */
adminRouter.post('/sanctions', validate(sanctionCreateSchema), async (req, res) => {
  const a = auth(req);
  const body = req.body as z.infer<typeof sanctionCreateSchema>;
  const target = await queryOne<{ id: number; account_type: string; first_name: string | null; last_name: string | null }>(
    'SELECT id, account_type, first_name, last_name FROM users WHERE public_id = ?',
    [body.userPublicId],
  );
  if (!target) throw AppError.notFound('Compte introuvable');
  if (target.id === a.id) throw AppError.badRequest('Impossible de sanctionner votre propre compte');

  const publicId = makePublicId('SAN');
  // Un avertissement est immédiatement actif (il n'a pas à être « prononcé »),
  // tandis qu'une suspension ou une exclusion reste en attente de décision.
  const status = body.sanctionType === 'warning' ? 'active' : 'pending';
  await execute(
    null,
    `INSERT INTO sanctions (public_id, target_user_id, sanction_type, status, reason,
                            contact_message, conditions_text, duration_days, created_by,
                            decided_by, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${body.sanctionType === 'warning' ? 'NOW()' : 'NULL'})`,
    [publicId, target.id, body.sanctionType, status, body.reason,
      body.contactMessage ?? null, body.conditions ?? null, body.durationDays ?? null,
      a.id, body.sanctionType === 'warning' ? a.id : null],
  );

  if (body.notifyUser !== false) {
    const name = `${target.first_name ?? ''} ${target.last_name ?? ''}`.trim() || 'votre compte';
    await notify({
      userId: target.id,
      event: body.sanctionType === 'warning' ? 'sanction.warning' : 'sanction.opened',
      title: body.sanctionType === 'warning' ? 'Avertissement de l’administration' : 'Procédure de sanction ouverte',
      body: body.contactMessage || body.reason,
      channel: 'in_app',
      link: '/profil',
      senderLabel: `Administration ALL BUSINESS — ${name}`,
    }).catch(() => undefined);
  }

  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: body.sanctionType === 'warning' ? 'sanction.warning_sent' : 'sanction.created',
    entityType: 'sanction',
    entityId: publicId,
    reason: body.reason,
    context: { target: body.userPublicId, sanctionType: body.sanctionType, status },
  });
  ok(res, { publicId, status }, undefined, 201);
});

/** POST /api/v1/admin/sanctions/:publicId/decide — prononcer la sanction. */
adminRouter.post('/sanctions/:publicId/decide', validate(sanctionDecisionSchema), async (req, res) => {
  const a = auth(req);
  const body = req.body as z.infer<typeof sanctionDecisionSchema>;
  const sanction = await queryOne<{
    id: number; target_user_id: number; reason: string; sanction_type: string; status: string;
    contact_message: string | null; duration_days: number | null; conditions_text: string | null;
    target_name: string | null;
  }>(
    `SELECT s.id, s.target_user_id, s.reason, s.sanction_type, s.status, s.contact_message,
            s.duration_days, s.conditions_text,
            TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))) AS target_name
     FROM sanctions s JOIN users u ON u.id = s.target_user_id WHERE s.public_id = ?`,
    [req.params.publicId],
  );
  if (!sanction) throw AppError.notFound('Sanction introuvable');
  if (sanction.status !== 'pending') throw AppError.invalidTransition('Seule une sanction en attente peut être prononcée');

  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE sanctions SET status = ?, decision_reason = ?, decided_by = ?, decided_at = NOW(),
              ends_at = CASE WHEN ? IS NULL OR ? = 'permanent' THEN NULL
                             ELSE DATE_ADD(NOW(), INTERVAL ? DAY) END,
              suspended_session_revoked = ?
       WHERE id = ?`,
      [body.decision, body.reason ?? null, a.id,
        sanction.duration_days, body.decision, sanction.duration_days ?? 1,
        body.decision === 'permanent' ? 1 : 0, sanction.id],
    );
    if (body.decision === 'permanent' || sanction.sanction_type === 'suspension') {
      await conn.query("UPDATE users SET status = 'suspended' WHERE id = ?", [sanction.target_user_id]);
      await conn.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [sanction.target_user_id]);
    }
  });

  if (body.decision !== 'permanent') {
    await notify({
      userId: sanction.target_user_id,
      event: 'sanction.decided',
      title: 'Décision de sanction',
      body: body.reason || sanction.contact_message || sanction.reason,
      channel: 'in_app',
      link: '/profil',
      senderLabel: 'Administration ALL BUSINESS',
    }).catch(() => undefined);
  }

  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: body.decision === 'permanent' ? 'sanction.made_permanent' : 'sanction.activated',
    entityType: 'sanction',
    entityId: req.params.publicId,
    reason: body.reason ?? sanction.reason,
  });
  ok(res, { publicId: req.params.publicId, status: body.decision });
});

const sanctionForwardSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

/** POST /api/v1/admin/sanctions/:publicId/forward — transmettre le dossier aux opérations. */
adminRouter.post('/sanctions/:publicId/forward', validate(sanctionForwardSchema), async (req, res) => {
  const a = auth(req);
  const body = req.body as z.infer<typeof sanctionForwardSchema>;
  const sanction = await queryOne<{ id: number; status: string; target_name: string; reason: string }>(
    `SELECT s.id, s.status, s.reason,
            TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))) AS target_name
     FROM sanctions s JOIN users u ON u.id = s.target_user_id WHERE s.public_id = ?`,
    [req.params.publicId],
  );
  if (!sanction) throw AppError.notFound('Sanction introuvable');
  if (sanction.status === 'lifted') throw AppError.invalidTransition('Ce dossier est déjà clôturé');
  await execute(
    null,
    "UPDATE sanctions SET forwarded_to = 'ops_manager', forwarded_at = NOW() WHERE id = ?",
    [sanction.id],
  );
  await notifyRoles(['ops_manager'], {
    event: 'sanction.forwarded',
    title: 'Dossier de sanction à prendre en charge',
    body: `${sanction.target_name || 'Un compte'} — ${sanction.reason}${body.note ? ` · ${body.note}` : ''}`,
    channel: 'in_app',
    link: '/espace-operations',
    senderLabel: 'Administration ALL BUSINESS',
  }).catch(() => undefined);
  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: 'sanction.forwarded',
    entityType: 'sanction',
    entityId: req.params.publicId,
    reason: body.note ?? null,
  });
  ok(res, { publicId: req.params.publicId, forwardedTo: 'ops_manager' });
});

/** POST /api/v1/admin/sanctions/:publicId/lift — lever une sanction. */
adminRouter.post('/sanctions/:publicId/lift', validate(sanctionLiftSchema), async (req, res) => {
  const a = auth(req);
  const body = req.body as z.infer<typeof sanctionLiftSchema>;
  const sanction = await queryOne<{ id: number; target_user_id: number; status: string }>(
    'SELECT id, target_user_id, status FROM sanctions WHERE public_id = ?',
    [req.params.publicId],
  );
  if (!sanction) throw AppError.notFound('Sanction introuvable');
  if (sanction.status === 'lifted') throw AppError.invalidTransition('Cette sanction est déjà levée');

  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE sanctions SET status = 'lifted', lifted_by = ?, lifted_at = NOW(), lift_reason = ? WHERE id = ?`,
      [a.id, body.reason, sanction.id],
    );
    // Réactivation uniquement si aucune autre sanction restrictive ne subsiste.
    const remaining = await conn.query(
      `SELECT COUNT(*) AS n FROM sanctions
       WHERE target_user_id = ? AND status IN ('active','permanent') AND id <> ?`,
      [sanction.target_user_id, sanction.id],
    );
    const count = Number((remaining as unknown as [{ n: number }[]])[0]?.[0]?.n ?? 0);
    if (count === 0) {
      await conn.query("UPDATE users SET status = 'active' WHERE id = ? AND status = 'suspended'", [sanction.target_user_id]);
    }
  });

  await audit({
    actorId: a.id,
    actorLabel: a.publicId,
    action: 'sanction.lifted',
    entityType: 'sanction',
    entityId: req.params.publicId,
    reason: body.reason,
  });
  ok(res, { publicId: req.params.publicId, status: 'lifted' });
});

/* ------------------------------------------------------------------------- *
 * 4. Vérification KYC des comptes internes
 * ------------------------------------------------------------------------- */

const INTERNAL_KYC_ROLES = ['agent_call', 'ops_manager', 'finance_validator'] as const;

const INTERNAL_ROLE_LABEL: Record<string, string> = {
  agent_call: "Agent du centre d'appel",
  ops_manager: 'Responsable des opérations',
  finance_validator: 'Responsable financier',
  // Ancien code conservé pour les dossiers historiques éventuels.
  agent_finance: 'Responsable financier',
};

/**
 * GET /api/v1/admin/kyc-cases — dossiers KYC RÉELS soumis par les clients
 * (particuliers, entreprises) et les prestataires, avec les décisions prises par
 * l'agent du centre d'appel. Aucune donnée fictive : lecture directe en base.
 */
adminRouter.get('/kyc-cases', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const where: string[] = [];
  const params: unknown[] = [];
  if (status) {
    where.push('c.status = ?');
    params.push(status);
  }
  const rows = await query<Record<string, unknown>[]>(
    `SELECT c.public_id, c.case_type, c.status, c.current_version, c.decision_reason,
            c.decided_at, c.created_at, c.updated_at, c.rccm, c.niu,
            u.public_id AS user_public_id, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.account_type,
            d.public_id AS decided_by_public_id
     FROM kyc_cases c
     JOIN users u ON u.id = c.user_id
     LEFT JOIN users d ON d.id = c.decided_by
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT 300`,
    params,
  );
  ok(
    res,
    rows.map((row) => ({
      publicId: row.public_id,
      caseType: row.case_type,
      status: row.status,
      version: Number(row.current_version ?? 1),
      decisionReason: row.decision_reason,
      decidedAt: row.decided_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      rccm: row.rccm,
      niu: row.niu,
      holder: {
        publicId: row.user_public_id,
        name:
          `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() ||
          row.business_name ||
          row.email ||
          'Titulaire',
        businessName: row.business_name,
        email: row.email,
        phone: row.phone,
        accountType: row.account_type,
      },
      decidedBy: row.decided_by_public_id,
    })),
  );
});

/** GET /api/v1/admin/kyc-internal — dossiers KYC des trois catégories internes. */
adminRouter.get('/kyc-internal', async (_req, res) => {
  const rows = await query<Record<string, unknown>[]>(
    `SELECT u.id, u.public_id, u.first_name, u.last_name, u.email, u.phone, u.fonction,
            u.status AS account_status, r.code AS role_code,
            COALESCE(k.status, 'pending') AS kyc_status,
            k.public_id AS review_public_id, k.decision_reason, k.decided_at,
            (SELECT COUNT(*) FROM user_documents d WHERE d.user_id = u.id) AS documents_count
     FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     LEFT JOIN internal_kyc_reviews k ON k.user_id = u.id AND k.role_code = r.code
     WHERE r.code IN ('agent_call','ops_manager','finance_validator') AND u.status <> 'deleted'
     ORDER BY COALESCE(k.decided_at, k.public_id) DESC, u.id DESC, r.code`,
  );

  // Création paresseuse des dossiers : chaque agent interne apparaît une fois
  // par rôle concerné, même avant toute consultation.
  for (const row of rows) {
    const r = row as { id: number; public_id: string; role_code: string; review_public_id: string | null };
    if (!r.review_public_id) {
      try {
        const rid = makePublicId('IKYC');
        await execute(
          null,
          `INSERT IGNORE INTO internal_kyc_reviews (public_id, user_id, role_code, status)
           VALUES (?, ?, ?, 'pending')`,
          [rid, r.id, r.role_code],
        );
        r.review_public_id = rid;
      } catch { /* dossier déjà créé par une requête concurrente */ }
    }
  }

  const items = rows.map((row) => {
    const r = row as Record<string, unknown>;
    const name = `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim();
    return {
      userPublicId: r.public_id,
      name: name || String(r.email ?? 'Agent'),
      email: r.email,
      phone: r.phone,
      fonction: r.fonction,
      accountStatus: r.account_status,
      roleCode: r.role_code,
      roleLabel: INTERNAL_ROLE_LABEL[String(r.role_code)] ?? String(r.role_code),
      reviewPublicId: r.review_public_id,
      status: r.kyc_status,
      decisionReason: r.decision_reason,
      decidedAt: r.decided_at,
      documentsCount: Number(r.documents_count ?? 0),
    };
  });

  ok(res, items);
});

const internalKycDecisionSchema = z.object({
  roleCode: z.enum(INTERNAL_KYC_ROLES),
  decision: z.enum(['approved', 'rejected', 'awaiting_documents', 'in_review']),
  reason: z.string().trim().max(500).optional(),
});

/** POST /api/v1/admin/kyc-internal/:userPublicId/decision — décision motivée. */
adminRouter.post(
  '/kyc-internal/:userPublicId/decision',
  validate(internalKycDecisionSchema),
  async (req, res) => {
    const a = auth(req);
    const body = req.body as z.infer<typeof internalKycDecisionSchema>;
    if (body.decision === 'rejected' && !body.reason?.trim()) {
      throw AppError.validation('Un motif est requis pour rejeter un dossier KYC');
    }
    const user = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [req.params.userPublicId]);
    if (!user) throw AppError.notFound('Compte introuvable');

    await execute(
      null,
      `INSERT INTO internal_kyc_reviews (public_id, user_id, role_code, status, decision_reason, decided_by, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE status = VALUES(status), decision_reason = VALUES(decision_reason),
         decided_by = VALUES(decided_by), decided_at = NOW()`,
      [makePublicId('IKYC'), user.id, body.roleCode, body.decision, body.reason ?? null, a.id],
    );

    // Notification automatique à l'utilisateur concerné lors d'un rejet ou d'une
    // demande de pièces complémentaires : il peut alors soumettre à nouveau ses
    // justificatifs en tenant compte du motif conservé.
    if (body.decision === 'rejected' || body.decision === 'awaiting_documents') {
      const title = body.decision === 'rejected'
        ? 'Dossier KYC rejeté'
        : 'Pièces complémentaires attendues pour votre dossier KYC';
      await notify({
        userId: user.id,
        event: body.decision === 'rejected' ? 'kyc.internal_rejected' : 'kyc.internal_awaiting_documents',
        title,
        body: body.reason?.trim() || (body.decision === 'rejected' ? 'Votre dossier a été rejeté.' : 'L’administration attend des pièces complémentaires.'),
        channel: 'in_app',
        link: '/profil',
        senderLabel: 'Administration ALL BUSINESS',
      }).catch(() => undefined);
    }

    await audit({
      actorId: a.id,
      actorLabel: a.publicId,
      action: 'admin.internal_kyc_decided',
      entityType: 'internal_kyc',
      entityId: req.params.userPublicId,
      reason: body.reason ?? null,
      context: { roleCode: body.roleCode, decision: body.decision },
    });
    ok(res, { userPublicId: req.params.userPublicId, status: body.decision });
  },
);

const kycPdfQuery = z.object({
  roleCode: z.enum(INTERNAL_KYC_ROLES),
});

/**
 * GET /api/v1/admin/kyc-internal/:userPublicId/dossier.pdf
 * Téléchargement du dossier KYC complet (identité, décision et justificatifs).
 */
adminRouter.get(
  '/kyc-internal/:userPublicId/dossier.pdf',
  validate(kycPdfQuery, 'query'),
  async (req, res) => {
    const { roleCode } = (req as unknown as { validatedQuery: z.infer<typeof kycPdfQuery> }).validatedQuery;
    const user = await queryOne<{
      id: number; public_id: string; first_name: string | null; last_name: string | null;
      email: string | null; phone: string | null; fonction: string | null; status: string;
    }>(
      `SELECT id, public_id, first_name, last_name, email, phone, fonction, status
       FROM users WHERE public_id = ?`,
      [req.params.userPublicId],
    );
    if (!user) throw AppError.notFound('Compte introuvable');

    const review = await queryOne<{ status: string; decision_reason: string | null; decided_at: Date | null }>(
      `SELECT status, decision_reason, decided_at FROM internal_kyc_reviews
       WHERE user_id = ? AND role_code = ?`,
      [user.id, roleCode],
    );
    const documents = await query<Record<string, unknown>[]>(
      `SELECT document_type, status, original_name, created_at
       FROM user_documents WHERE user_id = ? ORDER BY created_at DESC`,
      [user.id],
    );

    const name = `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.email || user.public_id;
    const table: ExportTable = {
      title: `Dossier KYC interne — ${name}`,
      subtitle: `${INTERNAL_ROLE_LABEL[roleCode]} · Compte ${user.public_id} · Généré le ${new Date().toLocaleString('fr-FR')}`,
      headers: ['Rubrique', 'Information'],
      rows: [
        ["Nom de l'agent", name],
        ['Rôle vérifié', INTERNAL_ROLE_LABEL[roleCode]],
        ['E-mail', user.email ?? '—'],
        ['Téléphone', user.phone ?? '—'],
        ['Fonction', user.fonction ?? '—'],
        ['Statut du compte', user.status],
        ['Statut KYC', review?.status ?? 'pending'],
        ['Décision précédente', review?.decided_at ? new Date(review.decided_at).toLocaleString('fr-FR') : '—'],
        ['Motif conservé', review?.decision_reason ?? '—'],
        ['Justificatifs', documents.length === 0 ? 'Aucun justificatif déposé' : `${documents.length} pièce(s)`],
        ...documents.map((doc, index) => [
          `Pièce ${index + 1}`,
          `${String(doc.document_type)} — ${String(doc.status)} — ${String(doc.original_name ?? '')}`,
        ]),
      ],
    };
    const pdf = await renderTablePdf(table);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="dossier-kyc-${user.public_id}.pdf"`);
    res.send(pdf);
  },
);

// Suivi réel des connexions et messages aux utilisateurs inactifs.
import { trackingRouter } from './admin.tracking.routes.js';
/* ------------------------------------------------------------------------- *
 * DIAGNOSTIC TEMPORAIRE (administrateur principal uniquement)
 * Permet de comparer le schéma réel de la production avec le code, et de lire
 * la dernière erreur serveur. À retirer une fois le diagnostic terminé.
 * ------------------------------------------------------------------------- */
adminRouter.get('/diagnostics', async (req, res) => {
  if (!req.auth?.roles?.has('admin')) throw AppError.forbidden('Réservé à l\'administrateur principal');
  const safe = async (fn: () => Promise<unknown>) => {
    try {
      return await fn();
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  };
  const [tables, version, rolesIn, rolesEq, migrations, errors] = await Promise.all([
    safe(() =>
      query<Record<string, unknown>[]>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name",
      ),
    ),
    safe(() => queryOne<Record<string, unknown>>('SELECT DATABASE() AS db, VERSION() AS version, @@sql_mode AS sqlMode')),
    safe(() => query<Record<string, unknown>>('SELECT code, is_internal FROM roles WHERE code IN (?)', [['admin', 'agent_call', 'finance_validator', 'ops_manager']])),
    safe(() => query<Record<string, unknown>>('SELECT code, is_internal FROM roles WHERE code = ?', ['admin'])),
    safe(() => query<Record<string, unknown>>('SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 8')),
    Promise.resolve(recentServerErrors()),
  ]);
  const userCols = await safe(() =>
    query<Record<string, unknown>[]>(
      "SELECT column_name, column_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' ORDER BY ordinal_position",
    ),
  );
  const triggers = await safe(() =>
    query<Record<string, unknown>[]>('SHOW TRIGGERS'),
  );
  ok(res, { version, tables, userCols, triggers, rolesIn, rolesEq, migrations, errors });
});

adminRouter.use('/tracking', trackingRouter);
