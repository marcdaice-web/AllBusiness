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

/** Date du jour au format des champs `date` (heure locale). */
export function todayInputDate(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Message d'erreur explicite pour les nouvelles demandes : dates non passées
 * et fin strictement postérieure au début. Chaîne vide si l'intervalle est valide.
 */
export function dateRangeError(
  start: string,
  end: string,
  options: { label?: string; allowPast?: boolean } = {},
): string {
  const { label = 'demande', allowPast = false } = options;
  const today = todayInputDate();
  if (!allowPast && start && start < today) {
    return `La date de début de la ${label} doit être aujourd'hui ou une date future.`;
  }
  if (!allowPast && end && end < today) {
    return `La date de fin de la ${label} doit être aujourd'hui ou une date future.`;
  }
  if (start && end && end <= start) {
    return `La date de fin doit être strictement postérieure à la date de début de la ${label}.`;
  }
  return '';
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
  draft: 'Non soumis',
  none: 'Non soumis',
  pending: 'En attente',
  in_review: 'En attente',
  awaiting_documents: 'Compléments demandés',
  approved: 'Validé',
  rejected: 'Rejeté',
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
