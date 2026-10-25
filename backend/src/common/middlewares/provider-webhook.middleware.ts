// Vérification des webhooks opérateurs (MTN / Airtel) par signature HMAC-SHA256.
// Le corps brut (raw) est requis : la signature porte sur les octets exacts reçus,
// pas sur le JSON reparsé (espaces/ordre des clés changeraient la signature).
import express, { type NextFunction, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { providerWebhookSecret, requiresWebhookSecret } from '../../config/env.js';
import { audit } from '../utils/audit.js';

/** En-tête de signature par convention opérateur (§9.5). */
const SIGNATURE_HEADERS: Record<'mtn' | 'airtel', string> = {
  mtn: 'x-callback-signature',
  airtel: 'x-signature',
};

export interface ProviderWebhookRequest extends Request {
  rawBody?: Buffer;
  /** Identité opérateur validée par signature (exposée au service). */
  providerSigned?: 'mtn' | 'airtel';
}

function signatureOf(raw: Buffer, secret: string): Buffer {
  return createHmac('sha256', secret).update(raw).digest();
}

function safeEqual(expected: Buffer, provided: Buffer): boolean {
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}

/**
 * Express.raw configuré pour les routes webhook : garde les octets exacts
 * dans req.rawBody pour la vérification, et parse le JSON ensuite.
 */
export const providerWebhookRawParser = express.raw({
  type: ['application/json', 'text/plain'],
  limit: '256kb',
  verify: (req, _res, buf) => {
    // express.raw met le buffer dans req.body ; la vérification a besoin des
    // octets exacts : on les conserve séparément dans req.rawBody.
    (req as ProviderWebhookRequest).rawBody = buf;
  },
});

/**
 * Middleware de vérification : refuse tout webhook
 * - sans signature ou à signature invalide (401),
 * - sans secret configuré en production (503, fail-closed).
 * Chaque refus est tracé dans l'audit sans jamais échoser la signature ni le corps.
 */
export function verifyProviderWebhook(provider: 'mtn' | 'airtel') {
  return async (req: ProviderWebhookRequest, res: Response, next: NextFunction): Promise<void> => {
    const secret = providerWebhookSecret(provider);

    if (!secret) {
      if (requiresWebhookSecret()) {
        res.status(503).json({
          success: false,
          error: { code: 'webhook_not_configured', message: 'Webhook opérateur non configuré : secret HMAC absent.' },
        });
        return;
      }
      // Hors production : secret absent → webhook ignoré, jamais traité.
      res.status(503).json({
        success: false,
        error: { code: 'webhook_not_configured', message: 'Secret HMAC opérateur non configuré — événement ignoré.' },
      });
      return;
    }

    const header = SIGNATURE_HEADERS[provider];
    const provided = req.headers[header];
    const raw = req.rawBody;

    if (!provided || typeof provided !== 'string' || !raw || raw.length === 0) {
      await audit({
        actorId: null,
        actorLabel: `operator:${provider}`,
        action: 'payment.webhook_rejected',
        entityType: 'payment',
        entityId: null,
        reason: 'signature absente ou corps vide',
      });
      res.status(401).json({
        success: false,
        error: { code: 'invalid_webhook_signature', message: 'Signature de webhook absente ou corps vide.' },
      });
      return;
    }

    const expected = signatureOf(raw, secret);
    const trimmed = provided.trim();
    // Format standard opérateur : hexadécimal minuscule/majuscule ; sinon chaîne brute tolérée.
    const providedBytes = /^[0-9a-fA-F]{64}$/.test(trimmed) ? Buffer.from(trimmed, 'hex') : Buffer.from(trimmed, 'utf8');

    if (!safeEqual(expected, providedBytes)) {
      await audit({
        actorId: null,
        actorLabel: `operator:${provider}`,
        action: 'payment.webhook_rejected',
        entityType: 'payment',
        entityId: null,
        reason: 'signature HMAC invalide',
      });
      res.status(401).json({
        success: false,
        error: { code: 'invalid_webhook_signature', message: 'Signature de webhook invalide.' },
      });
      return;
    }

    req.providerSigned = provider;
    next();
  };
}
