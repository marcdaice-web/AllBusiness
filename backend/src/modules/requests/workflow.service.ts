// Circuit de validation du dossier : agent → responsable des opérations → responsable financier.
// Chaque transmission est signée (empreinte SHA-256), notifiée et auditée.
// Aucune décision finale n'est automatique : un utilisateur habilité agit à chaque étape.
import { createHash } from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { publicId } from '../../common/utils/reference-generator.js';
import type { Actor } from './requests.service.js';

export const WORKFLOW_STAGES = ['agent_review', 'ops_review', 'finance_review'] as const;
export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];
export type WorkflowAction = 'transmit' | 'validate' | 'reject' | 'return' | 'examine';

const STAGE_LABELS: Record<WorkflowStage, string> = {
  agent_review: 'Agent du centre d’appels',
  ops_review: 'Responsable des opérations',
  finance_review: 'Responsable financier',
};

interface WorkflowRequest {
  id: number;
  public_id: string;
  client_user_id: number;
  assigned_agent_id: number | null;
  status: string;
  title: string;
  reference: string | null;
}

interface WorkflowRow {
  stage: WorkflowStage;
  action: WorkflowAction;
  note: string | null;
  signature_hash: string;
  signature_name: string | null;
  signature_image: string | null;
  created_at: Date;
  actor_public_id: string;
  actor_name: string | null;
}

async function requestForWorkflow(publicId: string): Promise<WorkflowRequest> {
  const row = await queryOne<WorkflowRequest>(
    `SELECT id, public_id, client_user_id, assigned_agent_id, status, title, reference
     FROM service_requests WHERE public_id = ?`,
    [publicId],
  );
  if (!row) throw AppError.notFound('Demande introuvable');
  return row;
}

async function workflowRows(requestId: number): Promise<WorkflowRow[]> {
  return query<WorkflowRow[]>(
    `SELECT w.stage, w.action, w.note, w.signature_hash, w.signature_name, w.signature_image, w.created_at,
            u.public_id AS actor_public_id,
            COALESCE(NULLIF(u.business_name, ''), NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS actor_name
     FROM request_workflow_steps w
     JOIN users u ON u.id = w.actor_id
     WHERE w.request_id = ?
     ORDER BY w.id ASC`,
    [requestId],
  );
}

function nextStageOf(rows: WorkflowRow[]): WorkflowStage | null {
  if (rows.some((r) => r.action === 'reject')) return null;
  const done = new Set<WorkflowStage>();
  for (const row of rows) {
    // Tout retour (opérations ou finance) renvoie réellement le dossier à
    // l'agent du centre d'appels. Celui-ci corrige puis retransmet au
    // responsable des opérations, qui revérifie avant la finance.
    if (row.action === 'return') {
      done.clear();
      continue;
    }
    if (row.action === 'transmit' || row.action === 'validate') done.add(row.stage);
  }
  for (const stage of WORKFLOW_STAGES) {
    if (!done.has(stage)) return stage;
  }
  return null;
}

export async function getRequestWorkflow(actor: Actor, publicId: string) {
  const request = await requestForWorkflow(publicId);
  const isOwner = request.client_user_id === actor.id;
  const canViewAll = actor.permissions.has('request.view_all') || actor.permissions.has('mission.view_all');
  if (!isOwner && !canViewAll && request.assigned_agent_id !== actor.id) {
    throw AppError.forbidden('Vous ne pouvez consulter que vos propres dossiers');
  }
  const rows = await workflowRows(request.id);
  const next = nextStageOf(rows);
  return {
    publicId,
    status: request.status,
    nextStage: next,
    nextStageLabel: next ? STAGE_LABELS[next] : null,
    rejected: rows.some((r) => r.action === 'reject'),
    examining:
      next === 'finance_review' &&
      rows.length > 0 &&
      rows[rows.length - 1].stage === 'finance_review' &&
      rows[rows.length - 1].action === 'examine',
    steps: rows.map((r) => ({
      stage: r.stage,
      stageLabel: STAGE_LABELS[r.stage],
      action: r.action,
      note: r.note,
      signatureHash: r.signature_hash,
      signatureName: r.signature_name,
      signatureImage: r.signature_image,
      actorPublicId: r.actor_public_id,
      actorName: r.actor_name,
      createdAt: r.created_at,
    })),
  };
}

export async function submitWorkflowStep(
  actor: Actor,
  publicId: string,
  input: {
    stage: WorkflowStage;
    action: WorkflowAction;
    note?: string;
    /** Signature nominative : le nom et le prénom inscrits par le signataire. */
    signatureName?: string;
    /** Signature dessinée (image PNG en data URL), facultative. */
    signatureImage?: string;
    /** Rôles de l'acteur : la transmission au financier est réservée aux opérations. */
    actorRoles?: string[];
  },
) {
  const request = await requestForWorkflow(publicId);
  const rows = await workflowRows(request.id);
  const next = nextStageOf(rows);

  // L'agent du centre d'appels transmet EXCLUSIVEMENT au responsable des opérations.
  // L'étape « ops_review » (validation, retour pour correction ou transmission au
  // financier) est réservée aux rôles opérations : aucun agent ne peut la court-circuiter.
  if (input.stage === 'ops_review') {
    const allowedRoles = ['ops_manager', 'admin'];
    const hasRole = (input.actorRoles ?? []).some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      throw AppError.forbidden(
        'Seul le responsable des opérations peut valider ce dossier et le transmettre au financier',
      );
    }
  }
  // Le retour d'un dossier examiné par le financier est réservé au financier :
  // il renvoie le dossier aux opérations pour régularisation, sans le clore.
  if (input.stage === 'finance_review' && input.action === 'return') {
    const allowedRoles = ['finance_validator', 'agent_finance', 'admin'];
    const hasRole = (input.actorRoles ?? []).some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      throw AppError.forbidden(
        'Seul le responsable financier peut retourner ce dossier à l’agent du centre d’appels',
      );
    }
  }

  const permissionByStage: Record<WorkflowStage, string[]> = {
    agent_review: ['request.update', 'request.assign'],
    ops_review: ['request.assign', 'request.update'],
    finance_review: ['payment.validate', 'payment.view_all'],
  };
  if (!permissionByStage[input.stage].some((p) => actor.permissions.has(p))) {
    throw AppError.forbidden('Vous n’êtes pas habilité à intervenir à cette étape');
  }
  if (rows.some((r) => r.action === 'reject')) {
    throw AppError.conflict('Ce dossier a été rejeté ; aucune nouvelle transmission n’est possible');
  }
  if (!next) throw AppError.conflict('Le circuit de validation est déjà terminé');
  if (input.stage !== next) {
    throw AppError.invalidTransition(
      `L’étape attendue est « ${STAGE_LABELS[next]} » avant toute autre transmission`,
    );
  }
  if (input.action === 'transmit' && input.stage !== 'agent_review') {
    throw AppError.badRequest('Seul l’agent du centre d’appels transmet le dossier à l’étape suivante');
  }
  if (input.action === 'validate' && input.stage === 'agent_review') {
    throw AppError.badRequest('L’agent transmet le dossier, il ne le valide pas lui-même');
  }
  if (input.action === 'return' && input.stage !== 'ops_review' && input.stage !== 'finance_review') {
    throw AppError.badRequest('Un dossier ne peut être retourné qu’à partir des opérations ou du financement');
  }
  if (input.action === 'examine' && input.stage !== 'finance_review') {
    throw AppError.badRequest('Seul le responsable financier peut ouvrir l’examen d’un dossier');
  }
  if ((input.action === 'reject' || input.action === 'return') && !input.note?.trim()) {
    throw AppError.validation(
      input.action === 'return'
        ? 'Un motif est obligatoire pour retourner le dossier à l’agent'
        : 'Un motif est obligatoire pour rejeter le dossier',
    );
  }
  const signatureImage = input.signatureImage?.trim() || null;
  if (signatureImage) {
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signatureImage)) {
      throw AppError.validation('La signature dessinée doit être une image PNG valide');
    }
    if (signatureImage.length > 400_000) {
      throw AppError.validation('Signature trop volumineuse');
    }
  }

  const signature = createHash('sha256')
    .update(
      `${request.public_id}|${request.id}|${actor.id}|${input.stage}|${input.action}|${Date.now()}`,
    )
    .digest('hex');

  const nextStatus =
    input.action === 'reject'
      ? request.status
      : input.action === 'return'
        ? 'in_review'
      : input.action === 'examine'
        ? 'in_review'
        : input.stage === 'agent_review'
          ? 'assigned'
          : input.stage === 'ops_review'
            ? 'mission_created'
            : request.status;

  await withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO request_workflow_steps
         (request_id, stage, action, actor_id, note, signature_name, signature_image, signature_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        request.id,
        input.stage,
        input.action,
        actor.id,
        input.note ?? null,
        input.signatureName?.trim() || null,
        signatureImage,
        signature,
      ],
    );
    if (nextStatus !== request.status) {
      await conn.query('UPDATE service_requests SET status = ?, updated_at = NOW() WHERE id = ?', [
        nextStatus,
        request.id,
      ]);
      await conn.query(
        `INSERT INTO request_status_history (request_id, from_status, to_status, reason, actor_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          request.id,
          request.status,
          nextStatus,
          `${STAGE_LABELS[input.stage]} — ${
            input.action === 'reject'
              ? 'rejet'
              : input.action === 'return'
                ? input.stage === 'finance_review'
                  ? 'retour à l’agent du centre d’appels pour correction'
                  : 'retour à l’agent pour correction'
                : input.action === 'examine'
                  ? 'examen financier ouvert'
                  : 'signature électronique'
          }`,
          actor.id,
        ],
      );
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: `request.workflow.${input.action}`,
    entityType: 'service_request',
    entityId: publicId,
    reason: input.note ?? null,
    context: { stage: input.stage, signature },
  });

     const client = await queryOne<{ id: number; account_type: string }>('SELECT id, account_type FROM users WHERE id = ?', [
     request.client_user_id,
   ]);
   const clientBase = client?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';
  const common = {
    event: `request.workflow.${input.stage}.${input.action}`,
    title:
      input.action === 'reject'
        ? 'Dossier rejeté'
        : input.action === 'return'
          ? 'Dossier retourné pour correction'
          : input.action === 'examine'
            ? 'Dossier en cours d’examen'
            : input.action === 'validate'
              ? 'Dossier validé'
              : 'Dossier transmis',
    body:
      input.action === 'reject'
        ? `Le dossier ${request.reference ?? publicId} a été rejeté par ${actor.publicId}. Motif : ${input.note}`
        : input.action === 'return'
          ? input.stage === 'finance_review'
            ? `Le dossier ${request.reference ?? publicId} est retourné à l’agent du centre d’appels pour correction. Motif : ${input.note}`
            : `Le dossier ${request.reference ?? publicId} est retourné à l’agent pour correction. Motif : ${input.note}`
          : input.action === 'examine'
            ? `Le dossier ${request.reference ?? publicId} est en cours d’examen financier par ${actor.publicId}.`
            : `Le dossier ${request.reference ?? publicId} a été ${input.action === 'validate' ? 'validé' : 'transmis'} par ${actor.publicId} (${STAGE_LABELS[input.stage]}).`,
    channel: 'in_app' as const,
    senderLabel: actor.publicId,
  };

  if (input.stage === 'agent_review' && input.action === 'transmit') {
    // Le dossier accepté par l'agent est transmis aux opérations…
    await notifyRoles(['ops_manager'], common);
    // …et le client est informé de l'acceptation de son dossier.
    if (client) {
      await notify({
        userId: client.id,
        event: 'request.accepted',
        title: 'Dossier accepté',
        body: `Votre dossier ${request.reference ?? publicId} a été accepté par le centre d’appels. Il est transmis au responsable des opérations pour la suite du traitement.`,
        channel: 'in_app',
        link: `${clientBase}/demandes`,
        senderLabel: 'ALL BUSINESS — Centre d’appels',
      }).catch(() => undefined);
    }
  } else if (input.stage === 'ops_review' && input.action === 'validate') {
    await notifyRoles(['finance_validator'], common);
    if (client) await notify({ userId: client.id, ...common }).catch(() => undefined);
  } else if (input.stage === 'finance_review' && input.action === 'validate') {
    if (client) await notify({ userId: client.id, ...common }).catch(() => undefined);
  } else if (input.action === 'return') {
    // Retour financier comme retour des opérations : le dossier revient
    // réellement à l'agent du centre d'appels pour correction et retransmission.
    await notifyRoles(['agent_call'], common);
    // Le client voit le retour et son motif dans l'évolution de son dossier.
    if (client) {
      await notify({
        userId: client.id,
        event: 'request.workflow.returned',
        title:
          input.stage === 'finance_review'
            ? 'Dossier retourné pour correction'
            : 'Dossier retourné pour correction',
        body:
          input.stage === 'finance_review'
            ? `Votre dossier ${request.reference ?? publicId} a été retourné au centre d’appels pour correction. Motif : ${input.note}`
            : `Votre dossier ${request.reference ?? publicId} a été retourné au centre d’appels pour correction. Motif : ${input.note}`,
        channel: 'in_app',
        link: `${clientBase}/demandes`,
        senderLabel: 'ALL BUSINESS — Suivi des dossiers',
      }).catch(() => undefined);
    }
  } else if (input.action === 'reject') {
    await notifyRoles(['agent_call'], common);
    if (client) await notify({ userId: client.id, ...common, link: '/espace-client/demandes' }).catch(() => undefined);
  }

  // Rejet : le client reçoit dans sa messagerie le motif, sans texte inutile.
  if (input.action === 'reject' && client) {
    await sendRejectionMessage({
      requestId: request.id,
      reference: request.reference ?? publicId,
      clientUserId: client.id,
      actorId: actor.id,
      reason: input.note!.trim(),
    }).catch(() => undefined);
  }

  return {
    publicId,
    stage: input.stage,
    action: input.action,
    signatureHash: signature,
    status: nextStatus,
    nextStage: input.action === 'reject' ? null : nextStageOf(await workflowRows(request.id)),
    returned: input.action === 'return',
    examining: input.action === 'examine',
  };
}

/** Message automatique au client lors du rejet d'un dossier (motif uniquement). */
async function sendRejectionMessage(input: {
  requestId: number;
  reference: string;
  clientUserId: number;
  actorId: number;
  reason: string;
}): Promise<void> {
  const clientUser = await queryOne<{ account_type: string }>('SELECT account_type FROM users WHERE id = ?', [input.clientUserId]);
  const clientBase = clientUser?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';
  let conversation = await queryOne<{ id: number }>(
    'SELECT id FROM conversations WHERE request_id = ? ORDER BY id DESC LIMIT 1',
    [input.requestId],
  );
  if (!conversation) {
    const convPublicId = publicId('CV');
    const inserted = await execute(
      null,
      'INSERT INTO conversations (public_id, subject, request_id, created_by) VALUES (?, ?, ?, ?)',
      [convPublicId, `Demande ${input.reference}`, input.requestId, input.actorId],
    );
    conversation = { id: inserted.insertId };
  }
  await execute(
    null,
    'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)',
    [conversation.id, input.clientUserId, conversation.id, input.actorId],
  );
  await execute(
    null,
    'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)',
    [conversation.id, input.actorId, `Votre demande ${input.reference} a été rejetée. Motif : ${input.reason}`],
  );
  await notify({
    userId: input.clientUserId,
    event: 'request.workflow.reject.message',
    title: 'Demande rejetée',
    body: `Votre demande ${input.reference} a été rejetée. Motif : ${input.reason}`,
    channel: 'in_app',
    conversationId: conversation.id,
    link: `${clientBase}/demandes`,
  }).catch(() => undefined);
}
