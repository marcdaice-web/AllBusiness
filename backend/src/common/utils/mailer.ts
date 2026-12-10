// Envoi d'e-mails — canal réellement configuré uniquement (§14 / §3.7).
// `log`  : aucun réseau, rien n'est transmis → statut « received », JAMAIS « sent ».
// `smtp` : nodemailer avec SMTP_HOST/PORT/SECURE/USER/PASS (variables d'environnement).
// Le module ne prétend jamais une remise qui n'a pas eu lieu.
import nodemailer from 'nodemailer';
import { logger } from './logger.js';
import { getSetting } from './settings.js';

export interface OutgoingMail {
  to: string;
  from?: string;
  replyTo?: string;
  subject: string;
  text: string;
}

export type MailStatus = 'sent' | 'received' | 'failed';

export interface MailResult {
  channel: string;
  status: MailStatus;
  error: string | null;
}

/**
 * Canal e-mail : réglage `notification.channels` (§16), sinon variable MAIL_CHANNEL.
 * Le paramètre ne peut FORCER que la transmission réelle ; sa valeur par défaut « log »
 * (= rien n'est configuré) laisse la parole à MAIL_CHANNEL, sinon la configuration
 * documentée dans le README (MAIL_CHANNEL=smtp) resterait sans effet.
 */
export async function resolveMailChannel(): Promise<string> {
  try {
    const raw = await getSetting('notification.channels');
    if (raw) {
      const parsed = JSON.parse(raw) as { email?: string };
      if (parsed?.email && parsed.email !== 'log') return parsed.email;
    }
  } catch {
    /* paramètre illisible : la variable d'environnement fait foi */
  }
  return process.env.MAIL_CHANNEL ?? 'log';
}

/** Envoie un e-mail et retourne le statut RÉEL obtenu. */
export async function sendMail(mail: OutgoingMail): Promise<MailResult> {
  const channel = await resolveMailChannel();

  if (channel !== 'smtp') {
    // Canal de développement : journalisation locale uniquement, aucune transmission.
    logger.info('mail:outgoing(log)', { to: mail.to, subject: mail.subject });
    return { channel, status: 'received', error: null };
  }

  try {
    const host = process.env.SMTP_HOST;
    if (!host) throw new Error("MAIL_CHANNEL=smtp mais SMTP_HOST est absent de l'environnement");

    const transport = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: (process.env.SMTP_SECURE ?? 'false').toLowerCase() === 'true',
      ...(process.env.SMTP_USER
        ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } }
        : {}),
    });

    const fallbackFrom = (await getSetting('company.email')) ?? 'no-reply@allbusiness.cg';
    await transport.sendMail({
      from: mail.from ?? fallbackFrom,
      to: mail.to,
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
      subject: mail.subject,
      text: mail.text,
    });
    return { channel, status: 'sent', error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('mail:failed', { to: mail.to, subject: mail.subject, error: message });
    return { channel, status: 'failed', error: message.slice(0, 480) };
  }
}
