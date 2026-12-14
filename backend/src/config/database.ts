import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { dbName, env } from './env.js';

export const pool: Pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: dbName,
  // Les bases MySQL managées (Aiven, PlanetScale, Railway…) exigent souvent TLS.
  // Sans TLS, mysql2 gère seul caching_sha2_password : il demande la clé publique
  // RSA au serveur. L'option `allowPublicKeyRetrieval` n'existe pas dans mysql2
  // (elle vient du paquet `mysql`) et provoquait l'avertissement de configuration.
  ...(env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
  waitForConnections: true,
  connectionLimit: 10,
  // Montants en BIGINT : on reçoit toujours les nombres en JS number (FCFA < 2^53).
  decimalNumbers: true,
  dateStrings: false,
  charset: 'utf8mb4_unicode_ci',
});

export async function query<T = RowDataPacket[]>(
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const [rows] = await pool.query(sql, params);
  return rows as T;
}

export async function queryOne<T = RowDataPacket>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T[]>(sql, params);
  return (rows[0] as T) ?? null;
}

/**
 * Exécute une fonction dans une transaction MySQL.
 * Toute opération critique (§3.6) réussit ou est annulée ensemble.
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* la connexion peut déjà être fermée */
    }
    throw err;
  } finally {
    conn.release();
  }
}

/** Exécute une requête avec verrouillage SELECT ... FOR UPDATE dans une transaction. */
export async function selectForUpdate<T = RowDataPacket>(
  conn: PoolConnection,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [rows] = await conn.query(sql, params);
  return rows as T[];
}

export async function execute(
  conn: PoolConnection | null,
  sql: string,
  params: unknown[] = [],
): Promise<ResultSetHeader> {
  const target = conn ?? pool;
  const [res] = await target.query(sql, params);
  return res as ResultSetHeader;
}

export type { PoolConnection, RowDataPacket, ResultSetHeader };
