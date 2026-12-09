import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { closureDelayHours, defaultCommissionBp, getNumber, getSetting } from '../../common/utils/settings.js';
import { pctToBp } from '../../common/utils/money.js';
import { toCamel } from '../../common/utils/normalize.js';
import { assertDateRange, normalizeInputDate } from '../../common/utils/date-validation.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { checkProviderEligibility } from '../providers/providers.service.js';
import { readActiveTemplate } from './mission-template.service.js';
import path from 'node:path';

export interface Actor {
  id: number;
  publicId: string;
  accountType: string;
  permissions: Set<string>;
}

export type MissionStatus =
  | 'draft_order'
  | 'order_sent'
  | 'accepted'
  | 'refused'
  | 'deposit_pending'
  | 'in_progress'
  | 'on_hold'
  | 'evidence_submitted'
  | 'awaiting_client_confirmation'
  | 'completed'
  | 'closed'
  | 'cancelled';

/**
 * Transitions permises (§3.5) : toute transition non listée est REFUSÉE
 * et journalisée. Le backend est la seule source de vérité (§3.4).
 */
const TRANSITIONS: Record<MissionStatus, MissionStatus[]> = {
  draft_order: ['order_sent', 'cancelled'],
  order_sent: ['accepted', 'deposit_pending', 'refused', 'cancelled'], // 'deposit_pending' quand un acompte est requis (§8.5)
  accepted: ['in_progress', 'on_hold', 'cancelled'], // accepté sans acompte requis (ou acompte déjà réglé)
  deposit_pending: ['accepted', 'in_progress', 'on_hold', 'cancelled'], // 'accepted' après confirmation de l'acompte (R2), 'in_progress' si déjà couvert
  refused: [],
  in_progress: ['evidence_submitted', 'on_hold', 'cancelled'],
  on_hold: ['in_progress', 'accepted', 'evidence_submitted', 'cancelled'],
  evidence_submitted: ['awaiting_client_confirmation', 'completed', 'on_hold', 'cancelled'],
  awaiting_client_confirmation: ['completed', 'closed', 'on_hold', 'cancelled'],
  completed: ['closed'],
  closed: [],
  cancelled: [],
};

export interface MissionRow {
  id: number;
  public_id: string;
  request_id: number;
  client_user_id: number;
  provider_user_id: number | null;
  status: MissionStatus;
  amount: number;
  deposit_amount: number;
  commission_rate_bp: number;
  hold_reason: string | null;
  refuse_reason: string | null;
  cancel_reason: string | null;
  auto_close_at: Date | null;
  created_by: number;
}

const MISSION_SELECT = `id, public_id, request_id, client_user_id, provider_user_id, status,
  amount, deposit_amount, commission_rate_bp, hold_reason, refuse_reason, cancel_reason,
  auto_close_at, created_by`;

async function getMission(missionPublicId: string): Promise<MissionRow> {
  const row = await queryOne<MissionRow>(
    `SELECT ${MISSION_SELECT} FROM missions WHERE public_id = ?`,
    [missionPublicId],
  );
  if (!row) throw AppError.notFound('Mission introuvable');
  return row;
}

/** Contrôle de propriété (§5.4-4) : client, prestataire ou rôle habilité. */
export function assertMissionAccess(mission: MissionRow, actor: Actor): void {
  if (mission.client_user_id === actor.id) return;
  if (mission.provider_user_id === actor.id) return;
  if (actor.permissions.has('mission.view_all')) return;
  throw AppError.forbidden("Accès à cette mission refusé");
}

function assertProvider(mission: MissionRow, actor: Actor): number {
  if (mission.provider_user_id !== actor.id) {
    throw AppError.forbidden('Action réservée au prestataire affecté');
  }
  return mission.provider_user_id;
}

async function pushHistory(
  conn: PoolConnection,
  mission: MissionRow,
  to: MissionStatus,
  actorId: number | null,
  reason?: string,
): Promise<void> {
  await conn.query(
    `INSERT INTO mission_status_history (mission_id, from_status, to_status, reason, actor_id)
     VALUES (?, ?, ?, ?, ?)`,
    [mission.id, mission.status, to, reason ?? null, actorId],
  );
}

async function transition(
  conn: PoolConnection,
  mission: MissionRow,
  to: MissionStatus,
  actorId: number | null,
  extra: { reason?: string; extraSql?: string; extraParams?: unknown[] } = {},
): Promise<void> {
  const allowed = TRANSITIONS[mission.status];
  if (!allowed.includes(to)) {
    throw AppError.invalidTransition(
      `Transition refusée : ${mission.status} → ${to}`,
      { from: mission.status, to, allowed },
    );
  }
  await pushHistory(conn, mission, to, actorId, extra.reason);
  const sets = ['status = ?'];
  const params: unknown[] = [to];
  if (extra.extraSql) {
    sets.push(extra.extraSql);
    params.push(...(extra.extraParams ?? []));
  }
  params.push(mission.id);
  await conn.query(`UPDATE missions SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ?`, params);
  mission.status = to;
}

/**
 * Création de l'ordre de mission (§8.3) — RÈGLE R1 : le prestataire doit
 * être KYC validé, sinon refus de l'API même en appel direct.
 */
export async function createMission(
  actor: Actor,
  input: {
    requestPublicId: string;
    providerPublicId: string;
    title?: string;
    description?: string;
    location?: string;
    startDate?: string | null;
    endDate?: string | null;
    amount: number;
    depositAmount?: number;
    depositPct?: number;
    commissionRatePct?: number;
    obligations?: string;
    paymentTerms?: string;
    startConditions?: string;
    closureConditions?: string;
    incidentTerms?: string;
  },
) {
  if (!actor.permissions.has('mission.create_order')) {
    throw AppError.forbidden('Permission de création d ordre de mission manquante');
  }
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw AppError.validation('Montant invalide (entier FCFA positif attendu)');
  }
  // Nouvelle mission : début futur et fin strictement postérieure au début.
  assertDateRange(input.startDate, input.endDate, { label: 'mission' });
  const amount = input.amount;

  const request = await queryOne<{ id: number; client_user_id: number; title: string; description: string; location: string; category_id: number | null; status: string }>(
    'SELECT id, client_user_id, title, description, location, category_id, status FROM service_requests WHERE public_id = ?',
    [input.requestPublicId],
  );
  if (!request) throw AppError.notFound('Demande introuvable');
  if (request.status === 'closed' || request.status === 'cancelled') {
    throw AppError.invalidTransition(`Demande non ouverte (statut: ${request.status})`);
  }

  const provider = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [
    input.providerPublicId,
  ]);
  if (!provider) throw AppError.notFound('Prestataire introuvable');

  // RÈGLE R1 — contrôle côté serveur, indépendant de l'interface.
  const eligibility = await checkProviderEligibility(provider.id);
  if (!eligibility.eligible) {
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'mission.eligibility_denied',
      result: 'denied',
      reason: eligibility.reasons.join('; '),
      entityType: 'service_request',
      entityId: input.requestPublicId,
    });
    throw AppError.forbidden(
      `Affectation refusée : ${eligibility.reasons.join(' ; ')}`,
      { reasons: eligibility.reasons },
    );
  }

  // Commission FIGÉE sur la mission (§10.1) : taux par défaut issu des
  // paramètres centralisés (R11), figé ensuite — les changements ultérieurs
  // ne modifient pas les anciennes opérations.
  const commissionRatePct = input.commissionRatePct ?? (await defaultCommissionBp()) / 100;
  // Règle de la consigne du 08/11 : 5 % minimum, 30 % maximum.
  if (commissionRatePct < 5 || commissionRatePct > 30) {
    throw AppError.validation('La commission ALL BUSINESS doit être comprise entre 5 % et 30 %');
  }
  const commissionBp = pctToBp(commissionRatePct);

  // Acompte (§8.5) : défaut configurable, borné.
  const depositPctDefault = await getNumber('deposit_required_pct', 30);
  let depositAmount: number;
  if (input.depositAmount !== undefined) {
    depositAmount = input.depositAmount;
  } else {
    depositAmount = Math.floor((input.amount * (input.depositPct ?? depositPctDefault)) / 100);
  }
  if (depositAmount < 0 || depositAmount > input.amount) {
    throw AppError.validation('Acompte invalide (0 ≤ acompte ≤ montant)');
  }

  const missionPublicId = await ensureUnique('missions', 'MSI');
  const now = new Date();
  // Modèle complété par le responsable des opérations : le PDF et le Word
  // partent de la même version enregistrée, jamais d'un texte codé en dur.
  const template = (await readActiveTemplate()).content;

  const missionId = await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO missions
        (public_id, request_id, client_user_id, provider_user_id, category_id, title, description,
         location, start_date, end_date, currency, amount, deposit_amount, commission_rate_bp,
         status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'XAF', ?, ?, ?, 'draft_order', ?)`,
      [
        missionPublicId,
        request.id,
        request.client_user_id,
        provider.id,
        request.category_id,
        (input.title ?? request.title).slice(0, 160),
        (input.description ?? request.description).slice(0, 5000),
        (input.location ?? request.location).slice(0, 200),
        input.startDate ?? null,
        input.endDate ?? null,
        input.amount,
        depositAmount,
        commissionBp,
        actor.id,
      ],
    );
    const id = (res as { insertId: number }).insertId;

    // Version 1 de l'ordre de mission conservée (§8.3).
    await conn.query(
      `INSERT INTO mission_orders (mission_id, version, content, created_by) VALUES (?, 1, ?, ?)`,
      [
        id,
        JSON.stringify({
          missionReference: missionPublicId,
          clientPublicId: request.client_user_id,
          providerPublicId: provider.id,
          service: { title: input.title ?? request.title, description: input.description ?? request.description },
          location: input.location ?? request.location,
          dates: { start: input.startDate ?? null, end: input.endDate ?? null },
          amount: input.amount,
          currency: 'XAF',
          depositAmount,
          commissionRatePct,
          intro: template.intro,
          footerNote: template.footerNote,
          agentBlockTitle: template.agentBlockTitle,
          agentSignatureLabel: template.agentSignatureLabel,
          providerBlockTitle: template.providerBlockTitle,
          providerSignatureLabel: template.providerSignatureLabel,
          paymentTerms: input.paymentTerms ?? template.paymentTerms,
          obligations: input.obligations ?? template.obligations,
          startConditions: input.startConditions ?? template.startConditions,
          closureConditions: input.closureConditions ?? template.closureConditions,
          incidentTerms: input.incidentTerms ?? template.incidentTerms,
        }),
        actor.id,
      ],
    );

    await conn.query(
      `INSERT INTO mission_status_history (mission_id, from_status, to_status, reason, actor_id)
       VALUES (?, NULL, 'draft_order', 'Ordre de mission créé', ?)`,
      [id, actor.id],
    );

    // Échéancier initial (§9.8) : acompte bloquant avant démarrage (R2), solde à la fin.
    if (depositAmount > 0) {
      await conn.query(
        `INSERT INTO payment_schedules (mission_id, label, kind, amount, trigger_condition)
         VALUES (?, 'Acompte de démarrage', 'deposit', ?, 'before_start')`,
        [id, depositAmount],
      );
    }
    const balance = amount - depositAmount;
    if (balance > 0) {
      await conn.query(
        `INSERT INTO payment_schedules (mission_id, label, kind, amount, trigger_condition)
         VALUES (?, 'Solde de la mission', 'balance', ?, 'on_completion')`,
        [id, balance],
      );
    }

    // Récépissé de validation de mission (§11.1 — type VAL), dans la transaction.
    await issueReceipt(conn, {
      type: 'VAL',
      missionId: id,
      issuedBy: actor.publicId,
      content: {
        missionReference: missionPublicId,
        requestReference: input.requestPublicId,
        service: input.title ?? request.title,
        location: input.location ?? request.location,
        amount,
        currency: 'XAF',
        depositAmount,
        commissionRatePct,
        validatedBy: actor.publicId,
        validatedAt: now.toISOString(),
      },
    });

    return id;
  });

  await execute(null, 'UPDATE service_requests SET status = ?, updated_at = NOW() WHERE id = ?', [
    'mission_created',
    request.id,
  ]);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.created',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { amount, depositAmount, commissionBp, provider: input.providerPublicId },
  });

  return { publicId: missionPublicId, status: 'draft_order', amount, depositAmount, commissionRatePct };
}

/** Envoi de l'ordre de mission (§8.3) : version envoyée conservée + reçu OM. */
export async function sendOrder(actor: Actor, missionPublicId: string, signatureName: string) {
  const mission = await getMission(missionPublicId);
  if (!actor.permissions.has('mission.send_order')) {
    throw AppError.forbidden('Permission d envoi d ordre de mission manquante');
  }
  if (mission.status !== 'draft_order') {
    throw AppError.invalidTransition(`Envoi impossible depuis le statut "${mission.status}"`);
  }
  if (!mission.provider_user_id) throw AppError.badRequest('Aucun prestataire affecté');
  if (!signatureName?.trim() || signatureName.trim().length < 3) {
    throw AppError.validation("La signature électronique de l'agent est obligatoire avant l'envoi de l'ordre de mission");
  }

  const client = await queryOne<{ first_name: string | null; last_name: string | null; public_id: string }>(
    'SELECT first_name, last_name, public_id FROM users WHERE id = ?',
    [mission.client_user_id],
  );
  const provider = await queryOne<{ first_name: string | null; last_name: string | null; public_id: string }>(
    'SELECT first_name, last_name, public_id FROM users WHERE id = ?',
    [mission.provider_user_id],
  );

  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE mission_orders
       SET sent_at = NOW(), agent_signer_name = ?, agent_signed_at = NOW()
       WHERE mission_id = ? AND version = 1`,
      [signatureName.trim().slice(0, 160), mission.id],
    );
    await transition(conn, mission, 'order_sent', actor.id);

    await issueReceipt(conn, {
      type: 'OM',
      missionId: mission.id,
      issuedBy: actor.publicId,
      content: {
        missionReference: missionPublicId,
        client: client ? `${client.first_name ?? ''} ${client.last_name ?? ''}`.trim() : null,
        provider: provider ? `${provider.first_name ?? ''} ${provider.last_name ?? ''}`.trim() : null,
        service: mission.public_id,
        location: null,
        amount: mission.amount,
        depositAmount: mission.deposit_amount,
        currency: 'XAF',
        sentBy: actor.publicId,
        sentAt: new Date().toISOString(),
      },
    });
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_sent',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { signatureName: signatureName.trim(), signerPublicId: actor.publicId },
  });
  await notify({
    userId: mission.provider_user_id!,
    event: 'mission.order_sent',
    title: 'Nouvel ordre de mission',
    body: `Ordre de mission ${missionPublicId} à examiner (montant ${mission.amount} FCFA).`,
    channel: 'in_app',
    link: '/missions/' + missionPublicId,
    senderLabel: 'ALL BUSINESS — Opérations',
  });
  await notify({
    userId: mission.client_user_id,
    event: 'mission.order_sent',
    title: 'Ordre de mission envoyé',
    body: `Votre ordre de mission ${missionPublicId} a été envoyé au prestataire.`,
    channel: 'in_app',
  });

  return { publicId: missionPublicId, status: 'order_sent' };
}

/** Acceptation / refus du prestataire (§8.4). Le refus conserve la demande. */
/** Tracé de signature (PNG en data URL) validé avant enregistrement. */
function cleanSignatureImage(value?: string | null): string | null {
  if (!value) return null;
  const image = value.trim();
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(image)) {
    throw AppError.validation('La signature dessinée est illisible — recommencez le tracé');
  }
  if (image.length > 2_500_000) {
    throw AppError.validation('La signature dessinée est trop volumineuse');
  }
  return image;
}

export async function respondToOrder(
  actor: Actor,
  missionPublicId: string,
  decision: 'accept' | 'decline',
  reason?: string,
  signatureName?: string,
  signatureImage?: string,
) {
  const mission = await getMission(missionPublicId);
  assertProvider(mission, actor);
  if (mission.status !== 'order_sent') {
    throw AppError.invalidTransition(`Réponse impossible depuis le statut "${mission.status}"`);
  }

  if (decision === 'decline') {
    if (!reason?.trim()) throw AppError.validation('Un motif est obligatoire pour refuser une mission');
    await withTransaction(async (conn) => {
      await transition(conn, mission, 'refused', actor.id, { reason });
      await conn.query('UPDATE missions SET refuse_reason = ? WHERE id = ?', [reason.slice(0, 500), mission.id]);
    });
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'mission.refused',
      entityType: 'mission',
      entityId: missionPublicId,
      reason,
    });
    await notify({
      userId: mission.client_user_id,
      event: 'mission.refused',
      title: 'Mission refusée par le prestataire',
      body: `Le prestataire a refusé la mission ${missionPublicId} : ${reason}`,
      channel: 'in_app',
      link: '/missions/' + missionPublicId,
      senderLabel: 'Prestataire',
    });
    await notifyRoles(['ops_manager'], {
      event: 'mission.refused',
      title: 'Mission refusée par le prestataire',
      body: `Le prestataire a refusé la mission ${missionPublicId}. Motif : ${reason}`,
      channel: 'in_app',
      link: '/missions/' + missionPublicId,
      senderLabel: 'Prestataire',
    });
    // La demande initiale n'est PAS effacée (§8.4).
    return { publicId: missionPublicId, status: 'refused' };
  }

  const existingSignature = await queryOne<{ provider_signer_name: string | null }>(
    `SELECT provider_signer_name FROM mission_orders
     WHERE mission_id = ? ORDER BY version DESC LIMIT 1`,
    [mission.id],
  );
  const providerSignature = signatureName?.trim() || existingSignature?.provider_signer_name?.trim();
  if (!providerSignature || providerSignature.length < 3) {
    throw AppError.validation(
      "La signature électronique du prestataire est obligatoire avant d'accepter l'ordre de mission",
    );
  }

  // Ré-éligibilité à l'acceptation (R1) : le dossier a pu changer entre-temps.
  const eligibility = await checkProviderEligibility(mission.provider_user_id!);
  if (!eligibility.eligible) {
    throw AppError.forbidden(`Acceptation refusée : ${eligibility.reasons.join(' ; ')}`, {
      reasons: eligibility.reasons,
    });
  }

  const signatureTrace = cleanSignatureImage(signatureImage);
  const next: MissionStatus = mission.deposit_amount > 0 ? 'deposit_pending' : 'accepted';
  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE mission_orders
       SET provider_signer_name = ?, provider_signed_at = COALESCE(provider_signed_at, NOW()),
           provider_signature_image = COALESCE(?, provider_signature_image)
       WHERE mission_id = ? ORDER BY version DESC LIMIT 1`,
      [providerSignature.slice(0, 160), signatureTrace, mission.id],
    );
    await transition(conn, mission, next, actor.id);
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.accepted',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { providerSignature, signatureImage: Boolean(signatureTrace) },
  });
  await notify({
    userId: mission.client_user_id,
    event: 'mission.accepted',
    title: 'Mission acceptée',
    body:
      mission.deposit_amount > 0
        ? `La mission ${missionPublicId} est acceptée. Acompte de ${mission.deposit_amount} FCFA à régler avant démarrage.`
        : `La mission ${missionPublicId} est acceptée.`,
    channel: 'in_app',
    link: '/missions/' + missionPublicId,
    senderLabel: 'Prestataire',
  });
  // Le responsable des opérations reçoit l'ordre signé et poursuit le circuit.
  await notifyRoles(['ops_manager'], {
    event: 'mission.provider_signed',
    title: 'Ordre de mission signé par le prestataire',
    body: `Le prestataire a accepté et signé l’ordre de mission ${missionPublicId}. Vérifiez la signature puis apposez la signature finale.`,
    channel: 'in_app',
    link: '/missions/' + missionPublicId,
    senderLabel: 'Prestataire',
  });

  return { publicId: missionPublicId, status: next };
}

/* ------------------------------------------------------------------ */
/* Circuit de signature de l'ordre : opérations puis validation        */
/* financière. Chaque étape est horodatée et conservée dans l'ordre.   */
/* ------------------------------------------------------------------ */

export interface OrderCircuitRow {
  id: number;
  version: number;
  sent_at: Date | null;
  agent_signer_name: string | null;
  agent_signed_at: Date | null;
  provider_signer_name: string | null;
  provider_signed_at: Date | null;
  provider_signature_image?: string | null;
  ops_signature_image?: string | null;
  ops_verified_at: Date | null;
  ops_signer_name: string | null;
  ops_signed_at: Date | null;
  returned_for_correction_at: Date | null;
  correction_reason: string | null;
  finance_submitted_at: Date | null;
  finance_validator_name: string | null;
  finance_signature_image: string | null;
  finance_signed_at: Date | null;
  finance_validated_at: Date | null;
  finance_decision: 'approved' | 'rejected' | null;
  finance_reason: string | null;
}

async function readLatestOrder(missionId: number): Promise<OrderCircuitRow | null> {
  return queryOne<OrderCircuitRow>(
    `SELECT id, version, sent_at, agent_signer_name, agent_signed_at,
            provider_signer_name, provider_signed_at, provider_signature_image, ops_signature_image,
            ops_verified_at, ops_signer_name, ops_signed_at, returned_for_correction_at, correction_reason,
                        finance_submitted_at, finance_validator_name, finance_validated_at,
            finance_signature_image, finance_signed_at,
            finance_decision, finance_reason
         FROM mission_orders WHERE mission_id = ? ORDER BY version DESC LIMIT 1`,
    [missionId],
  );
}

/** Contrôle de disponibilité des informations nécessaires au PDF. */
export function orderMissingFields(mission: Record<string, any>): string[] {
  const missing: string[] = [];
  if (!mission.clientFirstName && !mission.clientLastName) missing.push('Identité du client');
  if (!mission.providerFirstName && !mission.providerLastName) missing.push('Identité du prestataire');
  if (!mission.title) missing.push('Objet de la mission');
  if (!mission.location) missing.push('Lieu d’intervention');
  if (!mission.startDate) missing.push('Date de démarrage');
  if (!mission.endDate) missing.push('Date de fin');
  if (!mission.amount || Number(mission.amount) <= 0) missing.push('Montant convenu');
  if (mission.depositAmount === null || mission.depositAmount === undefined) missing.push('Acompte requis');
  return missing;
}

/** Vérification de la signature du prestataire par le responsable des opérations. */
export async function verifyOrderSignature(actor: Actor, missionPublicId: string) {
  if (!actor.permissions.has('mission.send_order')) {
    throw AppError.forbidden('Seul le responsable des opérations peut vérifier la signature');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (!order) throw AppError.notFound('Aucun ordre de mission pour cette mission');
  if (!order.provider_signed_at) {
    throw AppError.badRequest('Le prestataire n’a pas encore signé l’ordre de mission');
  }
  await execute(null, 'UPDATE mission_orders SET ops_verified_at = NOW() WHERE id = ?', [order.id]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_signature_verified',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { orderId: order.id, providerSigner: order.provider_signer_name },
  });
  const updated = await readLatestOrder(mission.id);
  const detail = (await getMissionDetail(actor, missionPublicId)) as Record<string, any>;
  return { ...toCamel(updated ?? order), missing: orderMissingFields(detail) };
}

/** Signature finale du responsable des opérations (après vérification). */
export async function signOrderByOperations(
  actor: Actor,
  missionPublicId: string,
  signatureName: string,
  signatureImage?: string,
) {
  if (!actor.permissions.has('mission.send_order')) {
    throw AppError.forbidden('Seul le responsable des opérations peut apposer la signature finale');
  }
  const signature = signatureName?.trim();
  if (!signature || signature.length < 3) {
    throw AppError.validation('La signature nominative du responsable est obligatoire');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (!order) throw AppError.notFound('Aucun ordre de mission pour cette mission');
  if (!order.provider_signed_at) {
    throw AppError.badRequest('La signature du prestataire est requise avant la signature finale');
  }
  if (!order.ops_verified_at) {
    throw AppError.badRequest('Vérifiez d’abord la signature du prestataire sur le document retourné');
  }
  if (order.finance_decision === 'approved') {
    throw AppError.badRequest('Cet ordre est déjà validé financièrement');
  }
  const signatureTrace = cleanSignatureImage(signatureImage);
  await execute(
    null,
    `UPDATE mission_orders
     SET ops_signer_name = ?, ops_signed_at = NOW(),
         ops_signature_image = COALESCE(?, ops_signature_image),
         returned_for_correction_at = NULL, correction_reason = NULL,
         finance_decision = NULL, finance_reason = NULL,
         finance_submitted_at = NOW()
     WHERE id = ?`,
    [signature.slice(0, 160), signatureTrace, order.id],
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_signed_operations',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { orderId: order.id, signer: signature },
  });
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_submitted_finance',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { orderId: order.id },
  });
  await notify({
    userId: mission.client_user_id,
    event: 'mission.order_signed_operations',
    title: 'Ordre de mission signé',
    body: `L’ordre de mission ${missionPublicId} a reçu la signature finale du responsable des opérations.`,
    link: '/missions/' + missionPublicId,
    senderLabel: 'ALL BUSINESS — Opérations',
  });
  if (mission.provider_user_id) {
    await notify({
      userId: mission.provider_user_id,
      event: 'mission.order_signed_operations',
      title: 'Votre ordre de mission est signé',
      body: `L’ordre de mission ${missionPublicId} est signé par le responsable des opérations. Consultez le document signé dans votre espace.`,
      link: '/missions/' + missionPublicId,
      senderLabel: 'ALL BUSINESS — Opérations',
    });
  }
  await notifyRoles(['finance_validator'], {
    event: 'mission.order_finance_review',
    title: 'Ordre de mission à valider financièrement',
    body: `L’ordre de mission ${missionPublicId} est signé par le prestataire et le responsable des opérations. Validation financière attendue.`,
    link: '/espace-finance',
    senderLabel: 'Responsable des opérations',
  });
  const updated = await readLatestOrder(mission.id);
  return toCamel(updated ?? order);
}

/** Transmission au responsable financier, après signature finale des opérations. */
export async function submitOrderToFinance(actor: Actor, missionPublicId: string) {
  if (!actor.permissions.has('mission.send_order')) {
    throw AppError.forbidden('Seul le responsable des opérations peut transmettre au financier');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (!order) throw AppError.notFound('Aucun ordre de mission pour cette mission');
  if (!order.ops_signed_at) {
    throw AppError.badRequest('La signature finale du responsable des opérations est requise');
  }
  if (order.finance_decision === 'approved') {
    throw AppError.badRequest('Cet ordre est déjà validé financièrement');
  }
  await execute(null, 'UPDATE mission_orders SET finance_submitted_at = NOW() WHERE id = ?', [order.id]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_submitted_finance',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { orderId: order.id },
  });
  await notifyRoles(['finance_validator'], {
    event: 'mission.order_finance_review',
    title: 'Ordre de mission à valider financièrement',
    body: `L’ordre de mission ${missionPublicId} est signé par le prestataire et le responsable des opérations. Validation financière attendue.`,
    link: '/espace-finance',
    senderLabel: 'Responsable des opérations',
  });
  const updated = await readLatestOrder(mission.id);
  return toCamel(updated ?? order);
}

/** Préparation de l'ordre : corrections des informations du dossier. */
export async function updateMissionDetails(
  actor: Actor,
  missionPublicId: string,
  input: {
    title?: string;
    description?: string;
    location?: string;
    startDate?: string | null;
    endDate?: string | null;
  },
) {
  if (!actor.permissions.has('mission.view_all')) {
    throw AppError.forbidden('Permission mission.view_all requise');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (order?.finance_decision === 'approved') {
    throw AppError.badRequest('Un ordre validé financièrement ne peut plus être modifié');
  }

  // Les dates historiques déjà enregistrées restent valides ; seules les
  // valeurs modifiées doivent être futures et cohérentes.
  const current = await queryOne<{ start_date: string | Date | null; end_date: string | Date | null }>(
    'SELECT start_date, end_date FROM missions WHERE id = ?',
    [mission.id],
  );
  const currentStart = normalizeInputDate(current?.start_date);
  const currentEnd = normalizeInputDate(current?.end_date);
  const inputStartRaw =
    input.startDate === undefined ? undefined : input.startDate ? String(input.startDate).slice(0, 10) : null;
  const inputEndRaw =
    input.endDate === undefined ? undefined : input.endDate ? String(input.endDate).slice(0, 10) : null;
  const startChanged = inputStartRaw !== undefined && inputStartRaw !== currentStart;
  const endChanged = inputEndRaw !== undefined && inputEndRaw !== currentEnd;
  if (startChanged || endChanged) {
    assertDateRange(
      input.startDate === undefined ? currentStart : input.startDate,
      input.endDate === undefined ? currentEnd : input.endDate,
      {
        label: 'mission',
        checkStartFuture: startChanged,
        checkEndFuture: endChanged,
        checkOrder: true,
      },
    );
  }

  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.title !== undefined) { fields.push('title = ?'); values.push(input.title.slice(0, 160)); }
  if (input.description !== undefined) { fields.push('description = ?'); values.push(input.description.slice(0, 5000)); }
  if (input.location !== undefined) { fields.push('location = ?'); values.push(input.location.slice(0, 200)); }
  if (input.startDate !== undefined) { fields.push('start_date = ?'); values.push(input.startDate || null); }
  if (input.endDate !== undefined) { fields.push('end_date = ?'); values.push(input.endDate || null); }
  if (fields.length === 0) return { publicId: missionPublicId, updated: false };
  values.push(mission.id);
  await execute(null, `UPDATE missions SET ${fields.join(', ')} WHERE id = ?`, values);
  if (order) {
    // Le contenu de l'ordre suit les corrections : le PDF régénéré est à jour.
    const updated = await queryOne<{
      title: string;
      description: string;
      location: string;
      start_date: string | null;
      end_date: string | null;
    }>('SELECT title, description, location, start_date, end_date FROM missions WHERE id = ?', [mission.id]);
    if (!updated) return { publicId: missionPublicId, updated: true };
    await execute(
      null,
      `UPDATE mission_orders
       SET content = JSON_SET(content,
         '$.service.title', ?,
         '$.service.description', ?,
         '$.location', ?,
         '$.dates.start', ?,
         '$.dates.end', ?)
       WHERE id = ?`,
      [updated.title, updated.description, updated.location, updated.start_date, updated.end_date, order.id],
    );
  }
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_prepared',
    entityType: 'mission',
    entityId: missionPublicId,
    context: input as Record<string, unknown>,
  });
  return { publicId: missionPublicId, updated: true };
}

/**
 * Réaffectation d'une mission à un autre prestataire (incident).
 * Aucune nouvelle validation financière n'est demandée : le montant et la
 * commission figés sont conservés. Le nouvel ordre doit être signé.
 */
export async function reassignMissionProvider(
  actor: Actor,
  missionPublicId: string,
  providerPublicId: string,
  reason?: string,
) {
  if (!actor.permissions.has('mission.create_order')) {
    throw AppError.forbidden('Permission de réaffectation manquante');
  }
  const mission = await getMission(missionPublicId);
  const provider = await queryOne<{ id: number; first_name: string | null; last_name: string | null }>(
    'SELECT id, first_name, last_name FROM users WHERE public_id = ?',
    [providerPublicId],
  );
  if (!provider) throw AppError.notFound('Prestataire introuvable');
  if (provider.id === mission.provider_user_id) {
    throw AppError.badRequest('Ce prestataire est déjà affecté à la mission');
  }
  const eligibility = await checkProviderEligibility(provider.id);
  if (!eligibility.eligible) {
    throw AppError.forbidden(`Réaffectation refusée : ${eligibility.reasons.join(' ; ')}`, {
      reasons: eligibility.reasons,
    });
  }
  const note = reason?.trim() || `Réaffectation décidée par les opérations`;
  const previous = mission.provider_user_id;
  await withTransaction(async (conn) => {
    await conn.query('UPDATE missions SET provider_user_id = ? WHERE id = ?', [provider.id, mission.id]);
    await conn.query(
      `UPDATE mission_orders
       SET provider_signer_name = NULL, provider_signed_at = NULL,
           ops_verified_at = NULL, ops_signer_name = NULL, ops_signed_at = NULL,
           returned_for_correction_at = NULL, correction_reason = NULL,
           finance_submitted_at = NULL
       WHERE mission_id = ?`,
      [mission.id],
    );
    await conn.query(
      `INSERT INTO mission_status_history (mission_id, from_status, to_status, reason, actor_id)
       VALUES (?, ?, ?, ?, ?)`,
      [mission.id, mission.status, mission.status, note.slice(0, 500), actor.id],
    );
  });
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.provider_reassigned',
    entityType: 'mission',
    entityId: missionPublicId,
    reason: note,
    context: { previousProviderId: previous, providerPublicId },
  });
  const providerName = `${provider.first_name ?? ''} ${provider.last_name ?? ''}`.trim() || providerPublicId;
  await notify({
    userId: provider.id,
    event: 'mission.reassigned',
    title: 'Nouvelle mission attribuée',
    body: `La mission ${missionPublicId} vous est réaffectée. L’ordre de mission doit être consulté et signé.`,
    link: '/espace-prestataire/missions',
    senderLabel: 'Responsable des opérations',
  });
  if (previous) {
    await notify({
      userId: previous,
      event: 'mission.reassigned',
      title: 'Mission réaffectée',
      body: `La mission ${missionPublicId} a été réaffectée à ${providerName}. Motif : ${note}`,
      link: '/espace-prestataire/missions',
      senderLabel: 'Responsable des opérations',
    });
  }
  return { publicId: missionPublicId, providerPublicId, providerName };
}

/** Retour de l'ordre pour correction (motif obligatoire, prestataire informé). */
export async function returnOrderForCorrection(actor: Actor, missionPublicId: string, reason: string) {
  if (!actor.permissions.has('mission.send_order')) {
    throw AppError.forbidden('Seul le responsable des opérations peut retourner un ordre');
  }
  const note = reason?.trim();
  if (!note || note.length < 5) {
    throw AppError.validation('Le motif du retour est obligatoire (5 caractères minimum)');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (!order) throw AppError.notFound('Aucun ordre de mission pour cette mission');
  await execute(
    null,
    `UPDATE mission_orders
     SET returned_for_correction_at = NOW(), correction_reason = ?,
         ops_verified_at = NULL, ops_signer_name = NULL, ops_signed_at = NULL,
         finance_submitted_at = NULL, finance_validated_at = NULL,
         finance_decision = NULL, finance_reason = NULL, finance_validator_name = NULL,
         finance_signature_image = NULL, finance_signed_at = NULL
     WHERE id = ?`,
    [note.slice(0, 500), order.id],
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.order_returned',
    entityType: 'mission',
    entityId: missionPublicId,
    reason: note,
  });
  if (mission.provider_user_id) {
    await notify({
      userId: mission.provider_user_id,
      event: 'mission.order_returned',
      title: 'Ordre de mission retourné pour correction',
      body: `L’ordre de mission ${missionPublicId} doit être corrigé : ${note}`,
      link: '/espace-prestataire/missions',
      senderLabel: 'Responsable des opérations',
    });
  }
  const updated = await readLatestOrder(mission.id);
  return toCamel(updated ?? order);
}

/** Validation (ou rejet motivé) du responsable financier. */
export async function validateOrderFinance(
  actor: Actor,
  missionPublicId: string,
  decision: 'approve' | 'reject',
  reason?: string,
  signatureName?: string,
  signatureImage?: string,
) {
  const canValidate = actor.permissions.has('payment.validate') && actor.permissions.has('mission.view_all');
  if (!canValidate) {
    throw AppError.forbidden('Seul le responsable financier peut valider financièrement un ordre');
  }
  const mission = await getMission(missionPublicId);
  const order = await readLatestOrder(mission.id);
  if (!order) throw AppError.notFound('Aucun ordre de mission pour cette mission');
  if (!order.ops_signed_at || !order.finance_submitted_at) {
    throw AppError.badRequest('L’ordre n’a pas encore été transmis au responsable financier');
  }
  const note = reason?.trim() ?? '';
  if (decision === 'reject' && note.length < 5) {
    throw AppError.validation('Un motif de rejet de 5 caractères minimum est obligatoire');
  }
  // Signature AUTHENTIQUE : le responsable financier saisit son prénom et son nom.
  // Aucune signature n'est préremplie ni attribuée automatiquement à son compte.
  const signer = signatureName?.trim() ?? '';
  if (decision === 'approve' && signer.length < 3) {
    throw AppError.validation('La signature nominative du responsable financier est obligatoire avant validation');
  }
  const signatureTrace = signatureImage ? cleanSignatureImage(signatureImage) : null;
  await execute(
    null,
    `UPDATE mission_orders
     SET finance_decision = ?, finance_reason = ?, finance_validated_at = NOW(),
         finance_validator_name = ?, finance_signature_image = COALESCE(?, finance_signature_image),
         finance_signed_at = IF(? IS NULL, finance_signed_at, NOW())
     WHERE id = ?`,
    [
      decision === 'approve' ? 'approved' : 'rejected',
      note ? note.slice(0, 500) : null,
      signer ? signer.slice(0, 160) : null,
      signatureTrace,
      signer || null,
      order.id,
    ],
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: decision === 'approve' ? 'mission.order_finance_approved' : 'mission.order_finance_rejected',
    entityType: 'mission',
    entityId: missionPublicId,
    reason: note || undefined,
    context: signer ? { signer } : undefined,
  });
  await notifyRoles(['ops_manager'], {
    event: 'mission.order_finance_decided',
    title: decision === 'approve' ? 'Ordre de mission validé financièrement' : 'Ordre de mission rejeté par le financier',
    body:
      decision === 'approve'
        ? `L’ordre de mission ${missionPublicId} est validé financièrement.`
        : `L’ordre de mission ${missionPublicId} a été rejeté : ${note}`,
    link: '/espace-operations/ordres',
    senderLabel: 'Responsable financier',
  });
  if (decision === 'approve') {
    // Transmission automatique de l'ordre complet au client après validation financière.
    const clientUser = await queryOne<{ account_type: string }>('SELECT account_type FROM users WHERE id = ?', [mission.client_user_id]);
    const clientBase = clientUser?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';
    await notify({
      userId: mission.client_user_id,
      event: 'mission.order_finance_approved.client',
      title: 'Ordre de mission validé',
      body: `L’ordre de mission ${missionPublicId} est validé financièrement. Consultez le document et choisissez votre mode de paiement.`,
      channel: 'in_app',
      link: `${clientBase}/missions/${missionPublicId}`,
      senderLabel: 'ALL BUSINESS — Finance',
    }).catch(() => undefined);
  }
  if (decision === 'approve' && mission.provider_user_id) {
    await notify({
      userId: mission.provider_user_id,
      event: 'mission.order_finance_approved',
      title: 'Conditions financières validées',
      body: `L’ordre de mission ${missionPublicId} est validé financièrement : vous pouvez démarrer votre mission.`,
      channel: 'in_app',
      link: '/missions/' + missionPublicId,
      senderLabel: 'Responsable financier',
    });
  }
  const updated = await readLatestOrder(mission.id);
  return toCamel(updated ?? order);
}

/**
 * RÈGLE R2 (§8.5) — acompte requis avant démarrage.
 * Vérifie la couverture par des paiements CONFIRMÉS (un échec ne compte pas).
 */
export async function isDepositCovered(mission: MissionRow): Promise<boolean> {
  if (mission.deposit_amount <= 0) return true;
  const row = await queryOne<{ total: number }>(
    `SELECT COALESCE(SUM(p.amount), 0) AS total
     FROM payments p
     JOIN payment_schedules s ON s.id = p.schedule_id
     WHERE p.mission_id = ? AND p.status = 'confirmed' AND s.kind = 'deposit'`,
    [mission.id],
  );
  return Number(row?.total ?? 0) >= mission.deposit_amount;
}

/**
 * Démarrage (§8.6) : bloqué tant que l'acompte n'est pas confirmé —
 * contrôlé ici, quel que soit le canal d'appel (§3.4).
 */
export async function startMission(actor: Actor, missionPublicId: string, note?: string) {
  const mission = await getMission(missionPublicId);
  assertProvider(mission, actor);

  // R2 (§8.5) : le contrôle de l'acompte s'applique aussi depuis "deposit_pending".
  if (!['accepted', 'deposit_pending'].includes(mission.status)) {
    throw AppError.invalidTransition(
      `Démarrage impossible depuis le statut "${mission.status}"`,
      { status: mission.status },
    );
  }

  const covered = await isDepositCovered(mission);
  if (!covered) {
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'mission.start_denied',
      result: 'denied',
      reason: 'Acompte non confirmé (règle R2)',
      entityType: 'mission',
      entityId: missionPublicId,
    });
    throw AppError.forbidden(
      `Démarrage bloqué : acompte de ${mission.deposit_amount} FCFA non confirmé`,
      { depositRequired: mission.deposit_amount, rule: 'R2' },
    );
  }

  // La validation financière complète est requise avant tout démarrage (circuit de signature).
  const order = await readLatestOrder(mission.id);
  if (!order || order.finance_decision !== 'approved') {
    throw AppError.forbidden(
      'Démarrage bloqué : la validation financière de l’ordre de mission est requise.',
      { rule: 'finance_validation' },
    );
  }

  await withTransaction(async (conn) => {
    await transition(conn, mission, 'in_progress', actor.id, {
      extraSql: 'started_at = NOW()',
    });
    await conn.query(
      `INSERT INTO mission_evidences (mission_id, kind, note, created_by) VALUES (?, 'start_note', ?, ?)`,
      [mission.id, note ?? 'Démarrage de la prestation signalé', actor.id],
    );
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.started',
    entityType: 'mission',
    entityId: missionPublicId,
  });
  return { publicId: missionPublicId, status: 'in_progress' };
}

/** Ajout de preuves d'exécution (§8.6) : éléments et dates conservés. */
export async function addEvidence(
  actor: Actor,
  missionPublicId: string,
  input: { kind: 'progress' | 'issue' | 'end_proof'; note?: string; storedFileId?: string },
) {
  const mission = await getMission(missionPublicId);
  assertMissionAccess(mission, actor);

  const isProvider = mission.provider_user_id === actor.id;
  if (!isProvider && !actor.permissions.has('mission.hold')) {
    throw AppError.forbidden('Preuves réservées au prestataire');
  }
  if (!['in_progress', 'evidence_submitted', 'on_hold'].includes(mission.status)) {
    throw AppError.invalidTransition(`Preuves impossibles depuis le statut "${mission.status}"`);
  }

  // La pièce jointe est désignée par son identifiant public : on résout l'identifiant
  // interne et on vérifie que le fichier appartient bien au prestataire.
  let storedFileId: number | null = null;
  if (input.storedFileId) {
    const file = await queryOne<{ id: number }>(
      'SELECT id FROM stored_files WHERE public_id = ? AND owner_user_id = ? LIMIT 1',
      [input.storedFileId, actor.id],
    );
    if (!file) throw AppError.notFound('Justificatif introuvable');
    storedFileId = file.id;
  }

  await execute(
    null,
    `INSERT INTO mission_evidences (mission_id, kind, note, stored_file_id, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [
      mission.id,
      input.kind,
      input.note?.slice(0, 2000) ?? null,
      storedFileId,
      actor.id,
    ],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.evidence_added',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { kind: input.kind },
  });
  return { missionId: missionPublicId, evidenceAdded: true };
}

/** Fin de prestation (§8.6) : lance le délai de confirmation client (§8.7). */
export async function endMission(actor: Actor, missionPublicId: string) {
  const mission = await getMission(missionPublicId);
  assertProvider(mission, actor);
  if (mission.status !== 'in_progress') {
    throw AppError.invalidTransition(`Fin impossible depuis le statut "${mission.status}"`);
  }

  const delayHours = await closureDelayHours();
  const autoCloseAt = new Date(Date.now() + delayHours * 3600 * 1000);

  await withTransaction(async (conn) => {
    await transition(conn, mission, 'evidence_submitted', actor.id, {
      extraSql: 'end_submitted_at = NOW(), auto_close_at = ?',
      extraParams: [autoCloseAt],
    });
    await conn.query(
      `INSERT INTO mission_evidences (mission_id, kind, note, created_by)
       VALUES (?, 'end_proof', 'Fin de prestation signalée', ?)`,
      [mission.id, actor.id],
    );
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.ended',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { autoCloseAt: autoCloseAt.toISOString(), delayHours },
  });
  await notify({
    userId: mission.client_user_id,
    event: 'mission.confirm_request',
    title: 'Confirmez la fin de la prestation',
    body: `Le prestataire a terminé la mission ${missionPublicId}. Confirmez ou signalez un problème (clôture possible après ${delayHours} h).`,
    channel: 'in_app',
  });

  return { publicId: missionPublicId, status: 'evidence_submitted', autoCloseAt };
}

/** Confirmation client (§8.7) ou signalement de problème. */
export async function confirmExecution(actor: Actor, missionPublicId: string, outcome: 'confirmed' | 'issue', note?: string) {
  const mission = await getMission(missionPublicId);
  if (mission.client_user_id !== actor.id) {
    throw AppError.forbidden('Seul le client peut confirmer l exécution');
  }
  if (!['evidence_submitted', 'awaiting_client_confirmation'].includes(mission.status)) {
    throw AppError.invalidTransition(`Confirmation impossible depuis le statut "${mission.status}"`);
  }

  if (outcome === 'issue') {
    if (!note?.trim()) throw AppError.validation('Un motif est obligatoire pour signaler un problème');
    await withTransaction(async (conn) =>
      transition(conn, mission, 'on_hold', actor.id, { reason: note }),
    );
    await execute(null, 'UPDATE missions SET hold_reason = ? WHERE id = ?', [note.slice(0, 500), mission.id]);
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'mission.issue_reported',
      entityType: 'mission',
      entityId: missionPublicId,
      reason: note,
    });
    return { publicId: missionPublicId, status: 'on_hold' };
  }

  await withTransaction(async (conn) => {
    await transition(conn, mission, 'completed', actor.id, {
      extraSql: 'client_confirmed_at = NOW(), completed_at = NOW()',
    });
  });
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.completed',
    entityType: 'mission',
    entityId: missionPublicId,
  });
  await notify({
    userId: mission.provider_user_id!,
    event: 'mission.completed',
    title: 'Prestation confirmée par le client',
    body: `La mission ${missionPublicId} a été confirmée par le client.`,
    channel: 'in_app',
  });
  return { publicId: missionPublicId, status: 'completed' };
}

/**
 * Mise en attente / annulation / clôture (§8.8) : motif obligatoire quand
 * requis, réservé aux rôles autorisés, historique conservé.
 */
export async function changeMissionStatus(
  actor: Actor,
  missionPublicId: string,
  target: 'on_hold' | 'cancelled' | 'closed' | 'in_progress',
  reason?: string,
) {
  const mission = await getMission(missionPublicId);

  const isClient = mission.client_user_id === actor.id;
  const isProvider = mission.provider_user_id === actor.id;
  const fromStatus = mission.status;
  const hasPermission =
    actor.permissions.has('mission.hold') ||
    actor.permissions.has('mission.cancel') ||
    actor.permissions.has('mission.close');

  // Annulation : client propriétaire ou rôle habilité ; sinon permission.
  if (target === 'cancelled' && !hasPermission && !isClient) {
    throw AppError.forbidden('Annulation non autorisée pour ce compte');
  }
  if (target !== 'cancelled' && !hasPermission) {
    throw AppError.forbidden('Transition non autorisée pour ce compte');
  }

  const requiresReason = ['on_hold', 'cancelled'].includes(target);
  if (requiresReason && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour cette action');
  }

  // Clôture automatique possible seulement après le délai (§8.7).
  if (target === 'closed') {
    const autoCloseAllowed =
      mission.auto_close_at !== null && new Date(mission.auto_close_at).getTime() <= Date.now();
    const isCompleted = mission.status === 'completed';
    if (!isCompleted && !autoCloseAllowed) {
      throw AppError.invalidTransition(
        'Clôture impossible : la prestation est confirmée ou le délai de confirmation non écoulé',
        { autoCloseAt: mission.auto_close_at },
      );
    }
  }

  await withTransaction(async (conn) => {
    if (target === 'cancelled') {
      await transition(conn, mission, 'cancelled', actor.id, { reason });
      await conn.query('UPDATE missions SET cancel_reason = ? WHERE id = ?', [reason!.slice(0, 500), mission.id]);
    } else if (target === 'closed') {
      await transition(conn, mission, 'closed', actor.id, { reason, extraSql: 'closed_at = NOW()' });
    } else if (target === 'on_hold') {
      await transition(conn, mission, 'on_hold', actor.id, { reason });
      await conn.query('UPDATE missions SET hold_reason = ? WHERE id = ?', [reason!.slice(0, 500), mission.id]);
    } else {
      await transition(conn, mission, 'in_progress', actor.id, { reason });
      await conn.query('UPDATE missions SET hold_reason = NULL WHERE id = ?', [mission.id]);
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: `mission.${target}`,
    entityType: 'mission',
    entityId: missionPublicId,
    reason: reason ?? null,
    context: { from: fromStatus, to: target },
  });

  return { publicId: missionPublicId, status: target };
}

/**
 * Appelé par le module paiements dans SA transaction lors de la confirmation
 * d'un acompte (§17.6 : un module appelle l'autre service, jamais ses tables).
 */
export async function onDepositConfirmed(conn: PoolConnection, missionId: number): Promise<void> {
  const [rows] = await conn.query(
    `SELECT ${MISSION_SELECT} FROM missions WHERE id = ? FOR UPDATE`,
    [missionId],
  );
  const mission = (rows as MissionRow[])[0];
  if (!mission) return;
  if (mission.status !== 'deposit_pending') return;

  await conn.query(
    `INSERT INTO mission_status_history (mission_id, from_status, to_status, reason, actor_id)
     VALUES (?, 'deposit_pending', 'accepted', 'Acompte confirmé (règle R2)', NULL)`,
    [missionId],
  );
  await conn.query(`UPDATE missions SET status = 'accepted', updated_at = NOW() WHERE id = ?`, [missionId]);
}

/**
 * Suppression d'une ligne d'historique ou de tout l'historique d'une mission.
 * Réservée aux acteurs qui supervisent toutes les missions (administrateur,
 * responsable des opérations) : chaque suppression reste journalisée.
 */
export async function deleteMissionHistory(
  actor: Actor,
  missionPublicId: string,
  historyId?: number,
): Promise<{ deleted: number }> {
  const mission = await getMission(missionPublicId);
  if (!actor.permissions.has('mission.view_all')) {
    throw AppError.forbidden("Suppression d'historique réservée à la supervision des missions");
  }
  const result = historyId
    ? await execute(null, 'DELETE FROM mission_status_history WHERE id = ? AND mission_id = ?', [historyId, mission.id])
    : await execute(null, 'DELETE FROM mission_status_history WHERE mission_id = ?', [mission.id]);
  const deleted = (result as unknown as { affectedRows?: number }).affectedRows ?? 0;
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: historyId ? 'mission.history_line_deleted' : 'mission.history_cleared',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { historyId: historyId ?? null, deleted },
  });
  return { deleted };
}

/** Détail complet : l'opération se comprend depuis son dossier (§3.1). */
export async function getMissionDetail(actor: Actor, missionPublicId: string) {
  const mission = await getMission(missionPublicId);
  assertMissionAccess(mission, actor);

  const detail = await queryOne(
    `SELECT m.public_id, m.title, m.description, m.location, m.start_date, m.end_date,
            m.currency, m.amount, m.deposit_amount, m.commission_rate_bp,
            (m.commission_rate_bp / 100) AS commission_rate_pct, m.status,
            m.hold_reason, m.refuse_reason, m.cancel_reason, m.started_at, m.end_submitted_at,
            m.auto_close_at, m.client_confirmed_at, m.completed_at, m.closed_at, m.created_at,
            r.reference AS request_reference,
            c.public_id AS client_public_id, c.first_name AS client_first_name, c.last_name AS client_last_name,
            c.phone AS client_phone, c.email AS client_email, c.business_name AS client_business_name,
            a.public_id AS agent_public_id, a.first_name AS agent_first_name, a.last_name AS agent_last_name,
            p.public_id AS provider_public_id, p.first_name AS provider_first_name, p.last_name AS provider_last_name
     FROM missions m
     JOIN service_requests r ON r.id = m.request_id
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users a ON a.id = r.assigned_agent_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     WHERE m.public_id = ?`,
    [missionPublicId],
  );

  const [orders, history, evidences, schedules, payments, receipts] = await Promise.all([
    query(
      `SELECT id, version, content, sent_at, created_at,
              agent_signer_name, agent_signed_at, provider_signer_name, provider_signed_at,
              provider_signature_image, ops_signature_image,
              ops_verified_at, ops_signer_name, ops_signed_at,
              returned_for_correction_at, correction_reason,
              finance_submitted_at, finance_validator_name, finance_validated_at,
              finance_decision, finance_reason
       FROM mission_orders WHERE mission_id = ? ORDER BY version`,
      [mission.id],
    ),
    query(
      `SELECT h.id, h.from_status, h.to_status, h.reason, h.created_at, u.public_id AS actor_public_id
       FROM mission_status_history h LEFT JOIN users u ON u.id = h.actor_id
       WHERE h.mission_id = ? ORDER BY h.id`,
      [mission.id],
    ),
    query(
      `SELECT e.kind, e.note, e.created_at, e.stored_file_id,
              f.public_id AS file_public_id, f.original_name, f.mime_type,
              u.public_id AS actor_public_id
       FROM mission_evidences e
       LEFT JOIN users u ON u.id = e.created_by
       LEFT JOIN stored_files f ON f.id = e.stored_file_id
       WHERE e.mission_id = ? ORDER BY e.id`,
      [mission.id],
    ),
    query(
      'SELECT id, label, kind, amount, due_date, amount_paid, status FROM payment_schedules WHERE mission_id = ? ORDER BY id',
      [mission.id],
    ),
    query(
      'SELECT public_id, amount, method, status, external_reference, created_at FROM payments WHERE mission_id = ? ORDER BY id DESC',
      [mission.id],
    ),
    query(
      `SELECT reference, type, status, issued_at FROM receipts WHERE mission_id = ? ORDER BY id DESC`,
      [mission.id],
    ),
  ]);

  const commission = {
    rateBp: mission.commission_rate_bp,
    ratePct: mission.commission_rate_bp / 100,
    estimatedCommission: Math.floor((mission.amount * mission.commission_rate_bp) / 10000),
    estimatedProviderNet: mission.amount - Math.floor((mission.amount * mission.commission_rate_bp) / 10000),
  };

  return toCamel({ ...detail, orders, history, evidences, schedules, payments, receipts, commission });
}

/**
 * Données complètes du PDF d'ordre de mission (scénario 3).
 * L'accès est contrôlé par getMissionDetail (client, prestataire ou permission
 * mission.view_all) : le PDF n'est jamais public.
 */
export async function getMissionOrderDocument(actor: Actor, missionPublicId: string) {
  const detail = (await getMissionDetail(actor, missionPublicId)) as Record<string, any>;
  const contacts = await queryOne<{
    client_phone: string | null;
    client_email: string | null;
    client_business_name: string | null;
    provider_phone: string | null;
    provider_email: string | null;
    provider_business_name: string | null;
  }>(
    `SELECT c.phone AS client_phone, c.email AS client_email, c.business_name AS client_business_name,
            p.phone AS provider_phone, p.email AS provider_email, p.business_name AS provider_business_name
     FROM missions m
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     WHERE m.public_id = ?`,
    [missionPublicId],
  );
  const template = await readActiveTemplate();
  // Numéros officiels MTN Money / Airtel Money et instructions de paiement,
  // gérés par le responsable financier : intégrés au document au moment de sa
  // génération. Le tracé de signature de l'agent provient du workflow du dossier.
  const mtnMoneyNumber = (await getSetting('mtn_money_number')) ?? '';
  const airtelMoneyNumber = (await getSetting('airtel_money_number')) ?? '';
  const paymentInstructions = (await getSetting('payment_instructions')) ?? '';
  const companyLogoPublicId = (await getSetting('company.logo')) ?? '';
  let companyLogoPath: string | null = null;
  if (companyLogoPublicId) {
    const info = await queryOne<{ storage_path: string }>(
      'SELECT storage_path FROM stored_files WHERE public_id = ?',
      [companyLogoPublicId],
    );
    if (info?.storage_path) {
      companyLogoPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.storage_path);
    }
  }
  const agentSignature = await queryOne<{ signature_image: string | null }>(
    `SELECT w.signature_image
     FROM request_workflow_steps w
     JOIN service_requests r ON r.id = w.request_id
     JOIN missions m ON m.request_id = r.id
     WHERE m.public_id = ? AND w.stage = 'agent_review'
       AND w.signature_image IS NOT NULL
     ORDER BY w.id DESC LIMIT 1`,
    [missionPublicId],
  );
  return {
    ...detail,
    ...toCamel(contacts ?? {}),
    mtnMoneyNumber,
    airtelMoneyNumber,
    paymentInstructions,
    agentSignatureImage: agentSignature?.signature_image ?? null,
    companyLogoPath,
    template: template.content,
  };
}

/**
 * Registre des ordres de mission : accessible au client, au prestataire et aux
 * acteurs internes habilités. Les signatures et le PDF sont visibles au même endroit.
 */
export async function listMissionOrders(actor: Actor) {
  const canViewAll = actor.permissions.has('mission.view_all');
  const where = canViewAll ? '' : 'WHERE m.client_user_id = ? OR m.provider_user_id = ?';
  const params = canViewAll ? [] : [actor.id, actor.id];
  const items = await query(
    `SELECT mo.id AS order_id, mo.version, mo.sent_at, mo.agent_signer_name, mo.agent_signed_at,
            mo.provider_signer_name, mo.provider_signed_at, mo.ops_verified_at,
            mo.ops_signer_name, mo.ops_signed_at, mo.returned_for_correction_at,
            mo.correction_reason, mo.finance_submitted_at, mo.finance_validator_name,
            mo.finance_validated_at, mo.finance_decision, mo.finance_reason,
            m.public_id, m.title, m.status, m.amount, m.deposit_amount, m.currency, m.created_at,
            (m.commission_rate_bp / 100) AS commission_rate_pct,
            c.first_name AS client_first_name, c.last_name AS client_last_name,
            p.first_name AS provider_first_name, p.last_name AS provider_last_name
     FROM mission_orders mo
     JOIN missions m ON m.id = mo.mission_id
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     ${where}
     ORDER BY m.id DESC, mo.version DESC`,
    params,
  );
  return toCamel(items);
}

/** Liste des missions selon la propriété (§5.4). */
export async function listMissions(
  actor: Actor,
  filters: { scope?: 'own' | 'all'; status?: MissionStatus; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  const canViewAll = actor.permissions.has('mission.view_all');
  if (!(filters.scope === 'all' && canViewAll)) {
    where.push('(m.client_user_id = ? OR m.provider_user_id = ?)');
    params.push(actor.id, actor.id);
  }
  if (filters.status) {
    where.push('m.status = ?');
    params.push(filters.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM missions m ${whereSql}`,
    params,
  );
  // La liste doit porter l'état de la DERNIÈRE version de l'ordre : les écrans
  // « Validation des ordres » et « Opérations à valider » en dépendent pour
  // classer les missions (prestataire signé, signature finale, finance…).
  const items = await query(
    `SELECT m.public_id, m.title, m.status, m.amount, m.deposit_amount, m.currency,
            m.start_date, m.end_date, m.created_at, (m.commission_rate_bp / 100) AS commission_rate_pct,
            c.first_name AS client_first_name, c.last_name AS client_last_name,
            p.public_id AS provider_public_id,
            p.first_name AS provider_first_name, p.last_name AS provider_last_name,
            mo.version AS order_version,
            mo.sent_at AS order_sent_at,
            mo.agent_signed_at AS order_agent_signed_at,
            mo.provider_signer_name AS order_provider_signer_name,
            mo.provider_signed_at AS order_provider_signed_at,
            mo.ops_verified_at AS order_ops_verified_at,
            mo.ops_signer_name AS order_ops_signer_name,
            mo.ops_signed_at AS order_ops_signed_at,
            mo.finance_submitted_at AS order_finance_submitted_at,
            mo.finance_decision AS order_finance_decision
     FROM missions m
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     LEFT JOIN mission_orders mo ON mo.id = (
       SELECT mo2.id FROM mission_orders mo2
       WHERE mo2.mission_id = m.id
       ORDER BY mo2.version DESC LIMIT 1
     )
     ${whereSql}
     ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  const withOrders = items.map((row) => {
    const {
      order_version,
      order_sent_at,
      order_agent_signed_at,
      order_provider_signer_name,
      order_provider_signed_at,
      order_ops_verified_at,
      order_ops_signer_name,
      order_ops_signed_at,
      order_finance_submitted_at,
      order_finance_decision,
      ...mission
    } = row as Record<string, unknown>;
    return {
      ...mission,
      orders: order_version
        ? [{
            version: order_version,
            status: 'sent',
            sent_at: order_sent_at,
            agent_signed_at: order_agent_signed_at,
            provider_signer_name: order_provider_signer_name,
            provider_signed_at: order_provider_signed_at,
            ops_verified_at: order_ops_verified_at,
            ops_signer_name: order_ops_signer_name,
            ops_signed_at: order_ops_signed_at,
            finance_submitted_at: order_finance_submitted_at,
            finance_decision: order_finance_decision,
          }]
        : [],
    };
  });

  return {
    items: toCamel(withOrders),
    total: Number(totalRow?.n ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}
