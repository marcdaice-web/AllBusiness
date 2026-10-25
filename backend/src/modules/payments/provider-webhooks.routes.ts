/**
 * Webhooks opérateurs MTN / Airtel (§9.5) — serveur de réception SÉCURISÉ :
 * signatures HMAC-SHA256 sur le corps brut, comparaison timing-safe, idempotence R5.
 *
 * IMPORTANT : ce router est monté dans app.ts AVANT express.json() pour que
 * le parser raw puisse extraire les octets exacts signés par l'opérateur (req.rawBody).
 */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { ok } from '../../common/http.js';
import {
  providerWebhookRawParser,
  verifyProviderWebhook,
  type ProviderWebhookRequest,
} from '../../common/middlewares/provider-webhook.middleware.js';
import * as payments from './payments.service.js';

export const providerWebhooksRouter = Router();

/** Normalisation du statut opérateur (MTN renvoie SUCCESSFUL, Airtel TXN_SUCCESS, etc.). */
const statusSchema = z
  .string()
  .transform((v) => v.toLowerCase())
  .pipe(
    z
      .string()
      .refine((v) => /^(success|successful|success_|txn_success|completed)$/.test(v) || /^(fail|failed|failure|txn_failed|error|rejected)/.test(v), {
        message: 'Statut opérateur non reconnu',
      }),
  )
  .transform((v) => (v.startsWith('success') || v === 'txn_success' || v === 'completed' ? 'success' : 'failure'));

const webhookPayload = z.object({
  provider: z.enum(['mtn', 'airtel']),
  externalEventId: z.string().trim().min(3).max(80),
  externalReference: z.string().trim().min(3).max(80),
  amount: z.number().int().positive(),
  status: statusSchema,
});

/**
 * Extraction tolérante du payload selon les gabarits d'événement des opérateurs :
 * `external_event_id` (snake), `eventId` (camel), `id` (MTN), `reference`... —
 * la validité de la signature reste le seul garant de l'authenticité.
 */
function extractPayload(provider: 'mtn' | 'airtel', raw: unknown): Record<string, unknown> {
  const body = (raw ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]): unknown => {
    for (const k of keys) {
      const v = body[k];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  };
  // Les opérateurs encapsulent parfois l'événement (body.event / body.data / body.transaction).
  const nested = (body.event ?? body.data ?? body.transaction ?? {}) as Record<string, unknown>;
  const from = (obj: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
    }
    return undefined;
  };

  const externalEventId = from(body, ['external_event_id', 'externalEventId', 'event_id', 'eventId', 'id']) ?? from(nested, ['external_event_id', 'externalEventId', 'event_id', 'eventId', 'id']);
  const externalReference = from(body, ['external_reference', 'externalRef', 'externalReference', 'reference']) ?? from(nested, ['external_reference', 'externalRef', 'externalReference', 'reference']);
  const amountRaw = from(body, ['amount']) ?? from(nested, ['amount']);
  const statusRaw = from(body, ['status', 'financialTransactionStatus']) ?? from(nested, ['status', 'financialTransactionStatus']);

  return {
    provider,
    externalEventId,
    externalReference,
    amount: typeof amountRaw === 'string' ? Number(amountRaw.replace(/[^\d.-]/g, '')) : amountRaw,
    status: statusRaw,
  };
}

for (const provider of ['mtn', 'airtel'] as const) {
  providerWebhooksRouter.post(
    `/${provider}`,
    providerWebhookRawParser,
    verifyProviderWebhook(provider),
    async (req, res) => {
      const providerReq = req as ProviderWebhookRequest;
      if (providerReq.providerSigned !== provider) {
        throw AppError.forbidden('Webhook non authentifié');
      }
      let body: unknown;
      try {
        body = JSON.parse(providerReq.rawBody!.toString('utf8'));
      } catch {
        throw AppError.validation('Corps du webhook illisible (JSON attendu)');
      }
      const parsed = webhookPayload.safeParse(extractPayload(provider, body));
      if (!parsed.success) {
        throw AppError.validation('Payload de webhook opérateur incomplet ou invalide');
      }
      // Circuit identique à la simulation : idempotence R5, montant contrôlé, confirmations tracées.
      ok(res, await payments.handleProviderEvent(parsed.data));
    },
  );
}
