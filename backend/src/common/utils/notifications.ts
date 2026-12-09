import { execute, query, queryOne } from '../../config/database.js';
import { logger } from './logger.js';
import { getJson } from './settings.js';
import { sendMail } from './mailer.js';
import { sendNotificationSms } from '../../modules/messaging/sentdm.service.js';

/**
 * Notifications (§14) : on n'annonce JAMAIS « envoyé » si le service d'envoi
 * a échoué. Les canaux sont ceux réellement configurés — en développement,
 * le canal « log » journalise côté serveur (aucun fournisseur SMS/e-mail branché).
 */
type Channel = 'sms' | 'email' | 'in_app' | 'log';

interface ChannelConfig {
  otp?: string;
  email?: string;
  sms?: string;
  in_app?: boolean;
}

export async function notify(input: {
  userId: number;
  event: string;
  title: string;
  body: string;
  channel?: Channel;
  /** Conversation concernée : permet de répondre directement depuis la notification. */
  conversationId?: number | null;
  /** Page métier vers laquelle diriger l'utilisateur (chemin interne). */
  link?: string | null;
  /** Nom lisible de l'expéditeur (affiché dans la fenêtre de lecture). */
  senderLabel?: string | null;
}): Promise<void> {
  const channels = await getJson<ChannelConfig>('notification.channels', {
    otp: 'log',
    email: 'log',
    sms: 'log',
    in_app: true,
  });
  const channel: Channel =
    input.channel ?? (channels.in_app === false ? 'log' : 'in_app');

  // 1. Message préparé
  const res = await execute(null,
    `INSERT INTO notifications (user_id, event, channel, title, body, conversation_id, link, sender_label, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'prepared')`,
    [
      input.userId,
      input.event,
      channel,
      input.title,
      input.body,
      input.conversationId ?? null,
      input.link ?? null,
      input.senderLabel ?? null,
    ],
  );
  const notificationId = res.insertId;

  // 2. Envoi selon le canal réellement configuré — jamais de « sent » sans preuve (§14).
  let status: 'prepared' | 'sent' | 'delivered' | 'failed' = 'prepared';
  let error: string | null = null;
  try {
    if (channel === 'log') {
      // Canal de développement : journalisation serveur uniquement, rien n est transmis.
      logger.info('notification', { event: input.event, userId: input.userId, channel });
      status = 'prepared';
    } else if (channel === 'in_app') {
      // Présente dans l'espace utilisateur : en attente d accusé de réception (§14).
      status = 'sent';
    } else if (channel === 'email') {
      // Envoi RÉEL via le canal configuré (mailer : smtp en production, log en dev).
      const row = await queryOne<{ email: string | null }>('SELECT email FROM users WHERE id = ?', [input.userId]);
      if (!row?.email) {
        error = 'Aucune adresse e-mail sur le compte';
        status = 'failed';
      } else {
        const result = await sendMail({ to: row.email, subject: input.title, text: input.body });
        status = result.status === 'sent' ? 'sent' : result.status === 'failed' ? 'failed' : 'prepared';
        error = result.error;
      }
    } else if (channel === 'sms') {
      // Envoi RÉEL via SentDM si SENT_DM_API_KEY + SENT_DM_TEMPLATE_NAME sont
      // fournis ; sinon le message reste « préparé » et rien n'est annoncé envoyé (§14).
      const row = await queryOne<{ phone: string | null }>('SELECT phone FROM users WHERE id = ?', [input.userId]);
      if (!row?.phone) {
        error = 'Aucun numéro de téléphone sur le compte';
        status = 'failed';
      } else {
        const result = await sendNotificationSms({
          to: row.phone,
          title: input.title,
          body: input.body,
          targetUserId: input.userId,
        });
        status = result.status === 'logged' ? 'prepared' : result.status === 'failed' ? 'failed' : 'sent';
        if (status === 'failed') error = result.note;
      }
    }
  } catch (err) {
    status = 'failed';
    error = err instanceof Error ? err.message : String(err);
  }

  await execute(null, 'UPDATE notifications SET status = ?, error = ?, sent_at = NOW() WHERE id = ?', [
    status,
    error,
    notificationId,
  ]);
  await execute(
    null,
    'INSERT INTO notification_attempts (notification_id, attempt, status, error) VALUES (?, 1, ?, ?)',
    [notificationId, status, error],
  );
}

export async function notificationsForUser(userId: number, limit = 50) {
  return query(
         `SELECT n.id, n.event, n.channel, n.title, n.body, n.status, n.created_at,
            n.link, n.sender_label, c.public_id AS conversation_public_id
     FROM notifications n
     LEFT JOIN conversations c ON c.id = n.conversation_id
     WHERE n.user_id = ? ORDER BY n.id DESC LIMIT ?`,
    [userId, limit],
  );
}

/**
 * Notification de tous les utilisateurs actifs portant l'un des rôles donnés.
 * Utilisée pour le circuit des dossiers (agent → opérations → finance) :
 * chaque étape prévient automatiquement les responsables concernés.
 */
export async function notifyRoles(
  roleCodes: string[],
  input: {
    event: string;
    title: string;
    body: string;
    channel?: Channel;
    conversationId?: number | null;
    link?: string | null;
    senderLabel?: string | null;
  },
): Promise<number> {
  if (roleCodes.length === 0) return 0;
  const placeholders = roleCodes.map(() => '?').join(',');
  const rows = await query<{ id: number }[]>(
    `SELECT DISTINCT u.id
     FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE r.code IN (${placeholders}) AND u.status = 'active'`,
    roleCodes,
  );
  let sent = 0;
  for (const row of rows) {
    await notify({
      userId: Number(row.id),
      event: input.event,
      title: input.title,
      body: input.body,
      channel: input.channel ?? 'in_app',
      conversationId: input.conversationId ?? null,
      link: input.link ?? null,
      senderLabel: input.senderLabel ?? null,
    }).catch(() => undefined);
    sent += 1;
  }
  return sent;
}
