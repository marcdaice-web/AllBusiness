import { type PoolConnection, execute, query } from '../../config/database.js';

/**
 * Piste d'audit (§19.9, §21.5) : actions sensibles, sans mot de passe ni clé API.
 * `result` distingue succès / refus / erreur pour comprendre les tentatives.
 */
export interface AuditInput {
  actorId?: number | null;
  actorLabel?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  result?: 'success' | 'denied' | 'error';
  reason?: string | null;
  context?: Record<string, unknown> | null;
  ipAddress?: string | null;
  requestId?: string | null;
}

export async function audit(input: AuditInput, conn: PoolConnection | null = null): Promise<void> {
  const context = input.context
    ? JSON.stringify(input.context).slice(0, 4000)
    : null;
  await execute(
    conn,
    `INSERT INTO audit_logs
      (actor_id, actor_label, action, entity_type, entity_id, result, reason, context, ip_address, request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.actorId ?? null,
      input.actorLabel ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      input.result ?? 'success',
      input.reason ?? null,
      context,
      input.ipAddress ?? null,
      input.requestId ?? null,
    ],
  );
}

export interface AuditRow {
  id: number;
  actor_id: number | null;
  actor_label: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  result: string;
  reason: string | null;
  context: string | null;
  ip_address: string | null;
  request_id: string | null;
  created_at: Date;
}

export async function listAudit(limit = 100): Promise<AuditRow[]> {
  return query<AuditRow[]>(
    'SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?',
    [Math.min(limit, 500)],
  );
}
