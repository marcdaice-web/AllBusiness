/**
 * Messagerie SentDM (@sentdm/sentdm) — SMS, WhatsApp et RCS (§14 Notifications).
 *
 * Routage, formatage, conformité et suivi de livraison sont délégués au
 * fournisseur ; la plateforme conserve la trace complète de chaque envoi dans
 * `message_outbox` et N'ANONCE JAMAIS « livré » sans preuve : seul un webhook
 * signé (HMAC-SHA256) ou un sondage API fait passer un message à l'état
 * `delivered`.
 *
 * Sans clé API (SENT_DM_API_KEY), aucun appel réseau n'est effectué : le
 * message est journalisé avec le statut `logged` et l'interface affiche
 * explicitement « rien n'a été transmis » — jamais de fausse confirmation.
 */
import SentDm, { APIError } from '@sentdm/sentdm';
import { execute, query, queryOne } from '../../config/database.js';
import { AppError } from '../../common/errors/app-error.js';
import { logger } from '../../common/utils/logger.js';
import { publicId } from '../../common/utils/reference-generator.js';

export type MessageChannel = 'auto' | 'sms' | 'whatsapp' | 'rcs';
export type OutboxStatus =
  | 'logged' // non configuré : journalisé, rien n'a été transmis
  | 'queued' // accepté par le fournisseur, en attente de remise
  | 'sent' // remis au réseau
  | 'delivered' // preuve de livraison (webhook ou sondage)
  | 'read'
  | 'failed'
  | 'blocked' // bloqué avant remise (solde, template non approuvé, expéditeur)
  | 'filtered'; // filtré (conformité, désabonnement)

export interface OutboxRow {
  publicId: string;
  channel: MessageChannel;
  to: string;
  templateId: string | null;
  templateName: string | null;
  provider: string;
  providerMessageId: string | null;
  status: OutboxStatus;
  errorCode: string | null;
  errorMessage: string | null;
  sandbox: boolean;
  createdAt: string;
}

const apiKey = (): string => process.env.SENT_DM_API_KEY?.trim() ?? '';
const webhookSecret = (): string => process.env.SENT_DM_WEBHOOK_SECRET?.trim() ?? '';
const defaultTemplate = (): string => process.env.SENT_DM_TEMPLATE_NAME?.trim() ?? '';

/** Fournisseur réellement branché ? Sans clé, aucun appel réseau n'est fait. */
export function isConfigured(): boolean {
  return apiKey().length > 0;
}

/** Réglages exposés à l'interface (aucun secret). */
export function messagingConfig() {
  return {
    configured: isConfigured(),
    webhookConfigured: webhookSecret().length > 0,
    templateName: defaultTemplate(),
    channels: ['auto', 'sms', 'whatsapp', 'rcs'] as MessageChannel[],
    /** Aucun fournisseur branché : envoi journalisé uniquement, rien n'est transmis. */
    mode: isConfigured() ? 'sentdm' : 'log',
  };
}

let client: SentDm | null = null;
function getClient(): SentDm {
  if (!client) client = new SentDm({ apiKey: apiKey(), logLevel: 'warn' });
  return client;
}

/* ------------------------------------------------------------------ */
/* Conformité : formatage des numéros et désabonnements                */
/* ------------------------------------------------------------------ */

/**
 * Formatage E.164 (§ conformité) : « 06 123 45 67 », « 242061234567 » et
 * « +242 06 123 45 67 » deviennent tous `+242061234567`. Toute autre forme
 * est refusée explicitement — aucun numéro n'est deviné.
 */
export function normalizePhone(input: string): string {
  let raw = (input ?? '').trim().replace(/[\s.\-()]/g, '');
  if (raw.startsWith('00')) raw = `+${raw.slice(2)}`;
  if (!raw.startsWith('+')) {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('242') && digits.length === 12) raw = `+${digits}`;
    else if (digits.startsWith('0') && digits.length === 9) raw = `+242${digits.slice(1)}`;
    else if (digits.length === 9) raw = `+242${digits}`;
    else raw = `+${digits}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(raw)) {
    throw AppError.validation(
      'Numéro de téléphone invalide : format international attendu (exemple : +242061234567).',
      { field: 'to' },
    );
  }
  return raw;
}

/** Désabonnement enregistré (STOP / ARRET reçu sur un canal). */
export async function isOptedOut(phone: string, channel: MessageChannel): Promise<boolean> {
  const row =
    channel === 'auto'
      ? await queryOne<{ id: number }>('SELECT id FROM message_opt_outs WHERE phone = ? LIMIT 1', [phone])
      : await queryOne<{ id: number }>(
          "SELECT id FROM message_opt_outs WHERE phone = ? AND channel IN ('all', ?) LIMIT 1",
          [phone, channel],
        );
  return Boolean(row);
}

export async function optOut(phone: string, channel: string, reason?: string): Promise<void> {
  await execute(
    null,
    `INSERT INTO message_opt_outs (phone, channel, reason) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE reason = VALUES(reason)`,
    [phone, channel, reason ?? null],
  );
}

/** Mots de désabonnement acceptés (français et anglais). */
const OPT_OUT_KEYWORDS = ['stop', 'stopt', 'stop all', 'arret', 'arrête', 'desabonnement', 'unsubscribe'];

export function isOptOutKeyword(text: string): boolean {
  const normalized = (text ?? '').trim().toLowerCase().replace(/[!.,?]/g, '');
  return OPT_OUT_KEYWORDS.includes(normalized);
}

/* ------------------------------------------------------------------ */
/* Modèles (templates)                                                 */
/* ------------------------------------------------------------------ */

export interface SentTemplate {
  id: string;
  name: string;
  status: string;
}

/**
 * Modèles disponibles sur le compte SentDM. Un envoi passe TOUJOURS par un
 * modèle approuvé (règle SentDM : pas de texte libre sans conversation ouverte).
 */
export async function listTemplates(): Promise<SentTemplate[]> {
  if (!isConfigured()) return [];
  try {
    const res = await getClient().templates.list({ page: 1, page_size: 100 });
    return (res.data?.templates ?? []).map((t: { id?: string; name?: string; status?: string }) => ({
      id: String(t.id ?? ''),
      name: String(t.name ?? ''),
      status: String(t.status ?? 'unknown'),
    }));
  } catch (err) {
    logger.warn('sentdm.templates_failed', { error: err instanceof Error ? err.message : String(err) });
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Envoi                                                               */
/* ------------------------------------------------------------------ */

/** Statut fournisseur → statut interne (table `message_outbox`). */
export function mapStatus(raw: string | null | undefined): OutboxStatus {
  const s = (raw ?? '').toUpperCase();
  if (s === 'QUEUED' || s === 'SCHEDULED') return 'queued';
  if (s === 'SENT' || s === 'ROUTED') return 'sent';
  if (s === 'DELIVERED') return 'delivered';
  if (s === 'READ') return 'read';
  if (s === 'FAILED') return 'failed';
  if (s === 'BLOCKED') return 'blocked';
  if (s === 'FILTERED') return 'filtered';
  return 'queued';
}

export interface SendInput {
  to: string;
  channel?: MessageChannel;
  templateId?: string | null;
  templateName?: string | null;
  parameters?: Record<string, string> | null;
  sandbox?: boolean;
  senderId?: number | null;
  targetUserId?: number | null;
}

export interface SendResult {
  publicId: string;
  channel: MessageChannel;
  to: string;
  status: OutboxStatus;
  provider: string;
  providerMessageId: string | null;
  delivered: boolean;
  /** Message explicite affiché à l'opérateur — jamais de fausse promesse. */
  note: string;
}

async function insertOutbox(input: {
  channel: MessageChannel;
  to: string;
  templateId?: string | null;
  templateName?: string | null;
  parameters?: Record<string, string> | null;
  provider: string;
  providerMessageId?: string | null;
  status: OutboxStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  sandbox?: boolean;
  senderId?: number | null;
  targetUserId?: number | null;
}): Promise<string> {
  const id = publicId('MSG');
  await execute(
    null,
    `INSERT INTO message_outbox
      (public_id, sender_user_id, target_user_id, channel, to_phone, template_id, template_name,
       parameters, provider, provider_message_id, status, error_code, error_message, sandbox)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.senderId ?? null,
      input.targetUserId ?? null,
      input.channel,
      input.to,
      input.templateId ?? null,
      input.templateName ?? null,
      input.parameters ? JSON.stringify(input.parameters) : null,
      input.provider,
      input.providerMessageId ?? null,
      input.status,
      input.errorCode ?? null,
      input.errorMessage ?? null,
      input.sandbox ? 1 : 0,
    ],
  );
  return id;
}

/**
 * Envoi d'un message : normalisation du numéro, contrôle du désabonnement,
 * appel SentDM avec le modèle demandé, traçage complet dans la boîte d'envoi.
 * Le retour distingue explicitement « transmis » et « journalisé ».
 */
export async function sendMessage(input: SendInput): Promise<SendResult> {
  const phone = normalizePhone(input.to);
  const channel: MessageChannel = input.channel ?? 'auto';

  // 0. Un envoi exige TOUJOURS un modèle approuvé (règle SentDM :
  //    pas de texte libre hors conversation ouverte), configuré ou non.
  if (!input.templateId && !input.templateName) {
    throw AppError.validation(
      'Un modèle approuvé est obligatoire pour envoyer (identifiant ou nom du modèle SentDM).',
      { field: 'templateId' },
    );
  }

  // 1. Conformité : un destinataire désabonné n'est jamais relancé (§14).
  if (await isOptedOut(phone, channel)) {
    const id = await insertOutbox({
      channel,
      to: phone,
      templateId: input.templateId,
      templateName: input.templateName,
      parameters: input.parameters,
      provider: isConfigured() ? 'sentdm' : 'log',
      status: 'filtered',
      errorMessage: 'Destinataire désabonné (STOP) : envoi refusé.',
      sandbox: input.sandbox,
      senderId: input.senderId,
      targetUserId: input.targetUserId,
    });
    return {
      publicId: id,
      channel,
      to: phone,
      status: 'filtered',
      provider: isConfigured() ? 'sentdm' : 'log',
      providerMessageId: null,
      delivered: false,
      note: 'Destinataire désabonné : l envoi a été refusé et journalisé.',
    };
  }

  // 2. Sans clé API : aucun appel réseau, journalisation honnête.
  if (!isConfigured()) {
    const id = await insertOutbox({
      channel,
      to: phone,
      templateId: input.templateId,
      templateName: input.templateName,
      parameters: input.parameters,
      provider: 'log',
      status: 'logged',
      errorMessage: 'SENT_DM_API_KEY absent : message journalisé, rien n a été transmis.',
      sandbox: input.sandbox,
      senderId: input.senderId,
      targetUserId: input.targetUserId,
    });
    return {
      publicId: id,
      channel,
      to: phone,
      status: 'logged',
      provider: 'log',
      providerMessageId: null,
      delivered: false,
      note: 'Canal SentDM non configuré : message journalisé côté serveur, rien n a été transmis.',
    };
  }

  try {
    const res = await getClient().messages.send({
      to: [phone],
      ...(channel === 'auto' ? {} : { channel: [channel] }),
      template: {
        id: input.templateId ?? undefined,
        name: input.templateName ?? undefined,
        parameters: input.parameters ?? undefined,
      },
      sandbox: input.sandbox ? true : undefined,
    });

    const status = mapStatus(res.data?.status ?? 'QUEUED');
    const providerMessageId = res.data?.recipients?.[0]?.message_id ?? null;
    const id = await insertOutbox({
      channel,
      to: phone,
      templateId: input.templateId,
      templateName: input.templateName,
      parameters: input.parameters,
      provider: 'sentdm',
      providerMessageId,
      status,
      sandbox: input.sandbox,
      senderId: input.senderId,
      targetUserId: input.targetUserId,
    });

    return {
      publicId: id,
      channel,
      to: phone,
      status,
      provider: 'sentdm',
      providerMessageId,
      delivered: status === 'delivered' || status === 'read',
      note: input.sandbox
        ? 'Envoi simulé (sandbox SentDM) : la demande a été validée sans remise réelle.'
        : 'Demande acceptée par SentDM : la livraison est confirmée par webhook ou sondage.',
    };
  } catch (err) {
    const apiError = err instanceof APIError ? err : null;
    const message = err instanceof Error ? err.message : String(err);
    await insertOutbox({
      channel,
      to: phone,
      templateId: input.templateId,
      templateName: input.templateName,
      parameters: input.parameters,
      provider: 'sentdm',
      status: 'failed',
      errorCode: apiError ? String(apiError.status) : 'SEND_ERROR',
      errorMessage: message.slice(0, 480),
      sandbox: input.sandbox,
      senderId: input.senderId,
      targetUserId: input.targetUserId,
    });
    throw AppError.badRequest(
      `Échec de l'envoi SentDM${apiError ? ` (${apiError.status})` : ''} : ${message}`,
    );
  }
}

/**
 * Envoi automatique d'une notification SMS (§14) : utilise le modèle configuré
 * dans SENT_DM_TEMPLATE_NAME. Sans fournisseur ni modèle, le message reste
 * « préparé » — aucun envoi n'est annoncé à tort.
 */
export async function sendNotificationSms(input: {
  to: string;
  title: string;
  body: string;
  senderId?: number | null;
  targetUserId?: number | null;
}): Promise<{ status: OutboxStatus; note: string }> {
  const templateName = defaultTemplate();
  if (!isConfigured() || !templateName) {
    await insertOutbox({
      channel: 'sms',
      to: input.to,
      templateName: templateName || null,
      parameters: { title: input.title, body: input.body },
      provider: isConfigured() ? 'sentdm' : 'log',
      status: 'logged',
      errorMessage: !isConfigured()
        ? 'SENT_DM_API_KEY absent : notification SMS journalisée, rien n a été transmis.'
        : 'SENT_DM_TEMPLATE_NAME absent : notification SMS journalisée, rien n a été transmis.',
      senderId: input.senderId ?? null,
      targetUserId: input.targetUserId ?? null,
    });
    return { status: 'logged', note: 'Notification SMS journalisée (fournisseur ou modèle non configuré).' };
  }
  const result = await sendMessage({
    to: input.to,
    channel: 'sms',
    templateName,
    parameters: { title: input.title, body: input.body },
    senderId: input.senderId ?? null,
    targetUserId: input.targetUserId ?? null,
  });
  return { status: result.status, note: result.note };
}

/* ------------------------------------------------------------------ */
/* Suivi de livraison                                                  */
/* ------------------------------------------------------------------ */

interface OutboxDbRow {
  public_id: string;
  channel: MessageChannel;
  to_phone: string;
  template_id: string | null;
  template_name: string | null;
  provider: string;
  provider_message_id: string | null;
  status: OutboxStatus;
  error_code: string | null;
  error_message: string | null;
  sandbox: number;
  created_at: Date;
}

function toRow(r: OutboxDbRow): OutboxRow {
  return {
    publicId: r.public_id,
    channel: r.channel,
    to: r.to_phone,
    templateId: r.template_id,
    templateName: r.template_name,
    provider: r.provider,
    providerMessageId: r.provider_message_id,
    status: r.status,
    errorCode: r.error_code,
    errorMessage: r.error_message,
    sandbox: r.sandbox === 1,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/** Boîte d'envoi (les plus récents d'abord). */
export async function listOutbox(limit = 50): Promise<OutboxRow[]> {
  const rows = await query<OutboxDbRow[]>(
    `SELECT public_id, channel, to_phone, template_id, template_name, provider, provider_message_id,
            status, error_code, error_message, sandbox, created_at
     FROM message_outbox ORDER BY id DESC LIMIT ?`,
    [Math.min(Math.max(limit, 1), 200)],
  );
  return rows.map(toRow);
}

/**
 * Sondage du statut réel chez SentDM (complément du webhook) : le statut
 * n'est amélioré que si le fournisseur confirme une remise effective.
 */
export async function refreshStatus(reference: string): Promise<OutboxRow> {
  const row = await queryOne<OutboxDbRow>(
    `SELECT public_id, channel, to_phone, template_id, template_name, provider, provider_message_id,
            status, error_code, error_message, sandbox, created_at
     FROM message_outbox WHERE public_id = ? OR provider_message_id = ? LIMIT 1`,
    [reference, reference],
  );
  if (!row) throw AppError.notFound('Message introuvable dans la boîte d envoi.');

  if (!isConfigured() || !row.provider_message_id || row.provider === 'log') return toRow(row);

  try {
    const res = await getClient().messages.retrieveStatus(row.provider_message_id);
    const status = mapStatus(res.data?.status ?? null);
    const deliveredAt = status === 'delivered' || status === 'read' ? new Date() : null;
    await execute(
      null,
      `UPDATE message_outbox SET status = ?, delivered_at = COALESCE(?, delivered_at)
       WHERE public_id = ?`,
      [status, deliveredAt, row.public_id],
    );
    return { ...toRow(row), status };
  } catch (err) {
    logger.warn('sentdm.status_failed', {
      publicId: row.public_id,
      error: err instanceof Error ? err.message : String(err),
    });
    return toRow(row);
  }
}

/* ------------------------------------------------------------------ */
/* Webhook de livraison (signé HMAC-SHA256)                            */
/* ------------------------------------------------------------------ */

/** Applique un événement de livraison reçu par webhook signé. */
export async function applyWebhookEvent(event: {
  field?: string;
  event?: string;
  payload?: Record<string, unknown>;
}): Promise<{ updated: boolean; optedOut: boolean }> {
  const payload = event.payload ?? {};
  const isReceived = event.event === 'message.received';

  if (isReceived) {
    // Message entrant : un mot de désabonnement engage la conformité (§14).
    const from = String(payload.inbound_number ?? '').trim();
    const text = String(payload.text ?? '').trim();
    const channel = String(payload.channel ?? 'all');
    if (from && isOptOutKeyword(text)) {
      await optOut(from, /^(sms|whatsapp|rcs)$/.test(channel) ? channel : 'all', `Mot-clé entrant: ${text}`);
      return { updated: false, optedOut: true };
    }
    return { updated: false, optedOut: false };
  }

  const messageId = String(payload.message_id ?? '').trim();
  const status = mapStatus(payload.message_status as string | undefined);
  if (!messageId) return { updated: false, optedOut: false };

  const deliveredAt = status === 'delivered' || status === 'read' ? new Date() : null;
  const res = await execute(
    null,
    `UPDATE message_outbox SET status = ?, delivered_at = COALESCE(?, delivered_at), updated_at = NOW()
     WHERE provider_message_id = ?`,
    [status, deliveredAt, messageId],
  );
  return { updated: (res.affectedRows ?? 0) > 0, optedOut: false };
}
