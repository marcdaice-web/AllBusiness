// Utilitaires d'affichage — FCFA en entiers, fuseau Africa/Brazzaville.
export function formatFcfa(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('fr-FR', { dateStyle: 'medium' });
}

export const MISSION_STATUS_LABELS: Record<string, string> = {
  draft_order: 'Ordre de mission préparé',
  order_sent: 'Ordre envoyé au prestataire',
  accepted: 'Acceptée — acompte en attente',
  refused: 'Refusée par le prestataire',
  deposit_pending: 'Acompte en attente',
  in_progress: 'En cours',
  on_hold: 'En attente',
  evidence_submitted: 'Preuves de fin déposées',
  awaiting_client_confirmation: 'En attente de confirmation client',
  completed: 'Terminé',
  closed: 'Clôturée',
  cancelled: 'Annulée',
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  submitted: 'Soumise',
  in_review: 'En examen',
  assigned: 'Affectée',
  mission_created: 'Mission créée',
  closed: 'Fermée',
  cancelled: 'Annulée',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  initiated: 'Initié',
  pending: 'En attente de validation',
  confirmed: 'Confirmé',
  failed: 'Échec',
  cancelled: 'Annulé',
  refunded: 'Remboursé',
  reconciled: 'Rapproché',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  mtn_momo: 'MTN Mobile Money',
  airtel_money: 'Airtel Money',
  bank_transfer: 'Virement bancaire',
  cash: 'Espèces',
  other: 'Autre',
};

export const PAYOUT_STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon',
  pending_validation: 'En attente de validation',
  approved: 'Approuvé',
  rejected: 'Rejeté',
  paid: 'Payé',
  failed: 'Échec',
};

export const KYC_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  in_review: 'En examen',
  awaiting_documents: 'Compléments demandés',
  approved: 'Validé',
  rejected: 'Refusé',
};

export const BADGE_TONES: Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  // demandes
  submitted: 'neutral', in_review: 'info', assigned: 'info', mission_created: 'info', closed: 'neutral', cancelled: 'danger',
  // missions
  draft_order: 'neutral', order_sent: 'info', accepted: 'warning', refused: 'danger', deposit_pending: 'warning',
  in_progress: 'info', on_hold: 'warning', evidence_submitted: 'info', awaiting_client_confirmation: 'warning',
  completed: 'success',
  // paiements
  initiated: 'neutral', pending: 'warning', confirmed: 'success', failed: 'danger', refunded: 'info', reconciled: 'success',
  // payouts
  approved: 'success', rejected: 'danger', paid: 'success',
  // kyc
  awaiting_documents: 'warning',
  // publications produits (vendeur)
  pending_review: 'warning', published: 'success', draft: 'neutral', archived: 'neutral',
  // messagerie (SentDM -- SMS / WhatsApp / RCS)
  logged: 'neutral', queued: 'info', read: 'success', blocked: 'danger', filtered: 'warning',
  // autres
  issued: 'success', replaced: 'info', delivered: 'success', sent: 'info', prepared: 'neutral',
  open: 'warning', resolved: 'success', active: 'success', suspended: 'danger', pending_verification: 'warning',
};

export function statusLabel(kind: 'mission' | 'request' | 'payment' | 'payout' | 'kyc' | 'other', status: string): string {
  const maps: Record<string, Record<string, string>> = {
    mission: MISSION_STATUS_LABELS,
    request: REQUEST_STATUS_LABELS,
    payment: PAYMENT_STATUS_LABELS,
    payout: PAYOUT_STATUS_LABELS,
    kyc: KYC_STATUS_LABELS,
    other: {},
  };
  return maps[kind]?.[status] ?? status;
}
