import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { dualValidationThreshold } from '../../common/utils/settings.js';
import { computeCommissionBp, computeProviderNet } from '../../common/utils/money.js';
import { toCamel } from '../../common/utils/normalize.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { createJournalEntry, treasuryForMethod, chartAccountByUsage } from '../finance/finance.service.js';
import { onDepositConfirmed } from '../missions/missions.service.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

export type PaymentStatus = 'initiated' | 'pending' | 'confirmed' | 'failed' | 'cancelled' | 'refunded' | 'reconciled';

/** Transitions de statut contrôlées (§9.4) : un échec n'est jamais un encaissement. */
const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  initiated: ['pending', 'confirmed', 'failed', 'cancelled'],
  pending: ['confirmed', 'failed', 'cancelled'],
  confirmed: ['refunded', 'reconciled'],
  failed: [],
  cancelled: [],
  refunded: [],
  reconciled: [],
};

interface PaymentRow {
  id: number;
  public_id: string;
  mission_id: number | null;
  schedule_id: number | null;
  payer_user_id: number;
  beneficiary: string;
  beneficiary_user_id: number | null;
  amount: number;
  method: string;
  external_reference: string | null;
  status: PaymentStatus;
  registered_by: number | null;
}

const PAYMENT_SELECT = `id, public_id, mission_id, schedule_id, payer_user_id, beneficiary,
  beneficiary_user_id, amount, method, external_reference, status, registered_by`;

async function getPayment(publicIdValue: string, conn: PoolConnection | null = null): Promise<PaymentRow> {
  const sql = `SELECT ${PAYMENT_SELECT} FROM payments WHERE public_id = ?`;
  const row = conn
    ? ((await conn.query(sql, [publicIdValue]))[0] as PaymentRow[])[0]
    : await queryOne<PaymentRow>(sql, [publicIdValue]);
  if (!row) throw AppError.notFound('Paiement introuvable');
  return row;
}

function assertPaymentAccess(payment: PaymentRow, actor: Actor): void {
  if (payment.payer_user_id === actor.id) return;
  if (payment.beneficiary_user_id === actor.id) return;
  if (actor.permissions.has('payment.view_all') || actor.permissions.has('payment.register')) return;
  throw AppError.forbidden('Paiement non accessible');
}

/**
 * Enregistrement d'un paiement (§9.3) : référence interne unique et
 * réf. externe UNIQUE — le double enregistrement d'une même transaction
 * externe est empêché par la contrainte de la base.
 */
export async function registerPayment(
  actor: Actor,
  input: {
    missionPublicId: string;
    scheduleId?: number;
    amount: number;
    method: string;
    externalReference?: string;
    beneficiary?: 'platform' | 'provider';
    beneficiaryPublicId?: string;
    proofFileId?: string;
    payerPublicId?: string;
  },
) {
  if (!actor.permissions.has('payment.register')) {
    throw AppError.forbidden('Permission d enregistrement de paiement manquante');
  }
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw AppError.validation('Montant invalide (entier FCFA positif attendu)');
  }

  const mission = await queryOne<{ id: number; client_user_id: number; provider_user_id: number | null; status: string; commission_rate_bp: number }>(
    'SELECT id, client_user_id, provider_user_id, status, commission_rate_bp FROM missions WHERE public_id = ?',
    [input.missionPublicId],
  );
  if (!mission) throw AppError.notFound('Mission introuvable');
  if (['cancelled', 'refused'].includes(mission.status)) {
    throw AppError.invalidTransition(`Paiement impossible sur une mission "${mission.status}"`);
  }

  // Payeur : le client de la mission, ou un tiers explicitement désigné.
  let payerId = mission.client_user_id;
  if (input.payerPublicId) {
    const payer = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [input.payerPublicId]);
    if (!payer) throw AppError.notFound('Payeur introuvable');
    if (payer.id !== mission.client_user_id) {
      const allowed =
        actor.permissions.has('payment.register') &&
        (await queryOne<{ 1: number }>(
          `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = ? AND r.code IN ('agent_call','ops_manager','agent_finance')`,
          [payer.id],
        ));
      if (!allowed) throw AppError.forbidden('Seul un agent autorisé peut enregistrer un payeur tiers');
    }
    payerId = payer.id;
  }

  if (input.scheduleId) {
    const schedule = await queryOne<{ id: number; mission_id: number; amount: number }>(
      'SELECT id, mission_id, amount FROM payment_schedules WHERE id = ?',
      [input.scheduleId],
    );
    if (!schedule || schedule.mission_id !== mission.id) {
      throw AppError.badRequest('Échéance inexistante ou étrangère à la mission');
    }
  }

  // Anti-doublon métier : même réf. externe → refus avant même l'erreur SQL.
  if (input.externalReference) {
    const dup = await queryOne<{ public_id: string }>(
      'SELECT public_id FROM payments WHERE external_reference = ?',
      [input.externalReference],
    );
    if (dup) {
      throw AppError.conflict('Cette référence de transaction externe est déjà enregistrée', {
        existingPayment: dup.public_id,
      });
    }
  }

  let beneficiaryUserId: number | null = null;
  if ((input.beneficiary ?? 'platform') === 'provider') {
    if (!mission.provider_user_id) throw AppError.badRequest('Aucun prestataire sur cette mission');
    beneficiaryUserId = input.beneficiaryPublicId
      ? (await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [input.beneficiaryPublicId]))?.id ??
        mission.provider_user_id
      : mission.provider_user_id;
  }

  const paymentPublicId = await ensureUnique('payments', 'PAY');
  const threshold = await dualValidationThreshold();
  // ≥ seuil : en attente de double validation AVANT tout débit définitif (§4.11).
  const initialStatus: PaymentStatus = input.amount >= threshold ? 'pending' : 'initiated';

  try {
    await execute(
      null,
      `INSERT INTO payments
        (public_id, mission_id, schedule_id, payer_user_id, beneficiary, beneficiary_user_id,
         amount, method, external_reference, status, proof_file_id, registered_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentPublicId,
        mission.id,
        input.scheduleId ?? null,
        payerId,
        input.beneficiary ?? 'platform',
        beneficiaryUserId,
        input.amount,
        input.method,
        input.externalReference ?? null,
        initialStatus,
        input.proofFileId ?? null,
        actor.id,
      ],
    );
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw AppError.conflict('Référence de transaction externe déjà utilisée (doublon refusé)');
    }
    throw err;
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payment.registered',
    entityType: 'payment',
    entityId: paymentPublicId,
    context: { amount: input.amount, method: input.method, status: initialStatus },
  });

  return {
    publicId: paymentPublicId,
    status: initialStatus,
    requiresDualValidation: input.amount >= threshold,
    threshold,
  };
}

/**
 * Double validation (§4.11) : le créateur ne peut jamais être son second
 * valideur. Tant que l'approbation manque, aucun débit définitif.
 */
export async function validatePayment(actor: Actor, paymentPublicId: string, action: 'approve' | 'reject', reason?: string) {
  const payment = await getPayment(paymentPublicId);
  if (!actor.permissions.has('payment.validate')) {
    throw AppError.forbidden('Permission de validation financière manquante');
  }
  if (payment.status !== 'pending') {
    throw AppError.invalidTransition(`Validation impossible (statut: ${payment.status})`);
  }
  if (payment.registered_by === actor.id) {
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'payment.self_validation_denied',
      result: 'denied',
      reason: 'Le créateur ne peut pas valider sa propre opération',
      entityType: 'payment',
      entityId: paymentPublicId,
    });
    throw AppError.forbidden('Le préparateur ne peut pas valider sa propre opération (séparation des tâches)');
  }
  if (action === 'reject' && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour rejeter');
  }

  await withTransaction(async (conn) => {
    await conn.query(
      'INSERT INTO payment_validations (payment_id, action, reason, actor_id) VALUES (?, ?, ?, ?)',
      [payment.id, action === 'approve' ? 'approve' : 'reject', reason ?? null, actor.id],
    );
    if (action === 'reject') {
      const [res] = await conn.query(
        `UPDATE payments SET status = 'failed', failure_reason = ? WHERE id = ? AND status = 'pending'`,
        [`Rejet double validation: ${reason ?? ''}`.slice(0, 500), payment.id],
      );
      if ((res as { affectedRows: number }).affectedRows !== 1) {
        throw AppError.invalidTransition('Le paiement a changé de statut');
      }
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: action === 'approve' ? 'payment.approved' : 'payment.rejected',
    entityType: 'payment',
    entityId: paymentPublicId,
    reason: reason ?? null,
    context: { amount: payment.amount, registeredBy: payment.registered_by },
  });

  return { publicId: paymentPublicId, action, status: action === 'approve' ? 'pending' : 'failed' };
}

/**
 * Confirmation ATOMIQUE (§3.6, §9.6) : transaction + commission + écritures +
 * reçu + audit réussissent ou sont annulés ENSEMBLE.
 * Mode manuel : la capture d'écran ne suffit pas — la confirmation suppose la
 * vérification réelle du compte marchand par un agent autorisé (§9.6).
 */
export async function confirmPayment(
  actor: Actor,
  paymentPublicId: string,
  options: { mode?: 'automatic' | 'manual'; note?: string } = {},
) {
  if (!actor.permissions.has('payment.confirm')) {
    throw AppError.forbidden('Permission de confirmation manquante');
  }
  const threshold = await dualValidationThreshold();

  const result = await withTransaction(async (conn) => {
    // Verrouillage : validations concurrentes et confirmations en double (§21.4).
    const payments = (await conn.query(
      `SELECT ${PAYMENT_SELECT} FROM payments WHERE public_id = ? FOR UPDATE`,
      [paymentPublicId],
    ))[0] as PaymentRow[];
    const payment = payments[0];
    if (!payment) throw AppError.notFound('Paiement introuvable');

    if (!PAYMENT_TRANSITIONS[payment.status].includes('confirmed')) {
      throw AppError.invalidTransition(
        `Confirmation impossible depuis le statut "${payment.status}"`,
        { status: payment.status },
      );
    }

    // Seuil de double validation (R4) : approbation distincte exigée.
    if (payment.amount >= threshold) {
      const approval = (await conn.query(
        `SELECT id FROM payment_validations
         WHERE payment_id = ? AND action = 'approve' AND actor_id <> ?
         ORDER BY id DESC LIMIT 1`,
        [payment.id, payment.registered_by ?? -1],
      ))[0] as { id: number }[];
      if (approval.length === 0) {
        throw AppError.forbidden(
          `Opération ≥ ${threshold} FCFA : validation par un second valideur requise avant confirmation (R4)`,
          { threshold, rule: 'R4' },
        );
      }
    }

    // Même agent = préparateur : interdit au-dessus du seuil (§4.11),
    // toléré en dessous pour les petites opérations de caisse courantes.
    if (payment.amount >= threshold && payment.registered_by === actor.id) {
      throw AppError.forbidden('Séparation des tâches : le préparateur ne confirme pas sa propre opération');
    }

    // Idempotence : la mise à jour conditionnelle ne peut réussir qu'une fois.
    const [res] = await conn.query(
      `UPDATE payments
       SET status = 'confirmed', confirmation_mode = ?, confirmed_at = NOW(), confirmed_by = ?
       WHERE id = ? AND status IN ('initiated','pending')`,
      [options.mode ?? 'manual', actor.id, payment.id],
    );
    if ((res as { affectedRows: number }).affectedRows !== 1) {
      throw AppError.conflict('Confirmation refusée : le paiement a déjà été traité');
    }

    // --- Mise à jour de l'échéance (§9.8, calcul côté serveur) ---
    if (payment.schedule_id) {
      await conn.query(
        `UPDATE payment_schedules
         SET amount_paid = amount_paid + ?,
             status = CASE WHEN amount_paid + ? >= amount THEN 'paid'
                           WHEN amount_paid + ? > 0 THEN 'partially_paid'
                           ELSE status END
         WHERE id = ?`,
        [payment.amount, payment.amount, payment.amount, payment.schedule_id],
      );
      const sched = (await conn.query('SELECT mission_id, kind FROM payment_schedules WHERE id = ?', [
        payment.schedule_id,
      ]))[0] as { mission_id: number; kind: string }[];
      if (sched[0]?.kind === 'deposit' && payment.mission_id) {
        // R2 : l'acompte confirmé débloque le démarrage — appel du module mission.
        await onDepositConfirmed(conn, payment.mission_id);
      }
    }

    // --- Commission figée sur la mission (§10.1, R3) ---
    let commissionAmount = 0;
    let providerNet = payment.amount;
    if (payment.mission_id) {
      const mission = (await conn.query(
        'SELECT commission_rate_bp, provider_user_id FROM missions WHERE id = ?',
        [payment.mission_id],
      ))[0] as { commission_rate_bp: number; provider_user_id: number | null }[];
      const rateBp = mission[0]?.commission_rate_bp ?? 0;
      commissionAmount = computeCommissionBp(payment.amount, rateBp);
      providerNet = computeProviderNet(payment.amount, rateBp);

      await conn.query(
        `INSERT INTO commissions (payment_id, mission_id, rate_bp, amount, kind)
         VALUES (?, ?, ?, ?, 'charge')`,
        [payment.id, payment.mission_id, rateBp, commissionAmount],
      );

      // --- Écritures financières via le module finance (§17.6) ---
      const treasury = await treasuryForMethod(conn, payment.method);
      const payableId = await chartAccountByUsage(conn, 'payable');
      const lines = [
        { accountId: treasury.chartAccountId, side: 'debit' as const, amount: payment.amount, label: `Encaissement ${payment.public_id}`, financialAccountId: treasury.financialAccountId },
        { accountId: payableId, side: 'credit' as const, amount: providerNet, label: `Dette prestataire mission ${payment.public_id}`, financialAccountId: null },
      ];
      if (commissionAmount > 0) {
        const commissionId = await chartAccountByUsage(conn, 'commission');
        lines.push({
          accountId: commissionId,
          side: 'credit',
          amount: commissionAmount,
          label: `Commission retenue ${rateBp / 100}% (taux figé mission) — ${payment.public_id}`,
          financialAccountId: null,
        });
      }

      const entryId = await createJournalEntry(conn, {
        description: `Paiement confirmé ${payment.public_id} — mission ${payment.mission_id}`,
        sourceType: 'payment_confirm',
        sourceId: payment.id,
        paymentId: payment.id,
        missionId: payment.mission_id,
        createdBy: actor.publicId,
        lines,
      });

      // --- Reçu PAY (§11.3) ---
      const receipt = await issueReceipt(conn, {
        type: 'PAY',
        paymentId: payment.id,
        missionId: payment.mission_id,
        journalEntryId: entryId,
        issuedBy: actor.publicId,
        content: {
          paymentReference: payment.public_id,
          missionReference: null,
          issuedAt: new Date().toISOString(),
          amount: payment.amount,
          currency: 'XAF',
          method: payment.method,
          externalReference: payment.external_reference,
          commissionRateBp: rateBp,
          commissionAmount,
          providerNet,
          confirmationMode: options.mode ?? 'manual',
          confirmedBy: actor.publicId,
        },
      });

      return { payment, entryId, receiptReference: receipt.reference, commissionAmount, providerNet };
    }

    // Hors mission : simple encaissement trésorerie.
    const treasury = await treasuryForMethod(conn, payment.method);
    const entryId = await createJournalEntry(conn, {
      description: `Paiement confirmé ${payment.public_id} (sans mission)`,
      sourceType: 'payment_confirm',
      sourceId: payment.id,
      paymentId: payment.id,
      createdBy: actor.publicId,
      lines: [
        {
          accountId: treasury.chartAccountId,
          side: 'debit',
          amount: payment.amount,
          label: `Encaissement ${payment.public_id}`,
          financialAccountId: treasury.financialAccountId,
        },
        { accountId: await chartAccountByUsage(conn, 'receivable'), side: 'credit', amount: payment.amount, label: `Créance ${payment.public_id}`, financialAccountId: null },
      ],
    });
    const receipt = await issueReceipt(conn, {
      type: 'PAY',
      paymentId: payment.id,
      journalEntryId: entryId,
      issuedBy: actor.publicId,
      content: {
        paymentReference: payment.public_id,
        amount: payment.amount,
        currency: 'XAF',
        method: payment.method,
        externalReference: payment.external_reference,
        confirmationMode: options.mode ?? 'manual',
        confirmedBy: actor.publicId,
      },
    });
    return { payment, entryId, receiptReference: receipt.reference, commissionAmount: 0, providerNet: payment.amount };
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payment.confirmed',
    entityType: 'payment',
    entityId: paymentPublicId,
    context: {
      mode: options.mode ?? 'manual',
      amount: result.payment.amount,
      commission: result.commissionAmount,
      receipt: result.receiptReference,
    },
  });

  await notify({
    userId: result.payment.payer_user_id,
    event: 'payment.confirmed',
    title: 'Paiement confirmé',
    body: `Votre paiement de ${result.payment.amount} FCFA est confirmé (reçu ${result.receiptReference}).`,
    channel: 'in_app',
  });
  if (result.payment.mission_id) {
    const mission = await queryOne<{ client_user_id: number }>(
      'SELECT client_user_id FROM missions WHERE id = ?',
      [result.payment.mission_id],
    );
    if (mission) {
      await notify({
        userId: mission.client_user_id,
        event: 'payment.confirmed',
        title: 'Paiement reçu',
        body: `Un paiement de ${result.payment.amount} FCFA a été confirmé sur la mission.`,
        channel: 'in_app',
      });
    }
  }

  return {
    publicId: paymentPublicId,
    status: 'confirmed',
    confirmationMode: options.mode ?? 'manual',
    entryId: result.entryId,
    receiptReference: result.receiptReference,
    commissionAmount: result.commissionAmount,
    providerNet: result.providerNet,
  };
}

/** Échec / annulation (§9.4) : jamais comptabilisé comme encaissement. */
export async function failPayment(actor: Actor, paymentPublicId: string, reason: string, target: 'failed' | 'cancelled' = 'failed') {
  if (!actor.permissions.has('payment.register') && !actor.permissions.has('payment.confirm')) {
    throw AppError.forbidden('Permission manquante');
  }
  if (!reason?.trim()) throw AppError.validation('Un motif est obligatoire');

  const payment = await getPayment(paymentPublicId);
  if (!PAYMENT_TRANSITIONS[payment.status].includes(target)) {
    throw AppError.invalidTransition(`Transition impossible : ${payment.status} → ${target}`);
  }

  const res = await execute(
    null,
    `UPDATE payments SET status = ?, failure_reason = ? WHERE id = ? AND status = ?`,
    [target, reason.slice(0, 500), payment.id, payment.status],
  );
  if (res.affectedRows !== 1) throw AppError.conflict('Le paiement a changé de statut');

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: `payment.${target}`,
    entityType: 'payment',
    entityId: paymentPublicId,
    reason,
  });
  return { publicId: paymentPublicId, status: target };
}

/**
 * Événement opérateur (§9.5) : IDEMPOTENT — la réception répétée du même
 * événement ne compte jamais deux fois le paiement.
 * NOTE : aucun accès API réel MTN/Airtel n'est branché dans cette version —
 * route de simulation, à distinguer clairement d'une intégration réelle.
 */
export async function handleProviderEvent(input: {
  provider: 'mtn' | 'airtel' | 'manual';
  externalEventId: string;
  externalReference: string;
  amount: number;
  status: 'success' | 'failure';
}): Promise<{ processed: boolean; duplicate: boolean; reason?: string }> {
  // 1. Événement déjà traité ? (contrainte UNIQUE provider+external_event_id)
  const existing = await queryOne<{ id: number; payment_id: number | null; processed_at: Date | null }>(
    'SELECT id, payment_id, processed_at FROM payment_provider_events WHERE provider = ? AND external_event_id = ?',
    [input.provider, input.externalEventId],
  );
  if (existing) {
    await execute(null, 'UPDATE payment_provider_events SET received_at = received_at WHERE id = ?', [existing.id]);
    return { processed: Boolean(existing.processed_at), duplicate: true };
  }

  const payment = await queryOne<PaymentRow>(
    `SELECT ${PAYMENT_SELECT} FROM payments WHERE external_reference = ?`,
    [input.externalReference],
  );
  if (!payment) {
    // Référence inconnue : on journalise sans comptabiliser (§9.5-3).
    await execute(
      null,
      `INSERT INTO payment_provider_events (provider, external_event_id, payload, processed_at, result)
       VALUES (?, ?, ?, NOW(), 'reference_inconnue')`,
      [input.provider, input.externalEventId, JSON.stringify(input)],
    );
    return { processed: false, duplicate: false, reason: 'Référence externe inconnue' };
  }

  // 2. Montant incohérent : refus explicite (§9.5-5).
  if (input.amount !== payment.amount) {
    await execute(
      null,
      `INSERT INTO payment_provider_events (provider, external_event_id, payment_id, payload, processed_at, result)
       VALUES (?, ?, ?, ?, NOW(), 'montant_incoherent')`,
      [input.provider, input.externalEventId, payment.id, JSON.stringify(input)],
    );
    await audit({
      action: 'payment.provider_event_amount_mismatch',
      result: 'denied',
      entityType: 'payment',
      entityId: payment.public_id,
      reason: `attendu ${payment.amount}, reçu ${input.amount}`,
    });
    return { processed: false, duplicate: false, reason: 'Montant différent du montant attendu' };
  }

  await execute(
    null,
    `INSERT INTO payment_provider_events (provider, external_event_id, payment_id, payload)
     VALUES (?, ?, ?, ?)`,
    [input.provider, input.externalEventId, payment.id, JSON.stringify(input)],
  );

  if (input.status === 'failure') {
    await execute(null, `UPDATE payments SET status = 'failed', failure_reason = 'Échec opérateur' WHERE id = ? AND status IN ('initiated','pending')`, [payment.id]);
    await audit({ action: 'payment.provider_failure', entityType: 'payment', entityId: payment.public_id });
    return { processed: true, duplicate: false };
  }

  // 3. Confirmation via le circuit identique (pas de droit spécial pour le webhook).
  // Compte système : aucun rôle, uniquement l'identité d'exécution (§19.1).
  const systemUser = await queryOne<{ id: number }>(
    `SELECT id FROM users WHERE public_id = 'SYSTEM' LIMIT 1`,
  );
  if (!systemUser) {
    throw AppError.conflict('Compte système absent — exécuter npm run seed');
  }
  const systemActor: Actor = {
    id: systemUser.id,
    publicId: 'system:provider-webhook',
    permissions: new Set(['payment.confirm']),
  };
  try {
    await confirmPayment(systemActor, payment.public_id, { mode: 'automatic' });
    await execute(null, 'UPDATE payment_provider_events SET processed_at = NOW(), result = ? WHERE provider = ? AND external_event_id = ?', [
      'confirme',
      input.provider,
      input.externalEventId,
    ]);
    return { processed: true, duplicate: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await execute(null, 'UPDATE payment_provider_events SET processed_at = NOW(), result = ? WHERE provider = ? AND external_event_id = ?', [
      `refuse: ${message}`.slice(0, 120),
      input.provider,
      input.externalEventId,
    ]);
    throw err;
  }
}

export async function getPaymentDetail(actor: Actor, paymentPublicId: string) {
  const payment = await getPayment(paymentPublicId);
  assertPaymentAccess(payment, actor);

  const detail = await queryOne(
    `SELECT p.public_id, p.amount, p.method, p.external_reference, p.status, p.confirmation_mode,
            p.confirmed_at, p.failure_reason, p.created_at,
            m.public_id AS mission_public_id, m.title AS mission_title,
            payer.public_id AS payer_public_id, payer.first_name AS payer_first_name, payer.last_name AS payer_last_name,
            rb.public_id AS registered_by_public_id
     FROM payments p
     LEFT JOIN missions m ON m.id = p.mission_id
     JOIN users payer ON payer.id = p.payer_user_id
     LEFT JOIN users rb ON rb.id = p.registered_by
     WHERE p.public_id = ?`,
    [paymentPublicId],
  );
  const validations = await query(
    `SELECT v.action, v.reason, v.created_at, u.public_id AS actor_public_id
     FROM payment_validations v JOIN users u ON u.id = v.actor_id
     WHERE v.payment_id = ? ORDER BY v.id`,
    [payment.id],
  );
  const commissions = await query(
    'SELECT rate_bp, amount, kind, created_at FROM commissions WHERE payment_id = ?',
    [payment.id],
  );
  const receipts = await query(
    'SELECT reference, type, status, issued_at FROM receipts WHERE payment_id = ? ORDER BY id DESC',
    [payment.id],
  );

  return { ...detail, validations, commissions, receipts };
}

export async function listPayments(
  actor: Actor,
  filters: { scope?: 'own' | 'all'; status?: PaymentStatus; missionPublicId?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  const canViewAll = actor.permissions.has('payment.view_all') || actor.permissions.has('audit.view');
  if (!(filters.scope === 'all' && canViewAll)) {
    where.push('(p.payer_user_id = ? OR p.beneficiary_user_id = ? OR p.registered_by = ?)');
    params.push(actor.id, actor.id, actor.id);
  }
  if (filters.status) {
    where.push('p.status = ?');
    params.push(filters.status);
  }
  if (filters.missionPublicId) {
    where.push('m.public_id = ?');
    params.push(filters.missionPublicId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM payments p LEFT JOIN missions m ON m.id = p.mission_id ${whereSql}`,
    params,
  );
  const items = await query(
    `SELECT p.public_id, p.amount, p.method, p.external_reference, p.status, p.confirmation_mode,
            p.confirmed_at, p.created_at,
            m.public_id AS mission_public_id, m.title AS mission_title,
            (SELECT rc.reference FROM receipts rc WHERE rc.payment_id = p.id ORDER BY rc.id DESC LIMIT 1) AS receipt_reference
     FROM payments p LEFT JOIN missions m ON m.id = p.mission_id
     ${whereSql}
     ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return { items: toCamel(items), total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}
