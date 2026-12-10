import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { renderReceiptPdf } from './receipts.pdf.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './receipts.service.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const receiptsRouter = Router();

const listQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  type: z.enum(['VAL', 'OM', 'PAY', 'BNK', 'JRN']).optional(),
  status: z.enum(['paye', 'attente', 'echec', 'issued']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/receipts — liste des reçus (portée « own » par défaut, « all » si permission). */
receiptsRouter.get('/', authenticate, validate(listQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;
  ok(res, await service.listReceipts(actor(req), filters));
});

/**
 * GET /api/v1/receipts/verify/:reference — vérification PUBLIQUE (§20.8) :
 * confirme l'authenticité sans exposer le détail confidentiel du dossier.
 */
receiptsRouter.get('/verify/:reference', validate(z.object({ reference: z.string().min(6).max(40) }), 'params'), async (req, res) => {
  ok(res, await service.verifyReceipt(req.params.reference));
});

/**
 * GET /api/v1/receipts/model/pdf — modèle réel du reçu (rendu identique aux
 * reçus émis, QR code de vérification inclus), sans donnée client réelle.
 */
receiptsRouter.get('/model/pdf', authenticate, async (_req, res) => {
  const now = new Date();
  const model: service.ReceiptRow = {
    id: 0,
    reference: 'MODELE-RECU',
    type: 'PAY',
    status: 'issued',
    content: JSON.stringify({
      missionReference: 'MSI-EXEMPLE',
      requestReference: 'REQ-EXEMPLE',
      service: 'Prestation de service ALL BUSINESS',
      amount: 250000,
      currency: 'XAF',
      method: 'airtel_money',
      externalReference: 'AIR-EXEMPLE',
      issuedAt: now.toISOString(),
      confirmationMode: 'manual',
      confirmedBy: 'ALL BUSINESS — Finance',
    }),
    mission_id: null,
    payment_id: null,
    payout_id: null,
    journal_entry_id: null,
    issued_at: now,
    issued_by: 'ALL BUSINESS',
    mission_public_id: 'MSI-EXEMPLE',
    mission_title: 'Prestation de service ALL BUSINESS',
    request_reference: 'REQ-EXEMPLE',
    client_name: 'Client exemple',
    provider_name: 'Prestataire exemple',
    payment_status: 'confirmed',
    payment_amount: 250000,
    commission_amount: 12500,
    provider_net: 237500,
    cancelled_at: null,
    cancel_reason: null,
    replaced_by_receipt_id: null,
    is_model: true,
  };
  const pdf = await renderReceiptPdf(model);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="modele-recu-all-business.pdf"');
  res.status(200).send(pdf);
});

/**
 * GET /api/v1/receipts/:reference/pdf — téléchargement du reçu au format PDF réel (§11).
 * Authentifié ; même contrôle de portée que le détail (§5.4).
 */
receiptsRouter.get('/:reference/pdf', authenticate, async (req, res) => {
  const receipt = await service.getReceipt(actor(req), req.params.reference);
  const pdf = await renderReceiptPdf(receipt);
  res.setHeader('Content-Type', 'application/pdf');
  // Affichage intégré (iframe) et téléchargement explicite depuis l'interface.
  res.setHeader('Content-Disposition', `inline; filename="recu-${receipt.reference}.pdf"`);
  res.status(200).send(pdf);
});

/** GET /api/v1/receipts/:reference — détail d'un reçu. */
receiptsRouter.get('/:reference', authenticate, async (req, res) => {
  ok(res, await service.getReceipt(actor(req), req.params.reference));
});

/** POST /api/v1/receipts/:reference/cancel — annulation TRACÉE avec motif + remplaçant optionnel (§11.5, R6). */
receiptsRouter.post(
  '/:reference/cancel',
  authenticate,
  requirePermission('receipt.cancel'),
  validate(
    z.object({
      reason: z.string().trim().min(3).max(500),
      replacementReference: z.string().min(6).max(40).optional(),
    }),
  ),
  async (req, res) => {
    const { reason, replacementReference } = req.body;
    ok(res, await service.cancelReceipt(actor(req), req.params.reference, reason, replacementReference));
  },
);
