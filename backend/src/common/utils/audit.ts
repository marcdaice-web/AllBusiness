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

/**
 * Libellé lisible d'une opération, affiché dans le journal personnel de chaque
 * acteur interne (module « Historique des opérations »). Les codes d'action
 * restent inchangés dans audit_logs ; seule la présentation est traduite.
 */
const OPERATION_LABELS: Record<string, string> = {
  'request.created': "Création d'une demande",
  'request.assigned': "Affectation d'une demande",
  'request.status_changed': "Changement de statut d'une demande",
  'request.attachment_added': "Ajout d'une pièce jointe à une demande",
  'request.history_line_deleted': "Suppression d'une ligne d'historique de demande",
  'request.history_cleared': "Suppression de l'historique d'une demande",
  'mission.created': "Création d'une mission",
  'mission.order_sent': "Envoi d'un ordre de mission",
  'mission.accepted': "Acceptation d'une mission",
  'mission.declined': "Refus d'une mission",
  'mission.started': "Démarrage d'une mission",
  'mission.ended': "Fin de mission signalée",
  'mission.confirmed': "Confirmation d'exécution",
  'mission.closed': "Clôture d'une mission",
  'mission.evidence_added': "Ajout d'une preuve d'exécution",
  'mission.template_updated': "Mise à jour du modèle d'ordre de mission",
  'mission.history_line_deleted': "Suppression d'une ligne d'historique de mission",
  'mission.history_cleared': "Suppression de l'historique d'une mission",
  'payment.registered': 'Enregistrement d’un paiement',
  'payment.confirmed': 'Confirmation d’un paiement',
  'payment.validated': 'Validation d’un paiement',
  'payment.rejected': 'Rejet d’un paiement',
  'payment.failed': 'Échec d’un paiement',
  'payout.prepared': 'Préparation d’un reversement',
  'payout.validated': 'Validation d’un reversement',
  'payout.paid': 'Paiement d’un reversement',
  'receipt.cancelled': 'Annulation d’un reçu',
  'kyc.submitted': 'Dépôt d’un dossier KYC',
  'kyc.decision': 'Décision sur un dossier KYC',
  'kyc.document_viewed': 'Consultation d’une pièce KYC',
  'provider.profile_updated': 'Mise à jour du profil prestataire',
  'product.created': 'Dépôt d’une publication produit',
  'product.updated': 'Modification d’une publication produit',
  'product.deleted': 'Suppression d’une publication produit',
  'product.reviewed': 'Décision sur une publication produit',
  'product.sale_recorded': 'Enregistrement d’une vente produit',
  'ad.created': 'Création d’une annonce publicitaire',
  'ad.paid': 'Paiement d’une annonce publicitaire',
  'ad.reviewed': 'Décision sur une annonce publicitaire',
  'ad.access_requested': 'Demande d’accès publicitaire',
  'ad.access_reviewed': 'Décision sur une demande d’accès publicitaire',
  'ticket.created': 'Ouverture d’une réclamation',
  'ticket.updated': 'Traitement d’une réclamation',
  'conversation.created': 'Ouverture d’une conversation',
  'message.posted': 'Envoi d’un message',
  'message.edited': 'Modification d’un message',
  'settings.updated': 'Modification d’un paramètre',
  'users.create_internal': 'Création d’un compte interne',
  'users.roles_assigned': 'Attribution de rôles',
  'users.admin_nominated': 'Transmission du rôle administrateur',
  'users.suspended': 'Suspension d’un compte',
  'users.reactivated': 'Réactivation d’un compte',
  'users.deleted': 'Suppression d’un compte',
  'users.profile_updated': 'Mise à jour d’un profil',
  'users.avatar_updated': 'Mise à jour d’une photo de profil',
  'users.avatar_removed': 'Suppression d’une photo de profil',
  'users.email_change_requested': 'Demande de changement d’adresse e-mail',
  'users.email_changed': 'Changement d’adresse e-mail',
  'finance.transfer_prepared': 'Préparation d’un transfert de trésorerie',
  'finance.transfer_validated': 'Validation d’un transfert de trésorerie',
  'finance.transfer_executed': 'Exécution d’un transfert de trésorerie',
  'finance.reconciled': 'Rapprochement de trésorerie',
};

export function operationLabel(action: string): string {
  if (OPERATION_LABELS[action]) return OPERATION_LABELS[action];
  const normalized = action.replace(/[._]/g, ' ').trim();
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : action;
}

async function recordUserOperation(input: AuditInput): Promise<void> {
  if (!input.actorId) return;
  const details =
    input.context || input.reason
      ? JSON.stringify({ reason: input.reason ?? null, context: input.context ?? null }).slice(0, 4000)
      : null;
  try {
    // Le journal personnel est une vue auxiliaire : si la migration n'est pas
    // encore appliquée, l'action métier ne doit jamais échouer pour autant.
    await execute(
      null,
      `INSERT INTO user_operations (user_id, action, label, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.actorId,
        input.action,
        operationLabel(input.action),
        input.entityType ?? null,
        input.entityId ?? null,
        details,
      ],
    );
  } catch {
    /* journal auxiliaire indisponible — l'audit principal reste écrit */
  }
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
  await recordUserOperation(input);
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
