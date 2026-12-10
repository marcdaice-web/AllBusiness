import { execute, query } from '../../config/database.js';
import { publicId as makePublicId } from './reference-generator.js';

/** Tables dont la restauration générique est autorisée (liste fermée). */
const RESTORABLE_TABLES = new Set(['audit_logs', 'user_operations', 'products', 'ads']);

export interface TrashInput {
  table: 'audit_logs' | 'user_operations' | 'products' | 'ads';
  entityType: string;
  entityId: string;
  label: string;
  row: Record<string, unknown>;
  actorId: number | null;
}

/**
 * Place une ligne supprimée dans la corbeille administrateur (conservation
 * 30 jours). La suppression réelle est laissée à l'appelant : la copie est
 * écrite AVANT le DELETE, dans la même requête logique.
 */
export async function moveToTrash(input: TrashInput): Promise<void> {
  if (!RESTORABLE_TABLES.has(input.table)) return;
  try {
    const trashId = makePublicId('TR');
    await execute(
      null,
      `INSERT INTO trash_items
        (public_id, entity_type, entity_id, label, table_name, payload, deleted_by, purge_after)
       VALUES (?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))`,
      [
        trashId,
        input.entityType,
        String(input.entityId).slice(0, 120),
        input.label.slice(0, 255),
        input.table,
        JSON.stringify({ row: input.row }),
        input.actorId,
      ],
    );
  } catch {
    // Corbeille auxiliaire : une migration non appliquée ne doit pas bloquer
    // l'opération métier demandée par l'utilisateur.
  }
}

/** Purge automatique des éléments dont la période de conservation est échue. */
export async function purgeExpiredTrash(): Promise<void> {
  try {
    await execute(null, 'DELETE FROM trash_items WHERE purge_after < NOW() AND restored_at IS NULL');
  } catch {
    /* table absente : rien à purger */
  }
}

export function isRestorableTable(table: string): boolean {
  return RESTORABLE_TABLES.has(table);
}

/** Contrôle défensif : identifiants de colonnes SQL uniquement. */
export function safeColumn(name: string): boolean {
  return /^[a-z_][a-z0-9_]*$/i.test(name);
}

export async function restoreTrashRow(table: string, row: Record<string, unknown>): Promise<boolean> {
  if (!isRestorableTable(table)) return false;
  const columns = Object.keys(row).filter(safeColumn);
  if (!columns.length) return false;
  const placeholders = columns.map(() => '?').join(', ');
  const values = columns.map((c) => row[c] ?? null);
  const result = await execute(
    null,
    `INSERT IGNORE INTO ${table} (${columns.map((c) => `\`${c}\``).join(', ')}) VALUES (${placeholders})`,
    values,
  );
  return Number((result as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** Nombre d'éléments non restaurés actuellement en corbeille. */
export async function countTrash(): Promise<number> {
  const rows = await query<{ n: number }[]>(
    'SELECT COUNT(*) AS n FROM trash_items WHERE restored_at IS NULL AND purge_after >= NOW()',
  );
  return Number(rows[0]?.n ?? 0);
}
