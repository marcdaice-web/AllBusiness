import { type PoolConnection, queryOne, withTransaction } from '../../config/database.js';
import { AppError } from '../errors/app-error.js';

/**
 * Générateur central de références (§11.2) : format AB-TYPE-ANNÉE-00000
 * et références internes REQ/MSI/… — numérotation continue sous verrou.
 */
export type ReceiptCode = 'VAL' | 'OM' | 'PAY' | 'BNK' | 'JRN';

async function nextSequence(
  conn: PoolConnection,
  name: string,
  prefix: string,
): Promise<number> {
  await conn.query(
    'INSERT INTO sequence_counters (`name`, `last_value`) VALUES (?, 1) ON DUPLICATE KEY UPDATE `last_value` = `last_value` + 1',
    [name],
  );
  const [rows] = await conn.query(
    'SELECT `last_value` AS v FROM sequence_counters WHERE `name` = ?',
    [name],
  );
  return Number((rows as { v: number }[])[0].v);
}

export function formatReference(prefix: string, year: number, n: number, pad = 5): string {
  return `${prefix}-${year}-${String(n).padStart(pad, '0')}`;
}

/** Référence interne séquentielle : REQ-2026-00001. */
export async function nextInternalReference(
  prefix: 'REQ' | 'MSI' | 'TCK' | 'CV' | 'PAY' | 'PO' | 'RF' | 'JE' | 'PUB',
): Promise<string> {
  return withTransaction(async (conn) => {
    const year = new Date().getFullYear();
    const n = await nextSequence(conn, `${prefix}-${year}`, `${prefix}-${year}`);
    return formatReference(prefix, year, n);
  });
}

/** Référence de reçu continue : AB-PAY-2026-00001 (§11.2). */
export async function nextReceiptReference(type: ReceiptCode): Promise<string> {
  return withTransaction(async (conn) => {
    const year = new Date().getFullYear();
    const prefix = `AB-${type}-${year}`;
    const n = await nextSequence(conn, prefix, prefix);
    return `${prefix}-${String(n).padStart(5, '0')}`;
  });
}

/** Référence de reçu + compteur dans la MÊME transaction qu'une opération financière. */
export async function nextReceiptReferenceIn(
  conn: PoolConnection,
  type: ReceiptCode,
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AB-${type}-${year}`;
  const n = await nextSequence(conn, prefix, prefix);
  return `${prefix}-${String(n).padStart(5, '0')}`;
}

/** public_id opaque (ULID-like) : jamais d'incrément exposé en API (§21). */
export function publicId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}-${time}${rand}`.toUpperCase().slice(0, 40);
}

/** Vérifie l'unicité d'un public_id (retry en cas de collision). */
export async function ensureUnique(
  table: string,
  prefix: string,
  column = 'public_id',
): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const id = publicId(prefix);
    const row = await queryOne(`SELECT 1 AS x FROM \`${table}\` WHERE \`${column}\` = ?`, [id]);
    if (!row) return id;
  }
  throw AppError.conflict('Impossible de générer un identifiant unique');
}
