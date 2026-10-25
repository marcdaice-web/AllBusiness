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
  cancelled_at: Date | null;
  cancel_reason: string | null;
  replaced_by_receipt_id: number | null;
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
  filters: { scope?: 'own' | 'all'; type?: string; page: number; pageSize: number },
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
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM receipts r
     LEFT JOIN missions m ON m.id = r.mission_id
     LEFT JOIN payments p ON p.id = r.payment_id
     ${whereSql}`,
    params,
  );
  const items = await query(
    `SELECT r.reference, r.type, r.status, r.issued_at, r.cancel_reason,
            m.public_id AS mission_public_id, m.title AS mission_title,
            pay.public_id AS payment_public_id, pay.amount AS payment_amount, pay.method AS payment_method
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

  // Portée : propriétaire du dossier ou permission élargie.
  const canViewAll = actor.permissions.has('receipt.view_all') || actor.permissions.has('audit.view');
  if (!canViewAll) {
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
