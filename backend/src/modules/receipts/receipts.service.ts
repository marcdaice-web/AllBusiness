import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { nextReceiptReferenceIn, type ReceiptCode } from '../../common/utils/reference-generator.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

export interface ReceiptRow {
  id: number;
  reference: string;
  type: ReceiptCode;
  status: string;
  content: string;
  mission_id: number | null;
  payment_id: number | null;
  payout_id: number | null;
  journal_entry_id: number | null;
  issued_at: Date;
  issued_by: string;
  /** Informations jointes (mission, parties, paiement) pour le reçu PDF. */
  mission_public_id?: string | null;
  mission_title?: string | null;
  request_reference?: string | null;
  client_name?: string | null;
  provider_name?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  commission_amount?: number | null;
  provider_net?: number | null;
  cancelled_at: Date | null;
  cancel_reason: string | null;
  replaced_by_receipt_id: number | null;
  /** Modèle de reçu : aperçu non comptable du document réellement émis. */
  is_model?: boolean;
}

/**
 * Émission d'un reçu (§11) — service COMMUN garantissant formats et références.
 * Doit être appelé DANS la transaction de l'événement financier (§3.6, §11.4) :
 * la référence continue est tirée sous verrou au sein de cette transaction.
 */
export async function issueReceipt(
  conn: PoolConnection,
  input: {
    type: ReceiptCode;
    content: Record<string, unknown>;
    missionId?: number | null;
    paymentId?: number | null;
    payoutId?: number | null;
    journalEntryId?: number | null;
    issuedBy?: string;
  },
): Promise<{ id: number; reference: string }> {
  const reference = await nextReceiptReferenceIn(conn, input.type);
  const [res] = await conn.query(
    `INSERT INTO receipts (reference, type, status, content, mission_id, payment_id, payout_id,
                           journal_entry_id, issued_by)
     VALUES (?, ?, 'issued', ?, ?, ?, ?, ?, ?)`,
    [
      reference,
      input.type,
      JSON.stringify(input.content).slice(0, 20000),
      input.missionId ?? null,
      input.paymentId ?? null,
      input.payoutId ?? null,
      input.journalEntryId ?? null,
      input.issuedBy ?? 'system',
    ],
  );
  return { id: (res as { insertId: number }).insertId, reference };
}

/**
 * Annulation TRACÉE d'un reçu (§11.5) : l'enregistrement n'est jamais modifié ;
 * un reçu de remplacement peut être lié à l'original.
 */
export async function cancelReceipt(actor: Actor, reference: string, reason: string, replacementReference?: string) {
  if (!reason?.trim()) throw AppError.validation('Un motif est obligatoire pour annuler un reçu');

  const receipt = await queryOne<ReceiptRow>(
    'SELECT * FROM receipts WHERE reference = ?',
    [reference],
  );
  if (!receipt) throw AppError.notFound('Reçu introuvable');
  if (receipt.status !== 'issued') throw AppError.invalidTransition('Seul un reçu émis peut être annulé');

  let replacementId: number | null = null;
  if (replacementReference) {
    const repl = await queryOne<{ id: number }>('SELECT id FROM receipts WHERE reference = ?', [
      replacementReference,
    ]);
    if (!repl) throw AppError.badRequest('Reçu de remplacement introuvable');
    replacementId = repl.id;
  }

  // Le trigger n'accepte qu'UNE transition : issued → cancelled, avec motif,
  // date et auteur obligatoires, sans autre champ modifié (§11.5, migration 017).
  try {
    await execute(
      null,
      `UPDATE receipts
       SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = ?, cancelled_by = ?
       WHERE id = ? AND status = 'issued'`,
      [reason.slice(0, 500), actor.id, receipt.id],
    );
  } catch {
    throw AppError.conflict('Annulation refusée : le reçu est protégé en écriture seule');
  }

  if (replacementReference) {
    await execute(
      null,
      `INSERT INTO receipt_replacements (original_receipt_id, replacement_receipt_id, reason)
       VALUES (?, ?, ?)`,
      [receipt.id, replacementId, reason.slice(0, 500)],
    );
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'receipt.cancelled',
    entityType: 'receipt',
    entityId: reference,
    reason,
    context: { replacementReference: replacementReference ?? null },
  });

  return { reference, status: 'cancelled', replacementReference: replacementReference ?? null, replacementId };
}

export async function listReceipts(
  actor: Actor,
  filters: { scope?: 'own' | 'all'; type?: string; status?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];

  const canViewAll = actor.permissions.has('receipt.view_all') || actor.permissions.has('audit.view');
  if (!(filters.scope === 'all' && canViewAll)) {
    // Portée : reçus des dossiers dont l'utilisateur est le propriétaire.
    where.push(`(
      (m.client_user_id = ?) OR (m.provider_user_id = ?)
      OR (p.payer_user_id = ?) OR (r.issued_by = ?)
      OR r.payment_id IS NULL AND r.mission_id IS NULL AND r.journal_entry_id IS NULL
    )`);
    params.push(actor.id, actor.id, actor.id, actor.publicId);
  }
  if (filters.type) {
    where.push('r.type = ?');
    params.push(filters.type);
  }
  if (filters.status) {
    // Statuts présentés à l'utilisateur : payé / en attente / échoué.
    const statuses: Record<string, string[]> = {
      paye: ['issued'],
      issued: ['issued'],
      attente: ['pending'],
      echec: ['cancelled', 'replaced', 'failed'],
    };
    const list = statuses[filters.status];
    if (list) {
      where.push(`r.status IN (${list.map(() => '?').join(', ')})`);
      params.push(...list);
    }
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM receipts r
     LEFT JOIN missions m ON m.id = r.mission_id
     LEFT JOIN payments p ON p.id = r.payment_id
     ${whereSql}`,
    params,
  );
  const items = await query(
    `SELECT r.reference, r.type, r.status, r.issued_at AS issuedAt, r.cancel_reason AS cancelReason,
            m.public_id AS missionPublicId, m.title AS missionTitle,
            pay.public_id AS paymentPublicId, pay.amount AS amount, pay.method AS paymentMethod
     FROM receipts r
     LEFT JOIN missions m ON m.id = r.mission_id
     LEFT JOIN payments pay ON pay.id = r.payment_id
     LEFT JOIN payments p ON p.id = r.payment_id
     ${whereSql}
     ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return { items, total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

export async function getReceipt(actor: Actor, reference: string): Promise<ReceiptRow> {
  const receipt = await queryOne<ReceiptRow>('SELECT * FROM receipts WHERE reference = ?', [reference]);
  if (!receipt) throw AppError.notFound('Reçu introuvable');

  // Portée : propriétaire du dossier, émetteur du reçu ou permission élargie.
  const canViewAll = actor.permissions.has('receipt.view_all') || actor.permissions.has('audit.view');
  const isIssuer = receipt.issued_by === actor.publicId;
  if (!canViewAll && !isIssuer) {
    if (receipt.mission_id) {
      const m = await queryOne<{ client_user_id: number; provider_user_id: number | null }>(
        'SELECT client_user_id, provider_user_id FROM missions WHERE id = ?',
        [receipt.mission_id],
      );
      const mine = m && (m.client_user_id === actor.id || m.provider_user_id === actor.id);
      if (!mine) throw AppError.forbidden('Reçu non accessible');
    } else if (receipt.payment_id) {
      const p = await queryOne<{ payer_user_id: number }>(
        'SELECT payer_user_id FROM payments WHERE id = ?',
        [receipt.payment_id],
      );
      if (!p || p.payer_user_id !== actor.id) throw AppError.forbidden('Reçu non accessible');
    } else {
      throw AppError.forbidden('Reçu non accessible');
    }
  }
  // Données jointes utiles au reçu PDF : référence de mission, parties concernées,
  // montant payé et statut du paiement.
  if (receipt.mission_id) {
    const info = await queryOne<{
      mission_public_id: string;
      mission_title: string;
      request_reference: string | null;
      client_name: string | null;
      provider_name: string | null;
      payment_status: string | null;
      payment_amount: number | null;
      commission_rate_bp: number;
      amount: number;
    }>(
      `SELECT m.public_id AS mission_public_id, m.title AS mission_title,
              sr.public_id AS request_reference,
              TRIM(CONCAT_WS(' ', cu.first_name, cu.last_name)) AS client_name,
              TRIM(CONCAT_WS(' ', pu.first_name, pu.last_name)) AS provider_name,
              pay.status AS payment_status, pay.amount AS payment_amount,
              m.commission_rate_bp, m.amount
       FROM missions m
       LEFT JOIN service_requests sr ON sr.id = m.request_id
       LEFT JOIN users cu ON cu.id = m.client_user_id
       LEFT JOIN users pu ON pu.id = m.provider_user_id
       LEFT JOIN payments pay ON pay.id = ?
       WHERE m.id = ?`,
      [receipt.payment_id, receipt.mission_id],
    );
    if (info) {
      receipt.mission_public_id = info.mission_public_id;
      receipt.mission_title = info.mission_title;
      receipt.request_reference = info.request_reference;
      receipt.client_name = info.client_name || null;
      receipt.provider_name = info.provider_name || null;
      receipt.payment_status = info.payment_status;
      receipt.payment_amount = info.payment_amount;
      const rate = Number(info.commission_rate_bp ?? 0) / 100;
      receipt.commission_amount = Math.round((Number(info.amount) * rate) / 100);
      receipt.provider_net = Number(info.amount) - receipt.commission_amount;
    }
  }
  return receipt;
}

/**
 * Vérification PUBLIQUE d'un référence (§20.8) : confirme l'authenticité
 * sans exposer les informations confidentielles de la mission.
 */
export async function verifyReceipt(reference: string): Promise<{
  valid: boolean;
  type?: string;
  status?: string;
  issuedAt?: Date;
}> {
  const receipt = await queryOne<{ type: string; status: string; issued_at: Date }>(
    'SELECT type, status, issued_at FROM receipts WHERE reference = ?',
    [reference],
  );
  if (!receipt) return { valid: false };
  return { valid: true, type: receipt.type, status: receipt.status, issuedAt: receipt.issued_at };
}
