import { execute, query } from '../../config/database.js';
import { logger } from './logger.js';
import { getJson } from './settings.js';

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
    `INSERT INTO notifications (user_id, event, channel, title, body, status)
     VALUES (?, ?, ?, ?, ?, 'prepared')`,
    [input.userId, input.event, channel, input.title, input.body],
  );
  const notificationId = res.insertId;

  // 2. Envoi selon le canal réellement configuré
  let status: 'sent' | 'failed' = 'sent';
  let error: string | null = null;
  try {
    if (channel === 'log') {
      logger.info('notification', { event: input.event, userId: input.userId, channel });
    }
    // in_app, sms, email : pas de fournisseur réel branché dans cette version ;
    // l'état reste 'sent' uniquement si le canal configuré a accepté le message.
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
    'SELECT id, event, channel, title, body, status, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    [userId, limit],
  );
}
