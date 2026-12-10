// Suivi réel de l'utilisation de la plateforme (administrateur).
// Toutes les statistiques proviennent des tables de connexion et d'activité :
// users.last_login, sessions, audit_logs et user_operations. Aucune donnée simulée.
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { getJson, updateSetting } from '../../common/utils/settings.js';

export const trackingRouter = Router();

trackingRouter.use(authenticate);
trackingRouter.use(requirePermission('users.manage'));

interface TrackingConfig {
  /** Nombre de jours sans connexion au-delà duquel un compte est « inactif ». */
  inactivityDays: number;
  /** Envoi automatique des messages aux comptes inactifs. */
  autoEnabled: boolean;
  /** Message envoyé automatiquement (et proposé par défaut en manuel). */
  autoMessage: string;
}

const DEFAULT_CONFIG: TrackingConfig = {
  inactivityDays: 14,
  autoEnabled: false,
  autoMessage:
    'Bonjour, nous constatons que vous ne vous êtes pas connecté à ALL BUSINESS depuis quelque temps. '
    + 'Rencontrez-vous une difficulté ? Notre équipe reste disponible pour vous accompagner.',
};

const configSchema = z.object({
  inactivityDays: z.coerce.number().int().min(1).max(365),
  autoEnabled: z.boolean(),
  autoMessage: z.string().trim().min(10).max(1000),
});

const messageSchema = z.object({
  recipients: z.array(z.string().trim().min(3).max(40)).min(1).max(200),
  message: z.string().trim().min(5).max(1000).optional(),
});

const TYPE_LABEL: Record<string, string> = {
  individual: 'Client particulier',
  company: 'Client entreprise',
  provider: 'Prestataire',
  vendeur: 'Vendeur',
  internal: 'Compte interne',
  third_party: 'Tiers',
};

async function loadConfig(): Promise<TrackingConfig> {
  const stored = await getJson<Partial<TrackingConfig>>('tracking.config', {});
  return { ...DEFAULT_CONFIG, ...stored };
}

/** GET /api/v1/admin/tracking/config — configuration du suivi. */
trackingRouter.get('/config', async (_req, res) => {
  ok(res, await loadConfig());
});

/** PUT /api/v1/admin/tracking/config — périodes et messages automatiques. */
trackingRouter.put('/config', validate(configSchema), async (req, res) => {
  const a = req.auth!;
  const body = req.body as z.infer<typeof configSchema>;
  // La ligne peut ne pas encore exister sur une base installée avant cette fonctionnalité.
  await execute(
    null,
    `INSERT IGNORE INTO settings (\`key\`, value, value_type, description)
     VALUES ('tracking.config', ?, 'json', 'Configuration du suivi des utilisateurs inactifs')`,
    [JSON.stringify(DEFAULT_CONFIG)],
  );
  await updateSetting('tracking.config', JSON.stringify(body), { id: a.id, publicId: a.publicId });
  ok(res, body);
});

/**
 * GET /api/v1/admin/tracking/overview?period=14|30
 * Vue globale calculée sur les connexions réellement enregistrées.
 */
trackingRouter.get('/overview', async (req, res) => {
  const config = await loadConfig();
  const period = Number(req.query.period) === 30 ? 30 : 14;

  const summary = await queryOne<Record<string, number>>(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN last_login >= DATE_SUB(NOW(), INTERVAL 14 DAY) THEN 1 ELSE 0 END) AS active14,
       SUM(CASE WHEN last_login >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS active30,
       SUM(CASE WHEN last_login IS NULL OR last_login < DATE_SUB(NOW(), INTERVAL ? DAY) THEN 1 ELSE 0 END) AS inactive
     FROM users WHERE status <> 'deleted' AND account_type IN ('individual','company','vendeur','provider')`,
    [config.inactivityDays],
  );

  const rows = await query<Record<string, unknown>[]>(
    `SELECT u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.status, u.last_login, u.created_at,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id
              AND s.created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)) AS logins14,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id
              AND s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS logins30,
            DATEDIFF(NOW(), u.last_login) AS days_since_login
     FROM users u
     WHERE u.status <> 'deleted' AND u.account_type IN ('individual','company','vendeur','provider')
     ${period === 30
       ? 'AND u.last_login >= DATE_SUB(NOW(), INTERVAL 30 DAY)'
       : 'AND u.last_login >= DATE_SUB(NOW(), INTERVAL 14 DAY)'}
     ORDER BY u.last_login DESC
     LIMIT 500`,
  );

  const inactiveRows = await query<Record<string, unknown>[]>(
    `SELECT u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.status, u.last_login,
            DATEDIFF(NOW(), u.last_login) AS days_since_login,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id
              AND s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS logins30
     FROM users u
     WHERE u.status <> 'deleted' AND u.account_type IN ('individual','company','vendeur','provider')
       AND (u.last_login IS NULL OR u.last_login < DATE_SUB(NOW(), INTERVAL ? DAY))
     ORDER BY u.last_login IS NULL DESC, u.last_login ASC
     LIMIT 500`,
    [config.inactivityDays],
  );

  const mapUser = (row: Record<string, unknown>) => ({
    publicId: row.public_id,
    accountType: row.account_type,
    accountTypeLabel: TYPE_LABEL[String(row.account_type)] ?? String(row.account_type),
    name: `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || row.business_name || row.email || 'Compte',
    email: row.email,
    phone: row.phone,
    status: row.status,
    lastLogin: row.last_login,
    createdAt: row.created_at,
    logins14: Number(row.logins14 ?? 0),
    logins30: Number(row.logins30 ?? 0),
    daysSinceLogin: row.days_since_login === null ? null : Number(row.days_since_login),
  });

  ok(res, {
    period,
    config,
    summary: {
      total: Number(summary?.total ?? 0),
      active14: Number(summary?.active14 ?? 0),
      active30: Number(summary?.active30 ?? 0),
      inactive: Number(summary?.inactive ?? 0),
    },
    users: rows.map(mapUser),
    inactiveUsers: inactiveRows.map(mapUser),
  });
});

/**
 * GET /api/v1/admin/tracking/users/:publicId — suivi individuel réel :
 * dernière connexion, fréquence, jours actifs sur 14 / 30 jours et opérations.
 */
trackingRouter.get('/users/:publicId', async (req, res) => {
  const config = await loadConfig();
  const user = await queryOne<Record<string, unknown>>(
    `SELECT u.id, u.public_id, u.account_type, u.first_name, u.last_name, u.business_name,
            u.email, u.phone, u.status, u.last_login, u.created_at
     FROM users u WHERE u.public_id = ?`,
    [req.params.publicId],
  );
  if (!user) throw AppError.notFound('Utilisateur introuvable');
  const id = Number(user.id);

  const loginDays = await query<{ day: string; n: number }[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS n
     FROM sessions WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d') ORDER BY day`,
    [id],
  );
  const operationDays = await query<{ day: string; n: number }[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS n
     FROM audit_logs WHERE actor_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d') ORDER BY day`,
    [id],
  );
  const operations = await query<Record<string, unknown>[]>(
    `SELECT action, entity_type, entity_id, result, created_at
     FROM audit_logs WHERE actor_id = ? ORDER BY id DESC LIMIT 60`,
    [id],
  );
  const logins = await query<Record<string, unknown>[]>(
    `SELECT public_id, ip_address, user_agent, created_at, revoked_at
     FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 60`,
    [id],
  );

  const dayMap = new Map<string, number>();
  for (const row of loginDays) dayMap.set(String(row.day).slice(0, 10), Number(row.n));
  for (const row of operationDays) {
    const key = String(row.day).slice(0, 10);
    dayMap.set(key, (dayMap.get(key) ?? 0) + Number(row.n));
  }
  const days = [...dayMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const activeDays14 = days.filter(([d]) => Date.now() - new Date(d).getTime() <= 14 * 86400_000).length;
  const activeDays30 = days.length;
  const logins14 = await queryOne<{ n: number }>(
    'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)',
    [id],
  );
  const logins30 = await queryOne<{ n: number }>(
    'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)',
    [id],
  );

  // Périodes d'inactivité : écarts de plus de 2 jours entre deux journées actives.
  const gaps: { from: string; to: string; days: number }[] = [];
  for (let i = 1; i < days.length; i += 1) {
    const prev = new Date(days[i - 1][0]).getTime();
    const next = new Date(days[i][0]).getTime();
    const diff = Math.round((next - prev) / 86400_000);
    if (diff > 2) gaps.push({ from: days[i - 1][0], to: days[i][0], days: diff - 1 });
  }

  const lastLogin = user.last_login ? new Date(String(user.last_login)) : null;
  ok(res, {
    publicId: user.public_id,
    accountType: user.account_type,
    accountTypeLabel: TYPE_LABEL[String(user.account_type)] ?? String(user.account_type),
    name: `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.business_name || user.email || 'Compte',
    email: user.email,
    phone: user.phone,
    status: user.status,
    createdAt: user.created_at,
    lastLogin: user.last_login,
    daysSinceLogin: lastLogin ? Math.floor((Date.now() - lastLogin.getTime()) / 86400_000) : null,
    logins14: Number(logins14?.n ?? 0),
    logins30: Number(logins30?.n ?? 0),
    activeDays14,
    activeDays30,
    inactivityThresholdDays: config.inactivityDays,
    isInactive:
      !lastLogin || Date.now() - lastLogin.getTime() > config.inactivityDays * 86400_000,
    activeDays: days.map(([day, count]) => ({ day, count })),
    inactivityPeriods: gaps,
    recentOperations: operations.map((op) => ({
      action: op.action,
      entityType: op.entity_type,
      entityId: op.entity_id,
      result: op.result,
      createdAt: op.created_at,
    })),
    sessions: logins.map((s) => ({
      publicId: s.public_id,
      ip: s.ip_address,
      userAgent: s.user_agent,
      createdAt: s.created_at,
      revokedAt: s.revoked_at,
    })),
  });
});

/** Envoi réel d'un message interne (notification persistée, visible par le destinataire). */
async function sendInactivityMessage(
  actorId: number,
  users: { id: number; public_id: string }[],
  message: string,
  automatic: boolean,
): Promise<number> {
  let sent = 0;
  for (const user of users) {
    await execute(
      null,
      `INSERT INTO notifications (user_id, event, channel, title, body, link, sender_label, status, sent_at)
       VALUES (?, 'inactivity.reminder', 'in_app', ?, ?, '/notifications',
               'Administration ALL BUSINESS', 'sent', NOW())`,
      [user.id, automatic ? 'Message de l’administration ALL BUSINESS' : 'Message de l’administration ALL BUSINESS', message],
    );
    sent += 1;
  }
  await audit({
    actorId,
    action: automatic ? 'tracking.messages_automatic' : 'tracking.messages_manual',
    entityType: 'user',
    result: 'success',
    context: { recipients: users.map((u) => u.public_id), count: sent },
  });
  return sent;
}

/** POST /api/v1/admin/tracking/messages — message manuel à un ou plusieurs inactifs. */
trackingRouter.post('/messages', validate(messageSchema), async (req, res) => {
  const a = req.auth!;
  const body = req.body as z.infer<typeof messageSchema>;
  const config = await loadConfig();
  const placeholders = body.recipients.map(() => '?').join(',');
  const users = await query<{ id: number; public_id: string }[]>(
    `SELECT id, public_id FROM users WHERE public_id IN (${placeholders}) AND status <> 'deleted'`,
    body.recipients,
  );
  if (!users.length) throw AppError.notFound('Aucun destinataire valide');
  const message = body.message?.trim() || config.autoMessage;
  const sent = await sendInactivityMessage(a.id, users, message, false);
  ok(res, { sent, recipients: users.map((u) => u.public_id) });
});

/** POST /api/v1/admin/tracking/auto-send — messages automatiques aux comptes inactifs. */
trackingRouter.post('/auto-send', async (req, res) => {
  const a = req.auth!;
  const config = await loadConfig();
  if (!config.autoEnabled) throw AppError.badRequest('L’envoi automatique n’est pas activé');

  // Un même utilisateur ne reçoit pas deux messages automatiques sur 7 jours.
  const users = await query<{ id: number; public_id: string }[]>(
    `SELECT u.id, u.public_id FROM users u
     WHERE u.status = 'active' AND u.account_type IN ('individual','company','vendeur','provider')
       AND (u.last_login IS NULL OR u.last_login < DATE_SUB(NOW(), INTERVAL ? DAY))
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.user_id = u.id AND n.event = 'inactivity.reminder'
           AND n.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       )
     LIMIT 500`,
    [config.inactivityDays],
  );
  const sent = await sendInactivityMessage(a.id, users, config.autoMessage, true);
  ok(res, { sent, total: users.length });
});

/** GET /api/v1/admin/tracking/messages — historique réel des messages envoyés. */
trackingRouter.get('/messages', async (_req, res) => {
  const rows = await query<Record<string, unknown>[]>(
    `SELECT n.id, n.title, n.body, n.created_at, n.sent_at,
            u.public_id, u.first_name, u.last_name, u.business_name, u.email, u.account_type
     FROM notifications n JOIN users u ON u.id = n.user_id
     WHERE n.event = 'inactivity.reminder' AND u.account_type IN ('individual','company','vendeur','provider')
     ORDER BY n.id DESC LIMIT 200`,
  );
  ok(res, rows.map((r) => ({
    id: Number(r.id),
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    recipient: {
      publicId: r.public_id,
      name: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim() || r.business_name || r.email || 'Compte',
      email: r.email,
      accountType: r.account_type,
    },
  })));
});
