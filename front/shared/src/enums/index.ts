// Enums partagés frontend/backend — aucun secret, aucune règle métier sensible.

export const ACCOUNT_STATUSES = ['active', 'suspended', 'pending_verification'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_TYPES = [
  'individual',
  'company',
  'third_party',
  'provider',
  'internal',
  'vendeur',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const KYC_STATUSES = [
  'pending',
  'in_review',
  'awaiting_documents',
  'approved',
  'rejected',
] as const;
export type KycStatus = (typeof KYC_STATUSES)[number];

export const REQUEST_STATUSES = [
  'submitted',
  'in_review',
  'assigned',
  'mission_created',
  'closed',
  'cancelled',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const MISSION_STATUSES = [
  'draft_order', // ordre de mission préparé, non envoyé
  'order_sent', // envoyé au prestataire
  'accepted', // accepté — acompte en attente
  'refused',
  'deposit_pending', // accepté, acompte non confirmé
  'in_progress', // démarrage autorisé (acompte confirmé)
  'on_hold',
  'evidence_submitted', // preuves de fin déposées
  'awaiting_client_confirmation',
  'completed',
  'closed',
  'cancelled',
] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];

export const MISSION_STATUS_LABELS: Record<typeof MISSION_STATUSES[number], string> = {
  draft_order: 'Brouillon',
  order_sent: 'Ordre envoyé',
  accepted: 'Accepté — acompte en attente',
  refused: 'Refusé',
  deposit_pending: 'Acompte non confirmé',
  in_progress: 'En cours',
  on_hold: 'En attente',
  evidence_submitted: 'Preuves déposées',
  awaiting_client_confirmation: 'Confirmations en attente',
  completed: 'Terminée',
  closed: 'Clôturée',
  cancelled: 'Annulée',
};

export const PAYMENT_STATUSES = [
  'initiated',
  'pending',
  'confirmed',
  'failed',
  'cancelled',
  'refunded',
  'reconciled',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = [
  'mtn_momo',
  'airtel_money',
  'bank_transfer',
  'cash',
  'other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYOUT_STATUSES = [
  'draft',
  'pending_validation',
  'approved',
  'rejected',
  'paid',
  'failed',
] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const RECEIPT_TYPES = ['VAL', 'OM', 'PAY', 'BNK', 'JRN'] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];

export const RECEIPT_STATUSES = ['issued', 'cancelled', 'replaced'] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const SUPPORT_TICKET_STATUSES = [
  'open',
  'in_progress',
  'resolved',
  'closed',
] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const NOTIFICATION_STATUSES = ['prepared', 'sent', 'delivered', 'failed'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
