/**
 * Routes de messagerie SentDM (§14) — SMS, WhatsApp et RCS.
 *
 * - `GET  /messaging/config`     état du canal (aucun secret exposé)
 * - `GET  /messaging/templates`  modèles approuvés disponibles
 * - `GET  /messaging/outbox`     boîte d'envoi et statuts de livraison
 * - `POST /messaging/send`       envoi encadré (modèle obligatoire, opt-out respecté)
 * - `GET  /messaging/optouts`    listes de désabonnement (conformité)
 * - `POST /messaging/optouts`    désabonnement manuel
 *
 * Toute écriture est journalisée dans l'audit ; la permission exigée est
 * `notification.manage` (§5.3) — la navigation reste filtrée côté client.
 */
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { audit } from '../../common/utils/audit.js';
import { clientIp } from '../../common/middlewares/context.js';
import { query } from '../../config/database.js';
import {
  isConfigured,
  listOutbox,
  listTemplates,
  messagingConfig,
  normalizePhone,
  optOut,
  refreshStatus,
  sendMessage,
  type MessageChannel,
} from './sentdm.service.js';

export const messagingRouter = Router();

messagingRouter.use(authenticate);

const channelSchema = z.enum(['auto', 'sms', 'whatsapp', 'rcs']);

/** État du canal : configuré ou non, aucun secret renvoyé. */
messagingRouter.get(
  '/config',
  requirePermission('notification.manage'),
  async (_req, res) => {
    ok(res, messagingConfig());
  },
);

/** Modèles SentDM approuvés (liste vide tant que la clé API est absente). */
messagingRouter.get(
  '/templates',
  requirePermission('notification.manage'),
  async (_req, res) => {
    ok(res, await listTemplates());
  },
);

/** Boîte d'envoi : chaque envoi, son canal, son statut réel et son refus éventuel. */
messagingRouter.get(
  '/outbox',
  requirePermission('notification.manage'),
  async (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    ok(res, await listOutbox(Number.isFinite(limit) ? limit : 50));
  },
);

/** Sondage du statut réel chez le fournisseur (complément du webhook). */
messagingRouter.get(
  '/outbox/:publicId/status',
  requirePermission('notification.manage'),
  async (req, res) => {
    ok(res, await refreshStatus(req.params.publicId));
  },
);

const sendSchema = z.object({
  to: z.string().trim().min(6).max(32),
  channel: channelSchema.optional(),
  templateId: z.string().trim().min(3).max(120).optional(),
  templateName: z.string().trim().min(2).max(120).optional(),
  parameters: z.record(z.string().max(200), z.string().max(500)).optional(),
  sandbox: z.boolean().optional(),
});

/** Envoi : routage SentDM, formatage E.164, conformité (opt-out) et traçage. */
messagingRouter.post(
  '/send',
  requirePermission('notification.manage'),
  validate(sendSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof sendSchema>;
    const result = await sendMessage({
      to: body.to,
      channel: (body.channel ?? 'auto') as MessageChannel,
      templateId: body.templateId,
      templateName: body.templateName,
      parameters: body.parameters,
      sandbox: body.sandbox,
      senderId: auth.id,
    });

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'messaging.send',
      entityType: 'message_outbox',
      entityId: result.publicId,
      result: result.status === 'failed' ? 'error' : 'success',
      reason: result.note,
      context: { channel: result.channel, provider: result.provider, status: result.status },
      ipAddress: clientIp(req),
      requestId: req.requestId,
    });

    ok(res, result, undefined, 201);
  },
);

/** Désabonnements enregistrés (conformité). */
messagingRouter.get(
  '/optouts',
  requirePermission('notification.manage'),
  async (_req, res) => {
    const rows = await query<{ phone: string; channel: string; reason: string | null; created_at: Date }[]>(
      'SELECT phone, channel, reason, created_at FROM message_opt_outs ORDER BY id DESC LIMIT 100',
    );
    ok(
      res,
      rows.map((r) => ({
        phone: r.phone,
        channel: r.channel,
        reason: r.reason,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    );
  },
);

const optOutSchema = z.object({
  to: z.string().trim().min(6).max(32),
  channel: z.enum(['sms', 'whatsapp', 'rcs', 'all']).optional(),
  reason: z.string().trim().max(120).optional(),
});

/** Désabonnement manuel (demande d'un destinataire traitée par un opérateur). */
messagingRouter.post(
  '/optouts',
  requirePermission('notification.manage'),
  validate(optOutSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof optOutSchema>;
    const phone = normalizePhone(body.to);
    const channel = body.channel ?? 'all';
    await optOut(phone, channel, body.reason ?? 'Désabonnement manuel');

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'messaging.opt_out',
      entityType: 'message_opt_out',
      entityId: phone,
      result: 'success',
      context: { channel },
      ipAddress: clientIp(req),
      requestId: req.requestId,
    });

    ok(res, { phone, channel, optedOut: true }, undefined, 201);
  },
);

/** Rappel honnête : sans clé SentDM, aucun envoi réel n'est possible. */
messagingRouter.get('/health', async (_req, res) => {
  ok(res, { configured: isConfigured() });
});
