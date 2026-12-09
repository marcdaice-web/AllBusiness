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
  'request.updated': "Mise à jour d'une demande",
  'request.denied': "Demande refusée",
  'request.deleted_by_agent': 'Suppression définitive d’un dossier par un agent',
  'request.workflow.validate': 'Dossier validé',
  'request.workflow.reject': 'Dossier rejeté',
  'request.workflow.return': 'Dossier retourné',
  'request.workflow.transmit': 'Dossier transmis',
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
  'mission.order_prepared': "Préparation d'un ordre de mission",
  'mission.order_returned': "Retour d'un ordre de mission",
  'mission.order_signature_verified': "Vérification de la signature d'un ordre",
  'mission.order_signed_operations': "Ordre de mission signé et transmis",
  'mission.order_submitted_finance': "Ordre de mission transmis à la finance",
  'mission.refused': "Refus d'une mission",
  'mission.eligibility_denied': "Mission refusée — éligibilité insuffisante",
  'mission.start_denied': 'Démarrage refusé',
  'mission.provider_reassigned': 'Réaffectation du prestataire',
  'mission.issue_reported': "Signalement d'un incident de mission",
  'mission.completed': "Mission déclarée terminée",
  'mission.on_hold': "Mise en attente d'une mission",
  'mission.cancelled': "Annulation d'une mission",
  'mission.in_progress': "Reprise d'une mission",
  'mission.template_created': "Création d'un modèle d'ordre de mission",
  'payment.registered': 'Enregistrement d’un paiement',
  'payment.confirmed': 'Confirmation d’un paiement',
  'payment.validated': 'Validation d’un paiement',
  'payment.rejected': 'Rejet d’un paiement',
  'payment.failed': 'Échec d’un paiement',
  'payment.cancelled': 'Annulation d’un paiement',
  'payment.provider_failure': 'Échec signalé par l’opérateur',
  'payment.provider_event_amount_mismatch': 'Écart de montant signalé par l’opérateur',
  'payment.webhook_rejected': 'Notification opérateur rejetée',
  'payment.self_validation_denied': 'Auto-validation refusée',
  'payout.prepared': 'Préparation d’un reversement',
  'payout.validated': 'Validation d’un reversement',
  'payout.paid': 'Paiement d’un reversement',
  'payout.examined': 'Examen d’un reversement',
  'payout.failed': 'Échec d’un reversement',
  'refund.prepared': 'Préparation d’un remboursement',
  'refund.processed': 'Remboursement exécuté',
  'receipt.cancelled': 'Annulation d’un reçu',
  'kyc.submitted': 'Dépôt d’un dossier KYC',
  'kyc.decision': 'Décision sur un dossier KYC',
  'kyc.document_viewed': 'Consultation d’une pièce KYC',
  'kyc.observation_added': 'Observation interne sur un dossier KYC',
  'kyc.viewed': 'Consultation d’un dossier KYC',
  'kyc.approved': 'Validation d’un dossier KYC',
  'kyc.rejected': 'Refus d’un dossier KYC',
  'provider.profile_updated': 'Mise à jour du profil prestataire',
  'product.submitted': 'Ajout d’un produit',
  'product.created_by_admin': 'Création d’un produit',
  'product.created': 'Dépôt d’une publication produit',
  'product.updated': 'Modification d’un produit',
  'product.deleted': 'Suppression d’un produit',
  'product.reviewed': 'Décision sur une publication produit',
  'product.sale_recorded': 'Enregistrement d’une vente produit',
  'ad.created': 'Création d’une annonce publicitaire',
  'ad.paid': 'Paiement d’une annonce publicitaire',
  'ad.reviewed': 'Décision sur une annonce publicitaire',
  'ad.access_requested': 'Demande d’accès publicitaire',
  'ad.access_reviewed': 'Décision sur une demande d’accès publicitaire',
  'ad.pricing_updated': 'Mise à jour des tarifs publicitaires',
  'ad.published': 'Publication d’une annonce publicitaire',
  'ad.submitted': 'Dépôt d’une annonce publicitaire',
  'ad.updated': 'Modification d’une annonce publicitaire',
  'ad.deleted': 'Suppression d’une annonce publicitaire',
  'ad.payment_simulated': 'Paiement publicitaire simulé',
  'ticket.created': 'Ouverture d’une réclamation',
  'ticket.updated': 'Traitement d’une réclamation',
  'conversation.created': 'Ouverture d’une conversation',
  'message.posted': 'Envoi d’un message',
  'message.edited': 'Modification d’un message',
  'message.deleted': 'Suppression d’un message',
  'message.hidden': 'Message masqué pour vous',
  'message.poll_created': 'Création d’un sondage',
  'message.poll_voted': 'Vote à un sondage',
  'settings.updated': 'Modification d’un paramètre',
  'settings.update': 'Modification d’un paramètre',
  'sale.recorded': 'Enregistrement d’une vente',
  'catalog.create': 'Création d’un secteur ou d’une catégorie',
  'catalog.update': 'Modification d’un secteur ou d’une catégorie',
  'catalog.delete': 'Suppression d’un secteur ou d’une catégorie',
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
  'users.password_reset_by_admin': 'Réinitialisation de mot de passe par un administrateur',
  'users.admin_transferred': 'Transfert du rôle administrateur principal',
  'sanction.created': 'Ouverture d’un dossier de sanction',
  'sanction.activated': 'Sanction prononcée',
  'sanction.made_permanent': 'Sanction définitive prononcée',
  'sanction.lifted': 'Sanction levée',
  'admin.internal_kyc_decided': 'Décision KYC sur un compte interne',
  'admin.trash_restored': 'Restauration d’un élément depuis la corbeille',
  'admin.trash_purged': 'Suppression définitive d’un élément de la corbeille',
  'user.document_uploaded': 'Dépôt d’un justificatif',
  'user.document_removed': 'Retrait d’un justificatif',
  'auth.login': 'Connexion à votre espace',
  'auth.logout': 'Déconnexion de votre espace',
  'auth.login_google': 'Connexion via Google',
  'auth.register': 'Création d’un compte',
  'auth.register_google': 'Création d’un compte via Google',
  'auth.access': 'Accès à la plateforme',
  'auth.email_verified': 'Adresse e-mail vérifiée',
  'auth.phone_verified': 'Numéro de téléphone vérifié',
  'auth.password_changed': 'Modification du mot de passe',
  'auth.password_reset_auto': 'Réinitialisation automatique du mot de passe',
  'auth.password_change_denied': 'Modification de mot de passe refusée',
  'messaging.send': 'Envoi d’un message externe',
  'messaging.opt_out': 'Désinscription aux messages',
  'support.public_contact': 'Message de contact public',
  'finance.transfer_prepared': 'Préparation d’un transfert de trésorerie',
  'finance.transfer_validated': 'Validation d’un transfert de trésorerie',
  'finance.transfer_executed': 'Exécution d’un transfert de trésorerie',
  'finance.reconciled': 'Rapprochement de trésorerie',
  'sanction.forwarded': 'Sanction transmise',
  'admin.history_deleted': 'Suppression d’une entrée d’historique',
  'accept': 'Acceptation',
  'approve': 'Validation',
  'transmit': 'Transmission',
};

/* ------------------------- Description métier lisible ------------------------- */

const ACCOUNT_ROLE_LABELS: Record<string, string> = {
  vendeur: 'vendeur',
  client: 'client',
  client_company: 'client entreprise',
  client_tier: 'client',
  provider: 'prestataire',
  admin: 'administrateur',
  agent_call: 'agent du centre d’appels',
  supervisor_call: 'superviseur du centre d’appels',
  agent_kyc: 'agent KYC',
  ops_manager: 'responsable des opérations',
  finance_validator: 'responsable financier',
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  draft: 'brouillon',
  submitted: 'soumise',
  in_review: 'en cours d’examen',
  assigned: 'affectée',
  mission_created: 'mission créée',
  confirmed: 'confirmée',
  accepted: 'acceptée',
  in_progress: 'en cours',
  completed: 'terminée',
  cancelled: 'annulée',
  closed: 'clôturée',
  pending: 'en attente',
  refused: 'refusée',
  rejected: 'rejetée',
};

function parseOperationDetails(details: unknown): Record<string, unknown> {
  if (!details) return {};
  let parsed: unknown = details;
  if (typeof details === 'string') {
    try {
      parsed = JSON.parse(details);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const record = parsed as Record<string, unknown>;
  const context = record.context;
  if (context && typeof context === 'object' && !Array.isArray(context)) {
    return context as Record<string, unknown>;
  }
  if (typeof context === 'string' && context.trim()) return { subject: context };
  return record;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function firstText(context: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = text(context[key]);
    if (value) return value;
  }
  return '';
}

function quoted(value: string): string {
  return `« ${value} »`;
}

/**
 * Description humaine et obligatoire d'une opération, générée à partir de
 * l'action réellement effectuée et de son contexte. Aucune ligne d'historique
 * ne peut donc rester sans description ni afficher « Opération effectuée ».
 */
export function operationDescription(
  action: string,
  entityType?: string | null,
  entityId?: string | null,
  details?: unknown,
): string {
  const context = parseOperationDetails(details);
  const label = operationLabel(action);
  const reference = text(entityId) || text(entityType);
  const subject = firstText(context, ['name', 'subject', 'title', 'product', 'label', 'reference']);
  const role = ACCOUNT_ROLE_LABELS[firstText(context, ['accountType', 'account_type', 'role'])] ?? '';
  const who = role ? `du ${role}` : '';
  const withRef = reference ? ` (référence ${reference})` : '';

  switch (action) {
    case 'auth.login':
    case 'auth.login_google':
      return `Connexion ${who ? `${who} ` : ''}à votre espace.`.replace(/\s+/g, ' ').trim();
    case 'auth.logout':
      return `Déconnexion ${who ? `${who} ` : ''}de votre espace.`.replace(/\s+/g, ' ').trim();
    case 'auth.register':
    case 'auth.register_google':
      return 'Création de votre compte sur ALL BUSINESS.';
    case 'auth.password_changed':
      return 'Modification du mot de passe de votre compte.';
    case 'auth.password_reset_auto':
      return 'Réinitialisation du mot de passe de votre compte.';
    case 'auth.email_verified':
      return 'Vérification de votre adresse e-mail.';
    case 'auth.phone_verified':
      return 'Vérification de votre numéro de téléphone.';

    case 'product.submitted':
    case 'product.created':
    case 'product.created_by_admin':
      return subject ? `Ajout du produit ${quoted(subject)}.` : 'Ajout d’un produit.';
    case 'product.updated': {
      const name = subject ? ` ${quoted(subject)}` : '';
      const priceBefore = text(context.priceBefore ?? context.previousPrice);
      const priceAfter = text(context.priceAfter ?? context.priceFcfa);
      const stockBefore = text(context.stockBefore ?? context.previousStock);
      const stockAfter = text(context.stockAfter ?? context.stockQuantity);
      const priceChanged = Boolean(priceBefore && priceAfter && priceBefore !== priceAfter);
      const stockChanged = Boolean(stockBefore && stockAfter && stockBefore !== stockAfter);
      if (priceChanged && stockChanged) return `Modification du prix et du stock du produit${name}.`;
      if (priceChanged) return `Modification du prix du produit${name}.`;
      if (stockChanged) return `Modification du stock du produit${name}.`;
      return `Modification du produit${name}.`;
    }
    case 'product.deleted':
      return subject ? `Suppression du produit ${quoted(subject)}.` : 'Suppression d’un produit.';
    case 'product.reviewed': {
      const decision = firstText(context, ['action', 'decision', 'status']);
      const name = subject ? ` ${quoted(subject)}` : '';
      if (/reject|refus/i.test(decision)) return `Publication du produit${name} refusée.`;
      if (/approv|publish|publi/i.test(decision)) return `Publication du produit${name} approuvée.`;
      return `Décision sur la publication du produit${name}.`;
    }
    case 'sale.recorded': {
      const product = firstText(context, ['product', 'productName', 'name']);
      const buyer = firstText(context, ['buyerName', 'buyer', 'clientName']);
      const saleRef = reference ? ` ${reference}` : '';
      return `Enregistrement de la vente${saleRef}${product ? ` du produit ${quoted(product)}` : ''}${buyer ? ` à ${buyer}` : ''}.`;
    }

    case 'request.created':
      return `Création de la demande${reference ? ` ${reference}` : ''}${subject ? ` : ${subject}` : ''}.`;
    case 'request.assigned':
      return `Affectation de la demande${reference ? ` ${reference}` : ''} à un agent.`;
    case 'request.updated':
      return `Mise à jour des informations de la demande${reference ? ` ${reference}` : ''}.`;
    case 'request.status_changed': {
      const from = REQUEST_STATUS_LABELS[firstText(context, ['from'])] ?? firstText(context, ['from']);
      const to = REQUEST_STATUS_LABELS[firstText(context, ['to'])] ?? firstText(context, ['to']);
      const target = reference ? ` ${reference}` : '';
      if (/^confirm/i.test(to)) return `Confirmation de la commande${target}.`;
      if (/^annul|^cancel/i.test(to)) return `Annulation de la commande${target}.`;
      if (from && to) return `Changement du statut de la demande${target} : ${from} → ${to}.`;
      return `Changement du statut de la demande${target}.`;
    }
    case 'request.denied':
      return `Demande${reference ? ` ${reference}` : ''} refusée${firstText(context, ['reason']) ? ` : ${firstText(context, ['reason'])}` : '.'}`;

    case 'conversation.created':
      return subject ? `Ouverture de la conversation ${quoted(subject)}.` : 'Ouverture d’une conversation.';
    case 'message.posted':
      return subject ? `Envoi d’un message dans la conversation ${quoted(subject)}.` : 'Envoi d’un message dans une conversation.';
    case 'message.edited':
      return subject ? `Modification d’un message dans la conversation ${quoted(subject)}.` : 'Modification d’un message envoyé.';
    case 'message.poll_created':
      return subject ? `Création d’un sondage dans la conversation ${quoted(subject)}.` : 'Création d’un sondage dans une conversation.';
    case 'message.poll_voted':
      return 'Vote enregistré sur un sondage.';
    case 'message.deleted':
      return 'Suppression d’un message pour tous les participants.';
    case 'message.hidden':
      return 'Masquage d’un message pour votre compte uniquement.';
    case 'ticket.created':
      return `Ouverture de la réclamation${reference ? ` ${reference}` : ''}${subject ? ` : ${subject}` : ''}.`;
    case 'ticket.updated':
      return `Traitement de la réclamation${reference ? ` ${reference}` : ''}.`;

    case 'settings.update':
    case 'settings.updated':
      return 'Modification des paramètres de votre compte.';
    case 'users.profile_updated':
    case 'provider.profile_updated':
      return 'Mise à jour des informations de votre profil.';
    case 'users.avatar_updated':
      return 'Mise à jour de votre photo de profil.';
    case 'users.avatar_removed':
      return 'Suppression de votre photo de profil.';
    case 'users.email_changed':
      return 'Changement de l’adresse e-mail de votre compte.';
    case 'users.email_change_requested':
      return 'Demande de changement d’adresse e-mail.';
    case 'users.password_reset_by_admin':
      return 'Réinitialisation de votre mot de passe par un administrateur.';
    case 'user.document_uploaded':
      return subject ? `Dépôt du justificatif ${quoted(subject)}.` : 'Dépôt d’un justificatif.';
    case 'user.document_removed':
      return subject ? `Retrait du justificatif ${quoted(subject)}.` : 'Retrait d’un justificatif.';

    case 'ad.submitted':
    case 'ad.created':
      return subject ? `Création de l’annonce publicitaire ${quoted(subject)}.` : 'Création d’une annonce publicitaire.';
    case 'ad.updated':
      return subject ? `Modification de l’annonce publicitaire ${quoted(subject)}.` : 'Modification d’une annonce publicitaire.';
    case 'ad.deleted':
      return subject ? `Suppression de l’annonce publicitaire ${quoted(subject)}.` : 'Suppression d’une annonce publicitaire.';
    case 'ad.paid':
    case 'ad.payment_simulated':
      return subject ? `Paiement de l’annonce publicitaire ${quoted(subject)}.` : 'Paiement d’une annonce publicitaire.';
    case 'ad.published':
      return subject ? `Publication de l’annonce publicitaire ${quoted(subject)}.` : 'Publication d’une annonce publicitaire.';
    case 'ad.pricing_updated':
      return 'Mise à jour des tarifs publicitaires.';
    case 'ad.access_requested':
      return 'Demande d’accès à la publicité.';
    case 'ad.access_reviewed':
      return 'Décision sur une demande d’accès à la publicité.';

    case 'kyc.submitted':
      return 'Dépôt de votre dossier de vérification d’identité.';
    case 'kyc.decision':
    case 'kyc.approved':
    case 'kyc.rejected': {
      const decision = firstText(context, ['decision', 'status']);
      if (/reject|refus/i.test(decision)) return 'Refus de votre dossier de vérification d’identité.';
      if (/approv|valid/i.test(decision)) return 'Validation de votre dossier de vérification d’identité.';
      return 'Décision sur un dossier de vérification d’identité.';
    }
    case 'kyc.observation_added':
      return 'Observation ajoutée à un dossier de vérification.';
    case 'kyc.document_accessed':
    case 'kyc.viewed':
      return 'Consultation d’un dossier ou d’un justificatif de vérification.';

    case 'payment.registered':
      return `Enregistrement d’un paiement${reference ? ` ${reference}` : ''}.`;
    case 'payment.confirmed':
    case 'payment.validated':
      return `Confirmation d’un paiement${reference ? ` ${reference}` : ''}.`;
    case 'payment.rejected':
      return `Rejet d’un paiement${reference ? ` ${reference}` : ''}.`;
    case 'payment.failed':
      return `Échec d’un paiement${reference ? ` ${reference}` : ''}.`;
    case 'payment.request_created':
      return `Enregistrement du choix de paiement du client${reference ? ` ${reference}` : ''}.`;
    case 'payment.proof_submitted':
      return `Transmission d’une preuve de paiement${reference ? ` ${reference}` : ''}.`;
    case 'payment.request_confirmed':
      return `Vérification et confirmation du paiement client${reference ? ` ${reference}` : ''}.`;
    case 'payment.request_rejected':
      return `Rejet d’une preuve de paiement client${reference ? ` ${reference}` : ''}.`;
    case 'payout.prepared':
      return `Préparation d’un reversement${reference ? ` ${reference}` : ''}.`;
    case 'payout.validated':
      return `Validation d’un reversement${reference ? ` ${reference}` : ''}.`;
    case 'payout.paid':
      return `Paiement d’un reversement${reference ? ` ${reference}` : ''}.`;
    case 'refund.processed':
      return `Remboursement exécuté${reference ? ` ${reference}` : ''}.`;
    case 'refund.prepared':
      return `Préparation d’un remboursement${reference ? ` ${reference}` : ''}.`;
    case 'receipt.cancelled':
      return `Annulation d’un reçu${reference ? ` ${reference}` : ''}.`;

    case 'mission.created':
      return subject ? `Création de la mission ${quoted(subject)}.` : `Création d’une mission${withRef}.`;
    case 'mission.accepted':
      return subject ? `Acceptation de la mission ${quoted(subject)}.` : `Acceptation d’une mission${withRef}.`;
    case 'mission.refused':
    case 'mission.start_denied':
      return subject ? `Refus de la mission ${quoted(subject)}.` : `Refus d’une mission${withRef}.`;
    case 'mission.started':
      return subject ? `Démarrage de la mission ${quoted(subject)}.` : `Démarrage d’une mission${withRef}.`;
    case 'mission.completed':
    case 'mission.ended':
      return subject ? `Fin de la mission ${quoted(subject)}.` : `Fin d’une mission${withRef}.`;
    case 'mission.closed':
      return subject ? `Clôture de la mission ${quoted(subject)}.` : `Clôture d’une mission${withRef}.`;
    case 'mission.cancelled':
      return subject ? `Annulation de la mission ${quoted(subject)}.` : `Annulation d’une mission${withRef}.`;
    case 'mission.order_sent':
      return subject ? `Envoi de l’ordre de mission ${quoted(subject)}.` : `Envoi d’un ordre de mission${withRef}.`;
    case 'mission.evidence_added':
      return subject ? `Ajout d’une preuve d’exécution pour ${quoted(subject)}.` : 'Ajout d’une preuve d’exécution.';
    case 'mission.issue_reported':
      return subject ? `Signalement d’un incident sur la mission ${quoted(subject)}.` : 'Signalement d’un incident de mission.';
  }

  // Repli : le libellé métier (jamais technique) est complété par l'élément
  // concerné, afin qu'aucune description ne reste vide ou ambiguë.
  const target = subject || reference;
  return `${label}${target ? ` : ${target}` : ''}.`;
}

export function operationLabel(action: string): string {
  if (OPERATION_LABELS[action]) return OPERATION_LABELS[action];
  // Aucun libellé technique anglophone ne doit apparaître dans l'historique :
  // une action inconnue reste décrite en français.
  return 'Opération enregistrée';
}

async function recordUserOperation(input: AuditInput): Promise<void> {
  if (!input.actorId) return;
  // Un refus d'autorisation n'est pas une opération réalisée par l'acteur :
  // il reste dans l'audit technique mais ne doit pas apparaître comme une
  // « opération » dans son journal personnel.
  if (input.result === 'denied' || input.action === 'authz.denied' || /\.denied$/.test(input.action)) {
    return;
  }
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
