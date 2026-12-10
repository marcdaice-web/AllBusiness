import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { publicId } from '../../common/utils/reference-generator.js';
import { toCamel } from '../../common/utils/normalize.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

const isAgent = (actor: Actor): boolean =>
  actor.permissions.has('ticket.handle') ||
  actor.permissions.has('request.assign') ||
  actor.permissions.has('mission.view_all');

/* ------------------------------- Réclamations (§19.8) ------------------------------- */

export async function createTicket(
  actor: Actor,
  input: {
    subject: string;
    description: string;
    requestPublicId?: string;
    missionPublicId?: string;
    priority?: string;
    /** Identifiant public du justificatif téléversé (stockage privé). */
    attachmentFileId?: string;
  },
) {
  const reference = publicId('TCK');

  let requestId: number | null = null;
  let missionId: number | null = null;
  let attachmentId: number | null = null;

  if (input.attachmentFileId) {
    const file = await queryOne<{ id: number }>(
      'SELECT id FROM stored_files WHERE public_id = ? AND owner_user_id = ? LIMIT 1',
      [input.attachmentFileId, actor.id],
    );
    if (!file) throw AppError.notFound('Justificatif introuvable');
    attachmentId = file.id;
  }

  if (input.requestPublicId) {
    const r = await queryOne<{ id: number; client_user_id: number }>(
      'SELECT id, client_user_id FROM service_requests WHERE public_id = ?',
      [input.requestPublicId],
    );
    if (!r) throw AppError.notFound('Demande introuvable');
    if (r.client_user_id !== actor.id && !isAgent(actor)) {
      throw AppError.forbidden('Vous ne pouvez réclamer que sur vos propres dossiers');
    }
    requestId = r.id;
  }
  if (input.missionPublicId) {
    const m = await queryOne<{ id: number; client_user_id: number; provider_user_id: number | null }>(
      'SELECT id, client_user_id, provider_user_id FROM missions WHERE public_id = ?',
      [input.missionPublicId],
    );
    if (!m) throw AppError.notFound('Mission introuvable');
    const mine = m.client_user_id === actor.id || m.provider_user_id === actor.id;
    if (!mine && !isAgent(actor)) {
      throw AppError.forbidden('Vous ne pouvez réclamer que sur vos propres dossiers');
    }
    missionId = m.id;
  }

  const priority = ['low', 'normal', 'high', 'urgent'].includes(input.priority ?? '')
    ? input.priority
    : 'normal';
  const res = await execute(
    null,
    `INSERT INTO support_tickets (reference, client_user_id, request_id, mission_id, subject, description, attachment_file_id, priority)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [reference, actor.id, requestId, missionId, input.subject.slice(0, 160), input.description, attachmentId, priority],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'ticket.created',
    entityType: 'support_ticket',
    entityId: reference,
    context: { subject: input.subject },
  });

  return { reference, id: res.insertId, status: 'open' };
}

export async function listTickets(actor: Actor, filters: { scope?: 'own' | 'all'; status?: string; page: number; pageSize: number }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!(filters.scope === 'all' && isAgent(actor))) {
    where.push('t.client_user_id = ?');
    params.push(actor.id);
  }
  if (filters.status) {
    where.push('t.status = ?');
    params.push(filters.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM support_tickets t ${whereSql}`, params);
  const items = await query(
    `SELECT t.reference, t.subject, t.description, t.status, t.priority,
            t.created_at, t.updated_at, t.resolution,
            u.public_id AS client_public_id,
            COALESCE(NULLIF(u.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS client_name,
            m.public_id AS mission_public_id, m.title AS mission_title,
            r.public_id AS request_public_id,
            f.public_id AS attachment_file_id, f.original_name AS attachment_name
     FROM support_tickets t
     JOIN users u ON u.id = t.client_user_id
     LEFT JOIN missions m ON m.id = t.mission_id
     LEFT JOIN service_requests r ON r.id = t.request_id
     LEFT JOIN stored_files f ON f.id = t.attachment_file_id
     ${whereSql} ORDER BY
       FIELD(t.priority, 'urgent', 'high', 'normal', 'low'), t.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { items: toCamel(items), total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

/** Prise en charge / résolution (§19.8) : statuts contrôlés, motif obligatoire à la résolution. */
export async function updateTicket(
  actor: Actor,
  reference: string,
  input: { status?: string; resolution?: string; assigneePublicId?: string; priority?: string },
) {
  const ticket = await queryOne<{ id: number; status: string; client_user_id: number }>(
    'SELECT id, status, client_user_id FROM support_tickets WHERE reference = ?',
    [reference],
  );
  if (!ticket) throw AppError.notFound('Réclamation introuvable');

  const allowed = ['open', 'in_progress', 'resolved', 'closed'];
  if (input.status && !allowed.includes(input.status)) {
    throw AppError.validation('Statut de réclamation invalide');
  }
  if (input.priority && !['low', 'normal', 'high', 'urgent'].includes(input.priority)) {
    throw AppError.validation('Priorité de réclamation invalide');
  }
  if ((input.status === 'resolved' || input.status === 'closed') && !input.resolution?.trim()) {
    throw AppError.validation('Une résolution est obligatoire pour clore une réclamation');
  }

  // La prise en charge est réservée aux agents ; le client ne peut rien changer.
  if (!isAgent(actor)) {
    throw AppError.forbidden('Seul un agent de support peut modifier une réclamation');
  }

  let assigneeId: number | null = null;
  if (input.assigneePublicId) {
    const u = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [input.assigneePublicId]);
    if (!u) throw AppError.notFound('Agent introuvable');
    assigneeId = u.id;
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  if (input.status) {
    sets.push('status = ?');
    params.push(input.status);
  }
  if (input.priority) {
    sets.push('priority = ?');
    params.push(input.priority);
  }
  if (input.resolution) {
    sets.push('resolution = ?');
    params.push(input.resolution.slice(0, 1000));
  }
  if (assigneeId) {
    sets.push('assigned_to = ?');
    params.push(assigneeId);
  }
  if (!sets.length) throw AppError.validation('Aucune modification fournie');
  params.push(ticket.id);
  await execute(null, `UPDATE support_tickets SET ${sets.join(', ')} WHERE id = ?`, params);

  if (input.status === 'resolved') {
    await notify({
      userId: ticket.client_user_id,
      event: 'ticket.resolved',
      title: 'Réclamation résolue',
      body: `Votre réclamation ${reference} a été résolue.`,
    });
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'ticket.updated',
    entityType: 'support_ticket',
    entityId: reference,
    context: input as Record<string, unknown>,
  });

  return { reference, status: input.status ?? ticket.status };
}

/* --------------------------- Conversations & messages (§19.8) --------------------------- */

/**
 * Conversation : tout participant ne voit que les conversations auxquelles il
 * appartient. Chaque réponse expose l'interlocuteur réel (nom, photo, coordonnées
 * disponibles) et le compteur de messages non lus calculé sur la lecture réelle.
 */

interface ConversationParticipantRow {
  conversation_id: number;
  user_id: number;
  public_id: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  account_type: string | null;
  avatar_url: string | null;
  is_internal: number;
}

interface ConversationParticipant {
  userId: number;
  publicId: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  accountType: string | null;
  isInternal: boolean;
  avatarUrl: string | null;
}

const participantName = (row: ConversationParticipantRow): string => {
  const person = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim();
  return row.business_name?.trim() || person || row.email || row.public_id;
};

async function getConversation(participantUserId: number, publicIdValue: string) {
  const conv = await queryOne<{ id: number; created_by: number }>(
    'SELECT id, created_by FROM conversations WHERE public_id = ?',
    [publicIdValue],
  );
  if (!conv) throw AppError.notFound('Conversation introuvable');
  const participant = await queryOne<{ user_id: number }>(
    'SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id = ?',
    [conv.id, participantUserId],
  );
  if (!participant) throw AppError.forbidden("Vous ne faites pas partie de cette conversation");
  return conv;
}

/** Participants d'une ou plusieurs conversations, avec leur photo privée protégée. */
async function loadParticipants(conversationIds: number[], conversationPublicIds: Map<number, string>) {
  if (conversationIds.length === 0) return new Map<number, ConversationParticipant[]>();
  const placeholders = conversationIds.map(() => '?').join(', ');
  const rows = await query<ConversationParticipantRow[]>(
    `SELECT cp.conversation_id, u.id AS user_id, u.public_id,
            u.first_name, u.last_name, u.business_name, u.email, u.phone, u.city,
            u.account_type, u.avatar_url,
            EXISTS(
              SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id AND r.is_internal = 1
            ) AS is_internal
     FROM conversation_participants cp
     JOIN users u ON u.id = cp.user_id
     WHERE cp.conversation_id IN (${placeholders})
     ORDER BY cp.conversation_id, is_internal ASC, u.id ASC`,
    conversationIds,
  );

  const grouped = new Map<number, ConversationParticipant[]>();
  for (const row of rows) {
    const convPublicId = conversationPublicIds.get(row.conversation_id);
    const list = grouped.get(row.conversation_id) ?? [];
    list.push({
      userId: row.user_id,
      publicId: row.public_id,
      name: participantName(row),
      firstName: row.first_name,
      lastName: row.last_name,
      businessName: row.business_name,
      email: row.email,
      phone: row.phone,
      city: row.city,
      accountType: row.account_type,
      isInternal: Boolean(row.is_internal),
      avatarUrl:
        row.avatar_url && convPublicId
          ? `/api/v1/support/conversations/${convPublicId}/participants/${row.public_id}/avatar`
          : null,
    });
    grouped.set(row.conversation_id, list);
  }
  return grouped;
}

/** Interlocuteur principal : le client avant l'agent interne, jamais soi-même. */
function peerOf(participants: ConversationParticipant[], actorId: number): ConversationParticipant | null {
  const others = participants
    .filter((person) => person.userId !== actorId)
    .sort((a, b) => Number(a.isInternal) - Number(b.isInternal));
  return others[0] ?? participants[0] ?? null;
}

/** Création d'une conversation rattachée à une demande ou une mission. */
export async function createConversation(
  actor: Actor,
  input: {
    /** Facultatif : un contact direct depuis la messagerie n'exige aucun objet. */
    subject?: string;
    requestPublicId?: string;
    missionPublicId?: string;
    initialMessage?: string;
    participantPublicIds?: string[];
    /** Ajoute les agents du centre d'appels (suivi des dossiers) à la conversation. */
    includeSupportAgent?: boolean;
    /** Notifie chaque participant (hors auteur) via son panneau de notifications. */
    notifyParticipants?: boolean;
  },
) {
  let requestId: number | null = null;
  let missionId: number | null = null;
  if (input.requestPublicId) {
    const r = await queryOne<{ id: number }>('SELECT id FROM service_requests WHERE public_id = ?', [input.requestPublicId]);
    if (!r) throw AppError.notFound('Demande introuvable');
    requestId = r.id;
  }
  if (input.missionPublicId) {
    const m = await queryOne<{ id: number }>('SELECT id FROM missions WHERE public_id = ?', [input.missionPublicId]);
    if (!m) throw AppError.notFound('Mission introuvable');
    missionId = m.id;
  }

  const convPublicId = publicId('CV');
  // Objet facultatif : sans objet saisi, un libellé lisible est construit côté serveur
  // (contact direct d'un acteur interne), jamais un champ vide en base.
  const subject =
    input.subject?.trim().slice(0, 160) || `Message direct — ${requestId || missionId ? 'dossier' : 'équipe'}`;
  const res = await execute(
    null,
    'INSERT INTO conversations (public_id, subject, request_id, mission_id, created_by) VALUES (?, ?, ?, ?, ?)',
    [convPublicId, subject, requestId, missionId, actor.id],
  );
  await execute(null, 'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [res.insertId, actor.id]);

  // Participants automatiques du dossier : l’agent affecté, le client et le
  // prestataire concernés rejoignent la conversation sans avoir à saisir d’ID.
  if (requestId) {
    const people = await query<{ id: number }[]>(
      `SELECT client_user_id AS id FROM service_requests WHERE id = ?
       UNION SELECT assigned_agent_id FROM service_requests WHERE id = ? AND assigned_agent_id IS NOT NULL`,
      [requestId, requestId],
    );
    for (const person of people) {
      await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [
        res.insertId,
        person.id,
      ]);
    }
  }
  if (missionId) {
    const people = await query<{ id: number }[]>(
      `SELECT client_user_id AS id FROM missions WHERE id = ?
       UNION SELECT provider_user_id FROM missions WHERE id = ? AND provider_user_id IS NOT NULL`,
      [missionId, missionId],
    );
    for (const person of people) {
      await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [
        res.insertId,
        person.id,
      ]);
    }
  }

  for (const pid of input.participantPublicIds ?? []) {
    const u = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [pid]);
    if (!u) throw AppError.notFound(`Participant introuvable: ${pid}`);
    await execute(
      null,
      'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
      [res.insertId, u.id],
    );
  }

  // Demande de commande produit : l'agent en charge du dossier (centre d'appels)
  // rejoint la conversation pour que le traitement passe obligatoirement par lui.
  if (input.includeSupportAgent) {
    const agents = await query<{ id: number }[]>(
      `SELECT DISTINCT u.id FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.is_internal = 1 AND r.code IN ('agent_call', 'supervisor_call') AND u.status = 'active'`,
    );
    for (const agent of agents) {
      await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [
        res.insertId,
        agent.id,
      ]);
    }
  }

  if (input.initialMessage?.trim()) {
    await execute(null, 'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', [
      res.insertId,
      actor.id,
      input.initialMessage,
    ]);
  }

  // Notification des destinataires : vendeur concerné et agent du dossier.
  if (input.notifyParticipants) {
    const recipients = await query<{ id: number }[]>(
      'SELECT user_id AS id FROM conversation_participants WHERE conversation_id = ?',
      [res.insertId],
    );
    for (const person of recipients) {
      if (person.id === actor.id) continue;
      await notify({
        userId: person.id,
        event: 'conversation.created',
        title: subject.slice(0, 160),
        body: (input.initialMessage ?? subject).slice(0, 5000),
        conversationId: res.insertId,
        link: '/messages',
        senderLabel: actor.publicId,
      });
    }
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'conversation.created',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { subject, requestPublicId: input.requestPublicId ?? null, missionPublicId: input.missionPublicId ?? null },
  });

  return { publicId: convPublicId, subject };
}

/** Liste des conversations (recherche par nom, contenu, référence de commande). */
export async function listConversations(
  actor: Actor,
  options: { q?: string; filter?: 'all' | 'unread' | 'read' } = {},
) {
  const needle = options.q?.trim() ?? '';
  // 6 marqueurs d'identité : compteur, non lus (expéditeur + masqué), appartenance, lecture, dernier message masqué.
  const params: unknown[] = [actor.id, actor.id, actor.id, actor.id, actor.id, actor.id, actor.id];
  let searchSql = '';
  if (needle) {
    const like = `%${needle}%`;
    searchSql = `
      AND (
        c.subject LIKE ? OR c.public_id LIKE ? OR COALESCE(r.reference, '') LIKE ?
        OR EXISTS (
          SELECT 1 FROM messages sm
          WHERE sm.conversation_id = c.id
            AND sm.is_internal = 0
            AND sm.deleted_at IS NULL
            AND sm.body LIKE ?
        )
        OR EXISTS (
          SELECT 1 FROM conversation_participants cp2 JOIN users su ON su.id = cp2.user_id
          WHERE cp2.conversation_id = c.id
            AND (CONCAT_WS(' ', su.first_name, su.last_name) LIKE ?
              OR su.business_name LIKE ? OR su.email LIKE ?)
        )
      )`;
    params.push(like, like, like, like, like, like, like);
  }
  const filterSql =
    options.filter === 'unread' ? 'HAVING unread_count > 0' : options.filter === 'read' ? 'HAVING unread_count = 0' : '';

  const rows = await query<
    (Record<string, unknown> & {
      id: number;
      public_id: string;
      last_message_id: number | null;
      unread_count: number | string;
    })[]
  >(
    `SELECT c.id, c.public_id, c.subject, c.created_at,
            r.public_id AS request_public_id, r.reference AS request_reference,
            m.public_id AS mission_public_id,
            lm.id AS last_message_id, lm.body AS last_message,
            lm.created_at AS last_message_at, lm.kind AS last_message_kind,
            lm.deleted_at AS last_message_deleted_at,
            (SELECT COUNT(*) FROM messages msg
              WHERE msg.conversation_id = c.id AND msg.is_internal = 0
                AND NOT EXISTS (SELECT 1 FROM message_hides mh WHERE mh.message_id = msg.id AND mh.user_id = ?)
            ) AS message_count,
            (SELECT COUNT(*) FROM messages msg
              WHERE msg.conversation_id = c.id
                AND msg.is_internal = 0
                AND msg.deleted_at IS NULL
                AND msg.sender_id <> ?
                AND msg.id > COALESCE(cr.last_read_message_id, 0)
                AND NOT EXISTS (SELECT 1 FROM message_hides mh WHERE mh.message_id = msg.id AND mh.user_id = ?)
            ) AS unread_count
     FROM conversations c
     JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
     LEFT JOIN conversation_reads cr ON cr.conversation_id = c.id AND cr.user_id = ?
     LEFT JOIN messages lm ON lm.id = (
       SELECT MAX(m2.id) FROM messages m2
       WHERE m2.conversation_id = c.id AND m2.is_internal = 0
         AND NOT EXISTS (SELECT 1 FROM message_hides mh2 WHERE mh2.message_id = m2.id AND mh2.user_id = ?)
     )
     LEFT JOIN service_requests r ON r.id = c.request_id
     LEFT JOIN missions m ON m.id = c.mission_id
     WHERE c.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM conversation_hides ch WHERE ch.conversation_id = c.id AND ch.user_id = ?)
       ${searchSql}
     ${filterSql}
     ORDER BY COALESCE(lm.created_at, c.created_at) DESC, c.id DESC
     LIMIT 100`,
    params,
  );

  const conversationIds = rows.map((row) => Number(row.id));
  const publicIds = new Map(conversationIds.map((id, index) => [id, rows[index].public_id]));
  const participants = await loadParticipants(conversationIds, publicIds);

  // Aperçu de la dernière pièce jointe (image, PDF ou audio).
  const lastMessageIds = rows.map((row) => Number(row.last_message_id)).filter((id) => id > 0);
  const attachmentRows = lastMessageIds.length
    ? await query<{ message_id: number; original_name: string; mime_type: string; kind: string }[]>(
        `SELECT ma.message_id, f.original_name, f.mime_type, ma.kind
         FROM message_attachments ma JOIN stored_files f ON f.id = ma.file_id
         WHERE ma.message_id IN (${lastMessageIds.map(() => '?').join(', ')})`,
        lastMessageIds,
      )
    : [];
  const lastAttachment = new Map<number, { name: string; mimeType: string; kind: string }>();
  for (const attachment of attachmentRows) {
    lastAttachment.set(attachment.message_id, {
      name: attachment.original_name,
      mimeType: attachment.mime_type,
      kind: attachment.kind,
    });
  }

  const items = rows.map((row) => {
    const list = participants.get(Number(row.id)) ?? [];
    const peer = peerOf(list, actor.id);
    const attachment = row.last_message_id ? lastAttachment.get(Number(row.last_message_id)) : undefined;
    return {
      publicId: row.public_id,
      subject: row.subject,
      createdAt: row.created_at,
      requestPublicId: row.request_public_id ?? null,
      requestReference: row.request_reference ?? null,
      missionPublicId: row.mission_public_id ?? null,
      messageCount: Number(row.message_count ?? 0),
      unreadCount: Number(row.unread_count ?? 0),
      lastMessage: row.last_message_deleted_at ? 'Message supprimé.' : row.last_message ?? null,
      lastMessageAt: row.last_message_at ?? null,
      lastMessageKind: row.last_message_kind ?? null,
      lastAttachmentName: attachment?.name ?? null,
      lastAttachmentKind: attachment?.kind ?? null,
      participants: list,
      peer,
      peerName: peer?.name ?? null,
      peerAvatarUrl: peer?.avatarUrl ?? null,
    };
  });

  return items;
}

/** Messages d'une conversation, avec pièces jointes, sondages et accusés réels. */
export async function listMessages(actor: Actor, convPublicId: string) {
  const conv = await getConversation(actor.id, convPublicId);
  const canSeeInternal = isAgent(actor);
  const rows = await query<
    (Record<string, unknown> & { id: number; sender_id: number | null; sender_public_id: string | null })[]
  >(
    `SELECT msg.id, msg.sender_id, msg.body, msg.kind, msg.is_internal, msg.created_at, msg.edited_at, msg.deleted_at,
            (msg.sender_id = ? AND msg.deleted_at IS NULL AND msg.kind <> 'poll'
              AND msg.created_at > NOW() - INTERVAL 15 MINUTE) AS is_editable,
            u.public_id AS sender_public_id, u.first_name AS sender_first_name,
            u.last_name AS sender_last_name, u.business_name AS sender_business_name,
            (SELECT r.label FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = msg.sender_id ORDER BY r.is_internal ASC LIMIT 1) AS sender_role
     FROM messages msg LEFT JOIN users u ON u.id = msg.sender_id
     WHERE msg.conversation_id = ? ${canSeeInternal ? '' : 'AND msg.is_internal = 0'}
       AND NOT EXISTS (SELECT 1 FROM message_hides mh WHERE mh.message_id = msg.id AND mh.user_id = ?)
     ORDER BY msg.id`,
    [actor.id, conv.id, actor.id],
  );

  const messageIds = rows.map((row) => Number(row.id));

  const attachmentRows = messageIds.length
    ? await query<
        {
          message_id: number;
          public_id: string;
          original_name: string;
          mime_type: string;
          size_bytes: number;
          kind: string;
        }[]
      >(
        `SELECT ma.message_id, f.public_id, f.original_name, f.mime_type, f.size_bytes, ma.kind
         FROM message_attachments ma JOIN stored_files f ON f.id = ma.file_id
         WHERE ma.message_id IN (${messageIds.map(() => '?').join(', ')})
         ORDER BY ma.id`,
        messageIds,
      )
    : [];
  const attachmentsByMessage = new Map<
    number,
    { publicId: string; name: string; mimeType: string; sizeBytes: number; kind: string; url: string }[]
  >();
  for (const attachment of attachmentRows) {
    const list = attachmentsByMessage.get(attachment.message_id) ?? [];
    list.push({
      publicId: attachment.public_id,
      name: attachment.original_name,
      mimeType: attachment.mime_type,
      sizeBytes: Number(attachment.size_bytes),
      kind: attachment.kind,
      url: `/api/v1/support/conversations/${convPublicId}/attachments/${attachment.public_id}`,
    });
    attachmentsByMessage.set(attachment.message_id, list);
  }

  // Sondages : propositions, résultats actualisés et réponses nominatives.
  const pollRows = messageIds.length
    ? await query<
        {
          poll_id: number;
          public_id: string;
          message_id: number;
          question: string;
          created_by: number;
          option_id: number;
          label: string;
          position: number;
          votes: number;
        }[]
      >(
        `SELECT p.id AS poll_id, p.public_id, p.message_id, p.question, p.created_by,
                o.id AS option_id, o.label, o.position,
                (SELECT COUNT(*) FROM conversation_poll_votes v WHERE v.option_id = o.id) AS votes
         FROM conversation_polls p JOIN conversation_poll_options o ON o.poll_id = p.id
         WHERE p.message_id IN (${messageIds.map(() => '?').join(', ')})
         ORDER BY p.id, o.position, o.id`,
        messageIds,
      )
    : [];
  const pollIds = Array.from(new Set(pollRows.map((row) => row.poll_id)));
  const voteRows = pollIds.length
    ? await query<{ poll_id: number; option_id: number; public_id: string; name: string | null }[]>(
        `SELECT v.poll_id, v.option_id, u.public_id,
                COALESCE(NULLIF(u.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS name
         FROM conversation_poll_votes v JOIN users u ON u.id = v.user_id
         WHERE v.poll_id IN (${pollIds.map(() => '?').join(', ')})
         ORDER BY v.created_at`,
        pollIds,
      )
    : [];
  const votersByOption = new Map<number, { publicId: string; name: string }[]>();
  const myVoteByPoll = new Map<number, number>();
  for (const vote of voteRows) {
    const list = votersByOption.get(vote.option_id) ?? [];
    list.push({ publicId: vote.public_id, name: vote.name || vote.public_id });
    votersByOption.set(vote.option_id, list);
    if (vote.public_id === actor.publicId) myVoteByPoll.set(vote.poll_id, vote.option_id);
  }
  const pollByMessage = new Map<number, Record<string, unknown>>();
  for (const row of pollRows) {
    let poll = pollByMessage.get(row.message_id);
    if (!poll) {
      poll = {
        publicId: row.public_id,
        question: row.question,
        createdBy: row.created_by,
        mine: row.created_by === actor.id,
        totalVotes: 0,
        myVoteOptionId: myVoteByPoll.get(row.poll_id) ?? null,
        options: [],
      };
      pollByMessage.set(row.message_id, poll);
    }
    const voters = votersByOption.get(row.option_id) ?? [];
    (poll.options as Record<string, unknown>[]).push({
      id: row.option_id,
      label: row.label,
      votes: Number(row.votes ?? 0),
      myVote: myVoteByPoll.get(row.poll_id) === row.option_id,
      voters,
    });
    poll.totalVotes = Number(poll.totalVotes ?? 0) + Number(row.votes ?? 0);
  }

  // Accusé de lecture : uniquement le dernier message réellement lu par
  // l'interlocuteur principal (aucun indicateur simulé).
  const participants = (await loadParticipants([conv.id], new Map([[conv.id, convPublicId]]))).get(conv.id) ?? [];
  const peer = peerOf(participants, actor.id);
  let peerLastRead = 0;
  if (peer && peer.userId !== actor.id) {
    const read = await queryOne<{ last_read_message_id: number }>(
      'SELECT last_read_message_id FROM conversation_reads WHERE conversation_id = ? AND user_id = ?',
      [conv.id, peer.userId],
    );
    peerLastRead = Number(read?.last_read_message_id ?? 0);
  }

  return rows.map((row) => ({
    id: Number(row.id),
    body: row.body,
    kind: row.kind ?? 'text',
    isInternal: Boolean(row.is_internal),
    createdAt: row.created_at,
    editedAt: row.edited_at ?? null,
    deletedAt: row.deleted_at ?? null,
    editable: Boolean(row.is_editable),
    isEditable: Boolean(row.is_editable),
    senderPublicId: row.sender_public_id ?? null,
    senderFirstName: row.sender_first_name ?? null,
    senderLastName: row.sender_last_name ?? null,
    senderBusinessName: row.sender_business_name ?? null,
    senderRole: row.sender_role ?? null,
    attachments: attachmentsByMessage.get(Number(row.id)) ?? [],
    poll: pollByMessage.get(Number(row.id)) ?? null,
    readByPeer: row.sender_id === actor.id && Number(row.id) <= peerLastRead,
    deleted: Boolean(row.deleted_at),
  }));
}

/**
 * Envoi d'un message : texte, pièces jointes (image / PDF / audio) et clé de
 * réessai idempotente. Aucun fichier n'est accepté s'il n'appartient pas à
 * l'expéditeur (contrôle du propriétaire dans stored_files).
 */
export async function postMessage(
  actor: Actor,
  convPublicId: string,
  body: string,
  internal = false,
  options: { attachmentPublicIds?: string[]; clientKey?: string } = {},
) {
  const cleanBody = body?.trim() ?? '';
  const attachmentIds = (options.attachmentPublicIds ?? []).filter(Boolean).slice(0, 5);
  if (!cleanBody && attachmentIds.length === 0) {
    throw AppError.validation('Le message ne peut pas être vide');
  }
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  let conv: { id: number; created_by: number };
  try {
    conv = await getConversation(actor.id, convPublicId);
  } catch (err) {
    // §13 : un agent interne répond à une conversation ouverte par un client —
    // sa première réponse l'inscrit comme participant (traçabilité conservée).
    if (!(err instanceof AppError) || err.status !== 403) throw err;
    const found = await queryOne<{ id: number; created_by: number }>(
      'SELECT id, created_by FROM conversations WHERE public_id = ?',
      [convPublicId],
    );
    if (!found) throw AppError.notFound('Conversation introuvable');
    const staff = await queryOne<{ x: number }>(
      'SELECT 1 AS x FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND r.is_internal = 1 LIMIT 1',
      [actor.id],
    );
    if (!staff) throw err;
    await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [
      found.id,
      actor.id,
    ]);
    conv = found;
  }
  if (internal && !isAgent(actor)) {
    throw AppError.forbidden('Les notes internes sont réservées aux agents');
  }

  const clientKey = options.clientKey?.slice(0, 64) || null;
  if (clientKey) {
    const existing = await queryOne<{ id: number }>(
      'SELECT id FROM messages WHERE conversation_id = ? AND client_key = ?',
      [conv.id, clientKey],
    );
    if (existing) {
      return { conversationPublicId: convPublicId, sent: true, id: Number(existing.id), duplicate: true };
    }
  }

  const files = attachmentIds.length
    ? await query<{ id: number; public_id: string; owner_user_id: number; mime_type: string; original_name: string }[]>(
        `SELECT id, public_id, owner_user_id, mime_type, original_name FROM stored_files
         WHERE public_id IN (${attachmentIds.map(() => '?').join(', ')})`,
        attachmentIds,
      )
    : [];
  if (files.length !== attachmentIds.length) throw AppError.notFound('Pièce jointe introuvable');
  if (files.some((file) => file.owner_user_id !== actor.id)) {
    throw AppError.forbidden('Une pièce jointe appartient à un autre compte');
  }
  const kinds = files.map((file) =>
    file.mime_type.startsWith('image/')
      ? 'image'
      : file.mime_type === 'application/pdf'
        ? 'pdf'
        : file.mime_type.startsWith('audio/')
          ? 'audio'
          : 'document',
  );
  const kind = files.length === 0 ? 'text' : kinds.every((value) => value === 'audio') ? 'voice' : 'file';

  const inserted = await execute(
    null,
    'INSERT INTO messages (conversation_id, sender_id, body, is_internal, kind, client_key) VALUES (?, ?, ?, ?, ?, ?)',
    [conv.id, actor.id, cleanBody, internal ? 1 : 0, kind, clientKey],
  );
  const messageId = Number(inserted.insertId);

  for (const [index, file] of files.entries()) {
    await execute(null, 'INSERT INTO message_attachments (message_id, file_id, kind) VALUES (?, ?, ?)', [
      messageId,
      file.id,
      kinds[index],
    ]);
  }

  // Le curseur de lecture de l'expéditeur avance : ses propres messages ne sont
  // jamais comptés comme non lus pour lui.
  await execute(
    null,
    `INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))`,
    [conv.id, actor.id, messageId],
  );

  // Notification réelle de chaque destinataire (client ↔ vendeur ↔ agent).
  if (!internal) {
    const convInfo = await queryOne<{ subject: string }>('SELECT subject FROM conversations WHERE id = ?', [conv.id]);
    const sender = await queryOne<{ name: string | null }>(
      `SELECT COALESCE(NULLIF(CONCAT_WS(' ', first_name, last_name), ''), business_name, email) AS name
       FROM users WHERE id = ?`,
      [actor.id],
    );
    const recipients = await query<{ id: number }[]>(
      'SELECT user_id AS id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?',
      [conv.id, actor.id],
    );
    const preview = cleanBody || (files.length === 1 ? `Pièce jointe : ${files[0].original_name}` : 'Pièce jointe');
    for (const person of recipients) {
      await notify({
        userId: person.id,
        event: 'message.received',
        title: `Nouveau message — ${convInfo?.subject ?? 'Conversation'}`.slice(0, 160),
        body: preview.slice(0, 5000),
        conversationId: conv.id,
        link: '/messages',
        senderLabel: sender?.name?.trim() || actor.publicId,
      });
    }
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.posted',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId, internal, kind, attachments: files.length },
  });

  return { conversationPublicId: convPublicId, sent: true, id: messageId, kind, duplicate: false };
}

/**
 * Modification d'un message texte pendant les 15 minutes suivant son envoi.
 * Seul l'auteur peut modifier son propre message ; la fenêtre est vérifiée en
 * base pour ne pas dépendre de l'horloge du client.
 */
export async function editMessage(actor: Actor, convPublicId: string, messageId: number, body: string) {
  const clean = body?.trim();
  if (!clean) throw AppError.validation('Le message ne peut pas être vide');
  if (!Number.isInteger(messageId) || messageId <= 0) throw AppError.badRequest('Message invalide');
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  const conv = await getConversation(actor.id, convPublicId);
  const message = await queryOne<{
    id: number;
    sender_id: number | null;
    kind: string;
    created_at: Date;
    deleted_at: Date | null;
  }>(
    'SELECT id, sender_id, kind, created_at, deleted_at FROM messages WHERE id = ? AND conversation_id = ?',
    [messageId, conv.id],
  );
  if (!message) throw AppError.notFound('Message introuvable');
  if (message.deleted_at) throw AppError.invalidTransition('Un message supprimé ne peut pas être modifié');
  if (message.kind === 'poll') throw AppError.invalidTransition('Un sondage ne peut pas être modifié');
  if (message.sender_id !== actor.id) {
    throw AppError.forbidden('Vous ne pouvez modifier que vos propres messages');
  }

  const result = await execute(
    null,
    `UPDATE messages SET body = ?, edited_at = NOW()
     WHERE id = ? AND sender_id = ? AND conversation_id = ? AND deleted_at IS NULL AND kind <> 'poll'
       AND created_at > NOW() - INTERVAL 15 MINUTE`,
    [clean, messageId, actor.id, conv.id],
  );
  if (result.affectedRows === 0) {
    throw AppError.invalidTransition('Le délai de modification de 15 minutes est dépassé');
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.edited',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId },
  });

  return { id: messageId, body: clean, edited: true };
}

/**
 * Suppression d'un message :
 *  - `me`  : masqué pour ce participant uniquement (aucune perte pour les autres) ;
 *  - `all` : auteur (ou modération) — message remplacé par « Message supprimé. »
 *            tout en conservant la trace dans l'audit.
 */
export async function deleteMessage(
  actor: Actor,
  convPublicId: string,
  messageId: number,
  scope: 'me' | 'all' = 'all',
) {
  if (!Number.isInteger(messageId) || messageId <= 0) throw AppError.badRequest('Message invalide');
  if (scope !== 'me' && scope !== 'all') throw AppError.validation('Portée de suppression invalide');
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  const conv = await getConversation(actor.id, convPublicId);
  const message = await queryOne<{ id: number; sender_id: number | null; deleted_at: Date | null }>(
    'SELECT id, sender_id, deleted_at FROM messages WHERE id = ? AND conversation_id = ?',
    [messageId, conv.id],
  );
  if (!message) throw AppError.notFound('Message introuvable');

  if (scope === 'me') {
    await execute(null, 'INSERT IGNORE INTO message_hides (message_id, user_id) VALUES (?, ?)', [
      messageId,
      actor.id,
    ]);
  } else {
    const isAuthor = message.sender_id === actor.id;
    if (!isAuthor && !actor.permissions.has('message.moderate')) {
      throw AppError.forbidden('Vous ne pouvez supprimer pour tous que vos propres messages');
    }
    if (!message.deleted_at) {
      await execute(
        null,
        `UPDATE messages SET body = 'Message supprimé.', deleted_at = NOW(), deleted_by = ?, edited_at = NULL
         WHERE id = ? AND conversation_id = ?`,
        [actor.id, messageId, conv.id],
      );
      // Les pièces jointes ne sont plus proposées ; le fichier reste protégé
      // dans l'espace privé pour la traçabilité de la plateforme.
      await execute(null, 'DELETE FROM message_attachments WHERE message_id = ?', [messageId]);
    }
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: scope === 'me' ? 'message.hidden' : 'message.deleted',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId, scope },
  });

  return { id: messageId, deleted: true, scope };
}

/**
 * Suppression groupée de messages sélectionnés (même portée que la suppression
 * individuelle). Chaque suppression est vérifiée séparément : un message d'un
 * autre auteur n'est retiré que si l'acteur est modérateur.
 */
export async function deleteMessagesBulk(
  actor: Actor,
  convPublicId: string,
  messageIds: number[],
  scope: 'me' | 'all' = 'all',
) {
  const ids = [...new Set((messageIds ?? []).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 200);
  if (ids.length === 0) throw AppError.validation('Aucun message sélectionné');
  const results: { id: number; deleted: boolean; reason?: string }[] = [];
  for (const id of ids) {
    try {
      await deleteMessage(actor, convPublicId, id, scope);
      results.push({ id, deleted: true });
    } catch (err) {
      results.push({ id, deleted: false, reason: err instanceof AppError ? err.message : 'Suppression refusée' });
    }
  }
  return {
    conversationPublicId: convPublicId,
    requested: ids.length,
    deleted: results.filter((r) => r.deleted).length,
    results,
  };
}

/**
 * Suppression d'une conversation depuis sa liste.
 *  - modérateur (administrateur, responsable des opérations) : la conversation
 *    disparaît pour tous ; les messages restent archivés pour l'audit.
 *  - participant simple : elle est masquée pour lui seul, les autres participants
 *    conservent l'historique.
 */
export async function deleteConversation(actor: Actor, convPublicId: string) {
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }
  const conv = await getConversation(actor.id, convPublicId);
  const canModerate = actor.permissions.has('message.moderate');

  if (canModerate) {
    await execute(null, 'UPDATE conversations SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [
      actor.id,
      conv.id,
    ]);
  } else {
    await execute(null, 'INSERT IGNORE INTO conversation_hides (conversation_id, user_id) VALUES (?, ?)', [
      conv.id,
      actor.id,
    ]);
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: canModerate ? 'conversation.deleted' : 'conversation.hidden',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { scope: canModerate ? 'all' : 'me' },
  });

  return { publicId: convPublicId, deleted: true, scope: canModerate ? 'all' : 'me' };
}

/** Accusé de lecture : enregistre le dernier message réellement affiché. */
export async function markConversationRead(actor: Actor, convPublicId: string, lastMessageId: number) {
  const conv = await getConversation(actor.id, convPublicId);
  const maxRow = await queryOne<{ max_id: number | null }>(
    'SELECT MAX(id) AS max_id FROM messages WHERE conversation_id = ? AND is_internal = 0',
    [conv.id],
  );
  const bounded = Math.min(Math.max(0, Number(lastMessageId) || 0), Number(maxRow?.max_id ?? 0));
  await execute(
    null,
    `INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))`,
    [conv.id, actor.id, bounded],
  );
  return { conversationPublicId: convPublicId, lastReadMessageId: bounded };
}

/** Création d'un sondage : message + question + propositions, notifiés aux participants. */
export async function createPoll(
  actor: Actor,
  convPublicId: string,
  input: { question: string; options: string[] },
) {
  const question = input.question?.trim() ?? '';
  const options = (input.options ?? []).map((option) => option.trim()).filter(Boolean);
  if (question.length < 4) throw AppError.validation('La question du sondage est trop courte');
  if (options.length < 2) throw AppError.validation('Ajoutez au moins deux propositions');
  if (options.length > 8) throw AppError.validation('Un sondage est limité à huit propositions');
  if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
    throw AppError.validation('Les propositions doivent être différentes');
  }
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  const conv = await getConversation(actor.id, convPublicId);
  const message = await execute(null, "INSERT INTO messages (conversation_id, sender_id, body, kind) VALUES (?, ?, ?, 'poll')", [
    conv.id,
    actor.id,
    question.slice(0, 300),
  ]);
  const messageId = Number(message.insertId);
  const pollPublicId = publicId('SOND');
  const poll = await execute(
    null,
    'INSERT INTO conversation_polls (public_id, message_id, question, created_by) VALUES (?, ?, ?, ?)',
    [pollPublicId, messageId, question.slice(0, 300), actor.id],
  );
  for (const [index, label] of options.entries()) {
    await execute(null, 'INSERT INTO conversation_poll_options (poll_id, label, position) VALUES (?, ?, ?)', [
      poll.insertId,
      label.slice(0, 160),
      index,
    ]);
  }

  await execute(
    null,
    `INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))`,
    [conv.id, actor.id, messageId],
  );

  const convInfo = await queryOne<{ subject: string }>('SELECT subject FROM conversations WHERE id = ?', [conv.id]);
  const recipients = await query<{ id: number }[]>(
    'SELECT user_id AS id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?',
    [conv.id, actor.id],
  );
  for (const person of recipients) {
    await notify({
      userId: person.id,
      event: 'message.poll',
      title: `Nouveau sondage — ${convInfo?.subject ?? 'Conversation'}`.slice(0, 160),
      body: question.slice(0, 5000),
      conversationId: conv.id,
      link: '/messages',
      senderLabel: actor.publicId,
    });
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.poll_created',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId, poll: pollPublicId, options: options.length },
  });

  return { conversationPublicId: convPublicId, messageId, pollPublicId };
}

/** Vote (ou changement de vote) sur un sondage de la conversation. */
export async function votePoll(actor: Actor, convPublicId: string, pollPublicId: string, optionId: number) {
  const conv = await getConversation(actor.id, convPublicId);
  const poll = await queryOne<{ id: number }>(
    `SELECT p.id FROM conversation_polls p JOIN messages msg ON msg.id = p.message_id
     WHERE p.public_id = ? AND msg.conversation_id = ? AND msg.deleted_at IS NULL`,
    [pollPublicId, conv.id],
  );
  if (!poll) throw AppError.notFound('Sondage introuvable');
  const option = await queryOne<{ id: number }>(
    'SELECT id FROM conversation_poll_options WHERE id = ? AND poll_id = ?',
    [optionId, poll.id],
  );
  if (!option) throw AppError.notFound('Proposition introuvable');

  await execute(null, 'DELETE FROM conversation_poll_votes WHERE poll_id = ? AND user_id = ?', [poll.id, actor.id]);
  await execute(null, 'INSERT INTO conversation_poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [
    poll.id,
    optionId,
    actor.id,
  ]);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.poll_voted',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { poll: pollPublicId, optionId },
  });

  return { pollPublicId, optionId, voted: true };
}

/** Informations de lecture d'une pièce jointe (appartenance à la conversation vérifiée). */
export async function getConversationAttachment(actor: Actor, convPublicId: string, filePublicId: string) {
  const conv = await getConversation(actor.id, convPublicId);
  const row = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    `SELECT f.storage_path, f.mime_type, f.original_name
     FROM message_attachments ma
     JOIN messages msg ON msg.id = ma.message_id
     JOIN stored_files f ON f.id = ma.file_id
     WHERE msg.conversation_id = ? AND f.public_id = ?`,
    [conv.id, filePublicId],
  );
  if (!row) throw AppError.notFound('Pièce jointe introuvable');
  return row;
}

/** Photo d'un participant : accessible uniquement aux membres de la conversation. */
export async function getParticipantAvatar(actor: Actor, convPublicId: string, participantPublicId: string) {
  await getConversation(actor.id, convPublicId);
  const row = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    `SELECT f.storage_path, f.mime_type, f.original_name
     FROM conversation_participants cp
     JOIN users u ON u.id = cp.user_id
     JOIN conversations c ON c.id = cp.conversation_id
     JOIN stored_files f ON f.public_id = u.avatar_url
     WHERE c.public_id = ? AND u.public_id = ?`,
    [convPublicId, participantPublicId],
  );
  if (!row) throw AppError.notFound('Aucune photo de profil');
  return row;
}

/* ------------------------------ Notifications (§14) ------------------------------ */

export async function myNotifications(actor: Actor, page: number, pageSize: number) {
  const totalRow = await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?', [actor.id]);
  const items = await query(
         `SELECT n.id, n.event, n.channel, n.title, n.body, n.status, n.created_at, n.sent_at,
            n.link, n.sender_label, c.public_id AS conversation_public_id
     FROM notifications n
     LEFT JOIN conversations c ON c.id = n.conversation_id
     WHERE n.user_id = ? ORDER BY n.id DESC LIMIT ? OFFSET ?`,
    [actor.id, pageSize, (page - 1) * pageSize],
  );
  return { items: toCamel(items), total: Number(totalRow?.n ?? 0), page, pageSize };
}

/**
 * Réponse envoyée directement depuis le panneau de notifications.
 * Le message rejoint la conversation concernée : il apparaît aussitôt dans la
 * messagerie de l'expéditeur comme dans celle du destinataire.
 */
export async function replyFromNotification(actor: Actor, notificationId: number, body: string) {
  const clean = body?.trim();
  if (!clean) throw AppError.validation('La réponse ne peut pas être vide');
  const row = await queryOne<{ id: number; conversation_id: number | null; title: string; sender_label: string | null }>(
    'SELECT id, conversation_id, title, sender_label FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, actor.id],
  );
  if (!row) throw AppError.notFound('Notification introuvable');

  let convPublicId: string | null = null;
  if (row.conversation_id) {
    const conv = await queryOne<{ public_id: string }>('SELECT public_id FROM conversations WHERE id = ?', [row.conversation_id]);
    convPublicId = conv?.public_id ?? null;
  }

  // Notification hors messagerie (décision, dossier…) : la réponse ouvre une
  // conversation de suivi avec le service concerné au lieu d'échouer.
  if (!convPublicId) {
    convPublicId = publicId('CV');
    const created = await execute(
      null,
      'INSERT INTO conversations (public_id, subject, created_by) VALUES (?, ?, ?)',
      [convPublicId, `Suivi — ${row.title}`.slice(0, 160), actor.id],
    );
    await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [created.insertId, actor.id]);
    const agents = await query<{ id: number }[]>(
      `SELECT DISTINCT u.id FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.code = 'agent_call' AND u.status = 'active'`,
    );
    for (const agent of agents) {
      await execute(null, 'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [created.insertId, agent.id]);
    }
  }

  const sent = await postMessage(actor, convPublicId, clean, false);
  await execute(
    null,
    `UPDATE notifications SET status = 'delivered' WHERE id = ? AND user_id = ? AND status IN ('prepared','sent')`,
    [notificationId, actor.id],
  );
  return { ...sent, conversationPublicId: convPublicId };
}

/**
 * Contacts internes disponibles pour l'administrateur principal : agents du centre
 * d'appel, responsable des opérations, responsable financier (et agents rattachés).
 * Réservé aux comptes habilités à gérer les utilisateurs.
 */
export async function listInternalContacts(actor: Actor) {
  if (!actor.permissions.has('users.manage')) {
    throw AppError.forbidden('Seul l’administrateur principal peut contacter les acteurs internes');
  }
  const labels: Record<string, string> = {
    ops_manager: 'Responsable des opérations',
    finance_validator: 'Responsable financier',
    agent_finance: 'Agent financier',
    agent_call: 'Agent du centre d’appel',
    supervisor_call: 'Superviseur du centre d’appel',
    agent_kyc: 'Agent de vérification KYC',
  };
  const rows = await query<{
    public_id: string; first_name: string | null; last_name: string | null;
    email: string | null; phone: string | null; role_codes: string;
  }[]>(
    `SELECT u.public_id, u.first_name, u.last_name, u.email, u.phone,
            GROUP_CONCAT(DISTINCT r.code ORDER BY r.code) AS role_codes
     FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE u.status = 'active' AND r.is_internal = 1 AND u.id <> ?
       AND r.code IN ('agent_call','supervisor_call','agent_kyc','ops_manager','finance_validator','agent_finance')
     GROUP BY u.id, u.public_id, u.first_name, u.last_name, u.email, u.phone
     ORDER BY role_codes, u.first_name`,
    [actor.id],
  );
  return rows.map((row) => {
    const codes = String(row.role_codes ?? '').split(',');
    const role = codes.find((code) => labels[code]) ?? '';
    return {
      publicId: row.public_id,
      name: `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || row.public_id,
      email: row.email,
      phone: row.phone,
      roleCode: role,
      roleLabel: labels[role] ?? 'Acteur interne',
    };
  });
}

/** Accusé de réception en-app : le statut passe à « delivered » (§14). */
export async function markDelivered(actor: Actor, notificationId: number) {
  const res = await execute(
    null,
    `UPDATE notifications SET status = 'delivered' WHERE id = ? AND user_id = ? AND status IN ('prepared','sent')`,
    [notificationId, actor.id],
  );
  if (res.affectedRows !== 0) return { id: notificationId, status: 'delivered' };
  const existing = await queryOne<{ status: string }>('SELECT status FROM notifications WHERE id = ? AND user_id = ?', [
    notificationId,
    actor.id,
  ]);
  if (!existing) throw AppError.notFound('Notification introuvable');
  return { id: notificationId, status: existing.status };
}

/** Tout marquer comme lu : les notifications non lues passent à « delivered » (interface 01/11). */
export async function markAllDelivered(actor: Actor) {
  const res = await execute(
    null,
    `UPDATE notifications SET status = 'delivered'
     WHERE user_id = ? AND status IN ('prepared','sent')`,
    [actor.id],
  );
  return { marked: res.affectedRows };
}

/** Supprimer UNE de MES notifications (corbeille du panneau de notifications, 01/11). */
export async function deleteNotification(actor: Actor, notificationId: number) {
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, actor.id],
  );
  if (!existing) throw AppError.notFound('Notification introuvable');
  await execute(null, 'DELETE FROM notifications WHERE id = ? AND user_id = ?', [notificationId, actor.id]);
  return { deleted: true, id: notificationId };
}
