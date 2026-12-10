import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '../../common/errors/app-error.js';
import { verifyPassword } from '../../common/utils/security.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { ensureUnique, nextInternalReference } from '../../common/utils/reference-generator.js';
import { toCamel } from '../../common/utils/normalize.js';
import { assertDateRange, normalizeInputDate } from '../../common/utils/date-validation.js';

export interface Actor {
  id: number;
  publicId: string;
  accountType: string;
  permissions: Set<string>;
}

export interface CreateRequestInput {
  categoryId?: number;
  title: string;
  description: string;
  location: string;
  desiredStartDate?: string | null;
  desiredEndDate?: string | null;
  constraintsText?: string;
  /** Budget indicatif obligatoire du parcours de commande (FCFA entiers). */
  budgetFcfa?: number;
  contactPhone?: string;
}

/** Création d'une demande (§8.1) : référence unique attribuée par le système. */
export async function createRequest(actor: Actor, input: CreateRequestInput) {
  if (actor.accountType === 'provider') {
    throw AppError.forbidden('Un prestataire ne crée pas de demandes');
  }
  if (input.categoryId) {
    const cat = await queryOne<{ id: number; status: string }>(
      'SELECT id, status FROM service_categories WHERE id = ?',
      [input.categoryId],
    );
    if (!cat || cat.status !== 'active') throw AppError.badRequest('Secteur introuvable ou inactif');
  }

  // Nouvelle demande : les dates souhaitées sont futures et la fin suit le début.
  assertDateRange(input.desiredStartDate, input.desiredEndDate, { label: 'demande' });

  const publicId = await ensureUnique('service_requests', 'REQ');
  const reference = await nextInternalReference('REQ');

  const id = await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO service_requests
        (public_id, reference, client_user_id, category_id, title, description, location,
         desired_start_date, desired_end_date, constraints_text, budget_fcfa, contact_phone, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted')`,
      [
        publicId,
        reference,
        actor.id,
        input.categoryId ?? null,
        input.title.slice(0, 160),
        input.description,
        input.location.slice(0, 200),
        input.desiredStartDate ?? null,
        input.desiredEndDate ?? null,
        input.constraintsText ?? null,
        input.budgetFcfa ?? null,
        input.contactPhone ?? null,
      ],
    );
    const requestId = (res as { insertId: number }).insertId;
    await conn.query(
      `INSERT INTO request_status_history (request_id, from_status, to_status, reason, actor_id)
       VALUES (?, NULL, 'submitted', 'Demande créée', ?)`,
      [requestId, actor.id],
    );
    return requestId;
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.created',
    entityType: 'service_request',
    entityId: publicId,
    context: { reference },
  });

  // Notification automatique du circuit : l'agent du centre d'appels traite la
  // demande, le responsable des opérations en est informé dès le dépôt.
  await notifyRoles(['agent_call'], {
    event: 'request.created',
    title: 'Nouvelle demande client',
    body: `${reference} · ${input.title} — ${input.location}. À qualifier par le centre d’appels.`,
    channel: 'in_app',
  }).catch(() => undefined);
  // Consigne métier : le responsable des opérations est informé dès le dépôt,
  // sans attendre la transmission de l'agent. Il supervise ainsi l'avancement
  // réel du dossier et peut intervenir à tout moment.
  await notifyRoles(['ops_manager'], {
    event: 'request.created.ops',
    title: 'Nouvelle demande client à superviser',
    body: `${reference} · ${input.title} — ${input.location}. Déposée par ${actor.publicId}, en attente de qualification par le centre d’appels.`,
    channel: 'in_app',
  }).catch(() => undefined);
  await notify({
    userId: actor.id,
    event: 'request.created.confirmation',
    title: 'Demande enregistrée',
    body: `Votre demande ${reference} a été transmise au centre d’appels ALL BUSINESS.`,
    channel: 'in_app',
  }).catch(() => undefined);

  return { publicId, reference, id, status: 'submitted' };
}

/**
 * Complétion du dossier par l'agent habilité (informations manquantes relevées
 * par l'assistant). Les champs sensibles (client, statut, affectation) ne sont
 * jamais modifiables ici.
 */
export async function updateRequestDetails(
  actor: Actor,
  publicId: string,
  input: {
    title?: string;
    description?: string;
    location?: string;
    budgetFcfa?: number | null;
    contactPhone?: string | null;
    desiredStartDate?: string | null;
    desiredEndDate?: string | null;
    constraintsText?: string | null;
  },
) {
  if (!actor.permissions.has('request.update') && !actor.permissions.has('request.assign')) {
    throw AppError.forbidden('Permission de modification du dossier manquante');
  }
  const request = await queryOne<{
    id: number;
    status: string;
    desired_start_date: string | Date | null;
    desired_end_date: string | Date | null;
  }>(
    'SELECT id, status, desired_start_date, desired_end_date FROM service_requests WHERE public_id = ?',
    [publicId],
  );
  if (!request) throw AppError.notFound('Demande introuvable');
  if (['closed', 'cancelled'].includes(request.status)) {
    throw AppError.invalidTransition('Un dossier clos ou annulé ne peut plus être modifié');
  }

  // Les dates historiques légitimes restent acceptées telles quelles : seules
  // les valeurs réellement modifiées sont soumises aux règles de date future.
  const currentStart = normalizeInputDate(request.desired_start_date);
  const currentEnd = normalizeInputDate(request.desired_end_date);
  const inputStartRaw =
    input.desiredStartDate === undefined
      ? undefined
      : input.desiredStartDate
        ? String(input.desiredStartDate).slice(0, 10)
        : null;
  const inputEndRaw =
    input.desiredEndDate === undefined
      ? undefined
      : input.desiredEndDate
        ? String(input.desiredEndDate).slice(0, 10)
        : null;
  const startChanged = inputStartRaw !== undefined && inputStartRaw !== currentStart;
  const endChanged = inputEndRaw !== undefined && inputEndRaw !== currentEnd;
  if (startChanged || endChanged) {
    assertDateRange(
      input.desiredStartDate === undefined ? currentStart : input.desiredStartDate,
      input.desiredEndDate === undefined ? currentEnd : input.desiredEndDate,
      {
        label: 'demande',
        checkStartFuture: startChanged,
        checkEndFuture: endChanged,
        checkOrder: true,
      },
    );
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (column: string, value: unknown) => {
    if (value === undefined) return;
    sets.push(`${column} = ?`);
    params.push(value);
  };
  add('title', input.title?.trim() || undefined);
  add('description', input.description?.trim() || undefined);
  add('location', input.location?.trim() || undefined);
  add('budget_fcfa', input.budgetFcfa === undefined ? undefined : input.budgetFcfa);
  add('contact_phone', input.contactPhone === undefined ? undefined : input.contactPhone || null);
  add('desired_start_date', input.desiredStartDate === undefined ? undefined : input.desiredStartDate || null);
  add('desired_end_date', input.desiredEndDate === undefined ? undefined : input.desiredEndDate || null);
  add('constraints_text', input.constraintsText === undefined ? undefined : input.constraintsText || null);
  if (sets.length === 0) return { publicId, updated: false };

  await execute(null, `UPDATE service_requests SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ?`, [
    ...params,
    request.id,
  ]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.updated',
    entityType: 'service_request',
    entityId: publicId,
    context: { fields: sets.map((s) => s.split(' ')[0]) },
  });
  return { publicId, updated: true };
}

interface RequestRow {
  id: number;
  public_id: string;
  client_user_id: number;
  assigned_agent_id: number | null;
  status: string;
  title: string;
  reference?: string;
}

export async function getRequest(actor: Actor, publicId: string) {
  const row = await queryOne<RequestRow>(
    `SELECT id, public_id, client_user_id, assigned_agent_id, status, title
     FROM service_requests WHERE public_id = ?`,
    [publicId],
  );
  if (!row) throw AppError.notFound('Demande introuvable');

  // Propriété des données (§5.4-4) : le client ne voit que les SIennes.
  const isOwner = row.client_user_id === actor.id;
  const isAssigned = row.assigned_agent_id === actor.id;
  const canViewAll =
    actor.permissions.has('request.view_all') || actor.permissions.has('mission.view_all');
  if (!isOwner && !isAssigned && !canViewAll) {
    throw AppError.forbidden('Vous ne pouvez consulter que vos propres demandes');
  }

  const full = await queryOne(
    `SELECT r.public_id, r.reference, r.title, r.description, r.location,
            r.desired_start_date, r.desired_end_date, r.constraints_text, r.budget_fcfa, r.contact_phone,
            r.status, r.created_at, r.updated_at,
            c.name AS category_name,
            u.public_id AS client_public_id, u.first_name AS client_first_name, u.last_name AS client_last_name,
            a.public_id AS agent_public_id, a.first_name AS agent_first_name, a.last_name AS agent_last_name
     FROM service_requests r
     LEFT JOIN service_categories c ON c.id = r.category_id
     JOIN users u ON u.id = r.client_user_id
     LEFT JOIN users a ON a.id = r.assigned_agent_id
     WHERE r.public_id = ?`,
    [publicId],
  );

  const missions = await query(
    `SELECT m.public_id, m.status, m.amount, m.deposit_amount, m.commission_rate_bp, m.created_at,
            p.public_id AS provider_public_id,
            COALESCE(NULLIF(p.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), ''), p.public_id) AS provider_name
     FROM missions m LEFT JOIN users p ON p.id = m.provider_user_id
     WHERE m.request_id = ? ORDER BY m.id DESC`,
    [row.id],
  );

  // Pièces jointes et images (Scénario 1) : le fichier privé n'est jamais exposé
  // directement, seul son identifiant public et son nom sont renvoyés.
  const attachments = await query(
    `SELECT f.public_id, f.original_name, f.mime_type, f.size_bytes, ra.created_at
     FROM request_attachments ra JOIN stored_files f ON f.id = ra.file_id
     WHERE ra.request_id = ? ORDER BY ra.id`,
    [row.id],
  );

  const history = await query(
    `SELECT h.id, h.from_status, h.to_status, h.reason, h.created_at, u.public_id AS actor_public_id,
            COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.business_name, u.email) AS actor_name
     FROM request_status_history h LEFT JOIN users u ON u.id = h.actor_id
     WHERE h.request_id = ? ORDER BY h.id`,
    [row.id],
  );

  return toCamel({ ...full, missions, attachments, history });
}

/**
 * Suppression définitive d'un dossier par un agent du centre d'appels.
 * Le mot de passe de l'agent est vérifié côté serveur AVANT toute suppression.
 * Les documents liés sont supprimés (base + stockage), le client est informé
 * qu'il doit déposer une nouvelle demande. Aucun dossier converti en mission
 * n'est supprimé, afin de préserver l'intégrité comptable.
 */
export async function deleteRequest(actor: Actor, requestPublicId: string, password: string) {
  const agent = await queryOne<{ password_hash: string; account_type: string }>(
    'SELECT password_hash, account_type FROM users WHERE id = ?',
    [actor.id],
  );
  if (!agent) throw AppError.notFound('Agent introuvable');
  const ok = await verifyPassword(password, agent.password_hash);
  if (!ok) throw AppError.forbidden('Mot de passe incorrect — suppression refusée');

  const row = await queryOne<{
    id: number; reference: string; title: string; client_user_id: number; status: string;
  }>(
    'SELECT id, reference, title, client_user_id, status FROM service_requests WHERE public_id = ?',
    [requestPublicId],
  );
  if (!row) throw AppError.notFound('Dossier introuvable');

  const mission = await queryOne<{ id: number }>('SELECT id FROM missions WHERE request_id = ? LIMIT 1', [row.id]);
  if (mission) {
    throw AppError.conflict('Ce dossier a déjà donné lieu à une mission : sa suppression est impossible pour préserver les données comptables.');
  }

  // Chemins des pièces jointes, supprimés du stockage privé après la transaction.
  const files = await query<{ storage_path: string }[]>(
    `SELECT f.storage_path FROM request_attachments ra JOIN stored_files f ON f.id = ra.file_id
     WHERE ra.request_id = ?`,
    [row.id],
  );

  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM request_attachments WHERE request_id = ?', [row.id]);
    await conn.query('DELETE FROM request_status_history WHERE request_id = ?', [row.id]);
    await conn.query('DELETE FROM request_workflow_steps WHERE request_id = ?', [row.id]);
    await conn.query('DELETE FROM request_assignments WHERE request_id = ?', [row.id]);
    await conn.query('DELETE FROM service_requests WHERE id = ?', [row.id]);
  });

  for (const file of files) {
    try {
      fs.unlinkSync(path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', file.storage_path));
    } catch {
      /* fichier déjà absent : la suppression en base reste effective */
    }
  }

  await notify({
    userId: row.client_user_id,
    event: 'request.deleted',
    title: 'Votre demande a été supprimée',
    body:
      `Votre demande ${row.reference} « ${row.title} » a été supprimée par le centre d’appels. `
      + 'Vous devez soumettre une nouvelle demande depuis votre espace client.',
    channel: 'in_app',
    link: '/notifications',
    senderLabel: 'Centre d’appels ALL BUSINESS',
  }).catch(() => undefined);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.deleted_by_agent',
    entityType: 'request',
    entityId: requestPublicId,
    reason: `Dossier ${row.reference} supprimé définitivement avec ses documents`,
    context: { reference: row.reference, clientNotification: true },
  });

  return { publicId: requestPublicId, reference: row.reference, deleted: true };
}

/** Suppression d'une ligne d'historique ou de tout l'historique d'une demande. */
export async function deleteRequestHistory(
  actor: Actor,
  requestPublicId: string,
  historyId?: number,
): Promise<{ deleted: number }> {
  if (!actor.permissions.has('request.view_all')) {
    throw AppError.forbidden("Suppression d'historique réservée à la supervision des demandes");
  }
  const request = await queryOne<{ id: number }>(
    'SELECT id FROM service_requests WHERE public_id = ?',
    [requestPublicId],
  );
  if (!request) throw AppError.notFound('Demande introuvable');
  const result = historyId
    ? await execute(null, 'DELETE FROM request_status_history WHERE id = ? AND request_id = ?', [historyId, request.id])
    : await execute(null, 'DELETE FROM request_status_history WHERE request_id = ?', [request.id]);
  const deleted = (result as unknown as { affectedRows?: number }).affectedRows ?? 0;
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: historyId ? 'request.history_line_deleted' : 'request.history_cleared',
    entityType: 'service_request',
    entityId: requestPublicId,
    context: { historyId: historyId ?? null, deleted },
  });
  return { deleted };
}

/** Ajoute une pièce jointe à une demande (accès vérifié par getRequest). */
export async function addRequestAttachment(
  actor: Actor,
  publicId: string,
  filePublicId: string,
): Promise<void> {
  await getRequest(actor, publicId);
  const requestRow = await queryOne<{ id: number }>(
    'SELECT id FROM service_requests WHERE public_id = ?',
    [publicId],
  );
  if (!requestRow) throw AppError.notFound('Demande introuvable');
  const requestId = requestRow.id;
  const file = await queryOne<{ id: number; owner_user_id: number }>(
    'SELECT id, owner_user_id FROM stored_files WHERE public_id = ?',
    [filePublicId],
  );
  if (!file) throw AppError.notFound('Fichier introuvable');
  if (file.owner_user_id !== actor.id) {
    throw AppError.forbidden('Ce fichier appartient à un autre compte');
  }
  await query(
    'INSERT IGNORE INTO request_attachments (request_id, file_id) VALUES (?, ?)',
    [requestId, file.id],
  );
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.attachment_added',
    entityType: 'service_request',
    entityId: publicId,
    context: { file: filePublicId },
  });
}

/** Informations de lecture d'une pièce jointe (droits vérifiés via la demande). */
export async function getRequestAttachment(
  actor: Actor,
  publicId: string,
  filePublicId: string,
): Promise<{ storagePath: string; mimeType: string; originalName: string }> {
  await getRequest(actor, publicId);
  const row = await queryOne<{
    storage_path: string;
    mime_type: string;
    original_name: string;
  }>(
    `SELECT f.storage_path, f.mime_type, f.original_name
     FROM request_attachments ra
     JOIN stored_files f ON f.id = ra.file_id
     JOIN service_requests r ON r.id = ra.request_id
     WHERE r.public_id = ? AND f.public_id = ?`,
    [publicId, filePublicId],
  );
  if (!row) throw AppError.notFound('Pièce jointe introuvable');
  return { storagePath: row.storage_path, mimeType: row.mime_type, originalName: row.original_name };
}

/** Liste selon la propriété : "mes demandes" ou toutes (permission dédiée). */
export async function listRequests(
  actor: Actor,
  filters: { scope?: string; status?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  const canViewAll = actor.permissions.has('request.view_all') || actor.permissions.has('mission.view_all');
  const scope = filters.scope ?? (canViewAll && !actor.permissions.has('request.view_own') ? 'all' : 'own');

  if (scope === 'all' && canViewAll) {
    // tout
  } else {
    where.push('(r.client_user_id = ? OR r.assigned_agent_id = ?)');
    params.push(actor.id, actor.id);
  }
  if (filters.status) {
    where.push('r.status = ?');
    params.push(filters.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM service_requests r ${whereSql}`,
    params,
  );
  const items = await query(      `SELECT r.public_id, r.reference, r.title, r.location, r.status, r.created_at, r.updated_at,
            r.budget_fcfa,
            c.name AS category_name, pc.name AS parent_category_name,
            u.first_name AS client_first_name, u.last_name AS client_last_name,
            u.account_type AS client_account_type,
            a.public_id AS agent_public_id,
            COALESCE(NULLIF(TRIM(CONCAT(COALESCE(a.first_name, ''), ' ', COALESCE(a.last_name, ''))), ''), NULL) AS agent_name,
            (SELECT COALESCE(NULLIF(mp.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', mp.first_name, mp.last_name)), ''), mp.public_id)
             FROM missions m LEFT JOIN users mp ON mp.id = m.provider_user_id
             WHERE m.request_id = r.id ORDER BY m.id DESC LIMIT 1) AS provider_name,
            (SELECT m.amount FROM missions m WHERE m.request_id = r.id ORDER BY m.id DESC LIMIT 1) AS mission_amount,
            (SELECT m.commission_rate_bp FROM missions m WHERE m.request_id = r.id ORDER BY m.id DESC LIMIT 1) AS commission_rate_bp,
            (SELECT COUNT(*) FROM payments p JOIN missions m ON m.id = p.mission_id
             WHERE m.request_id = r.id AND p.status = 'pending') AS pending_payment_count,
            (SELECT COUNT(*) FROM payments p JOIN missions m ON m.id = p.mission_id
             WHERE m.request_id = r.id AND p.status IN ('confirmed','reconciled')) AS confirmed_payment_count,
            (SELECT COUNT(*) FROM payments p JOIN missions m ON m.id = p.mission_id
             WHERE m.request_id = r.id AND p.status IN ('rejected','failed')) AS rejected_payment_count
     FROM service_requests r
     LEFT JOIN service_categories c ON c.id = r.category_id
     LEFT JOIN service_categories pc ON pc.id = c.parent_id
     JOIN users u ON u.id = r.client_user_id
     LEFT JOIN users a ON a.id = r.assigned_agent_id
     ${whereSql}
     ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return {
    items: toCamel(items),
    total: Number(totalRow?.n ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

/**
 * Affectation d'un dossier (§8.2, §4.6) : réservée aux rôles autorisés,
 * l'agent affecté doit disposer du rôle d'accueil.
 */
export async function assignRequest(actor: Actor, publicId: string, agentPublicId: string, note?: string) {
  if (!actor.permissions.has('request.assign')) {
    throw AppError.forbidden('Permission d affectation manquante');
  }
  const request = await queryOne<RequestRow>(
    'SELECT id, public_id, client_user_id, assigned_agent_id, status FROM service_requests WHERE public_id = ?',
    [publicId],
  );
  if (!request) throw AppError.notFound('Demande introuvable');
  if (!['submitted', 'in_review'].includes(request.status)) {
    throw AppError.invalidTransition(`Affectation impossible depuis le statut "${request.status}"`);
  }

  const agent = await queryOne<{ id: number }>(
    `SELECT u.id FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE u.public_id = ? AND r.code IN ('agent_call','supervisor_call','admin')
     LIMIT 1`,
    [agentPublicId],
  );
  if (!agent) throw AppError.badRequest('Cet utilisateur n a pas de rôle de prise en charge');

  await withTransaction(async (conn) => {
    await conn.query(
      'UPDATE service_requests SET assigned_agent_id = ?, status = ?, updated_at = NOW() WHERE id = ?',
      [agent.id, 'assigned', request.id],
    );
    await conn.query(
      'INSERT INTO request_assignments (request_id, agent_id, assigned_by, note) VALUES (?, ?, ?, ?)',
      [request.id, agent.id, actor.id, note ?? null],
    );
    await conn.query(
      `INSERT INTO request_status_history (request_id, from_status, to_status, reason, actor_id)
       VALUES (?, ?, 'assigned', ?, ?)`,
      [request.id, request.status, note ?? null, actor.id],
    );
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.assigned',
    entityType: 'service_request',
    entityId: publicId,
    context: { agent: agentPublicId, note: note ?? null },
  });
  await notify({
    userId: agent.id,
    event: 'request.assigned',
    title: 'Nouvelle demande affectée',
    body: `La demande ${publicId} vous a été affectée.`,
    channel: 'in_app',
  });

  return { publicId, assignedTo: agentPublicId, status: 'assigned' };
}

/** Changement d'état de prise en charge avec transitions contrôlées (§3.5). */
const REQUEST_TRANSITIONS: Record<string, string[]> = {
  submitted: ['in_review', 'assigned', 'cancelled'],
  in_review: ['assigned', 'cancelled'],
  assigned: ['mission_created', 'closed', 'cancelled'],
  mission_created: ['closed'],
  closed: [],
  cancelled: [],
};

export async function changeRequestStatus(actor: Actor, publicId: string, status: string, reason?: string) {
  const allowed = REQUEST_TRANSITIONS[status];
  if (!allowed) throw AppError.badRequest(`Statut cible inconnu: ${status}`);

  const request = await queryOne<RequestRow>(
    `SELECT id, public_id, client_user_id, assigned_agent_id, status
     FROM service_requests WHERE public_id = ?`,
    [publicId],
  );
  if (!request) throw AppError.notFound('Demande introuvable');

  const isClientOwner = request.client_user_id === actor.id;
  const isAssigned = request.assigned_agent_id === actor.id;
  const canManage = actor.permissions.has('request.update') || actor.permissions.has('mission.cancel');

  if (!canManage && !(isClientOwner && status === 'cancelled')) {
    throw AppError.forbidden('Transition non autorisée');
  }
  if (status === 'cancelled' && !canManage && !isClientOwner) {
    throw AppError.forbidden('Annulation non autorisée');
  }
  if (!REQUEST_TRANSITIONS[request.status].includes(status)) {
    throw AppError.invalidTransition(
      `Transition refusée : ${request.status} → ${status}`,
      { from: request.status, to: status, allowed: REQUEST_TRANSITIONS[request.status] },
    );
  }
  if (['cancelled'].includes(status) && !reason?.trim() && !isClientOwner) {
    throw AppError.validation('Un motif est obligatoire pour annuler une demande');
  }

  await withTransaction(async (conn) => {
    await conn.query('UPDATE service_requests SET status = ?, updated_at = NOW() WHERE id = ?', [
      status,
      request.id,
    ]);
    await conn.query(
      `INSERT INTO request_status_history (request_id, from_status, to_status, reason, actor_id)
       VALUES (?, ?, ?, ?, ?)`,
      [request.id, request.status, status, reason ?? null, actor.id],
    );
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'request.status_changed',
    entityType: 'service_request',
    entityId: publicId,
    reason: reason ?? null,
    context: { from: request.status, to: status },
  });

  return { publicId, from: request.status, to: status };
}

/* ------------------------------------------------------------------ *
 * Circuit de validation du dossier : agent → opérations → finance     *
 * Chaque étape est signée (empreinte SHA-256), notifiée et auditée.   *
 * ------------------------------------------------------------------ */

export const WORKFLOW_STAGES = ['agent_review', 'ops_review', 'finance_review'] as const;
export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

const STAGE_LABELS: Record<WorkflowStage, string> = {
  agent_review: 'Agent du centre d’appels',
  ops_review: 'Responsable des opérations',
  finance_review: 'Responsable financier',
};

interface WorkflowRow {
  id: number;
  stage: WorkflowStage;
  action: 'transmit' | 'validate' | 'reject';
  note: string | null;
  signature_hash: string;
  created_at: Date;
  actor_public_id: string;
  actor_name: string | null;
}

async function requestForWorkflow(portfolioId: string): Promise<RequestRow> {
  const row = await queryOne<RequestRow>(
    `SELECT id, public_id, client_user_id, assigned_agent_id, status, title, reference
     FROM service_requests WHERE public_id = ?`,
    [portfolioId],
  );
  if (!row) throw AppError.notFound('Demande introuvable');
  return row;
}

async function workflowRows(requestId: number): Promise<WorkflowRow[]> {
  return query<WorkflowRow[]>(
    `SELECT w.stage, w.action, w.note, w.signature_hash, w.created_at,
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
  for (const stage of WORKFLOW_STAGES) {
    const done = rows.some((r) => r.stage === stage && (r.action === 'transmit' || r.action === 'validate'));
    if (!done) return stage;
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
    steps: rows.map((r) => ({
      stage: r.stage,
      stageLabel: STAGE_LABELS[r.stage],
      action: r.action,
      note: r.note,
      signatureHash: r.signature_hash,
      actorPublicId: r.actor_public_id,
      actorName: r.actor_name,
      createdAt: r.created_at,
    })),
  };
}

export async function submitWorkflowStep(
  actor: Actor,
  publicId: string,
  input: { stage: WorkflowStage; action: 'transmit' | 'validate' | 'reject'; note?: string },
) {
  const request = await requestForWorkflow(publicId);
  const rows = await workflowRows(request.id);
  const next = nextStageOf(rows);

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
  if (input.action === 'reject' && !input.note?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour rejeter le dossier');
  }

  const signature = createHash('sha256')
    .update(`${request.public_id}|${request.id}|${actor.id}|${input.stage}|${input.action}|${Date.now()}`)
    .digest('hex');

  const nextStatus =
    input.action === 'reject'
      ? request.status
      : input.stage === 'agent_review'
        ? 'assigned'
        : input.stage === 'ops_review'
          ? 'mission_created'
          : request.status;

  await withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO request_workflow_steps (request_id, stage, action, actor_id, note, signature_hash)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [request.id, input.stage, input.action, actor.id, input.note ?? null, signature],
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
          `${STAGE_LABELS[input.stage]} — ${input.action === 'reject' ? 'rejet' : 'signature électronique'}`,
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

  const client = await queryOne<{ id: number; account_type: string }>('SELECT id, account_type FROM users WHERE id = ?', [request.client_user_id]);
  const clientBase = client?.account_type === 'client_company' ? '/espace-entreprise' : '/espace-client';
  const common = {
    event: `request.workflow.${input.stage}.${input.action}`,
    title:
      input.action === 'reject'
        ? 'Dossier rejeté'
        : input.action === 'validate'
          ? 'Dossier validé'
          : 'Dossier transmis',
    body:
      input.action === 'reject'
        ? `Le dossier ${request.reference ?? publicId} a été rejeté par ${actor.publicId}. Motif : ${input.note}`
        : `Le dossier ${request.reference ?? publicId} a été ${input.action === 'validate' ? 'validé' : 'transmis'} par ${actor.publicId} (${STAGE_LABELS[input.stage]}).`,
    channel: 'in_app' as const,
  };

  if (input.stage === 'agent_review' && input.action === 'transmit') {
    await notifyRoles(['ops_manager'], common);
  } else if (input.stage === 'ops_review' && input.action === 'validate') {
    await notifyRoles(['finance_validator'], common);
    if (client) await notify({ userId: client.id, ...common }).catch(() => undefined);
  } else if (input.stage === 'finance_review' && input.action === 'validate') {
    if (client) await notify({ userId: client.id, ...common }).catch(() => undefined);
  } else if (input.action === 'reject') {
    await notifyRoles(['agent_call'], common);
    if (client) await notify({ userId: client.id, ...common, link: `${clientBase}/demandes` }).catch(() => undefined);
  }

  return {
    publicId,
    stage: input.stage,
    action: input.action,
    signatureHash: signature,
    status: nextStatus,
    nextStage: input.action === 'reject' ? null : nextStageOf(await workflowRows(request.id)),
  };
}
