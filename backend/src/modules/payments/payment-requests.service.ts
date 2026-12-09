// Demandes de paiement de l'ordre de mission par le client.
// Le client choisit 50 %, 100 % ou le solde restant, consulte les numéros
// officiels MTN Money et Airtel Money, transmet sa preuve puis suit l'état de son paiement.
// Le responsable financier vérifie manuellement la transaction, confirme le
// paiement réellement constaté et génère le reçu correspondant.
// Aucune passerelle de paiement externe n'est branchée.
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { getSetting, updateSetting } from '../../common/utils/settings.js';
import { computeCommissionBp, computeProviderNet } from '../../common/utils/money.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { toCamel } from '../../common/utils/normalize.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { createJournalEntry, treasuryForMethod, chartAccountByUsage } from '../finance/finance.service.js';
import { onDepositConfirmed } from '../missions/missions.service.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

type PaymentChoice = 'half' | 'full' | 'balance';

const CHOICE_LABELS: Record<PaymentChoice, string> = {
  half: '50 % du montant',
  full: '100 % du montant',
  balance: 'solde restant',
};

export async function getPaymentInstructions() {
  return {
    mtnMoneyNumber: (await getSetting('mtn_money_number')) ?? '',
    airtelMoneyNumber: (await getSetting('airtel_money_number')) ?? '',
    instructions:
      (await getSetting('payment_instructions')) ??
      'Envoyez le montant à l’un des numéros officiels ALL BUSINESS (MTN Money ou Airtel Money), puis transmettez la preuve de paiement.',
  };
}

/** Valide un numéro officiel : chiffres, espaces et préfixe international éventuel. */
function validOfficialNumber(value: string): boolean {
  return /^\+?[0-9 ]{8,20}$/.test(value);
}

export async function updatePaymentInstructions(
  actor: Actor,
  input: { mtnMoneyNumber: string; airtelMoneyNumber: string; instructions?: string },
) {
  if (!actor.permissions.has('payment.confirm') && !actor.permissions.has('payment.view_all')) {
    throw AppError.forbidden('Seul le responsable financier gère les numéros officiels de paiement');
  }
  const mtn = input.mtnMoneyNumber.trim();
  const airtel = input.airtelMoneyNumber.trim();
  if (!validOfficialNumber(mtn)) {
    throw AppError.validation('Numéro MTN Money invalide (8 à 20 chiffres, préfixe + autorisé)');
  }
  if (!validOfficialNumber(airtel)) {
    throw AppError.validation('Numéro Airtel Money invalide (8 à 20 chiffres, préfixe + autorisé)');
  }
  if (mtn === airtel) {
    throw AppError.validation('Les numéros MTN Money et Airtel Money doivent être distincts');
  }
  await updateSetting('mtn_money_number', mtn, actor);
  await updateSetting('airtel_money_number', airtel, actor);
  if (input.instructions !== undefined) {
    await updateSetting('payment_instructions', input.instructions.trim().slice(0, 1000), actor);
  }
  return getPaymentInstructions();
}

function choiceAmount(choice: PaymentChoice, missionAmount: number, paid: number): number {
  if (choice === 'half') return Math.floor(missionAmount / 2);
  if (choice === 'full') return missionAmount;
  return Math.max(0, missionAmount - paid);
}

/** Création d'une demande de paiement par le client propriétaire de la mission. */
export async function createPaymentRequest(
  actor: Actor,
  input: { missionPublicId: string; choice: PaymentChoice; note?: string },
) {
  const mission = await queryOne<{
    id: number;
    client_user_id: number;
    amount: number;
    status: string;
  }>('SELECT id, client_user_id, amount, status FROM missions WHERE public_id = ?', [
    input.missionPublicId,
  ]);
  if (!mission) throw AppError.notFound('Mission introuvable');
  if (mission.client_user_id !== actor.id && !actor.permissions.has('payment.view_all')) {
    throw AppError.forbidden('Cette mission ne vous appartient pas');
  }
  if (['cancelled', 'refused'].includes(mission.status)) {
    throw AppError.invalidTransition(`Paiement impossible sur une mission "${mission.status}"`);
  }

  // Le choix du paiement suit la validation financière de l'ordre de mission.
  const order = await queryOne<{ finance_decision: string | null }>(
    `SELECT finance_decision FROM mission_orders WHERE mission_id = ?
     ORDER BY version DESC LIMIT 1`,
    [mission.id],
  );
  if (order?.finance_decision !== 'approved') {
    throw AppError.invalidTransition(
      'Le choix du paiement est disponible après la validation financière de l’ordre de mission',
    );
  }

  const paidRow = await queryOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
     WHERE mission_id = ? AND status IN ('confirmed', 'reconciled')`,
    [mission.id],
  );
  const paid = Number(paidRow?.total ?? 0);
  const amount = choiceAmount(input.choice, Number(mission.amount), paid);
  if (amount <= 0) {
    throw AppError.validation('Le montant choisi est déjà réglé ou nul');
  }

  const duplicate = await queryOne<{ public_id: string }>(
    `SELECT public_id FROM client_payment_requests
     WHERE mission_id = ? AND client_user_id = ? AND choice = ? AND amount = ?
       AND status IN ('requested', 'proof_submitted') LIMIT 1`,
    [mission.id, mission.client_user_id, input.choice, amount],
  );
  if (duplicate) {
    throw AppError.conflict('Une demande de paiement identique est déjà en cours', {
      existing: duplicate.public_id,
    });
  }

  const publicId = await ensureUnique('client_payment_requests', 'PAYR');
  await execute(
    null,
    `INSERT INTO client_payment_requests
       (public_id, mission_id, client_user_id, choice, amount, status, note)
     VALUES (?, ?, ?, ?, ?, 'requested', ?)`,
    [publicId, mission.id, mission.client_user_id, input.choice, amount, input.note?.trim() || null],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payment.request_created',
    entityType: 'client_payment_request',
    entityId: publicId,
    context: { mission: input.missionPublicId, choice: input.choice, amount },
  });

  const clientUser = await queryOne<{ account_type: string }>('SELECT account_type FROM users WHERE id = ?', [mission.client_user_id]);
  const clientBase = clientUser?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';

  await notifyRoles(['finance_validator', 'agent_finance'], {
    event: 'payment.request_created',
    title: 'Nouveau choix de paiement client',
    body: `Le client a choisi un paiement de ${amount} FCFA (${CHOICE_LABELS[input.choice]}) sur la mission ${input.missionPublicId}.`,
    channel: 'in_app',
    link: '/espace-finance/paiements-recus',
    senderLabel: 'Espace client',
  }).catch(() => undefined);

  await notify({
    userId: mission.client_user_id,
    event: 'payment.request_created.confirmation',
    title: 'Choix de paiement enregistré',
    body: `Votre choix de paiement (${CHOICE_LABELS[input.choice]} — ${amount} FCFA) a été transmis au responsable financier. Transmettez votre preuve de paiement MTN Money ou Airtel Money pour accélérer la vérification.`,
    channel: 'in_app',
    link: `${clientBase}/missions/${input.missionPublicId}`,
    senderLabel: 'ALL BUSINESS — Finance',
  }).catch(() => undefined);

  return { publicId, status: 'requested', amount, choice: input.choice };
}

export async function listPaymentRequests(
  actor: Actor,
  filters: { scope?: 'own' | 'all'; status?: string; missionPublicId?: string },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  const canViewAll = actor.permissions.has('payment.view_all');
  if (!(filters.scope === 'all' && canViewAll)) {
    where.push('r.client_user_id = ?');
    params.push(actor.id);
  }
  if (filters.status) {
    where.push('r.status = ?');
    params.push(filters.status);
  }
  if (filters.missionPublicId) {
    where.push('m.public_id = ?');
    params.push(filters.missionPublicId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items = await query(
    `SELECT r.public_id, r.choice, r.amount, r.status, r.transaction_reference,
            r.note, r.rejection_reason, r.reviewed_at, r.created_at, r.updated_at,
            m.public_id AS mission_public_id, m.title AS mission_title, m.amount AS mission_amount,
            m.deposit_amount, m.status AS mission_status,
            m.provider_user_id AS provider_user_id,
            TRIM(CONCAT_WS(' ', cu.first_name, cu.last_name)) AS client_name,
            cu.public_id AS client_public_id,
            sf.public_id AS proof_file_public_id, sf.original_name AS proof_file_name,
            pay.public_id AS payment_public_id,
            (SELECT rc.reference FROM receipts rc WHERE rc.payment_id = pay.id ORDER BY rc.id DESC LIMIT 1) AS receipt_reference
     FROM client_payment_requests r
     JOIN missions m ON m.id = r.mission_id
     JOIN users cu ON cu.id = r.client_user_id
     LEFT JOIN stored_files sf ON sf.id = r.proof_file_id
     LEFT JOIN payments pay ON pay.id = r.payment_id
     ${whereSql}
     ORDER BY r.id DESC LIMIT 200`,
    params,
  );
  return { items: toCamel(items), total: items.length };
}

/** Transmission de la preuve de paiement MTN Money ou Airtel Money par le client. */
export async function submitPaymentProof(
  actor: Actor,
  publicId: string,
  input: { proofFileId?: string; transactionReference?: string; note?: string },
) {
  const request = await queryOne<{
    id: number;
    mission_id: number;
    client_user_id: number;
    status: string;
    amount: number;
    public_id: string;
  }>(
    `SELECT id, mission_id, client_user_id, status, amount, public_id
     FROM client_payment_requests WHERE public_id = ?`,
    [publicId],
  );
  if (!request) throw AppError.notFound('Demande de paiement introuvable');
  if (request.client_user_id !== actor.id) {
    throw AppError.forbidden('Cette demande de paiement ne vous appartient pas');
  }
  if (!['requested', 'rejected', 'proof_submitted'].includes(request.status)) {
    throw AppError.invalidTransition('Cette demande de paiement est déjà confirmée');
  }
  if (!input.proofFileId && !input.transactionReference?.trim()) {
    throw AppError.validation('Joignez une capture ou indiquez la référence de la transaction MTN Money ou Airtel Money');
  }

  let fileId: number | null = null;
  if (input.proofFileId) {
    const file = await queryOne<{ id: number }>(
      'SELECT id FROM stored_files WHERE public_id = ? AND owner_user_id = ? LIMIT 1',
      [input.proofFileId, actor.id],
    );
    if (!file) throw AppError.notFound('Preuve de paiement introuvable');
    fileId = file.id;
  }

  await execute(
    null,
    `UPDATE client_payment_requests
     SET proof_file_id = COALESCE(?, proof_file_id),
         transaction_reference = COALESCE(?, transaction_reference),
         note = COALESCE(?, note),
         status = 'proof_submitted',
         rejection_reason = NULL
     WHERE id = ?`,
    [
      fileId,
      input.transactionReference?.trim() || null,
      input.note?.trim() || null,
      request.id,
    ],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'payment.proof_submitted',
    entityType: 'client_payment_request',
    entityId: publicId,
    context: { amount: request.amount },
  });

  await notifyRoles(['finance_validator', 'agent_finance'], {
    event: 'payment.proof_submitted',
    title: 'Preuve de paiement transmise',
    body: `Le client a transmis une preuve de paiement de ${request.amount} FCFA (${publicId}). Vérifiez la transaction MTN Money ou Airtel Money.`,
    channel: 'in_app',
    link: '/espace-finance/paiements-recus',
    senderLabel: 'Espace client',
  }).catch(() => undefined);

  return { publicId, status: 'proof_submitted' };
}

/** Lecture contrôlée de la preuve de paiement (client propriétaire ou finance). */
export async function getPaymentProof(actor: Actor, publicId: string) {
  const row = await queryOne<{
    storage_path: string;
    original_name: string;
    owner_user_id: number;
  }>(
    `SELECT f.storage_path, f.original_name, f.owner_user_id
     FROM client_payment_requests r
     JOIN stored_files f ON f.id = r.proof_file_id
     WHERE r.public_id = ?`,
    [publicId],
  );
  if (!row) throw AppError.notFound('Aucune preuve de paiement jointe');
  const allowed =
    row.owner_user_id === actor.id ||
    actor.permissions.has('payment.view_all') ||
    actor.permissions.has('payment.confirm');
  if (!allowed) throw AppError.forbidden('Accès à la preuve refusé');
  return { storagePath: row.storage_path, originalName: row.original_name };
}

/**
 * Décision du responsable financier APRÈS vérification manuelle de la
 * transaction Airtel Money. La confirmation crée le paiement réel, les
 * écritures, le reçu et met à jour le suivi — dans une seule transaction.
 */
export async function reviewPaymentRequest(
  actor: Actor,
  publicId: string,
  action: 'confirm' | 'reject',
  reason?: string,
) {
  if (!actor.permissions.has('payment.confirm')) {
    throw AppError.forbidden('Seul le responsable financier peut confirmer un paiement');
  }
  if (action === 'reject' && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour rejeter une preuve de paiement');
  }

  const result = await withTransaction(async (conn) => {
    const rows = (await conn.query(
      `SELECT * FROM client_payment_requests WHERE public_id = ? FOR UPDATE`,
      [publicId],
    ))[0] as {
      id: number;
      public_id: string;
      mission_id: number;
      client_user_id: number;
      choice: PaymentChoice;
      amount: number;
      status: string;
      proof_file_id: number | null;
      transaction_reference: string | null;
      note: string | null;
    }[];
    const request = rows[0];
    if (!request) throw AppError.notFound('Demande de paiement introuvable');
    if (!['requested', 'proof_submitted'].includes(request.status)) {
      throw AppError.invalidTransition(`Décision impossible (statut : ${request.status})`);
    }
    if (action === 'reject') {
      await conn.query(
        `UPDATE client_payment_requests
         SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ?`,
        [reason!.trim().slice(0, 500), actor.id, request.id],
      );
      return { rejected: true, amount: request.amount, choice: request.choice };
    }

    const missionRows = (await conn.query(
      `SELECT id, public_id, client_user_id, provider_user_id, amount, deposit_amount,
              status, commission_rate_bp
       FROM missions WHERE id = ? FOR UPDATE`,
      [request.mission_id],
    ))[0] as {
      id: number;
      public_id: string;
      client_user_id: number;
      provider_user_id: number | null;
      amount: number;
      deposit_amount: number;
      status: string;
      commission_rate_bp: number;
    }[];
    const mission = missionRows[0];
    if (!mission) throw AppError.notFound('Mission introuvable');

    const paymentPublicId = await ensureUnique('payments', 'PAY');
    const externalReference =
      request.transaction_reference?.trim() || `AIR-${request.public_id}`;

    // Échéance concernée : le choix « 50 % / 100 % » s'impute d'abord sur
    // l'acompte ; le choix « solde » s'impute sur l'échéance de solde. Sans ce
    // contrôle, un second paiement serait rattaché à l'acompte déjà réglé et
    // le solde resterait faussement impayé.
    const scheduleRows = (await conn.query(
      `SELECT id, kind, amount, amount_paid FROM payment_schedules
       WHERE mission_id = ? ORDER BY FIELD(kind, 'deposit', 'balance'), id`,
      [mission.id],
    ))[0] as { id: number; kind: string; amount: number; amount_paid: number }[];
    const depositSchedule = scheduleRows.find((row) => row.kind === 'deposit') ?? null;
    const balanceSchedule = scheduleRows.find((row) => row.kind === 'balance') ?? null;
    const scheduleId =
      request.choice === 'balance'
        ? balanceSchedule?.id ?? depositSchedule?.id ?? null
        : depositSchedule && Number(depositSchedule.amount_paid ?? 0) < Number(depositSchedule.amount)
          ? depositSchedule.id
          : balanceSchedule?.id ?? depositSchedule?.id ?? null;

    const [insert] = await conn.query(
      `INSERT INTO payments
        (public_id, mission_id, schedule_id, payer_user_id, beneficiary, beneficiary_user_id,
         amount, method, external_reference, status, confirmation_mode, confirmed_at, confirmed_by,
         proof_file_id, registered_by)
       VALUES (?, ?, ?, ?, 'platform', NULL, ?, 'airtel_money', ?, 'confirmed', 'manual', NOW(), ?, ?, ?)`,
      [
        paymentPublicId,
        mission.id,
        scheduleId,
        request.client_user_id,
        request.amount,
        externalReference,
        actor.id,
        request.proof_file_id,
        actor.id,
      ],
    );
    const paymentId = (insert as { insertId: number }).insertId;

    if (scheduleRows.length > 0) {
      // Répartition exacte des encaissements confirmés sur les échéances :
      // l'acompte est servi en premier, puis le solde. Un paiement de 100 %
      // solde ainsi les deux échéances ; un paiement de 50 % laisse le solde
      // apparaître comme partiellement réglé, jamais comme payé.
      const paidRows = (await conn.query(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
         WHERE mission_id = ? AND status IN ('confirmed','reconciled')`,
        [mission.id],
      ))[0] as { total: number }[];
      const totalPaid = Number(paidRows[0]?.total ?? 0);
      const ordered = [...scheduleRows].sort((a, b) =>
        a.kind === b.kind ? a.id - b.id : a.kind === 'deposit' ? -1 : 1,
      );
      let cumulative = 0;
      for (const schedule of ordered) {
        const allocated = Math.max(0, Math.min(Number(schedule.amount), totalPaid - cumulative));
        cumulative += Number(schedule.amount);
        const status =
          allocated >= Number(schedule.amount)
            ? 'paid'
            : allocated > 0
              ? 'partially_paid'
              : 'pending';
        await conn.query(
          'UPDATE payment_schedules SET amount_paid = ?, status = ? WHERE id = ?',
          [allocated, status, schedule.id],
        );
      }
      if (depositSchedule && totalPaid >= Number(depositSchedule.amount)) {
        await onDepositConfirmed(conn, mission.id);
      }
    }

    const rateBp = mission.commission_rate_bp ?? 0;
    const commissionAmount = computeCommissionBp(request.amount, rateBp);
    const providerNet = computeProviderNet(request.amount, rateBp);
    await conn.query(
      `INSERT INTO commissions (payment_id, mission_id, rate_bp, amount, kind)
       VALUES (?, ?, ?, ?, 'charge')`,
      [paymentId, mission.id, rateBp, commissionAmount],
    );

    const treasury = await treasuryForMethod(conn, 'airtel_money');
    const payableId = await chartAccountByUsage(conn, 'payable');
    const commissionId = await chartAccountByUsage(conn, 'commission');
    const lines = [
      {
        accountId: treasury.chartAccountId,
        side: 'debit' as const,
        amount: request.amount,
        label: `Encaissement Airtel Money ${paymentPublicId}`,
        financialAccountId: treasury.financialAccountId,
      },
      {
        accountId: payableId,
        side: 'credit' as const,
        amount: providerNet,
        label: `Dette prestataire mission ${mission.public_id}`,
        financialAccountId: null,
      },
    ];
    if (commissionAmount > 0) {
      lines.push({
        accountId: commissionId,
        side: 'credit' as const,
        amount: commissionAmount,
        label: `Commission retenue ${rateBp / 100}% — ${paymentPublicId}`,
        financialAccountId: null,
      });
    }
    const entryId = await createJournalEntry(conn, {
      description: `Paiement client confirmé ${paymentPublicId} — mission ${mission.public_id}`,
      sourceType: 'payment_confirm',
      sourceId: paymentId,
      paymentId,
      missionId: mission.id,
      createdBy: actor.publicId,
      lines,
    });

    const receipt = await issueReceipt(conn, {
      type: 'PAY',
      paymentId,
      missionId: mission.id,
      journalEntryId: entryId,
      issuedBy: actor.publicId,
      content: {
        paymentReference: paymentPublicId,
        missionReference: mission.public_id,
        choice: request.choice,
        choiceLabel: CHOICE_LABELS[request.choice],
        issuedAt: new Date().toISOString(),
        amount: request.amount,
        currency: 'XAF',
        method: 'airtel_money',
        externalReference,
        commissionRateBp: rateBp,
        commissionAmount,
        providerNet,
        confirmationMode: 'manual',
        confirmedBy: actor.publicId,
      },
    });

    await conn.query(
      `UPDATE client_payment_requests
       SET status = 'confirmed', payment_id = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [paymentId, actor.id, request.id],
    );

    return {
      rejected: false,
      amount: request.amount,
      choice: request.choice,
      paymentPublicId,
      receiptReference: receipt.reference,
      missionPublicId: mission.public_id,
      providerUserId: mission.provider_user_id,
    };
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: result.rejected ? 'payment.request_rejected' : 'payment.request_confirmed',
    entityType: 'client_payment_request',
    entityId: publicId,
    reason: result.rejected ? reason ?? null : null,
    context: { amount: result.amount, choice: result.choice },
  });

  const requestInfo = await queryOne<{ client_user_id: number; account_type?: string }>(
    'SELECT cpr.client_user_id, u.account_type FROM client_payment_requests cpr JOIN users u ON u.id = cpr.client_user_id WHERE cpr.public_id = ?',
    [publicId],
  );
  const clientBase = requestInfo?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';
  if (requestInfo) {
    await notify({
      userId: requestInfo.client_user_id,
      event: result.rejected ? 'payment.request_rejected' : 'payment.request_confirmed',
      title: result.rejected ? 'Preuve de paiement rejetée' : 'Paiement confirmé',
      body: result.rejected
        ? `Votre preuve de paiement a été rejetée. Motif : ${reason}`
        : `Votre paiement de ${result.amount} FCFA est confirmé. Reçu ${result.receiptReference} disponible dans votre espace.`,
      channel: 'in_app',
      link: `${clientBase}/paiements`,
      senderLabel: 'ALL BUSINESS — Finance',
    }).catch(() => undefined);
  }
  if (!result.rejected && result.providerUserId) {
    await notify({
      userId: result.providerUserId,
      event: 'payment.client_confirmed',
      title: 'Paiement client confirmé',
      body: `Le paiement du client est confirmé pour la mission ${result.missionPublicId}.`,
      channel: 'in_app',
      link: `/espace-prestataire/missions/${result.missionPublicId}`,
      senderLabel: 'ALL BUSINESS — Finance',
    }).catch(() => undefined);
  }

  return result;
}
