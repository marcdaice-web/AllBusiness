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
 * GET /api/v1/receipts/:reference/pdf — téléchargement du reçu au format PDF réel (§11).
 * Authentifié ; même contrôle de portée que le détail (§5.4).
 */
receiptsRouter.get('/:reference/pdf', authenticate, async (req, res) => {
  const receipt = await service.getReceipt(actor(req), req.params.reference);
  const pdf = await renderReceiptPdf(receipt);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="recu-${receipt.reference}.pdf"`);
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
