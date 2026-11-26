import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { ensureUnique, nextInternalReference } from '../../common/utils/reference-generator.js';
import { toCamel } from '../../common/utils/normalize.js';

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

  return { publicId, reference, id, status: 'submitted' };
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
    `SELECT public_id, status, amount, deposit_amount, created_at
     FROM missions WHERE request_id = ? ORDER BY id DESC`,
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
    `SELECT h.id, h.from_status, h.to_status, h.reason, h.created_at, u.public_id AS actor_public_id
     FROM request_status_history h LEFT JOIN users u ON u.id = h.actor_id
     WHERE h.request_id = ? ORDER BY h.id`,
    [row.id],
  );

  return toCamel({ ...full, missions, attachments, history });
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
  const items = await query(      `SELECT r.public_id, r.reference, r.title, r.location, r.status, r.created_at,
            r.budget_fcfa,
            c.name AS category_name,
            u.first_name AS client_first_name, u.last_name AS client_last_name,
            a.public_id AS agent_public_id,
            COALESCE(NULLIF(TRIM(CONCAT(COALESCE(a.first_name, ''), ' ', COALESCE(a.last_name, ''))), ''), NULL) AS agent_name
     FROM service_requests r
     LEFT JOIN service_categories c ON c.id = r.category_id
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
