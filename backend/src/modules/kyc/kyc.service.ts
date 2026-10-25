import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { ensureUnique, publicId } from '../../common/utils/reference-generator.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

export type KycStatus = 'pending' | 'in_review' | 'awaiting_documents' | 'approved' | 'rejected';

export interface KycCaseRow {
  id: number;
  public_id: string;
  user_id: number;
  case_type: string;
  status: KycStatus;
  current_version: number;
  assigned_to: number | null;
  decision_reason: string | null;
  decided_at: Date | null;
  decided_by: number | null;
  client_public_id?: string;
}

/** Création ou réouverture d'un dossier — jamais d'écrasement (§6.4). */
export async function submitCase(
  actor: Actor,
  input: { accountType?: 'individual' | 'company' | 'provider'; documents?: { documentType: string }[] },
): Promise<{ caseId: string; version: number }> {
  const accountType = input.accountType ?? (actor.permissions.has('mission.accept') ? 'provider' : 'individual');
  const caseType = accountType === 'provider' ? 'provider' : accountType === 'company' ? 'company' : 'individual';

  const existing = await queryOne<{ id: number; status: KycStatus; current_version: number }>(
    `SELECT id, status, current_version FROM kyc_cases
     WHERE user_id = ? AND case_type = ? ORDER BY id DESC LIMIT 1`,
    [actor.id, caseType],
  );

  let caseId: number;
  let version: number;

  if (existing && (existing.status === 'pending' || existing.status === 'in_review')) {
    throw AppError.conflict('Un dossier est déjà en cours d examen');
  }

  if (existing) {
    // Nouvelle soumission = NOUVELLE VERSION ; l'ancienne est conservée (§6.4).
    version = existing.current_version + 1;
    caseId = existing.id;
    await withTransaction(async (conn) => {
      await conn.query(
        `UPDATE kyc_documents SET status = 'superseded' WHERE kyc_case_id = ? AND version = ? AND status = 'submitted'`,
        [existing.id, existing.current_version],
      );
      await conn.query(
        `UPDATE kyc_cases SET status = 'pending', current_version = ?, decision_reason = NULL,
                              decided_at = NULL, decided_by = NULL, updated_at = NOW()
         WHERE id = ?`,
        [version, existing.id],
      );
      await insertDocuments(conn, existing.id, version, input.documents ?? []);
    });
  } else {
    version = 1;
    const casePublicId = await ensureUnique('kyc_cases', 'KYC');
    caseId = await withTransaction(async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO kyc_cases (public_id, user_id, case_type, status, current_version)
         VALUES (?, ?, ?, 'pending', 1)`,
        [casePublicId, actor.id, caseType],
      );
      const id = (res as { insertId: number }).insertId;
      await insertDocuments(conn, id, 1, input.documents ?? []);
      return id;
    });
  }

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'kyc.submitted',
    entityType: 'kyc_case',
    entityId: String(caseId),
    context: { version, caseType },
  });

  return { caseId: String(caseId), version };
}

async function insertDocuments(
  conn: PoolConnection,
  caseId: number,
  version: number,
  documents: { documentType: string; storedFileId?: number }[],
): Promise<void> {
  for (const doc of documents) {
    await conn.query(
      `INSERT INTO kyc_documents (kyc_case_id, version, document_type, stored_file_id, status)
       VALUES (?, ?, ?, ?, 'submitted')`,
      [caseId, version, doc.documentType.slice(0, 60), doc.storedFileId ?? null],
    );
  }
}

export async function getOwnCase(actor: Actor) {
  const rows = await query<(KycCaseRow & { updated_at: Date })[]>(
    `SELECT id, public_id, user_id, case_type, status, current_version, assigned_to,
            decision_reason, decided_at, decided_by, updated_at
     FROM kyc_cases WHERE user_id = ? ORDER BY id DESC LIMIT 5`,
    [actor.id],
  );
  const withDocs = await Promise.all(
    rows.map(async (c) => ({
      publicId: c.public_id,
      caseType: c.case_type,
      status: c.status,
      version: c.current_version,
      decisionReason: c.decision_reason,
      decidedAt: c.decided_at,
      updatedAt: c.updated_at,
      documents: await query(
        `SELECT d.id, d.document_type, d.status, d.submitted_at, f.original_name, f.mime_type
         FROM kyc_documents d LEFT JOIN stored_files f ON f.id = d.stored_file_id
         WHERE d.kyc_case_id = ? ORDER BY d.id DESC`,
        [c.id],
      ),
    })),
  );
  return withDocs;
}

/** File d'examens pour l'agent KYC (§4.8) : filtres statut et type. */
export async function listQueue(
  filters: { status?: string; caseType?: string; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push('c.status = ?');
    params.push(filters.status);
  }
  if (filters.caseType) {
    where.push('c.case_type = ?');
    params.push(filters.caseType);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM kyc_cases c ${whereSql}`,
    params,
  );
  const items = await query(
    `SELECT c.public_id, c.case_type, c.status, c.current_version, c.decision_reason, c.decided_at,
            c.created_at, c.updated_at,
            u.public_id AS user_public_id, u.first_name, u.last_name, u.business_name, u.email, u.phone
     FROM kyc_cases c JOIN users u ON u.id = c.user_id
     ${whereSql}
     ORDER BY FIELD(c.status, 'pending', 'awaiting_documents', 'in_review'), c.updated_at
     LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { items, total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

export async function getCaseDetail(actor: Actor, casePublicId: string) {
  const c = await queryOne<KycCaseRow>(
    `SELECT id, public_id, user_id, case_type, status, current_version, assigned_to,
            decision_reason, decided_at, decided_by
     FROM kyc_cases WHERE public_id = ?`,
    [casePublicId],
  );
  if (!c) throw AppError.notFound('Dossier KYC introuvable');
  if (c.user_id !== actor.id && !actor.permissions.has('kyc.view_queue')) {
    throw AppError.forbidden('Accès au dossier refusé');
  }

  // Consultation sensible journalisée (§4.8).
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'kyc.viewed',
    entityType: 'kyc_case',
    entityId: casePublicId,
    context: { version: c.current_version },
  });

  const documents = await query(
    `SELECT d.id, d.version, d.document_type, d.status, d.review_note, d.submitted_at,
            f.public_id AS file_public_id, f.original_name, f.mime_type, f.size_bytes
     FROM kyc_documents d LEFT JOIN stored_files f ON f.id = d.stored_file_id
     WHERE d.kyc_case_id = ? ORDER BY d.version DESC, d.id DESC`,
    [c.id],
  );
  const decisions = await query(
    `SELECT d.version, d.decision, d.reason, d.created_at, u.public_id AS decided_by_public_id
     FROM kyc_decisions d JOIN users u ON u.id = d.decided_by
     WHERE d.kyc_case_id = ? ORDER BY d.id DESC`,
    [c.id],
  );
  return {
    publicId: c.public_id,
    caseType: c.case_type,
    status: c.status,
    version: c.current_version,
    decisionReason: c.decision_reason,
    decidedAt: c.decided_at,
    documents,
    decisions,
  };
}

/**
 * Décision d'un agent KYC (§4.8) : motif OBLIGATOIRE pour attente et refus
 * (§6.3). La version examinée est enregistrée.
 */
export async function decide(
  actor: Actor,
  casePublicId: string,
  decision: 'approved' | 'rejected' | 'awaiting_documents' | 'in_review',
  reason?: string,
) {
  const c = await queryOne<KycCaseRow>(
    'SELECT id, public_id, user_id, case_type, status, current_version FROM kyc_cases WHERE public_id = ?',
    [casePublicId],
  );
  if (!c) throw AppError.notFound('Dossier KYC introuvable');
  if (c.status === 'approved' && decision === 'approved') {
    throw AppError.invalidTransition('Le dossier est déjà validé');
  }
  if ((decision === 'rejected' || decision === 'awaiting_documents') && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour ce refus ou cette mise en attente');
  }

  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE kyc_cases SET status = ?, decision_reason = ?, decided_at = NOW(), decided_by = ?, assigned_to = ?
       WHERE id = ?`,
      [decision, reason ?? null, actor.id, actor.id, c.id],
    );
    await conn.query(
      `INSERT INTO kyc_decisions (kyc_case_id, version, decision, reason, decided_by)
       VALUES (?, ?, ?, ?, ?)`,
      [c.id, c.current_version, decision, reason ?? null, actor.id],
    );
    if (decision === 'approved') {
      // Les documents de la version examinée sont marqués (§6.4 : la version étudiée est tracée).
      await conn.query(
        `UPDATE kyc_documents SET status = 'accepted'
         WHERE kyc_case_id = ? AND version = ? AND status = 'submitted'`,
        [c.id, c.current_version],
      );
    } else if (decision === 'rejected') {
      await conn.query(
        `UPDATE kyc_documents SET status = 'rejected'
         WHERE kyc_case_id = ? AND version = ? AND status = 'submitted'`,
        [c.id, c.current_version],
      );
    }
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: `kyc.${decision}`,
    entityType: 'kyc_case',
    entityId: casePublicId,
    reason: reason ?? null,
    context: { examinedVersion: c.current_version },
  });

  await notify({
    userId: c.user_id,
    event: 'kyc.decision',
    title: 'Décision sur votre dossier de vérification',
    body:
      decision === 'approved'
        ? 'Votre dossier KYC a été validé.'
        : decision === 'rejected'
          ? `Votre dossier KYC a été refusé : ${reason ?? ''}`
          : decision === 'awaiting_documents'
            ? `Documents complémentaires demandés : ${reason ?? ''}`
            : 'Votre dossier KYC est en cours d examen.',
    channel: 'in_app',
  });

  return { caseId: casePublicId, status: decision, versionExamined: c.current_version };
}

export async function getStoredFile(filePublicId: string): Promise<{ path: string; name: string; ownerId: number }> {
  const row = await queryOne<{ storage_path: string; original_name: string; owner_user_id: number }>(
    'SELECT storage_path, original_name, owner_user_id FROM stored_files WHERE public_id = ?',
    [filePublicId],
  );
  if (!row) throw AppError.notFound('Fichier introuvable');
  return { path: row.storage_path, name: row.original_name, ownerId: row.owner_user_id };
}

export async function registerUploadedFile(
  ownerId: number,
  purpose: string,
  file: { originalname: string; filename: string; mimetype: string; size: number },
): Promise<string> {
  const fid = publicId('F');
  await execute(
    null,
    `INSERT INTO stored_files (public_id, owner_user_id, purpose, original_name, storage_path, mime_type, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [fid, ownerId, purpose, file.originalname.slice(0, 255), file.filename, file.mimetype, file.size],
  );
  return fid;
}
