import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { closureDelayHours, defaultCommissionBp, getNumber } from '../../common/utils/settings.js';
import { pctToBp } from '../../common/utils/money.js';
import { toCamel } from '../../common/utils/normalize.js';
import { issueReceipt } from '../receipts/receipts.service.js';
import { checkProviderEligibility } from '../providers/providers.service.js';
import { readActiveTemplate } from './mission-template.service.js';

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
export async function respondToOrder(
  actor: Actor,
  missionPublicId: string,
  decision: 'accept' | 'decline',
  reason?: string,
  signatureName?: string,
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

  const next: MissionStatus = mission.deposit_amount > 0 ? 'deposit_pending' : 'accepted';
  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE mission_orders
       SET provider_signer_name = ?, provider_signed_at = COALESCE(provider_signed_at, NOW())
       WHERE mission_id = ? ORDER BY version DESC LIMIT 1`,
      [providerSignature.slice(0, 160), mission.id],
    );
    await transition(conn, mission, next, actor.id);
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.accepted',
    entityType: 'mission',
    entityId: missionPublicId,
    context: { providerSignature },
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
  });

  return { publicId: missionPublicId, status: next };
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

  await execute(
    null,
    `INSERT INTO mission_evidences (mission_id, kind, note, stored_file_id, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [
      mission.id,
      input.kind,
      input.note?.slice(0, 2000) ?? null,
      input.storedFileId ?? null,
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
            p.public_id AS provider_public_id, p.first_name AS provider_first_name, p.last_name AS provider_last_name
     FROM missions m
     JOIN service_requests r ON r.id = m.request_id
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     WHERE m.public_id = ?`,
    [missionPublicId],
  );

  const [orders, history, evidences, schedules, payments, receipts] = await Promise.all([
    query(
      `SELECT id, version, content, sent_at, created_at,
              agent_signer_name, agent_signed_at, provider_signer_name, provider_signed_at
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
      `SELECT e.kind, e.note, e.created_at, u.public_id AS actor_public_id
       FROM mission_evidences e LEFT JOIN users u ON u.id = e.created_by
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
  return { ...detail, ...toCamel(contacts ?? {}) };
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
            mo.provider_signer_name, mo.provider_signed_at,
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
  const items = await query(
    `SELECT m.public_id, m.title, m.status, m.amount, m.deposit_amount, m.currency,
            m.start_date, m.end_date, m.created_at, (m.commission_rate_bp / 100) AS commission_rate_pct,
            c.first_name AS client_first_name, c.last_name AS client_last_name,
            p.first_name AS provider_first_name, p.last_name AS provider_last_name
     FROM missions m
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     ${whereSql}
     ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return {
    items: toCamel(items),
    total: Number(totalRow?.n ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}
