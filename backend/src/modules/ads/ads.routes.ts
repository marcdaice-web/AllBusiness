import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { ensureUnique, nextInternalReference } from '../../common/utils/reference-generator.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { chartAccountByUsage, createJournalEntry, treasuryForMethod } from '../finance/finance.service.js';
import { notify } from '../../common/utils/notifications.js';

/**
 * module PUBLICITÉ / « Espace promotion » (document « Réajustement et amélioration »).
 * Parcours : une entreprise (ou tout autre compte autorisé) dépose une demande de
 * publicité → le montant à payer est présenté (1 j = 2 000 / 7 j = 10 000 / 30 j =
 * 30 000 FCFA) → paiement Mobile Money SIMULÉ « DÉMONSTRATION » (références SIMUL-*)
 * → reçu PAY émis dans la transaction financière → validation par l'administrateur
 * principal (rejet motivé) → publication automatique avec date de fin → expiration
 * automatique → statistiques d'affichage montant intégré au chiffre de la plateforme.
 * AUCUNE transaction MTN/Airtel réelle n'est branchée : tout est tracé en
 * démonstration, comme le prévoit la consigne du 03/11.
 */

/** Tarification figée (mêmes montants que la grille affichée côté interface). */
const PRICING: Record<1 | 7 | 30, { amountFcfa: number; label: string }> = {
  1: { amountFcfa: 2_000, label: 'Affichage  1 jour' },
  7: { amountFcfa: 10_000, label: 'Affichage  7 jours' },
  30: { amountFcfa: 30_000, label: 'Affichage  30 jours' },
};

const createSchema = z.object({
  title: z.string().trim().min(3, 'Le titre est requis (3 caractères minimum)').max(160),
  message: z.string().trim().min(5, 'Le message publicitaire est requis').max(1000),
  adType: z.enum(['banner', 'featured', 'targeted']).default('banner'),
  /** Secteur visé (libellé du catalogue) pour une publicité ciblée. */
  targetSector: z.string().trim().max(120).optional(),
  durationDays: z.union([z.literal(1), z.literal(7), z.literal(30)]),
});

const paySchema = z.object({
  method: z.enum(['MTN', 'AIRTEL'], { invalid_type_error: "Choisissez MTN ou Airtel Mobile Money" }),
  phone: z
    .string()
    .trim()
    .min(8, 'Numéro Mobile Money requis')
    .max(20, 'Numéro trop long'),
});

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
});

export const adsRouter = Router();

/**
 * Accès à la fonctionnalité publicitaire (Scénario 2) : le vendeur doit obtenir
 * l'accord de l'agent compétent (ad.review) avant de déposer une annonce.
 * Les comptes internes disposant déjà de ad.manage_own ne sont pas soumis à la demande.
 */
async function assertAdAccess(auth: { id: number; accountType: string }): Promise<void> {
  if (auth.accountType !== 'vendeur') return;
  const access = await queryOne<{ status: string }>(
    'SELECT status FROM ad_access_requests WHERE user_id = ?',
    [auth.id],
  );
  if (!access || access.status !== 'approved') {
    throw AppError.forbidden(
      "Votre accès à la fonctionnalité publicitaire n'est pas encore validé par l'administration",
    );
  }
}

/** GET /api/v1/ads/access — état de MA demande d'accès publicitaire. */
adsRouter.get('/access', authenticate, async (req, res) => {
  const auth = req.auth!;
  const row = await queryOne<Record<string, unknown>>(
    `SELECT a.public_id, a.status, a.reason, a.created_at, a.reviewed_at
     FROM ad_access_requests a WHERE a.user_id = ?`,
    [auth.id],
  );
  ok(res, {
    request: row
      ? {
          publicId: String(row.public_id),
          status: String(row.status),
          reason: (row.reason as string | null) ?? null,
          createdAt: fmt(row.created_at as Date),
          reviewedAt: fmt(row.reviewed_at as Date),
        }
      : null,
    canSubmit: auth.accountType !== 'vendeur' ? true : row?.status === 'approved',
  });
});

/** POST /api/v1/ads/access-request — le vendeur demande l'accès publicitaire. */
adsRouter.post('/access-request', authenticate, async (req, res) => {
  const auth = req.auth!;
  if (auth.accountType !== 'vendeur') {
    throw AppError.forbidden('La demande d\'accès publicitaire est réservée aux comptes vendeurs');
  }
  const existing = await queryOne<{ public_id: string; status: string }>(
    'SELECT public_id, status FROM ad_access_requests WHERE user_id = ?',
    [auth.id],
  );
  if (existing && existing.status !== 'rejected') {
    return ok(res, {
      publicId: existing.public_id,
      status: existing.status,
      message:
        existing.status === 'approved'
          ? 'Votre accès est déjà accordé'
          : 'Votre demande est déjà en cours d\'examen',
    });
  }

  let publicId = existing?.public_id;
  if (existing) {
    await query(
      "UPDATE ad_access_requests SET status = 'pending', reason = NULL, reviewed_by = NULL, reviewed_at = NULL WHERE user_id = ?",
      [auth.id],
    );
  } else {
    publicId = await ensureUnique('ad_access_requests', 'ADA');
    await query('INSERT INTO ad_access_requests (public_id, user_id, status) VALUES (?, ?, \'pending\')', [
      publicId,
      auth.id,
    ]);
  }
  await audit({
    actorId: auth.id,
    actorLabel: auth.publicId,
    action: 'ad.access_requested',
    entityType: 'ad_access_request',
    entityId: publicId ?? null,
  });
  ok(res, { publicId, status: 'pending' }, undefined, 201);
});

/** GET /api/v1/ads/access-requests — file des demandes (agent compétent ad.review). */
adsRouter.get(
  '/access-requests',
  authenticate,
  requirePermission('ad.review'),
  async (_req, res) => {
    const rows = await query<Record<string, unknown>[]>(
      `SELECT a.public_id, a.status, a.reason, a.created_at, a.reviewed_at,
              u.public_id AS user_public_id, u.first_name, u.last_name, u.business_name, u.email
       FROM ad_access_requests a JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT 200`,
    );
    ok(
      res,
      rows.map((r) => ({
        publicId: String(r.public_id),
        status: String(r.status),
        reason: (r.reason as string | null) ?? null,
        createdAt: fmt(r.created_at as Date),
        reviewedAt: fmt(r.reviewed_at as Date),
        owner: {
          publicId: String(r.user_public_id),
          name:
            (r.business_name as string | null)
            || `${(r.first_name as string | null) ?? ''} ${(r.last_name as string | null) ?? ''}`.trim()
            || String(r.email),
          email: String(r.email),
        },
      })),
    );
  },
);

/** POST /api/v1/ads/access-requests/:publicId/review — accord ou refus motivé. */
adsRouter.post(
  '/access-requests/:publicId/review',
  authenticate,
  requirePermission('ad.review'),
  validate(reviewSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof reviewSchema>;
    if (body.action === 'reject' && !body.reason?.trim()) {
      throw AppError.validation('Un motif est obligatoire pour refuser l\'accès publicitaire');
    }
    const request = await queryOne<{ id: number; user_id: number; status: string }>(
      'SELECT id, user_id, status FROM ad_access_requests WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!request) throw AppError.notFound('Demande d\'accès introuvable');
    if (request.status !== 'pending') throw AppError.conflict('Cette demande a déjà été traitée');

    const nextStatus = body.action === 'approve' ? 'approved' : 'rejected';
    await query(
      'UPDATE ad_access_requests SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
      [nextStatus, body.action === 'reject' ? body.reason!.trim() : null, auth.id, request.id],
    );
    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: body.action === 'approve' ? 'ad.access_approved' : 'ad.access_rejected',
      entityType: 'ad_access_request',
      entityId: req.params.publicId,
      reason: body.reason ?? null,
    });
    await notify({
      userId: request.user_id,
      event: body.action === 'approve' ? 'ad.access_approved' : 'ad.access_rejected',
      title:
        body.action === 'approve'
          ? 'Accès publicitaire accordé'
          : 'Accès publicitaire refusé',
      body:
        body.action === 'approve'
          ? 'Vous pouvez désormais déposer vos annonces depuis « Espace promotion ».'
          : `Motif : ${body.reason!.trim()}`,
      channel: 'in_app',
    }).catch(() => undefined);

    ok(res, { publicId: req.params.publicId, status: nextStatus });
  },
);

/** Date courte locale (affichage dans les réponses). */
function fmt(d: Date | null | undefined): string | null {
  return d ? new Date(d).toISOString() : null;
}

/** Expiration paresseuse : toute publicité publiée dont la date de fin est passée expire. */
async function expireReached(): Promise<void> {
  await query(
    "UPDATE ads SET status = 'expired' WHERE status = 'published' AND ends_at IS NOT NULL AND ends_at <= NOW()",
  );
}

const SELECT_COLUMNS = `
  a.public_id, a.reference, a.title, a.message, a.ad_type, a.target_sector,
  a.duration_days, a.amount_fcfa, a.status, a.reject_reason, a.created_at,
  a.paid_at, a.payment_method, a.payment_reference, a.starts_at, a.ends_at,
  a.impressions, a.clicks,
  r.reference AS receipt_reference,
  u.public_id AS owner_public_id, u.account_type AS owner_account_type,
  u.first_name AS owner_first_name, u.last_name AS owner_last_name,
  u.business_name AS owner_business_name
`;

function ownerName(row: Record<string, unknown>): string {
  const b = row.owner_business_name as string | null;
  const p = `${(row.owner_first_name as string | null) ?? ''} ${(row.owner_last_name as string | null) ?? ''}`.trim();
  return b || p || 'Compte ALL BUSINESS';
}

/** GET /api/v1/ads/published — bannières visibles (public, sans connexion). */
adsRouter.get('/published', async (_req, res) => {
  await expireReached();
  const rows = await query<Record<string, unknown>[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM ads a JOIN users u ON u.id = a.owner_user_id
     LEFT JOIN receipts r ON r.id = a.receipt_id
     WHERE a.status = 'published' AND a.ends_at > NOW()
     ORDER BY a.created_at DESC
     LIMIT 20`,
  );
  ok(
    res,
    rows.map((r) => ({
      publicId: String(r.public_id),
      title: String(r.title),
      message: String(r.message),
      adType: String(r.ad_type),
      targetSector: (r.target_sector as string | null) ?? null,
      startsAt: fmt(r.starts_at as Date),
      endsAt: fmt(r.ends_at as Date),
      impressions: Number(r.impressions),
      clicks: Number(r.clicks),
      advertiser: ownerName(r),
    })),
  );
});

/** GET /api/v1/ads — ses demandes (owner) ou toutes (admin, permission ad.view_all). */
adsRouter.get(
  '/',
  authenticate,
  async (req, res) => {
    const auth = req.auth!;
    const scope = String((req.query.scope as string) ?? 'own');
    const status = (req.query.status as string) ?? undefined;
    await expireReached();

    const where: string[] = [];
    const params: unknown[] = [];
    if (!(auth.permissions.has('ad.view_all') && scope === 'all')) {
      where.push('a.owner_user_id = ?');
      params.push(auth.id);
    }
    if (status) {
      where.push('a.status = ?');
      params.push(status);
    }
    const rows = await query<Record<string, unknown>[]>(
      `SELECT ${SELECT_COLUMNS}
       FROM ads a JOIN users u ON u.id = a.owner_user_id
       LEFT JOIN receipts r ON r.id = a.receipt_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT 200`,
      params,
    );
    ok(
      res,
      rows.map((r) => ({
        publicId: String(r.public_id),
        reference: String(r.reference),
        title: String(r.title),
        message: String(r.message),
        adType: String(r.ad_type),
        targetSector: (r.target_sector as string | null) ?? null,
        durationDays: Number(r.duration_days),
        amountFcfa: Number(r.amount_fcfa),
        status: String(r.status),
        rejectReason: (r.reject_reason as string | null) ?? null,
        createdAt: fmt(r.created_at as Date),
        paidAt: fmt(r.paid_at as Date),
        paymentMethod: (r.payment_method as string | null) ?? null,
        paymentReference: (r.payment_reference as string | null) ?? null,
        receiptReference: (r.receipt_reference as string | null) ?? null,
        startsAt: fmt(r.starts_at as Date),
        endsAt: fmt(r.ends_at as Date),
        impressions: Number(r.impressions),
        clicks: Number(r.clicks),
        owner: {
          publicId: String(r.owner_public_id),
          name: ownerName(r),
          accountType: String(r.owner_account_type),
        },
      })),
    );
  },
);

/** POST /api/v1/ads — dépôt d'une demande de publicité (montant calculé et affiché). */
adsRouter.post(
  '/',
  authenticate,
  requirePermission('ad.manage_own'),
  validate(createSchema),
  async (req, res) => {
    const auth = req.auth!;
    await assertAdAccess(auth);
    const body = req.body as z.infer<typeof createSchema>;
    if (body.adType === 'targeted' && !body.targetSector?.trim()) {
      throw AppError.validation("Indiquez le secteur visé pour une publicité ciblée");
    }

    const pricing = PRICING[body.durationDays];
    const publicId = await ensureUnique('ads', 'AD');
    let reference: string;
    try {
      reference = await nextInternalReference('PUB');
    } catch {
      reference = `PUB-${new Date().getFullYear()}-${String(publicId).padStart(5, '0')}`;
    }

    await query(
      `INSERT INTO ads
        (public_id, reference, owner_user_id, title, message, ad_type, target_sector,
         duration_days, amount_fcfa, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment')`,
      [
        publicId,
        reference,
        auth.id,
        body.title,
        body.message,
        body.adType,
        body.adType === 'targeted' ? body.targetSector!.trim() : null,
        body.durationDays,
        pricing.amountFcfa,
      ],
    );

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'ad.submitted',
      entityType: 'ad',
      entityId: publicId,
      context: { reference, title: body.title, durationDays: body.durationDays, amountFcfa: pricing.amountFcfa },
    });
    ok(
      res,
      {
        publicId,
        reference,
        status: 'pending_payment',
        amountFcfa: pricing.amountFcfa,
        amountLabel: pricing.label,
        nextStep: 'Effectuez le paiement Mobile Money, puis la validation de publication est entre les mains de l’administration.',
      },
      undefined,
      201,
    );
  },
);

/**
 * POST /api/v1/ads/:publicId/pay — paiement Mobile Money SIMULÉ « DÉMONSTRATION ».
 * Dans la même transaction financière : référence SIMUL-*, statut → awaiting_review,
 * écriture comptable encaissement / produit publicitaire et reçu PAY émis (§11).
 */
adsRouter.post(
  '/:publicId/pay',
  authenticate,
  requirePermission('ad.manage_own'),
  validate(paySchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof paySchema>;
    const ad = await queryOne<{
      id: number; reference: string; status: string; amount_fcfa: number; owner_user_id: number; title: string;
    }>(
      'SELECT id, reference, status, amount_fcfa, owner_user_id, title FROM ads WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!ad) throw AppError.notFound('Demande de publicité introuvable');
    if (ad.owner_user_id !== auth.id) throw AppError.forbidden('Cette demande de publicité ne vous appartient pas');
    if (ad.status !== 'pending_payment') {
      throw AppError.conflict('Le paiement a déjà été enregistré pour cette demande');
    }

    const paymentReference = `SIMUL-${body.method}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const result = await withTransaction(async (conn: PoolConnection) => {
      const [upd] = await conn.query(
        `UPDATE ads SET status = 'awaiting_review', paid_at = NOW(), payment_method = ?,
         payment_reference = ? WHERE id = ? AND status = 'pending_payment'`,
        [body.method, paymentReference, ad.id],
      );
      if ((upd as { affectedRows: number }).affectedRows !== 1) {
        throw AppError.conflict('Le paiement a déjà été enregistré pour cette demande');
      }

      // Écriture comptable : encaissement en trésorerie / produit publicitaire (« revenue » 7110).
      let entryId: number | null = null;
      try {
        const method = body.method === 'MTN' ? 'mtn_momo' : 'airtel_money';
        const treasury = await treasuryForMethod(conn, method);
        const revenueId = await chartAccountByUsage(conn, 'revenue');
        entryId = await createJournalEntry(conn, {
          description: `Encaissement publicité ${ad.reference} — ${body.method} (démonstration)`,
          sourceType: 'ad_payment_simulated',
          sourceId: ad.id,
          createdBy: auth.publicId,
          lines: [
            { accountId: treasury.chartAccountId, side: 'debit', amount: ad.amount_fcfa, label: `Encaissement publicité ${ad.reference} — ${body.method}`, financialAccountId: treasury.financialAccountId },
            { accountId: revenueId, side: 'credit', amount: ad.amount_fcfa, label: `Produit publicitaire ${ad.reference}`, financialAccountId: null },
          ],
        });
      } catch {
        // Plan comptable incomplet : la démonstration continue SANS écriture, le reçu fait foi.
        entryId = null;
      }

      const receipt = await issueReceipt(conn, {
        type: 'PAY',
        journalEntryId: entryId,
        issuedBy: auth.publicId,
        content: {
          subject: `Publicité ${ad.reference}`,
          amount: ad.amount_fcfa,
          currency: 'XAF',
          method: body.method,
          phoneUsed: body.phone,
          externalReference: paymentReference,
          transactionType: 'SIMULATION DE DÉMONSTRATION — aucune transaction Mobile Money réelle',
          confirmedBy: auth.publicId,
        },
      });
      return { receiptReference: receipt.reference, entryId };
    });

    await query('UPDATE ads SET receipt_id = (SELECT id FROM receipts WHERE reference = ? ORDER BY id DESC LIMIT 1) WHERE public_id = ?', [
      result.receiptReference, req.params.publicId,
    ]);

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'ad.payment_simulated',
      entityType: 'ad',
      entityId: req.params.publicId,
      context: { reference: ad.reference, method: body.method, amountFcfa: ad.amount_fcfa, paymentReference, receipt: result.receiptReference, entryId: result.entryId },
    });
    await notify({
      userId: ad.owner_user_id,
      event: 'ad.payment_recorded',
      title: 'Paiement de publicité enregistré',
      body: `DÉMONSTRATION : paiement de ${ad.amount_fcfa} FCFA enregistré par ${body.method} — la publication est en attente de validation (reçu ${result.receiptReference}).`,
      channel: 'in_app',
    }).catch(() => undefined);

    ok(res, {
      publicId: req.params.publicId,
      status: 'awaiting_review',
      paymentReference,
      receiptReference: result.receiptReference,
      amountFcfa: ad.amount_fcfa,
      simulation: true,
      notice: 'SIMULATION DE DÉMONSTRATION : aucun appel MTN/Airtel réel n’a été effectué.',
    });
  },
);

/**
 * POST /api/v1/ads/:publicId/review — décision de l'Administrateur principal (ad.review).
 * approve → publication immédiate (starts_at = now, ends_at = now + duration) ;
 * reject → motif obligatoire + notification au propriétaire.
 */
adsRouter.post(
  '/:publicId/review',
  authenticate,
  requirePermission('ad.review'),
  validate(reviewSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof reviewSchema>;
    const ad = await queryOne<{
      id: number; reference: string; status: string; title: string; duration_days: number; owner_user_id: number;
    }>(
      'SELECT id, reference, status, title, duration_days, owner_user_id FROM ads WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!ad) throw AppError.notFound('Demande de publicité introuvable');
    if (ad.status !== 'awaiting_review') {
      throw AppError.conflict('Cette demande n’est pas en attente de validation (paiement d’abord)');
    }
    if (body.action === 'reject' && !body.reason?.trim()) {
      throw AppError.validation('Un motif est obligatoire pour rejeter une publicité');
    }

    if (body.action === 'approve') {
      await query(
        `UPDATE ads SET status = 'published', starts_at = NOW(),
          ends_at = DATE_ADD(NOW(), INTERVAL ? DAY), reviewed_by = ?, reviewed_at = NOW(),
          reject_reason = NULL WHERE id = ?`,
        [ad.duration_days, auth.id, ad.id],
      );
    } else {
      await query(
        `UPDATE ads SET status = 'rejected', reject_reason = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?`,
        [body.reason!.trim(), auth.id, ad.id],
      );
    }

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: body.action === 'approve' ? 'ad.published' : 'ad.rejected',
      entityType: 'ad',
      entityId: req.params.publicId,
      reason: body.reason ?? null,
      context: { reference: ad.reference, title: ad.title },
    });
    await notify({
      userId: ad.owner_user_id,
      event: body.action === 'approve' ? 'ad.published' : 'ad.rejected',
      title: body.action === 'approve' ? 'Votre publicité est publiée' : 'Votre publicité est rejetée',
      body:
        body.action === 'approve'
          ? `Publication en ligne de « ${ad.title} » pendant ${ad.duration_days} jour(s).`
          : `Motif : ${body.reason!.trim()}`,
      channel: 'in_app',
    }).catch(() => undefined);

    ok(res, {
      publicId: req.params.publicId,
      status: body.action === 'approve' ? 'published' : 'rejected',
    });
  },
);

/** GET /api/v1/ads/stats — chiffres de l'espace promotion (ad.view_all uniquement). */
adsRouter.get(
  '/stats',
  authenticate,
  requirePermission('ad.view_all'),
  async (_req, res) => {
    await expireReached();
    const counts = await queryOne<Record<string, number>>(
      `SELECT
        COALESCE(SUM(status = 'pending_payment'), 0) AS pendingPayment,
        COALESCE(SUM(status = 'awaiting_review'), 0) AS awaitingReview,
        COALESCE(SUM(status = 'published'), 0) AS published,
        COALESCE(SUM(status = 'rejected'), 0) AS rejected,
        COALESCE(SUM(status = 'expired'), 0) AS expired,
        COALESCE(SUM(CASE WHEN status IN ('awaiting_review','published','expired') THEN amount_fcfa END), 0) AS collectedFcfa,
        COALESCE(SUM(CASE WHEN status = 'published' THEN impressions END), 0) AS impressions
       FROM ads`,
    );
    const row = counts ?? {};
    ok(res, {
      pendingPayment: Number(row.pendingPayment ?? 0),
      awaitingReview: Number(row.awaitingReview ?? 0),
      published: Number(row.published ?? 0),
      rejected: Number(row.rejected ?? 0),
      expired: Number(row.expired ?? 0),
      collectedFcfa: Number(row.collectedFcfa ?? 0),
      impressions: Number(row.impressions ?? 0),
    });
  },
);
