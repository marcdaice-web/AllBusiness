import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { dualValidationThreshold } from '../../common/utils/settings.js';
import { computeCommissionBp } from '../../common/utils/money.js';
import { toCamel } from '../../common/utils/normalize.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { chartAccountByUsage, createJournalEntry, treasuryForMethod } from '../finance/finance.service.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

/* ------------------------------------------------------------------ */
/* Reversements aux prestataires (§10.3)                               */
/* ------------------------------------------------------------------ */

interface PayoutRow {
  id: number;
  public_id: string;
  mission_id: number;
  provider_user_id: number;
  amount: number;
  commission_amount: number;
  method: string;
  external_reference: string | null;
  status: string;
  prepared_by: number;
}

/** Montant dû au prestataire : encaissé − commission nette − remboursé − déjà versé. */
export async function providerDue(missionId: number): Promise<number> {
  const rows = await queryOne<{
    confirmed: number;
    refunds: number;
    charge: number;
    reversal: number;
    payouts: number;
  }>(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE mission_id = ? AND status IN ('confirmed','reconciled')) AS confirmed,
       (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r
          JOIN payments rp ON rp.id = r.payment_id
         WHERE rp.mission_id = ? AND r.status = 'processed') AS refunds,
       (SELECT COALESCE(SUM(amount), 0) FROM commissions WHERE mission_id = ? AND kind = 'charge') AS charge,
       (SELECT COALESCE(SUM(amount), 0) FROM commissions WHERE mission_id = ? AND kind = 'reversal') AS reversal,
       (SELECT COALESCE(SUM(amount), 0) FROM payouts WHERE mission_id = ? AND status IN ('approved','paid')) AS payouts`,
    [missionId, missionId, missionId, missionId, missionId],
  );
  const due =
    Number(rows?.confirmed ?? 0) -
    Number(rows?.refunds ?? 0) -
    (Number(rows?.charge ?? 0) - Number(rows?.reversal ?? 0)) -
    Number(rows?.payouts ?? 0);
  return Math.max(0, due);
}

export async function preparePayout(
  actor: Actor,
  input: { missionPublicId: string; amount?: number; method: string; externalReference?: string; proofFileId?: string },
) {
  if (!actor.permissions.has('payout.prepare')) {
    throw AppError.forbidden('Permission de préparation de reversement manquante');
  }

  const mission = await queryOne<{ id: number; provider_user_id: number | null; status: string; public_id: string }>(
    'SELECT id, provider_user_id, status, public_id FROM missions WHERE public_id = ?',
    [input.missionPublicId],
  );
  if (!mission) throw AppError.notFound('Mission introuvable');
  if (!mission.provider_user_id) throw AppError.badRequest('Aucun prestataire sur cette mission');
  if (['refused', 'cancelled'].includes(mission.status)) {
    throw AppError.invalidTransition(`Reversement impossible : mission "${mission.status}"`);
  }

  const due = await providerDue(mission.id);
  if (due <= 0) throw AppError.badRequest('Aucun montant dû à ce prestataire pour cette mission');

  const amount = input.amount ?? due;
  if (!Number.isSafeInteger(amount) || amount <= 0) throw AppError.validation('Montant invalide');
  if (amount > due) {
    throw AppError.validation(`Montant supérieur au dû (${due} FCFA)`, { due });
  }

  if (input.externalReference) {
    const dup = await queryOne('SELECT 1 AS x FROM payouts WHERE external_reference = ?', [input.externalReference]);
    if (dup) throw AppError.conflict('Référence de transaction externe déjà utilisée pour un reversement');
  }

  // Commission retenue : identique au taux figé de la mission (R3).
  const missionRate = await queryOne<{ commission_rate_bp: number }>(
    'SELECT commission_rate_bp FROM missions WHERE id = ?',
    [mission.id],
  );
  const commissionRetained = computeCommissionBp(amount, missionRate?.commission_rate_bp ?? 0);

  const threshold = await dualValidationThreshold();
  const status = amount >= threshold ? 'pending_validation' : 'approved';
  const payoutPublicId = await ensureUnique('payouts', 'PO');

  await execute(
    null,
    `INSERT INTO payouts
      (public_id, mission_id, provider_user_id, amount, commission_amount, method,
       external_reference, status, prepared_by, validated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payoutPublicId,
      mission.id,
      mission.provider_user_id,
      amount,
      commissionRetained,
      input.method,
      input.externalReference ?? null,
      status,
      actor.id,
      status === 'approved' ? actor.id : null,
    ],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payout.prepared',
    entityType: 'payout',
    entityId: payoutPublicId,
    context: { amount, due, status, threshold },
  });

  // Rappel temps réel au responsable financier : un reversement attend sa décision.
  if (status === 'pending_validation') {
    await notifyRoles(['finance_validator'], {
      event: 'payout.prepared',
      title: 'Reversement à valider',
      body: `Un reversement de ${amount} FCFA attend votre décision (référence ${payoutPublicId}).`,
      channel: 'in_app',
      link: '/espace-finance/reversements',
      senderLabel: actor.publicId,
    }).catch(() => undefined);
  }

  return { publicId: payoutPublicId, amount, due, status, requiresDualValidation: amount >= threshold };
}

/** Marque un reversement « en cours d'examen » sans le valider ni le payer. */
export async function examinePayout(actor: Actor, payoutPublicId: string) {
  if (!actor.permissions.has('payout.validate')) {
    throw AppError.forbidden('Permission de validation de reversement manquante');
  }
  const result = await execute(
    null,
    `UPDATE payouts SET examined_at = NOW()
     WHERE public_id = ? AND status = 'pending_validation'`,
    [payoutPublicId],
  );
  if ((result as unknown as { affectedRows?: number }).affectedRows === 0) {
    throw AppError.invalidTransition('Seul un reversement en attente peut être examiné');
  }
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payout.examined',
    entityType: 'payout',
    entityId: payoutPublicId,
  });
  return { publicId: payoutPublicId, examined: true };
}

export async function validatePayout(actor: Actor, payoutPublicId: string, action: 'approve' | 'reject', reason?: string) {
  if (!actor.permissions.has('payout.validate')) {
    throw AppError.forbidden('Permission de validation de reversement manquante');
  }
  const payout = await queryOne<PayoutRow & { status: string }>(
    'SELECT id, public_id, mission_id, provider_user_id, amount, commission_amount, method, external_reference, status, prepared_by FROM payouts WHERE public_id = ?',
    [payoutPublicId],
  );
  if (!payout) throw AppError.notFound('Reversement introuvable');
  if (payout.status !== 'pending_validation') {
    throw AppError.invalidTransition(`Validation impossible (statut: ${payout.status})`);
  }
  if (payout.prepared_by === actor.id) {
    throw AppError.forbidden('Le préparateur ne peut pas valider son propre reversement');
  }
  if (action === 'reject' && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour rejeter');
  }

  await execute(
    null,
    'UPDATE payouts SET status = ?, validated_by = ?, reject_reason = ? WHERE id = ? AND status = ?',
    [action === 'approve' ? 'approved' : 'rejected', actor.id, reason ?? null, payout.id, 'pending_validation'],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: action === 'approve' ? 'payout.approved' : 'payout.rejected',
    entityType: 'payout',
    entityId: payoutPublicId,
    reason: reason ?? null,
  });
  return { publicId: payoutPublicId, status: action === 'approve' ? 'approved' : 'rejected' };
}

/**
 * Exécution d'un reversement approuvé (§10.3, §12.5) : la dette envers le
 * prestataire diminue, la trésorerie aussi. Un reversement échoué n'est pas
 * un reversement terminé.
 */
export async function payPayout(actor: Actor, payoutPublicId: string, externalReference?: string) {
  if (!actor.permissions.has('payout.prepare') && !actor.permissions.has('payout.validate')) {
    throw AppError.forbidden('Permission de versement manquante');
  }
  const transactionReference = externalReference?.trim() || null;
  if (transactionReference) {
    const dup = await queryOne(
      'SELECT 1 AS x FROM payouts WHERE external_reference = ? AND public_id <> ?',
      [transactionReference, payoutPublicId],
    );
    if (dup) throw AppError.conflict('Cette référence de transaction est déjà utilisée');
  }

  const result = await withTransaction(async (conn) => {
    const rows = (await conn.query(
      'SELECT id, public_id, mission_id, provider_user_id, amount, method, status, external_reference FROM payouts WHERE public_id = ? FOR UPDATE',
      [payoutPublicId],
    ))[0] as (PayoutRow & { status: string })[];
    const payout = rows[0];
    if (!payout) throw AppError.notFound('Reversement introuvable');
    if (payout.status !== 'approved') {
      throw AppError.invalidTransition(`Versement impossible (statut: ${payout.status})`);
    }

    const [res] = await conn.query(
      `UPDATE payouts
       SET status = 'paid', paid_at = NOW(), external_reference = COALESCE(?, external_reference)
       WHERE id = ? AND status = 'approved'`,
      [transactionReference, payout.id],
    );
    if ((res as { affectedRows: number }).affectedRows !== 1) {
      throw AppError.conflict('Versement déjà traité');
    }

    const treasury = await treasuryForMethod(conn, payout.method);
    const payableId = await chartAccountByUsage(conn, 'payable');
    const entryId = await createJournalEntry(conn, {
      description: `Reversement ${payout.public_id} — mission ${payout.mission_id}`,
      sourceType: 'payout',
      sourceId: payout.id,
      payoutId: payout.id,
      missionId: payout.mission_id,
      createdBy: actor.publicId,
      lines: [
        { accountId: payableId, side: 'debit', amount: payout.amount, label: `Réglement prestataire ${payout.public_id}`, financialAccountId: null },
        {
          accountId: treasury.chartAccountId,
          side: 'credit',
          amount: payout.amount,
          label: `Sortie trésorerie ${payout.public_id}`,
          financialAccountId: treasury.financialAccountId,
        },
      ],
    });

    const receipt = await issueReceipt(conn, {
      type: 'PAY',
      payoutId: payout.id,
      missionId: payout.mission_id,
      journalEntryId: entryId,
      issuedBy: actor.publicId,
      content: {
        kind: 'reversement',
        payoutReference: payout.public_id,
        amount: payout.amount,
        currency: 'XAF',
        commissionRetained: payout.commission_amount,
        netPaid: payout.amount,
        method: payout.method,
        externalReference: transactionReference ?? payout.external_reference,
        paidBy: actor.publicId,
        paidAt: new Date().toISOString(),
      },
    });

    return { payout, entryId, receiptReference: receipt.reference };
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payout.paid',
    entityType: 'payout',
    entityId: payoutPublicId,
    context: { entryId: result.entryId, receipt: result.receiptReference },
  });
  await notify({
    userId: result.payout.provider_user_id,
    event: 'payout.paid',
    title: 'Reversement effectué',
    body: `Votre reversement de ${result.payout.amount} FCFA est effectué (reçu ${result.receiptReference}).`,
    channel: 'in_app',
  });

  return {
    publicId: payoutPublicId,
    status: 'paid',
    entryId: result.entryId,
    receiptReference: result.receiptReference,
  };
}

/** Échec d'un reversement : jamais comptabilisé comme terminé (§10.3). */
export async function failPayout(actor: Actor, payoutPublicId: string, reason: string) {
  const payout = await queryOne<{ id: number; status: string }>(
    'SELECT id, status FROM payouts WHERE public_id = ?',
    [payoutPublicId],
  );
  if (!payout) throw AppError.notFound('Reversement introuvable');
  if (!['approved', 'pending_validation'].includes(payout.status)) {
    throw AppError.invalidTransition(`Échec impossible (statut: ${payout.status})`);
  }
  await execute(null, `UPDATE payouts SET status = 'failed', failure_reason = ? WHERE id = ?`, [
    reason.slice(0, 500),
    payout.id,
  ]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payout.failed',
    entityType: 'payout',
    entityId: payoutPublicId,
    reason,
  });
  return { publicId: payoutPublicId, status: 'failed' };
}

export async function listPayouts(
  actor: Actor,
  filters: { scope?: 'own' | 'all'; status?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  const canViewAll = actor.permissions.has('payout.view_all') || actor.permissions.has('audit.view');
  if (!(filters.scope === 'all' && canViewAll)) {
    where.push('po.provider_user_id = ?');
    params.push(actor.id);
  }
  if (filters.status) {
    where.push('po.status = ?');
    params.push(filters.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM payouts po ${whereSql}`, params);
  const items = await query(
    `SELECT po.public_id, po.amount, po.commission_amount, po.method, po.status, po.created_at, po.paid_at,
            po.examined_at, po.external_reference,
            m.public_id AS mission_public_id, m.title AS mission_title,
            COALESCE(NULLIF(pu.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', pu.first_name, pu.last_name)), ''), pu.public_id) AS beneficiary_name,
            'prestataire' AS beneficiary_type,
            (SELECT rc.reference FROM receipts rc WHERE rc.payout_id = po.id ORDER BY rc.id DESC LIMIT 1) AS receipt_reference
     FROM payouts po
     JOIN missions m ON m.id = po.mission_id
     LEFT JOIN users pu ON pu.id = po.provider_user_id
     ${whereSql} ORDER BY po.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  void actor;
  return { items: toCamel(items), total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

/* ------------------------------------------------------------------ */
/* Remboursements (§10.4) — ne suppriment JAMAIS le paiement d'origine */
/* ------------------------------------------------------------------ */

export async function prepareRefund(actor: Actor, input: { paymentPublicId: string; amount?: number; reason: string }) {
  if (!actor.permissions.has('payment.refund')) {
    throw AppError.forbidden('Permission de remboursement manquante');
  }
  if (!input.reason?.trim()) throw AppError.validation('Le motif est obligatoire');

  const payment = await queryOne<{
    id: number;
    mission_id: number | null;
    amount: number;
    status: string;
    method: string;
    public_id: string;
  }>(
    'SELECT id, mission_id, amount, status, method, public_id FROM payments WHERE public_id = ?',
    [input.paymentPublicId],
  );
  if (!payment) throw AppError.notFound('Paiement introuvable');
  if (!['confirmed', 'reconciled'].includes(payment.status)) {
    throw AppError.invalidTransition(`Remboursement possible uniquement sur un paiement confirmé (statut: ${payment.status})`);
  }

  const alreadyRefundedRow = await queryOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM refunds WHERE payment_id = ? AND status = 'processed'`,
    [payment.id],
  );
  const alreadyRefunded = Number(alreadyRefundedRow?.total ?? 0);
  const amount = input.amount ?? payment.amount - alreadyRefunded;

  // Contrôle depuis les montants RÉELLEMENT reçus (§10.4).
  if (!Number.isSafeInteger(amount) || amount <= 0) throw AppError.validation('Montant de remboursement invalide');
  if (alreadyRefunded + amount > payment.amount) {
    throw AppError.validation(
      `Montant remboursable dépassé : déjà ${alreadyRefunded} FCFA remboursés sur ${payment.amount} FCFA`,
      { alreadyRefunded, total: payment.amount },
    );
  }

  const threshold = await dualValidationThreshold();
  const status = amount >= threshold ? 'pending_validation' : 'approved';
  const refundPublicId = await ensureUnique('refunds', 'RF');

  await execute(
    null,
    `INSERT INTO refunds (public_id, payment_id, mission_id, amount, reason, status, prepared_by, validated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      refundPublicId,
      payment.id,
      payment.mission_id,
      amount,
      input.reason.slice(0, 500),
      status,
      actor.id,
      status === 'approved' ? actor.id : null,
    ],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'refund.prepared',
    entityType: 'refund',
    entityId: refundPublicId,
    context: { amount, payment: payment.public_id, status },
  });

  return { publicId: refundPublicId, amount, status, requiresDualValidation: amount >= threshold };
}

export async function validateRefund(actor: Actor, refundPublicId: string, action: 'approve' | 'reject', reason?: string) {
  if (!actor.permissions.has('payment.validate')) {
    throw AppError.forbidden('Permission de validation manquante');
  }
  const refund = await queryOne<{ id: number; prepared_by: number; status: string }>(
    'SELECT id, prepared_by, status FROM refunds WHERE public_id = ?',
    [refundPublicId],
  );
  if (!refund) throw AppError.notFound('Remboursement introuvable');
  if (refund.status !== 'pending_validation') {
    throw AppError.invalidTransition(`Validation impossible (statut: ${refund.status})`);
  }
  if (refund.prepared_by === actor.id) {
    throw AppError.forbidden('Le préparateur ne peut pas valider son propre remboursement');
  }
  if (action === 'reject' && !reason?.trim()) throw AppError.validation('Un motif est obligatoire pour rejeter');

  await execute(null, 'UPDATE refunds SET status = ?, validated_by = ?, reject_reason = ? WHERE id = ?', [
    action === 'approve' ? 'approved' : 'rejected',
    actor.id,
    reason ?? null,
    refund.id,
  ]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: action === 'approve' ? 'refund.approved' : 'refund.rejected',
    entityType: 'refund',
    entityId: refundPublicId,
    reason: reason ?? null,
  });
  return { publicId: refundPublicId, status: action === 'approve' ? 'approved' : 'rejected' };
}

/**
 * Exécution du remboursement (§10.4, §12.4) : écritures de CORRECTION liées
 * à l'écriture d'origine + commission réduite par écriture de reversal.
 * Le paiement initial n'est jamais modifié ni supprimé.
 */
export async function processRefund(actor: Actor, refundPublicId: string) {
  if (!actor.permissions.has('payment.refund') && !actor.permissions.has('payment.validate')) {
    throw AppError.forbidden('Permission de traitement manquante');
  }

  const result = await withTransaction(async (conn) => {
    const rows = (await conn.query(
      `SELECT r.id, r.public_id, r.payment_id, r.amount, r.status, r.mission_id,
              p.method, p.public_id AS payment_public_id, p.amount AS payment_amount
       FROM refunds r JOIN payments p ON p.id = r.payment_id
       WHERE r.public_id = ? FOR UPDATE`,
      [refundPublicId],
    ))[0] as {
      id: number;
      public_id: string;
      payment_id: number;
      amount: number;
      status: string;
      mission_id: number | null;
      method: string;
      payment_public_id: string;
      payment_amount: number;
    }[];
    const refund = rows[0];
    if (!refund) throw AppError.notFound('Remboursement introuvable');
    if (refund.status !== 'approved') {
      throw AppError.invalidTransition(`Traitement impossible (statut: ${refund.status})`);
    }

    // Re-vérification du plafond remboursable dans la transaction (§21.4).
    const already = (await conn.query(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM refunds
       WHERE payment_id = ? AND status IN ('processed','approved') AND id <> ?`,
      [refund.payment_id, refund.id],
    ))[0] as { total: number }[];
    const alreadyTotal = Number(already[0]?.total ?? 0);
    if (alreadyTotal + refund.amount > refund.payment_amount) {
      throw AppError.validation('Double remboursement refusé : plafond dépassé');
    }

    const [res] = await conn.query(
      `UPDATE refunds SET status = 'processed', processed_at = NOW() WHERE id = ? AND status = 'approved'`,
      [refund.id],
    );
    if ((res as { affectedRows: number }).affectedRows !== 1) {
      throw AppError.conflict('Remboursement déjà traité');
    }

    const missionRate = refund.mission_id
      ? ((await conn.query('SELECT commission_rate_bp FROM missions WHERE id = ?', [refund.mission_id]))[0] as {
          commission_rate_bp: number;
        }[])[0]?.commission_rate_bp ?? 0
      : 0;

    const commissionPart = computeCommissionBp(refund.amount, missionRate);
    const netPart = refund.amount - commissionPart;

    // Écriture d'origine (paiement) pour le lien d'inversion (§12.4).
    const originalEntry = (await conn.query(
      `SELECT id FROM journal_entries WHERE payment_id = ? AND source_type = 'payment_confirm'
       ORDER BY id DESC LIMIT 1`,
      [refund.payment_id],
    ))[0] as { id: number }[];

    const treasury = await treasuryForMethod(conn, refund.method);
    const lines = [
      {
        accountId: await chartAccountByUsage(conn, 'payable'),
        side: 'debit' as const,
        amount: netPart,
        label: `Réduction dette prestataire — remboursement ${refund.public_id}`,
        financialAccountId: null,
      },
      {
        accountId: treasury.chartAccountId,
        side: 'credit' as const,
        amount: refund.amount,
        label: `Sortie trésorerie remboursement ${refund.public_id}`,
        financialAccountId: treasury.financialAccountId,
      },
    ];
    if (commissionPart > 0) {
      lines.push({
        accountId: await chartAccountByUsage(conn, 'commission'),
        side: 'debit' as const,
        amount: commissionPart,
        label: `Réduction commission — remboursement ${refund.public_id}`,
        financialAccountId: null,
      });
    }

    const entryId = await createJournalEntry(conn, {
      description: `Remboursement ${refund.public_id} — paiement ${refund.payment_public_id}`,
      sourceType: 'refund',
      sourceId: refund.id,
      refundId: refund.id,
      paymentId: refund.payment_id,
      missionId: refund.mission_id,
      reversalEntryId: originalEntry[0]?.id ?? null,
      createdBy: actor.publicId,
      lines,
    });

    // Écriture de reversal de commission (réduction tracée, pas de suppression).
    if (commissionPart > 0 && refund.mission_id) {
      const charge = (await conn.query(
        `SELECT id, amount FROM commissions
         WHERE payment_id = ? AND kind = 'charge' ORDER BY id DESC LIMIT 1`,
        [refund.payment_id],
      ))[0] as { id: number; amount: number }[];
      if (charge[0]) {
        const alreadyReversed = (await conn.query(
          `SELECT COALESCE(SUM(amount), 0) AS total FROM commissions WHERE reversed_commission_id = ?`,
          [charge[0].id],
        ))[0] as { total: number }[];
        const reversalAmount = Math.min(charge[0].amount, commissionPart + Number(alreadyReversed[0]?.total ?? 0));
        const toReverse = Math.min(commissionPart, charge[0].amount - Number(alreadyReversed[0]?.total ?? 0));
        void reversalAmount;
        if (toReverse > 0) {
          await conn.query(
            `INSERT INTO commissions (payment_id, mission_id, rate_bp, amount, kind, reversed_commission_id)
             VALUES (?, ?, ?, ?, 'reversal', ?)`,
            [refund.payment_id, refund.mission_id, missionRate, toReverse, charge[0].id],
          );
        }
      }
    }

    const receipt = await issueReceipt(conn, {
      type: 'PAY',
      paymentId: refund.payment_id,
      missionId: refund.mission_id,
      journalEntryId: entryId,
      issuedBy: actor.publicId,
      content: {
        kind: 'remboursement',
        refundReference: refund.public_id,
        originalPayment: refund.payment_public_id,
        amount: refund.amount,
        currency: 'XAF',
        commissionReversed: commissionPart,
        netRefunded: netPart,
        processedBy: actor.publicId,
        processedAt: new Date().toISOString(),
      },
    });

    return { refund, entryId, receiptReference: receipt.reference };
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'refund.processed',
    entityType: 'refund',
    entityId: refundPublicId,
    context: { entryId: result.entryId, receipt: result.receiptReference },
  });

  return {
    publicId: refundPublicId,
    status: 'processed',
    entryId: result.entryId,
    receiptReference: result.receiptReference,
  };
}

export async function listRefunds(actor: Actor, filters: { page: number; pageSize: number }) {
  void actor;
  const totalRow = await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM refunds');
  const items = await query(
    `SELECT r.public_id, r.amount, r.reason, r.status, r.created_at, r.processed_at,
            p.public_id AS payment_public_id, p.amount AS payment_amount
     FROM refunds r JOIN payments p ON p.id = r.payment_id
     ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { items, total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}
