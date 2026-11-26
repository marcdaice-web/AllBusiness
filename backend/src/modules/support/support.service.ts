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
  input: { subject: string; description: string; requestPublicId?: string; missionPublicId?: string },
) {
  const reference = publicId('TCK');

  let requestId: number | null = null;
  let missionId: number | null = null;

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

  const res = await execute(
    null,
    `INSERT INTO support_tickets (reference, client_user_id, request_id, mission_id, subject, description)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [reference, actor.id, requestId, missionId, input.subject.slice(0, 160), input.description],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'ticket.created',
    entityType: 'support_ticket',
    entityId: reference,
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
    `SELECT t.reference, t.subject, t.status, t.created_at, t.updated_at,
            u.public_id AS client_public_id,
            m.public_id AS mission_public_id, r.public_id AS request_public_id
     FROM support_tickets t
     JOIN users u ON u.id = t.client_user_id
     LEFT JOIN missions m ON m.id = t.mission_id
     LEFT JOIN service_requests r ON r.id = t.request_id
     ${whereSql} ORDER BY t.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { items, total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

/** Prise en charge / résolution (§19.8) : statuts contrôlés, motif obligatoire à la résolution. */
export async function updateTicket(
  actor: Actor,
  reference: string,
  input: { status?: string; resolution?: string; assigneePublicId?: string },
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

export async function createConversation(
  actor: Actor,
  input: {
    subject: string;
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
  const res = await execute(
    null,
    'INSERT INTO conversations (public_id, subject, request_id, mission_id, created_by) VALUES (?, ?, ?, ?, ?)',
    [convPublicId, input.subject.slice(0, 160), requestId, missionId, actor.id],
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
        title: input.subject.slice(0, 160),
        body: (input.initialMessage ?? input.subject).slice(0, 500),
      });
    }
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'conversation.created',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { subject: input.subject, requestPublicId: input.requestPublicId ?? null, missionPublicId: input.missionPublicId ?? null },
  });

  return { publicId: convPublicId, subject: input.subject };
}

export async function listConversations(actor: Actor) {
  const rows = await query(
    `SELECT c.public_id, c.subject, c.created_at,
            m.public_id AS mission_public_id, r.public_id AS request_public_id,
            (SELECT COUNT(*) FROM messages msg WHERE msg.conversation_id = c.id) AS message_count
     FROM conversations c
     JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
     LEFT JOIN missions m ON m.id = c.mission_id
     LEFT JOIN service_requests r ON r.id = c.request_id
     ORDER BY c.id DESC LIMIT 100`,
    [actor.id],
  );
  return toCamel(rows);
}

export async function listMessages(actor: Actor, convPublicId: string) {
  const conv = await getConversation(actor.id, convPublicId);
  const canSeeInternal = isAgent(actor);
  const rows = await query(
    `SELECT msg.id, msg.body, msg.is_internal, msg.created_at, msg.edited_at,
            (msg.sender_id = ? AND msg.created_at > NOW() - INTERVAL 10 MINUTE) AS is_editable,
            u.public_id AS sender_public_id
     FROM messages msg LEFT JOIN users u ON u.id = msg.sender_id
     WHERE msg.conversation_id = ? ${canSeeInternal ? '' : 'AND msg.is_internal = 0'}
     ORDER BY msg.id`,
    [actor.id, conv.id],
  );
  return toCamel(rows);
}

export async function postMessage(actor: Actor, convPublicId: string, body: string, internal = false) {
  if (!body?.trim()) throw AppError.validation('Le message ne peut pas être vide');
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
  const inserted = await execute(null, 'INSERT INTO messages (conversation_id, sender_id, body, is_internal) VALUES (?, ?, ?, ?)', [
    conv.id,
    actor.id,
    body,
    internal ? 1 : 0,
  ]);

  // Notification réelle de chaque destinataire (client ↔ vendeur ↔ agent).
  if (!internal) {
    const convInfo = await queryOne<{ subject: string }>('SELECT subject FROM conversations WHERE id = ?', [conv.id]);
    const recipients = await query<{ id: number }[]>(
      'SELECT user_id AS id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?',
      [conv.id, actor.id],
    );
    for (const person of recipients) {
      await notify({
        userId: person.id,
        event: 'message.received',
        title: `Nouveau message — ${convInfo?.subject ?? 'Conversation'}`.slice(0, 160),
        body: body.trim().slice(0, 500),
      });
    }
  }
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.posted',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId: inserted.insertId, internal },
  });
  return { conversationPublicId: convPublicId, sent: true, id: inserted.insertId };
}

/**
 * Modification d'un message pendant les 10 minutes suivant son envoi.
 * Seul l'auteur peut modifier son propre message ; la fenêtre est vérifiée en
 * base (NOW() - INTERVAL 10 MINUTE) pour ne pas dépendre de l'horloge du client.
 */
export async function editMessage(
  actor: Actor,
  convPublicId: string,
  messageId: number,
  body: string,
) {
  const clean = body?.trim();
  if (!clean) throw AppError.validation('Le message ne peut pas être vide');
  if (!Number.isInteger(messageId) || messageId <= 0) throw AppError.badRequest('Message invalide');
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  const conv = await getConversation(actor.id, convPublicId);
  const message = await queryOne<{ id: number; sender_id: number | null; created_at: Date }>(
    'SELECT id, sender_id, created_at FROM messages WHERE id = ? AND conversation_id = ?',
    [messageId, conv.id],
  );
  if (!message) throw AppError.notFound('Message introuvable');
  if (message.sender_id !== actor.id) {
    throw AppError.forbidden('Vous ne pouvez modifier que vos propres messages');
  }

  const result = await execute(
    null,
    `UPDATE messages SET body = ?, edited_at = NOW()
     WHERE id = ? AND sender_id = ? AND conversation_id = ?
       AND created_at > NOW() - INTERVAL 10 MINUTE`,
    [clean, messageId, actor.id, conv.id],
  );
  if (result.affectedRows === 0) {
    throw AppError.invalidTransition('Le délai de modification de 10 minutes est dépassé');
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
 * Suppression d'un message déjà envoyé par son auteur.
 * La suppression est définitive côté conversation, mais l'opération reste
 * journalisée dans l'audit de la plateforme.
 */
export async function deleteMessage(actor: Actor, convPublicId: string, messageId: number) {
  if (!Number.isInteger(messageId) || messageId <= 0) throw AppError.badRequest('Message invalide');
  if (!actor.permissions.has('message.participate')) {
    throw AppError.forbidden('Permission de messagerie manquante');
  }

  const conv = await getConversation(actor.id, convPublicId);
  const message = await queryOne<{ id: number; sender_id: number | null }>(
    'SELECT id, sender_id FROM messages WHERE id = ? AND conversation_id = ?',
    [messageId, conv.id],
  );
  if (!message) throw AppError.notFound('Message introuvable');
  if (message.sender_id !== actor.id) {
    throw AppError.forbidden('Vous ne pouvez supprimer que vos propres messages');
  }

  await execute(null, 'DELETE FROM messages WHERE id = ? AND conversation_id = ? AND sender_id = ?', [
    messageId,
    conv.id,
    actor.id,
  ]);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'message.deleted',
    entityType: 'conversation',
    entityId: convPublicId,
    context: { messageId },
  });

  return { id: messageId, deleted: true };
}

/* ------------------------------ Notifications (§14) ------------------------------ */

export async function myNotifications(actor: Actor, page: number, pageSize: number) {
  const totalRow = await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?', [actor.id]);
  const items = await query(
    `SELECT id, event, channel, title, body, status, created_at, sent_at
     FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?`,
    [actor.id, pageSize, (page - 1) * pageSize],
  );
  return { items, total: Number(totalRow?.n ?? 0), page, pageSize };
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
