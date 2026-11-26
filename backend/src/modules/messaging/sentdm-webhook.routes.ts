/**
 * Webhook SentDM (livraison SMS / WhatsApp / RCS) — réception SÉCURISÉE.
 *
 * Sent envoie un POST signé : HMAC-SHA256 de `{webhookId}.{timestamp}.{corpsBrut}`
 * avec la clé du secret (préfixe `whsec_`, base64). Comparaison timing-safe,
 * protection anti-rejeu (5 minutes) et réponse 200 immédiate.
 *
 * IMPORTANT : ce router est monté dans app.ts AVANT express.json(), car la
 * signature porte sur les octets EXACTS reçus.
 */
import express, { Router, type Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ok } from '../../common/http.js';
import { audit } from '../../common/utils/audit.js';
import { applyWebhookEvent } from './sentdm.service.js';

export const sentdmWebhookRouter = Router();

/** Corps brut conservé pour la vérification de signature. */
const rawParser = express.raw({ type: ['application/json', 'text/plain'], limit: '256kb' });

function reject(res: Response, code: string, message: string, reason: string): void {
  void audit({
    actorId: null,
    actorLabel: 'sentdm:webhook',
    action: 'messaging.webhook_rejected',
    entityType: 'message_outbox',
    result: 'denied',
    reason,
  });
  res.status(401).json({ success: false, error: { code, message } });
}

sentdmWebhookRouter.post('/', rawParser, async (req, res) => {
  const secret = process.env.SENT_DM_WEBHOOK_SECRET?.trim() ?? '';
  if (!secret) {
    // Fail-closed : sans secret configuré, aucun événement n'est accepté.
    res.status(503).json({
      success: false,
      error: { code: 'webhook_not_configured', message: 'Secret webhook SentDM absent — événement ignoré.' },
    });
    return;
  }

  const raw = req.body as Buffer;
  const webhookId = req.headers['x-webhook-id'];
  const timestamp = req.headers['x-webhook-timestamp'];
  const signature = req.headers['x-webhook-signature'];

  if (!raw || raw.length === 0 || typeof webhookId !== 'string' || typeof timestamp !== 'string' || typeof signature !== 'string') {
    reject(res, 'invalid_webhook_signature', 'Signature ou corps absent.', 'en-têtes ou corps manquants');
    return;
  }

  // Clé HMAC : le secret commence par whsec_ suivi d'une charge base64.
  const keyBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signed = `${webhookId}.${timestamp}.${raw.toString('utf8')}`;
  const expected = `v1,${createHmac('sha256', keyBytes).update(signed).digest('base64')}`;

  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(signature.trim());
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    reject(res, 'invalid_webhook_signature', 'Signature HMAC invalide.', 'signature SentDM invalide');
    return;
  }

  // Anti-rejeu : un événement de plus de 5 minutes est refusé.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) {
    reject(res, 'stale_webhook', 'Horodatage hors fenêtre de confiance (5 minutes).', 'rejeu potentiel');
    return;
  }

  let event: { field?: string; event?: string; payload?: Record<string, unknown> };
  try {
    event = JSON.parse(raw.toString('utf8')) as typeof event;
  } catch {
    res.status(400).json({ success: false, error: { code: 'invalid_json', message: 'Corps JSON invalide.' } });
    return;
  }

  const outcome = await applyWebhookEvent(event);
  ok(res, { received: true, ...outcome });
});

/** Ping de configuration (utile pour vérifier le montage de la route). */
sentdmWebhookRouter.get('/', (_req, res) => {
  res.status(404).end();
});
