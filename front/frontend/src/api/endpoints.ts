// Endpoints typés regroupés par domaine (§20 — référence API).
// Les noms de champs suivent les réponses réelles du backend (camelCase).
import { apiBlobUrl, apiDownload, apiRequest, apiUpload } from './client';
import type { AccountType, KycStatus, MissionStatus, PaymentMethod, PaymentStatus, PayoutStatus, ReceiptStatus, RequestStatus } from '@shared/enums';

/* ---------- Contrats minimaux consommés par l'UI ---------- */

export interface UserProfile {
  publicId: string;
  email: string | null;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  businessName?: string | null;
  /** Localisation déclarée à l'inscription (5.1). */
  address?: string | null;
  city?: string | null;
  zone?: string | null;
  accountType: AccountType;
  emailVerified: boolean;
  /** Mot de passe provisoire : doit être remplacé à la première connexion. */
  mustChangePassword?: boolean;
  status: string;
  avatarUrl?: string | null;
  /** Photo fournie à l'inscription (data URL) avant tout téléversement. */
  profilePhoto?: string | null;
  /** Localisation de l'adresse (lien Google Maps). */
  geolocation?: string | null;
  theme?: string | null;
  accessibility?: AccessibilityPrefs | null;
}

export interface AccessibilityPrefs {
  largeText?: boolean;
  highContrast?: boolean;
  reduceMotion?: boolean;
  underlineLinks?: boolean;
}

export type UserDocumentType =
  | 'identity_document'
  | 'identity_document_recto'
  | 'identity_document_verso'
  | 'passport'
  | 'passport_photo_1'
  | 'passport_photo_2'
  | 'proof_of_address';

export interface UserDocument {
  publicId: string;
  documentType: UserDocumentType;
  originalName: string;
  status: 'pending' | 'validated' | 'rejected';
  reason?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUser extends UserProfile {
  identifier?: string | null;
  address?: string | null;
  addressLine?: string | null;
  city?: string | null;
  zone?: string | null;
  birthDate?: string | null;
  age?: number | null;
  fonction?: string | null;
  roles?: string[];
  createdAt?: string;
  lastLogin?: string | null;
  businessName?: string | null;
  documents?: UserDocument[];
}  /** GET /auth/me -- réponse plate du backend : profil + rôles + permissions. */
export type MeResponse = UserProfile & { roles: string[]; permissions: string[] };

/**
 * POST /auth/login -- le backend renvoie { accessToken, user } et IMBRIQUE rôles/permissions
 * dans `user` (publicUser). Les champs de premier niveau restent tolrs (anciennes réponses).
 */
export interface LoginResponse {
  accessToken: string;
  refreshToken?: string;
  user: UserProfile & { roles?: string[]; permissions?: string[] };
  roles?: string[];
  permissions?: string[];
}

export interface RequestItem {
  publicId: string;
  reference: string;
  title: string;
  description: string;
  location: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt?: string;
  clientPublicId?: string;
  /** Identité du client renvoyée par la liste des demandes (agents). */
  clientFirstName?: string | null;
  clientLastName?: string | null;
  clientAccountType?: AccountType | string | null;
  /** Budget indicatif de la demande (FCFA) — champ requis du parcours. */
  budgetFcfa?: number | null;
  desiredStartDate?: string | null;
  desiredEndDate?: string | null;
  constraintsText?: string | null;
  contactPhone?: string | null;
  categoryName?: string | null;
  parentCategoryName?: string | null;
  providerName?: string | null;
  missionAmount?: number | null;
  commissionRateBp?: number | null;
  pendingPaymentCount?: number | null;
  confirmedPaymentCount?: number | null;
  rejectedPaymentCount?: number | null;
  agentPublicId?: string | null;
  agentName?: string | null;
}

export interface MissionSchedule {
  id: number;
  kind: string;
  amount: number;
  label?: string;
}

export interface MissionDetail {
  publicId: string;
  title?: string;
  description?: string;
  location?: string;
  requestPublicId?: string;
  requestReference?: string;
  providerPublicId: string;
  providerFirstName?: string | null;
  providerLastName?: string | null;
  clientFirstName?: string | null;
  clientLastName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientBusinessName?: string | null;
  amount: number;
  status: MissionStatus;
  refuseReason?: string | null;
  commissionRatePct: number;
  depositAmount: number;
  createdAt: string;
  startDate?: string | null;
  endDate?: string | null;
  schedules: MissionSchedule[];
  commission?: { rateBp: number; ratePct: number; estimatedCommission: number; estimatedProviderNet: number };
  orders: {
    id?: number;
    version: number;
    status: string;
    sentAt?: string;
    agentSignerName?: string | null;
    agentSignedAt?: string | null;
    providerSignerName?: string | null;
    providerSignedAt?: string | null;
    providerSignatureImage?: string | null;
    opsSignatureImage?: string | null;
    opsVerifiedAt?: string | null;
    opsSignerName?: string | null;
    opsSignedAt?: string | null;
    returnedForCorrectionAt?: string | null;
    correctionReason?: string | null;
    financeSubmittedAt?: string | null;
    financeValidatorName?: string | null;
    financeValidatedAt?: string | null;
    financeDecision?: 'approved' | 'rejected' | null;
    financeReason?: string | null;
    response?: string;
    content?: {
      missionReference?: string;
      service?: { title?: string; description?: string };
      location?: string;
      dates?: { start?: string | null; end?: string | null };
      amount?: number;
      depositAmount?: number;
      commissionRatePct?: number;
      paymentTerms?: string;
      obligations?: string;
      startConditions?: string;
      closureConditions?: string;
      incidentTerms?: string;
    };
  }[];
  history: { id: number; fromStatus: string | null; toStatus: string; reason?: string | null; createdAt: string }[];
  evidences: {
    kind: string;
    note?: string;
    createdAt: string;
    filePublicId?: string | null;
    originalName?: string | null;
    mimeType?: string | null;
  }[];
  payments: PaymentItem[];
  receipts: ReceiptItem[];
}

export interface PaymentItem {
  publicId: string;
  amount: number;
  method: PaymentMethod;
  externalReference: string | null;
  internalReference?: string;
  status: PaymentStatus;
  requiresDualValidation?: boolean;
  confirmationMode?: string | null;
  confirmedAt?: string | null;
  failureReason?: string | null;
  createdAt: string;
  missionPublicId?: string;
  receiptReference?: string | null;
  creatorPublicId?: string;
}

export interface PayoutItem {
  publicId: string;
  missionPublicId: string;
  providerPublicId: string;
  amount: number;
  method: PaymentMethod;
  status: PayoutStatus;
  commissionAmount?: number;
  beneficiaryName?: string | null;
  beneficiaryType?: string | null;
  paidAt?: string | null;
  examinedAt?: string | null;
  externalReference?: string | null;
  requiresDualValidation?: boolean;
  receiptReference?: string | null;
  createdAt: string;
}

export interface ReceiptItem {
  id?: number;
  reference: string;
  type: string;
  status: ReceiptStatus | 'issued';
  amount: number;
  label?: string;
  missionPublicId?: string | null;
  missionTitle?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  cancelReason?: string | null;
  issuedAt: string;
  cancelledAt?: string | null;
  replacementReference?: string | null;
}

export interface TreasuryAccount {
  id: number;
  code: string;
  name: string;
  kind: string;
  balance: number;
}

export interface JournalItem {
  id: number;
  reference: string;
  entryDate: string;
  description: string;
  sourceType: string;
  totalDebit: number;
  totalCredit: number;
  entries?: { accountCode: string; side: 'debit' | 'credit'; amount: number }[];
}

export interface OptsResponse {
  user: UserProfile;
  roles: string[];
  permissions: string[];
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  businessName?: string;
  phone?: string;
  email?: string;
  theme?: 'light' | 'dark' | 'system';
  address?: string;
  city?: string;
  zone?: string;
  geolocation?: string;
  accessibility?: AccessibilityPrefs;
}

/* ---------- auth ---------- */
export const authApi = {
  register: (body: Record<string, unknown>) => apiRequest<{ publicId: string; message?: string }>('/auth/register', { method: 'POST', body }),
  login: (identifier: string, password: string) =>
    apiRequest<LoginResponse>('/auth/login', { method: 'POST', body: { identifier, password } }),
  me: () => apiRequest<MeResponse>('/auth/me'),
  verifyOtp: (identifier: string, code: string, purpose: string) =>
    apiRequest<{ verified: boolean } | Record<string, unknown>>('/auth/verify-otp', { method: 'POST', body: { identifier, code, purpose } }),
  logout: () => apiRequest<unknown>('/auth/logout', { method: 'POST' }),
  /** Connexion Google : active uniquement si l'instance configuré GOOGLE_CLIENT_ID */
  googleConfig: () => apiRequest<{ enabled: boolean; clientId: string | null }>('/auth/google/config'),
  google: (credential: string) =>
    apiRequest<LoginResponse>('/auth/google', { method: 'POST', body: { credential } }),
  /** Changement de mot de passe connecté (5.2 -- étape 1) : toutes les autres sessions sont fermées. */
  changePassword: (currentPassword: string, password: string) =>
    apiRequest<{ changed: boolean }>('/auth/password/change', { method: 'POST', body: { currentPassword, password } }),
  /**
   * Mot de passe oublié : l'utilisateur renseigne son e-mail, un NOUVEAU mot de passe est
   * généré et envoyé automatiquement (5.2). `status` décrit l'état RÉEL de l'envoi :
   * sent / received / failed / not_configured / no_email.
   */
  forgotPassword: (identifier: string) =>
    apiRequest<{ requested: boolean; channel?: string; status?: string }>(
      '/auth/password/forgot',
      { method: 'POST', body: { identifier } },
    ),
};

/* ---------- users & rôles ---------- */
export const usersApi = {
  list: (q?: ListQuery) => apiRequest<AdminUser[] | { items: AdminUser[] }>('/users', { query: q }),
  /** Annuaire clients accessible aux agents du centre d'appels. */
  callCenterClients: () =>
    apiRequest<{ items: AdminUser[]; total: number }>('/users/call-center/clients'),
  get: (publicId: string) => apiRequest<AdminUser>(`/users/${publicId}`),
  create: (body: Record<string, unknown>) => apiRequest<UserProfile>('/users', { method: 'POST', body }),
  /** Suppression définitive : mot de passe de l'administrateur exigé par l'API. */
  remove: (publicId: string, password: string) =>
    apiRequest<{ publicId: string; deleted: boolean }>(`/users/${publicId}`, { method: 'DELETE', body: { password } }),
  /** Nomination d'un second administrateur principal (compte interne actif). */
  nominateAdmin: (publicId: string, reason?: string) =>
    apiRequest<{ publicId: string; activeAdmins: number }>(`/users/${publicId}/nominate-admin`, {
      method: 'POST',
      body: { ...(reason ? { reason } : {}) },
    }),
  /** Transfert définitif du rôle administrateur principal, confirmé par mot de passe. */
  transferAdmin: (publicId: string, password: string, reason?: string) =>
    apiRequest<{ publicId: string; transferred: boolean; activeAdmins: number }>(
      `/users/${publicId}/transfer-admin`,
      { method: 'POST', body: { password, ...(reason ? { reason } : {}) } },
    ),
  /** Attribution des rôles (admin). */
  assignRoles: (publicId: string, roles: string[]) =>
    apiRequest<{ roles: string[] }>(`/users/${publicId}/roles`, { method: 'PUT', body: { roles } }),
  /** Réinitialisation du mot de passe par l'administrateur principal. */
  resetPassword: (publicId: string, password?: string) =>
    apiRequest<{ publicId: string; password: string }>(`/users/${publicId}/reset-password`, {
      method: 'POST',
      body: { ...(password ? { password } : {}) },
    }),
  adminAvatarUrl: (publicId: string) => apiBlobUrl(`/users/${publicId}/avatar`),
  suspend: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PUT', body: { status: 'suspended', reason } }),
  activate: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PUT', body: { status: 'active', reason } }),
  /** Fiche utilisateur (5.1) -- le titulaire modifie ses informations ; seul l'envoi est modifié */
  updateMe: (body: UpdateProfileInput) => apiRequest<Partial<UserProfile>>('/users/me', { method: 'PATCH', body }),
  /** Suppression de son propre compte (client/entreprise/vendeur), confirmée par mot de passe. */
  deleteMe: (password: string) =>
    apiRequest<{ deleted: boolean }>('/users/me', { method: 'DELETE', body: { password } }),
  /** Photo de profil : Téléversement (< 3 Mo, images), lecture privé, suppression */
  uploadAvatar: (file: File) => apiUpload<{ publicId: string }>('/users/me/avatar', file),
  removeAvatar: () => apiRequest<{ removed: boolean }>('/users/me/avatar', { method: 'DELETE' }),
  /** Lecture privé de la photo avec jeton Bearer (aucune URL publique, 17.5) */
  avatarUrl: () => apiBlobUrl('/users/me/avatar'),
  /** Justificatifs du titulaire : pièce d'identité et justificatif de domicile. */
  documents: () => apiRequest<UserDocument[]>('/users/me/documents'),
  uploadDocument: (file: File, documentType: UserDocumentType) =>
    apiUpload<UserDocument>('/users/me/documents', file, { documentType }),
  documentFileUrl: (publicId: string) => apiBlobUrl(`/users/me/documents/${publicId}/file`),
  /** Justificatif d'un utilisateur consulté par l'administrateur (gestion des comptes). */
  adminDocumentFileUrl: (userPublicId: string, documentPublicId: string) =>
    apiBlobUrl(`/users/${userPublicId}/documents/${documentPublicId}/file`),
  removeDocument: (publicId: string) =>
    apiRequest<{ removed: boolean }>(`/users/me/documents/${publicId}`, { method: 'DELETE' }),
  /** Changement d'adresse e-mail (5.1/5.2) : mot de passe actuel + code Reçu sur la nouvelle adresse */
  requestEmailChange: (currentPassword: string, newEmail: string) =>
    apiRequest<{ sent: boolean; pendingEmail?: string }>('/users/me/email/request', { method: 'POST', body: { currentPassword, newEmail } }),
  confirmEmailChange: (code: string) =>
    apiRequest<{ changed: boolean; email: string }>('/users/me/email/confirm', { method: 'POST', body: { code } }),
  roles: () => apiRequest<{ code: string; label: string }[]>('/roles'),
  permissions: () => apiRequest<{ code: string; description: string }[]>('/roles/permissions'),
};

/* ---------- demandes ---------- */
export const requestsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: RequestItem[]; total: number } | RequestItem[]>('/requests', { query: q }),
  get: (publicId: string) => apiRequest<RequestDetail>('/requests/' + publicId),
  create: (body: Record<string, unknown>) => apiRequest<RequestItem>('/requests', { method: 'POST', body }),
  cancel: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/requests/${publicId}/cancel`, { method: 'POST', body: { reason } }),
  /** Suppression définitive par un agent, confirmée par son mot de passe. */
  remove: (publicId: string, password: string) =>
    apiRequest<{ publicId: string; reference: string; deleted: boolean }>(`/requests/${publicId}`, {
      method: 'DELETE',
      body: { password },
    }),
  /** Affectation  un intern q.2/4.9 */
  assign: (publicId: string, agentPublicId: string, note?: string) =>
    apiRequest<RequestDetail>(`/requests/${publicId}/assign`, { method: 'PUT', body: { agentPublicId, note } }),
  /** Transitions contrôlées (3.5) : in_review / assigned / mission_created / closed / cancelled */
  setStatus: (publicId: string, status: string, reason?: string) =>
    apiRequest<RequestDetail>(`/requests/${publicId}/status`, { method: 'PATCH', body: { status, reason } }),
  /** Complétion du dossier par un agent habilité (informations manquantes). */
  update: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<RequestDetail>(`/requests/${publicId}`, { method: 'PATCH', body }),
  /** Pièce jointe ou image d'une demande (Scénario 1) — multipart, stockage privé. */
  uploadAttachment: (publicId: string, file: File) =>
    apiUpload<{ filePublicId: string; originalName: string; mimeType: string }>(
      `/requests/${publicId}/attachments`,
      file,
    ),
  /** Téléchargement contrôlé d'une pièce jointe de la demande. */
  downloadAttachment: (publicId: string, filePublicId: string, fallbackName: string) =>
    apiDownload(`/requests/${publicId}/attachments/${filePublicId}`, fallbackName),
  /** Aperçu privé d'une pièce jointe (image ou PDF) via le jeton de session. */
  attachmentUrl: (publicId: string, filePublicId: string) =>
    apiBlobUrl(`/requests/${publicId}/attachments/${filePublicId}`),
  /** Circuit de validation agent → opérations → finance. */
  getWorkflow: (publicId: string) =>
    apiRequest<RequestWorkflow>(`/requests/${publicId}/workflow`),
  submitWorkflow: (
    publicId: string,
    body: {
      stage: WorkflowStage;
      action: 'transmit' | 'validate' | 'reject' | 'return' | 'examine';
      note?: string;
      /** Signature nominative : nom et prénom de l'agent. */
      signatureName?: string;
      /** Signature dessinée (PNG en data URL), validée dans une zone dédiée. */
      signatureImage?: string;
    },
  ) =>
    apiRequest<{ publicId: string; stage: WorkflowStage; action: string; signatureHash: string; status: string; nextStage: WorkflowStage | null; returned?: boolean }>(
      `/requests/${publicId}/workflow`,
      { method: 'POST', body },
    ),
};

export type WorkflowStage = 'agent_review' | 'ops_review' | 'finance_review';

export interface RequestWorkflowStep {
  stage: WorkflowStage;
  stageLabel: string;
  action: 'transmit' | 'validate' | 'reject' | 'return' | 'examine';
  note?: string | null;
  signatureHash: string;
  signatureName?: string | null;
  signatureImage?: string | null;
  actorPublicId: string;
  actorName?: string | null;
  createdAt: string;
}

export interface RequestWorkflow {
  publicId: string;
  status: string;
  nextStage: WorkflowStage | null;
  nextStageLabel: string | null;
  rejected: boolean;
  examining?: boolean;
  steps: RequestWorkflowStep[];
}

export interface RequestAttachment {
  publicId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface RequestDetail extends RequestItem {
  missions?: {
    publicId: string;
    status: string;
    amount: number;
    providerPublicId?: string | null;
    providerName?: string | null;
    commissionRateBp?: number | null;
  }[];
  history?: {
    id: number;
    fromStatus: string | null;
    toStatus: string;
    reason?: string | null;
    createdAt: string;
    actorName?: string | null;
    actorPublicId?: string | null;
  }[];
  attachments?: RequestAttachment[];
  /** Circuit de validation réel (agent → opérations → finance). */
  workflow?: RequestWorkflow | null;
}

/* ---------- prestataires & catalogue ---------- */

export interface ProviderRow {
  public_id: string;
  first_name?: string | null;
  last_name?: string | null;
  business_name?: string | null;
  legal_name?: string | null;
  bio?: string | null;
  years_experience?: number | null;
  status?: string;
  kyc_status?: string | null;
  /** Secteurs et sous-secteurs du prestataire, séparés par « · ». */
  specialties?: string | null;
  service_areas?: string | null;
  city?: string | null;
  zone?: string | null;
  work_mode?: string | null;
  country?: string | null;
  professional_title?: string | null;
  availability?: 'available' | 'busy' | 'unavailable' | string | null;
  qualifications?: string[];
  payout_mtn_number?: string | null;
  payout_airtel_number?: string | null;
}

export interface ProviderProfile {
  publicId: string;
  firstName?: string | null;
  lastName?: string | null;
  businessName?: string | null;
  legalName?: string | null;
  bio?: string | null;
  yearsExperience?: number | null;
  status: string;
  accountType: string;
  kycStatus?: string | null;
  specialties: { id: number; name: string; slug: string; sector?: string | null }[];
  serviceAreas: string[];
  address?: string | null;
  city?: string | null;
  zone?: string | null;
  availability?: string | null;
  professional?: ProviderProfessional | null;
  extraSkills?: string[];
  payoutMtnNumber?: string | null;
  payoutAirtelNumber?: string | null;
}

/** Informations professionnelles complémentaires (profil prestataire). */
export interface ProviderProfessional {
  professionalTitle?: string | null;
  qualifications?: string[];
  certifications?: string[];
  trainings?: string[];
  experiences?: string[];
  achievements?: string | null;
  availability?: 'available' | 'busy' | 'unavailable' | null;
}

export interface ProviderMeResponse {
  profile: {
    legal_name: string | null; bio: string | null; years_experience: number | null; status: string;
    payout_mtn_number?: string | null; payout_airtel_number?: string | null;
  } | null;
  specialties: { id: number; name: string; slug: string; sector?: string | null }[];
  serviceAreas: { id: number; area_name: string }[];
  eligibility: { eligible: boolean; reasons?: string[] };
  user: {
    publicId: string;
    firstName: string | null;
    lastName: string | null;
    businessName: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    zone: string | null;
    createdAt?: string;
  } | null;
  professional: ProviderProfessional;
  extraSkills: string[];
}

export interface ProviderDirectoryResponse {
  items: ProviderRow[];
  sectors: { id: number; name: string; subsectors: { id: number; name: string }[] }[];
  total: number;
}

export interface ReviewDoc {
  publicId: string;
  rating: number;
  comment?: string;
  status: string;
  createdAt: string;
  authorType?: string;
}

export const reviewsApi = {
  reviewsFor: (publicId: string): Promise<{ items: ReviewDoc[] }> =>
    apiRequest<{ items: ReviewDoc[] }>(`/providers/${publicId}/reviews`, { method: 'GET' }).then((m) => ({ items: Array.isArray(m?.items) ? m.items : [] })),
  addReview: (publicId: string, rating: number, comment?: string): Promise<unknown> =>
    apiRequest<unknown>(`/providers/${publicId}/reviews`, { method: 'POST', body: { rating, comment } }),
};

export const profileApi = {
  me: (): Promise<{ public_id: string; first_name?: string | null; last_name?: string | null; business_name?: string | null; email?: string | null; phone?: string | null; address?: string | null; kyc_status?: string | null; profile_photo?: string | null; availability?: string | null }> =>
    apiRequest<unknown>('/users/me', { method: 'GET' }).then((r) => r as { public_id: string; first_name?: string | null; last_name?: string | null; business_name?: string | null; email?: string | null; phone?: string | null; address?: string | null; kyc_status?: string | null; profile_photo?: string | null; availability?: string | null }),
  update: (payload: { availability?: string }): Promise<unknown> =>
    apiRequest<unknown>('/users/me', { method: 'PATCH', body: payload }),
  changePassword: (current: string, password: string): Promise<unknown> =>
    apiRequest<unknown>('/auth/password/change', { method: 'POST', body: { currentPassword: current, password } }),
  uploadProof: (file: File): Promise<unknown> =>
    apiUpload<unknown>('/users/me/documents', file, { documentType: 'identity_document' }),
};

export const providersApi = {
  me: () => apiRequest<unknown>('/providers/me', { method: 'GET' }),
  updateMe: (body: Record<string, unknown>) => apiRequest<unknown>('/providers/me', { method: 'PUT', body }),
  /** Annuaire des prestataires avec recherche par nom et filtres secteur/sous-secteur.
   *  Réponse réelle: { items, sectors, total } (module backend des prestataires). */
  list: (q?: ListQuery) => apiRequest<ProviderDirectoryResponse>('/providers', { query: q }),
  /** Recherche combinée : nom + secteur + sous-secteur (client, opérations, administrateur). */
  search: (filters: ListQuery) => apiRequest<ProviderDirectoryResponse>('/providers', { query: filters }),
  /** Fiche publique d'un prestataire (consultation du profil). */
  profile: (publicId: string) => apiRequest<ProviderProfile>(`/providers/${publicId}`),
  eligibility: (publicId: string) => apiRequest<{ eligible: boolean; reasons?: string[] }>(`/providers/${publicId}/eligibility`),
  realizations: () => apiRequest<{ realizations: { id: number; title: string; description: string | null; photoFileId: string | null; createdAt: string }[] }>('/providers/me/realizations'),
  addRealization: (title: string, description: string | undefined, file: File | null) =>
    file
      ? apiUpload<{ id: number; title: string; description: string | null; photoFileId: string | null }>('/providers/me/realizations', file, { title, ...(description ? { description } : {}) })
      : apiRequest<{ id: number; title: string; description: string | null; photoFileId: string | null }>('/providers/me/realizations', { method: 'POST', body: { title, ...(description ? { description } : {}) } }),
  deleteRealization: (id: number) => apiRequest<unknown>(`/providers/me/realizations/${id}`, { method: 'DELETE' }),
};

/** Fiche publique d'un prestataire — vitrine accessible sans connexion.
 *  Aucune coordonnée personnelle n'est exposée par le serveur. */
export interface PublicProvider {
  publicId: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  legalName: string | null;
  bio: string | null;
  yearsExperience: number | null;
  city: string | null;
  zone: string | null;
  avatarUrl: string | null;
  specialties: { id: number; name: string; slug: string; sector: string | null }[];
  serviceAreas: string[];
  professional: {
    professionalTitle?: string | null;
    qualifications?: string[];
    certifications?: string[];
    trainings?: string[];
    experiences?: string[];
    achievements?: string | null;
    availability?: 'available' | 'busy' | 'unavailable' | null;
  };
  extraSkills: string[];
  /** Moyenne des avis clients publiés (missions terminées) — null si aucun avis. */
  averageRating?: number | null;
  reviewCount?: number;
  realizations?: { id: number; title: string; description: string | null; photoUrl: string }[];
}

/** Avis client publié sur un prestataire (mission réellement terminée). */
export interface ProviderReview {
  publicId: string;
  clientName: string;
  rating: number;
  comment: string;
  providerReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export const publicProvidersApi = {
  /** Avis publiés d'un prestataire + moyenne (visiteurs). */
  reviews: (publicId: string) =>
    apiRequest<{ items: ProviderReview[]; averageRating: number | null; reviewCount: number }>(`/providers/public/${publicId}/reviews`),
  /** Publier un avis (client ayant une mission terminée avec ce prestataire). */
  addReview: (publicId: string, payload: { rating: number; comment?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/providers/public/${publicId}/reviews`, { method: 'POST', body: payload }),
  /** Annuaire public : prestataires actifs dont le KYC est validé. */
  list: (filters: { q?: string; sector?: string; city?: string } = {}) =>
    apiRequest<{ items: PublicProvider[]; sectors: { id: number; name: string; subsectors: { id: number; name: string }[] }[]; total: number }>(
      '/providers/public',
      { query: filters },
    ),
  /** Fiche publique d'un prestataire (sans numéro personnel). */
  profile: (publicId: string) => apiRequest<PublicProvider>(`/providers/public/${publicId}`),
};

/* ---------- publications produits des vendeurs (5.1) ---------- */
export type ProductOwnership = 'personal' | 'shop' | 'other';

export interface ProductItem {
  publicId: string;
  name: string;
  brand?: string | null;
  description: string;
  /** Visuel de l'annonce (image téléversée ou image du catalogue). */
  imageUrl?: string | null;
  priceFcfa: number;
  /** Prix promotionnel facultatif : le prix initial reste affiché barré. */
  promoPriceFcfa?: number | null;
  /** Origine du bien déclarée par le vendeur. */
  ownership?: ProductOwnership;
  status: string;
  /** Motif de la décision de l’administrateur (retour au vendeur). */
  reviewReason?: string | null;
  reviewedAt?: string | null;
  /** Sous-catégorie du catalogue (migration 028) -- ex. : électricité, Plomberie. */
  categoryId?: number | null;
  categoryName?: string | null;
  parentCategoryName?: string | null;
  /** Galerie : la photo principale reste imageUrl. */
  gallery?: string[];
  stockQuantity?: number;
  lowStockThreshold?: number;
  availability?: 'in_stock' | 'out_of_stock';
  deliveryMode?: 'home' | 'pickup' | 'both' | null;
  deliveryDetails?: string | null;
  /** Nombre de ventes confirmées rattachées à ce produit. */
  salesCount?: number;
  /** Note moyenne des avis publiés (0 si aucun). */
  averageRating?: number;
  /** Nombre d'avis publiés. */
  reviewCount?: number;
  createdAt?: string;
  seller?: { publicId: string; name: string; accountType?: string; city?: string | null; zone?: string | null };
}

export interface ProductInput {
  name: string;
  brand?: string | null;
  description: string;
  priceFcfa: number;
  promoPriceFcfa?: number | null;
  imageUrl?: string;
  gallery?: string[];
  categoryId?: number;
  ownership?: ProductOwnership;
  stockQuantity?: number;
  lowStockThreshold?: number;
  availability?: 'in_stock' | 'out_of_stock';
  deliveryMode?: 'home' | 'pickup' | 'both' | null;
  deliveryDetails?: string | null;
  /** Enregistrement en brouillon (au lieu de la soumission pour validation). */
  draft?: boolean;
  /** Vendeur propriétaire — renseigné par l'administrateur uniquement. */
  ownerPublicId?: string;
}

export interface ProductContact {
  publicId: string;
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
}

export interface ProductSale {
  publicId: string;
  productName: string;
  productPublicId: string | null;
  productImageUrl?: string | null;
  sellerPublicId: string;
  sellerName: string;
  buyerName: string;
  buyerPhone?: string | null;
  buyerEmail?: string | null;
  saleAmountFcfa: number;
  commissionRatePct: number;
  commissionAmountFcfa: number;
  netSellerFcfa: number;
  categoryName?: string | null;
  parentCategoryName?: string | null;
  status: string;
  soldAt: string;
}

export interface ProductOrder {
  publicId: string;
  productPublicId?: string | null;
  productName: string;
  productImageUrl?: string | null;
  sellerPublicId: string;
  sellerAvatarUrl?: string | null;
  sellerName: string;
  reviewPublicId?: string | null;
  reviewRating?: number | null;
  reviewComment?: string | null;
  reviewReply?: string | null;
  buyerPublicId?: string;
  buyerName?: string;
  quantity: number;
  unitPriceFcfa?: number;
  totalAmountFcfa: number;
  commissionRatePct: number;
  commissionAmountFcfa: number;
  netSellerFcfa: number;
  buyerPhone?: string | null;
  preference?: string | null;
  status: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductReview {
  publicId: string;
  productPublicId?: string;
  productName?: string;
  sellerPublicId?: string;
  sellerName?: string;
  buyerPublicId?: string;
  buyerName: string;
  productImageUrl?: string | null;
  sellerAvatarUrl?: string | null;
  orderPublicId?: string | null;
  orderQuantity?: number | null;
  orderStatus?: string | null;
  receivedAt?: string | null;
  rating: number;
  comment: string;
  vendorReply?: string | null;
  repliedAt?: string | null;
  status: string;
  createdAt: string;
}

export const productsApi = {
  /** Catégories de PRODUITS (six principales et leurs sous-catégories). */
  categories: () => apiRequest<CatalogNode[]>('/products/categories'),
  /** Vitrine PUBLIQUE de la page de présentation (visiteur, aucune connexion). */
  publicShowcase: (q?: string) =>
    apiRequest<ProductItem[]>('/products/public', { query: q ? { q } : undefined }),
  /** Catalogue visible par tout compte connecté (dont le client) -- APPROUVÉS uniquement. */
  list: (q?: string) =>
    apiRequest<ProductItem[]>('/products', { query: q ? { q } : undefined }),
  /** Catalogue exposé en temps réel : les images des vendeurs doivent apparaître
   *  soit via l'API, soit par le mode explore (pas de liste mémorisée côté client).
   *  Le mode explore récupère chaque visuel via apiRequest afin d'utiliser la
   *  résolution d'URL de client.ts et de prendre en compte les images publiées mise à
   *  jour par l'admin (getOneProductPicture). */
  listLive: (q?: string) => apiRequest<ProductItem[]>('/products', { query: q ? { q } : undefined }),
  /** File de validation de l'administrateur (publications en attente / rejetés). */
  listForReview: (status: 'pending_review' | 'rejected' | 'published') =>
    apiRequest<ProductItem[]>('/products', { query: { status } }),
  /** Publications du vendeur connecté (y compris en attente / rejetés). */
  mine: () => apiRequest<ProductItem[]>('/products', { query: { mine: '1' } }),
  create: (body: ProductInput) =>
    apiRequest<{ publicId: string; status: string }>('/products', { method: 'POST', body }),
  update: (publicId: string, body: ProductInput) =>
    apiRequest<{ updated: boolean }>(`/products/${publicId}`, { method: 'PUT', body }),
  /** Téléversement du visuel de l'annonce (PNG, JPEG ou WebP, 5 Mo max). */
  uploadImage: (file: File) => apiUpload<{ imageUrl: string }>('/products/image', file),
  /** Coordonnées directes du vendeur d'une annonce publiée. */
  contact: (publicId: string) => apiRequest<ProductContact>(`/products/${publicId}/contact`),
  /** Ventes issues de la mise en relation (vendeur : les siennes ; finance : toutes). */
  sales: () => apiRequest<ProductSale[]>('/products/sales'),
  /** Commandes produits passées par les clients (vendeur : les siennes ; finance : toutes). */
  orders: () => apiRequest<ProductOrder[]>('/products/orders'),
  ordersMine: () => apiRequest<ProductOrder[]>('/products/orders/mine'),
  createOrder: (publicId: string, body: { quantity: number; phone: string; preference?: string }) =>
    apiRequest<{ publicId: string; status: string; totalAmountFcfa: number; commissionRatePct: number; commissionAmountFcfa: number; netSellerFcfa: number }>(
      `/products/${publicId}/orders`,
      { method: 'POST', body },
    ),
  updateOrderStatus: (publicId: string, status: string) =>
    apiRequest<{ publicId: string; status: string }>(`/products/orders/${publicId}/status`, { method: 'PATCH', body: { status } }),
  reviews: () => apiRequest<ProductReview[]>('/products/reviews'),
  reviewsMine: () => apiRequest<ProductReview[]>('/products/reviews/mine'),
  productReviews: (publicId: string) => apiRequest<ProductReview[]>(`/products/${publicId}/reviews`),
  createReview: (publicId: string, body: { rating: number; comment?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/products/${publicId}/reviews`, { method: 'POST', body }),
  replyReview: (publicId: string, reply: string) =>
    apiRequest<{ publicId: string; replied: boolean }>(`/products/reviews/${publicId}/reply`, { method: 'POST', body: { reply } }),
  updateReview: (publicId: string, body: { rating?: number; comment?: string }) =>
    apiRequest<{ publicId: string; updated: boolean }>(`/products/reviews/${publicId}`, { method: 'PATCH', body }),
  deleteReview: (publicId: string) =>
    apiRequest<{ publicId: string; deleted: boolean }>(`/products/reviews/${publicId}`, { method: 'DELETE' }),
  declareCommissionPayment: (body: { amount: number; method: 'mtn_momo' | 'airtel_money'; externalReference?: string; proofFileId?: string }) =>
    apiRequest<{ publicId: string; status: string }>('/products/commissions/payments', { method: 'POST', body }),
  /** Export PDF de la liste des produits, filtres appliqués compris. */
  exportMinePdf: (filters: {
    q?: string;
    categoryId?: number;
    subCategoryId?: number;
    status?: string;
    stock?: string;
  } = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.categoryId) params.set('categoryId', String(filters.categoryId));
    if (filters.subCategoryId) params.set('subCategoryId', String(filters.subCategoryId));
    if (filters.status) params.set('status', filters.status);
    if (filters.stock) params.set('stock', filters.stock);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return apiDownload(`/products/mine.pdf${suffix}`, 'mes-produits.pdf');
  },
  recordSale: (publicId: string, body: {
    saleAmountFcfa: number;
    buyerName: string;
    buyerPhone?: string;
    buyerEmail?: string;
    commissionRatePct?: number;
  }) => apiRequest<{
    publicId: string;
    saleAmountFcfa: number;
    commissionRatePct: number;
    commissionAmountFcfa: number;
    netSellerFcfa: number;
  }>(`/products/${publicId}/sales`, { method: 'POST', body }),
  /** Décision de validation de l'administrateur principal. */
  review: (publicId: string, body: { action: 'approve' | 'reject'; reason?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/products/${publicId}/review`, { method: 'POST', body }),
  remove: (publicId: string, password?: string) =>
    apiRequest<{ deleted: boolean }>(`/products/${publicId}`, { method: 'DELETE', body: password ? { password } : undefined }),
};

export interface CatalogNode {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  children: CatalogNode[];
}

export const catalogApi = {
  sectors: () => apiRequest<CatalogNode[]>('/categories'),
  /** Administration des secteurs sans modification du code (7.1) */
  create: (body: { name: string; description?: string; parentId?: number | null; status?: 'active' | 'inactive' }) =>
    apiRequest<{ id: number; slug: string }>('/categories', { method: 'POST', body }),
  update: (id: number, body: { name?: string; description?: string; status?: 'active' | 'inactive' }) =>
    apiRequest<{ id: number; updated: boolean }>(`/categories/${id}`, { method: 'PATCH', body }),
  remove: (id: number, password?: string) => apiRequest<{ id: number; deleted: boolean }>(`/categories/${id}`, { method: 'DELETE', body: password ? { password } : undefined }),
};

/* ---------- Exports PDF / Excel (12/20) ---------- */
/** L'interface n'expose que PDF et Excel ; permission export.run vérifiée côté serveur. */
export type ExportResource = 'requests' | 'missions' | 'payments' | 'journal' | 'audit' | 'sales';
export const exportsApi = {
  download: (resource: ExportResource, format: 'pdf' | 'xlsx') => {
    const names: Record<ExportResource, string> = {
      requests: 'all-business-demandes',
      missions: 'all-business-missions',
      payments: 'all-business-paiements',
      journal: 'all-business-journal',
      audit: 'all-business-audit',
      sales: 'all-business-ventes',
    };
    return apiDownload(`/exports/${resource}.${format}`, `${names[resource]}.${format}`);
  },
  requests: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/requests.${format}`, `all-business-demandes.${format}`),
  missions: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/missions.${format}`, `all-business-missions.${format}`),
  payments: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/payments.${format}`, `all-business-paiements.${format}`),
  journal: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/journal.${format}`, `all-business-journal.${format}`),
  audit: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/audit.${format}`, `all-business-audit.${format}`),
  /** PDF du journal, strictement limité aux filtres affichés (jour / mois). */
  auditPdf: (filters?: { from?: string; to?: string }) => {
    const query = new URLSearchParams();
    if (filters?.from) query.set('from', filters.from);
    if (filters?.to) query.set('to', filters.to);
    const suffix = query.toString();
    return apiDownload(`/exports/audit.pdf${suffix ? `?${suffix}` : ''}`, 'all-business-audit.pdf');
  },
  sales: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/sales.${format}`, `all-business-ventes.${format}`),
};

/* ---------- KYC ---------- */
export interface KycCase {
  publicId: string;
  caseType?: string;
  status: KycStatus;
  currentVersion: number;
  decisionReason?: string | null;
  decidedAt?: string | null;
  userPublicId?: string;
  createdAt?: string;
  /* La file renvoie les colonnes SQL brutes (snake_case) : le frontend les normalisé. */
  public_id?: string;
  case_type?: string;
  current_version?: number;
  decision_reason?: string | null;
  user_public_id?: string;
  /* Titulaire affiché  l'agent KYC (4.8) -- champs SQL bruts du JOIN users */
  first_name?: string | null;
  last_name?: string | null;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  account_type?: string | null;
  /* Variante entreprise (6.2) */
  rccm?: string | null;
  niu?: string | null;
  /* Prise en charge par un agent du centre d'appel ( jamais une validation). */
  assigned_to?: number | null;
  assigned_agent_public_id?: string | null;
  assigned_agent_name?: string | null;
  resubmission_count?: number;
}

/**
 * Pièce jointe d'un dossier (vue possesseur ou examinateur).
 * Champs SQL bruts (snake_case) renvoys par les requêtes JOIN du backend.
 */
export interface KycDocument {
  id: number;
  version?: number;
  document_type: string;
  status: string;
  submitted_at?: string;
  file_public_id?: string | null;
  original_name?: string | null;
}

/** Dossier renvoyé par GET /kyc/me : le service renvoie un TABLEAU (5 derniers) */
export interface MyKycCase {
  publicId: string;
  caseType: string;
  status: KycStatus;
  version: number;
  resubmissionCount?: number;
  decisionReason?: string | null;
  decidedAt?: string | null;
  updatedAt?: string;
  rccm?: string | null;
  niu?: string | null;
  identity?: {
    documentType?: string;
    documentNumber?: string;
    issuedAt?: string;
    expiresAt?: string;
    country?: string;
    city?: string;
    address?: string;
  } | null;
  documents: KycDocument[];
}

export interface KycCaseDetail extends KycCase {
  documents: KycDocument[];
  decisions: { version: number; decision: string; reason: string | null; created_at: string; decided_by_public_id: string }[];
  observations?: { id: number; version: number; note: string; created_at: string; author_public_id: string }[];
  rccm?: string | null;
  niu?: string | null;
  assignedTo?: number | null;
  assignedAgent?: { publicId: string; name: string | null } | null;
  takenInCharge?: boolean;
  holder?: {
    publicId: string;
    name: string;
    businessName?: string | null;
    email?: string | null;
    phone?: string | null;
    accountType?: string | null;
  } | null;
}

export const kycApi = {
  submit: (body: Record<string, unknown>) => apiRequest<{ publicId: string }>('/kyc/submit', { method: 'POST', body }),
  /** Renvoie les dossiers du compte connecté (tableau), avec pièces jointes */
  me: () => apiRequest<MyKycCase[]>('/kyc/me'),
  /** Reprise d'un dossier rejeté : prépare une nouvelle version, notifie l'agent. */
  resume: (publicId: string) =>
    apiRequest<{ caseId: string; previousVersion: number; resubmissionCount: number; remainingAttempts: number }>(
      `/kyc/cases/${publicId}/resume`,
      { method: 'POST', body: {} },
    ),
  /** File d’examen : filtres statut + type de compte (4.8) */
  queue: (q?: ListQuery) => apiRequest<{ items: KycCase[]; total: number } | KycCase[]>('/kyc/queue', { query: q }),
  case: (publicId: string) => apiRequest<KycCaseDetail>(`/kyc/cases/${publicId}`),
  decide: (publicId: string, decision: string, reason?: string) =>
    apiRequest<{ caseId: string; status: string }>(`/kyc/cases/${publicId}/decision`, { method: 'POST', body: { decision, reason } }),
  /** Prise en charge d'un dossier par l'agent — ne vaut ni validation ni rejet. */
  takeCharge: (publicId: string) =>
    apiRequest<{ caseId: string; assignedTo: string; takenInCharge: boolean }>(`/kyc/cases/${publicId}/take-charge`, { method: 'POST', body: {} }),
  /** Observation interne de l'examinateur — ne change pas le statut du dossier. */
  observe: (publicId: string, note: string) =>
    apiRequest<{ caseId: string; version: number }>(`/kyc/cases/${publicId}/observations`, { method: 'POST', body: { note } }),
  /** POST /kyc/documents -- multipart ; renvoie l'id public du fichier stocké (6.5) */
  uploadDocument: (file: File, purpose: 'kyc' | 'payment_proof' | 'mission_evidence') =>
    apiUpload<{ filePublicId: string }>('/kyc/documents', file, { purpose }),
  /** GET /kyc/files/:id -- Accès contrôlé + journalisé (4.8) */
  downloadFile: (filePublicId: string, fallbackName: string) => apiDownload(`/kyc/files/${filePublicId}`, fallbackName),
};

/* ---------- missions ---------- */
export interface MissionOrderRow {
  orderId: number;
  version: number;
  sentAt?: string | null;
  agentSignerName?: string | null;
  agentSignedAt?: string | null;
  providerSignerName?: string | null;
  providerSignedAt?: string | null;
  providerSignatureImage?: string | null;
  opsSignatureImage?: string | null;
  opsVerifiedAt?: string | null;
  opsSignerName?: string | null;
  opsSignedAt?: string | null;
  financeSubmittedAt?: string | null;
  financeValidatorName?: string | null;
  financeValidatedAt?: string | null;
  financeDecision?: string | null;
  publicId: string;
  title: string;
  status: string;
  amount: number;
  depositAmount?: number;
  commissionRatePct: number;
  createdAt?: string;
  providerFirstName?: string | null;
  providerLastName?: string | null;
  clientFirstName?: string | null;
  clientLastName?: string | null;
}

export interface MissionOrderZone {
  key: string;
  label: string;
  x: number;
  y: number;
  width: number;
  size: number;
  align: 'left' | 'right' | 'center';
}

export interface MissionOrderTemplate {
  intro: string;
  paymentTerms: string;
  obligations: string;
  startConditions: string;
  closureConditions: string;
  incidentTerms: string;
  footerNote: string;
  agentBlockTitle: string;
  agentSignatureLabel: string;
  providerBlockTitle: string;
  providerSignatureLabel: string;
  /** Photo du modèle importé (data URL), utilisée comme fond et structure du PDF. */
  importedImage?: string | null;
  importedImageName?: string | null;
  /** Rubriques reconnues et emplacements des informations sur le modèle. */
  importedZones?: MissionOrderZone[] | null;
  importedWidth?: number | null;
  importedHeight?: number | null;
}

export interface MissionOrderStatus {
  order: MissionDetail['orders'][number] | null;
  missing: string[];
  steps: {
    agentSigned: boolean;
    sent: boolean;
    providerSigned: boolean;
    opsVerified: boolean;
    opsSigned: boolean;
    financeSubmitted: boolean;
    financeValidated: boolean;
  };
}

export const missionsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: MissionDetail[]; total: number } | MissionDetail[]>('/missions', { query: q }),
  get: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}`),
  orders: () => apiRequest<MissionOrderRow[]>('/missions/orders'),
  create: (body: Record<string, unknown>) => apiRequest<MissionDetail>('/missions', { method: 'POST', body }),
  sendOrder: (publicId: string, signatureName: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/send-order`, { method: 'POST', body: { signatureName } }),
  respond: (publicId: string, decision: 'accept' | 'decline', reason?: string, signatureName?: string, signatureImage?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/respond`, {
      method: 'POST',
      body: {
        decision,
        reason,
        ...(signatureName ? { signatureName } : {}),
        ...(signatureImage ? { signatureImage } : {}),
      },
    }),
  /** Signature électronique (nom + tracé) du prestataire + acceptation de l'ordre. */
  signAndAccept: (publicId: string, signatureName: string, signatureImage?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/respond`, {
      method: 'POST',
      body: { decision: 'accept', signatureName, ...(signatureImage ? { signatureImage } : {}) },
    }),
  /** Export PDF de l'activité du prestataire (missions, signatures, incidents, reversements). */
  activityPdf: (filters?: { from?: string; to?: string }) => {
    const params = new URLSearchParams();
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    const suffix = params.toString();
    return apiDownload(`/missions/activity.pdf${suffix ? `?${suffix}` : ''}`, 'all-business-activite-prestataire.pdf');
  },
  /** Modèle d'ordre de mission modifiable (responsable des opérations). */
  orderTemplate: () => apiRequest<MissionOrderTemplate>('/missions/order-template'),
  updateOrderTemplate: (content: MissionOrderTemplate) =>
    apiRequest<{ id: number; content: MissionOrderTemplate }>('/missions/order-template', {
      method: 'PUT',
      body: { ...content, importedImage: undefined, importedImageName: undefined },
    }),
  downloadOrderTemplateWord: () => apiDownload('/missions/order-template/word', 'modele-ordre-mission-all-business.doc'),
  /** Export Word .docx réel. */
  downloadOrderTemplateDocx: () => apiDownload('/missions/order-template/docx', 'modele-ordre-mission-all-business.docx'),
  /** Export PDF du modèle. */
  downloadOrderTemplatePdf: () => apiDownload('/missions/order-template/pdf', 'modele-ordre-mission-all-business.pdf'),
  /** Nouveau modèle à partir d'une photo transcrite dans le document. */
  importOrderTemplateImage: (file: File) =>
    apiUpload<{
      id: number;
      importedImageName: string;
      importedWidth?: number | null;
      importedHeight?: number | null;
      zones?: MissionOrderZone[];
      content: MissionOrderTemplate;
    }>('/missions/order-template/import', file),
  /** État réel du circuit de signature (vérification, manques du dossier). */
  orderStatus: (publicId: string) =>
    apiRequest<MissionOrderStatus>(`/missions/${publicId}/order/status`),
  verifyOrderSignature: (publicId: string) =>
    apiRequest<MissionOrderStatus & { id: number }>(`/missions/${publicId}/order/verify`, { method: 'POST' }),
  signOrderByOperations: (publicId: string, signatureName: string, signatureImage?: string) =>
    apiRequest<MissionDetail['orders'][number]>(`/missions/${publicId}/order/ops-sign`, {
      method: 'POST',
      body: { signatureName, ...(signatureImage ? { signatureImage } : {}) },
    }),
  reassignProvider: (publicId: string, providerPublicId: string, reason?: string) =>
    apiRequest<{ publicId: string; providerPublicId: string; providerName: string }>(`/missions/${publicId}/provider`, {
      method: 'PATCH',
      body: { providerPublicId, ...(reason ? { reason } : {}) },
    }),
  submitOrderToFinance: (publicId: string) =>
    apiRequest<MissionDetail['orders'][number]>(`/missions/${publicId}/order/finance-submit`, { method: 'POST', body: {} }),
  updateMissionDetails: (
    publicId: string,
    body: { title?: string; description?: string; location?: string; startDate?: string | null; endDate?: string | null },
  ) => apiRequest<{ publicId: string; updated: boolean }>(`/missions/${publicId}/details`, { method: 'PATCH', body }),
  returnOrderForCorrection: (publicId: string, reason: string) =>
    apiRequest<MissionDetail['orders'][number]>(`/missions/${publicId}/order/return`, {
      method: 'POST',
      body: { reason },
    }),
  validateOrderFinance: (publicId: string, decision: 'approve' | 'reject', reason?: string, signatureName?: string, signatureImage?: string) =>
    apiRequest<MissionDetail['orders'][number]>(`/missions/${publicId}/order/finance-validate`, {
      method: 'POST',
      body: {
        decision,
        ...(reason ? { reason } : {}),
        ...(signatureName ? { signatureName } : {}),
        ...(signatureImage ? { signatureImage } : {}),
      },
    }),
  removeOrderTemplateImage: () =>
    apiRequest<{ id: number; content: MissionOrderTemplate }>('/missions/order-template/import', { method: 'DELETE' }),
  /** Historique : suppression d'une ligne ou de tout l'historique (supervision). */
  deleteHistory: (publicId: string, historyId?: number) =>
    apiRequest<{ deleted: number }>(`/missions/${publicId}/history${historyId ? `/${historyId}` : ''}`, { method: 'DELETE' }),
  deleteRequestHistory: (publicId: string, historyId?: number) =>
    apiRequest<{ deleted: number }>(`/requests/${publicId}/history${historyId ? `/${historyId}` : ''}`, { method: 'DELETE' }),
  start: (publicId: string, note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/start`, { method: 'POST', body: note ? { note } : {} }),
  addEvidence: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<unknown>(`/missions/${publicId}/evidences`, { method: 'POST', body }),
  end: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/end`, { method: 'POST', body: {} }),
  confirm: (publicId: string, outcome: 'confirmed' | 'issue', note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/confirm`, { method: 'POST', body: { outcome, note } }),
  close: (publicId: string, note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/close`, { method: 'POST', body: note ? { note } : {} }),
  /** Suspension, reprise, annulation ou clôture contrôlée (opérations). */
  changeStatus: (publicId: string, status: 'on_hold' | 'cancelled' | 'closed' | 'in_progress', reason?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/status`, { method: 'PATCH', body: { status, reason } }),
  /** Ordre de mission PDF signé ALL BUSINESS (scénario 3). */
  downloadOrderPdf: (publicId: string) =>
    apiDownload(`/missions/${publicId}/order.pdf`, `ordre-mission-${publicId}.pdf`),
};

/* ---------- paiements ---------- */
export type PaymentRequestChoice = 'half' | 'full' | 'balance';
export type PaymentRequestStatus = 'requested' | 'proof_submitted' | 'confirmed' | 'rejected';

export interface ClientPaymentRequest {
  publicId: string;
  choice: PaymentRequestChoice;
  amount: number;
  status: PaymentRequestStatus;
  transactionReference?: string | null;
  note?: string | null;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  missionPublicId?: string;
  missionTitle?: string | null;
  missionAmount?: number;
  depositAmount?: number;
  missionStatus?: string;
  clientName?: string | null;
  clientPublicId?: string | null;
  proofFilePublicId?: string | null;
  proofFileName?: string | null;
  paymentPublicId?: string | null;
  receiptReference?: string | null;
}

export interface PaymentInstructions {
  mtnMoneyNumber: string;
  airtelMoneyNumber: string;
  instructions: string;
}

export const paymentsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: PaymentItem[]; total: number } | PaymentItem[]>('/payments', { query: q }),
  instructions: () => apiRequest<PaymentInstructions>('/payments/instructions'),
  updateInstructions: (body: { mtnMoneyNumber: string; airtelMoneyNumber: string; instructions?: string }) =>
    apiRequest<PaymentInstructions>('/payments/instructions', { method: 'PUT', body }),
  requests: (q?: ListQuery) =>
    apiRequest<{ items: ClientPaymentRequest[]; total: number } | ClientPaymentRequest[]>('/payments/requests', { query: q }),
  createRequest: (body: { missionPublicId: string; choice: PaymentRequestChoice; note?: string }) =>
    apiRequest<{ publicId: string; status: string; amount: number; choice: PaymentRequestChoice }>(
      '/payments/requests',
      { method: 'POST', body },
    ),
  submitProof: (publicId: string, body: { proofFileId?: string; transactionReference?: string; note?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/payments/requests/${publicId}/proof`, {
      method: 'POST',
      body,
    }),
  downloadProof: (publicId: string, name: string) =>
    apiDownload(`/payments/requests/${publicId}/proof`, name),
  reviewRequest: (publicId: string, action: 'confirm' | 'reject', reason?: string) =>
    apiRequest<{ rejected: boolean; amount: number; receiptReference?: string }>(
      `/payments/requests/${publicId}/review`,
      { method: 'POST', body: { action, reason } },
    ),
  get: (publicId: string) => apiRequest<PaymentItem>(`/payments/${publicId}`),
  register: (body: Record<string, unknown>) =>
    apiRequest<PaymentItem & { receiptReference?: string }>('/payments', { method: 'POST', body }),
  validate: (publicId: string, action: 'approve' | 'reject', reason?: string) =>
    apiRequest<unknown>(`/payments/${publicId}/validate`, { method: 'POST', body: { action, reason } }),
  confirm: (publicId: string, note?: string) =>
    apiRequest<PaymentItem & { commissionAmount: number; receiptReference?: string }>(`/payments/${publicId}/confirm`, { method: 'POST', body: { mode: 'manual', note } }),
  fail: (publicId: string, reason: string) => apiRequest<unknown>(`/payments/${publicId}/fail`, { method: 'POST', body: { reason } }),
};

/* ---------- reversements ---------- */
export const payoutsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: PayoutItem[]; total: number } | PayoutItem[]>('/payouts', { query: q }),
  prepare: (body: Record<string, unknown>) => apiRequest<PayoutItem>('/payouts', { method: 'POST', body }),
  validate: (publicId: string, action: 'approve' | 'reject', reason?: string) =>
    apiRequest<unknown>(`/payouts/${publicId}/validate`, { method: 'POST', body: { action, reason } }),
  examine: (publicId: string) => apiRequest<unknown>(`/payouts/${publicId}/examine`, { method: 'POST', body: {} }),
  pay: (publicId: string, externalReference?: string) =>
    apiRequest<PayoutItem & { receiptReference?: string }>(`/payouts/${publicId}/pay`, {
      method: 'POST',
      body: externalReference ? { externalReference } : {},
    }),
  fail: (publicId: string, reason: string) => apiRequest<unknown>(`/payouts/${publicId}/fail`, { method: 'POST', body: { reason } }),
};

/* ---------- finance ---------- */
export const financeApi = {
  treasury: () => apiRequest<TreasuryAccount[]>('/finance/treasury'),
  journal: (q?: ListQuery) => apiRequest<{ items: JournalItem[]; total: number } | JournalItem[]>('/finance/journal', { query: q }),
  transfers: () => apiRequest<Record<string, unknown>[]>('/finance/transfers'),
  prepareTransfer: (body: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/finance/transfers', { method: 'POST', body }),
  validateTransfer: (publicId: string, action: 'approve' | 'reject', reason?: string) =>
    apiRequest<unknown>(`/finance/transfers/${publicId}/validate`, { method: 'POST', body: { action, reason } }),
  executeTransfer: (publicId: string) => apiRequest<unknown>(`/finance/transfers/${publicId}/execute`, { method: 'POST', body: {} }),
  reconcile: (body: Record<string, unknown>) => apiRequest<{ difference: number }>('/finance/reconciliations', { method: 'POST', body }),
  reconciliations: () => apiRequest<Record<string, unknown>[]>('/finance/reconciliations'),
  commissionRates: () => apiRequest<Record<string, unknown>[]>('/finance/commission-rates'),
  commissionRateModelPdf: (sector?: 'prestataires' | 'vendeurs') =>
    apiDownload(`/finance/commission-rates/model.pdf${sector ? `?sector=${sector}` : ''}`, `modele-bareme-${sector ?? 'tous'}.pdf`),
  commissionRateModelUrl: (sector?: 'prestataires' | 'vendeurs') =>
    apiBlobUrl(`/finance/commission-rates/model.pdf${sector ? `?sector=${sector}` : ''}`),
  createCommissionRate: (body: Record<string, unknown>) => apiRequest<unknown>('/finance/commission-rates', { method: 'POST', body }),
  updateCommissionRate: (id: number, body: Record<string, unknown>) =>
    apiRequest<unknown>(`/finance/commission-rates/${id}`, { method: 'PATCH', body }),
  deleteCommissionRate: (id: number) => apiRequest<unknown>(`/finance/commission-rates/${id}`, { method: 'DELETE' }),
  indicators: () => apiRequest<Record<string, unknown>>('/finance/indicators'),
};

export type ListQuery = Record<string, string | number | undefined>;

export interface ProductPicture { publicId: string; url: string; mime: string; updatedAt: string }

/** Uniquement les produits disponibles pour l'espace client (approuvés). */
export const productPicturesApi = {
  /** Tous les produits publics, images incluses */
  list: (q?: string) =>
    apiRequest<ProductItem[]>('/products', { query: q ? { q } : undefined }),
  /** Image brute publique d'un produit (pas de MIME, juste le visuel) */
  getOneProductPicture: (publicId: string) =>
    apiRequest<ProductPicture>(`/products/images/${publicId}`),
  /** Téléchargement proxy (notamment les images de la page de présentation) */
  getOneProductPictureFile: (publicId: string, fallbackName: string) =>
    apiDownload(`/products/images/${publicId}`, fallbackName),
};


/* ---------- reçus ---------- */
export const receiptsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: ReceiptItem[]; total: number } | ReceiptItem[]>('/receipts', { query: q }),
  verify: (reference: string) => apiRequest<{ valid: boolean; reference?: string; type?: string; status?: string; issuedAt?: string }>(`/receipts/verify/${reference}`),
  cancel: (reference: string, reason: string) => apiRequest<ReceiptItem>(`/receipts/${reference}/cancel`, { method: 'POST', body: { reason } }),
  downloadPdf: (reference: string) => apiDownload(`/receipts/${reference}/pdf`, `recu-${reference}.pdf`),
  viewUrl: (reference: string) => apiBlobUrl(`/receipts/${reference}/pdf`, 'application/pdf'),
  modelPdf: () => apiDownload('/receipts/model/pdf', 'modele-recu-all-business.pdf'),
  modelViewUrl: () => apiBlobUrl('/receipts/model/pdf', 'application/pdf'),
};

/* ---------- notifications & support ---------- */
export interface NotificationItem {
  id: number;
  event: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
  /** Page métier associée (demandes, dossier…). */
  link?: string | null;
  /** Conversation liée : permet d'ouvrir la messagerie et d'y répondre. */
  conversationPublicId?: string | null;
  /** Nom de l'expéditeur affiché dans la fenêtre de lecture. */
  senderLabel?: string | null;
  /** Identité de l'émetteur (client, agent, système). */
  senderPublicId?: string | null;
}

export interface SupportTicket {
  publicId?: string;
  reference?: string;
  subject: string;
  description?: string;
  status: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  clientPublicId?: string;
  clientName?: string;
  requestPublicId?: string | null;
  requestReference?: string | null;
  missionPublicId?: string | null;
  missionTitle?: string | null;
  attachmentFileId?: string | null;
  attachmentName?: string | null;
  resolution?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export const notificationsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: NotificationItem[]; total: number } | NotificationItem[]>('/notifications', { query: q }),
  ack: (id: number) => apiRequest<{ id: number; status: string }>(`/notifications/${id}/delivered`, { method: 'POST', body: {} }),
  /** Marquer UNE notification comme lue (action de ligne du panneau). */
  markRead: (id: number) => apiRequest<{ id: number; status: string }>(`/notifications/${id}/delivered`, { method: 'POST', body: {} }),
  /** Tout marquer comme lu (interface 01/11). */
  markAllRead: () => apiRequest<{ marked: number }>('/notifications/read-all', { method: 'POST', body: {} }),
  /** Corbeille du panneau : suppression d'une de MES notifications (01/11). */
  remove: (id: number) => apiRequest<{ deleted: boolean; id: number }>(`/notifications/${id}`, { method: 'DELETE' }),
  /** Réponse directe depuis une notification : le message rejoint la messagerie. */
  reply: (id: number, body: string) =>
    apiRequest<{ conversationPublicId: string; sent: boolean; id?: number }>(`/notifications/${id}/reply`, {
      method: 'POST',
      body: { body },
    }),
};

export interface ConversationParticipant {
  userId: number;
  publicId: string;
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  businessName?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  accountType?: string | null;
  isInternal: boolean;
  /** Photo privée, servie par une route réservée aux membres de la conversation. */
  avatarUrl?: string | null;
}

export interface ConversationItem {
  publicId: string;
  subject: string;
  createdAt: string;
  requestPublicId?: string | null;
  /** Référence lisible de la commande/demande rattachée. */
  requestReference?: string | null;
  missionPublicId?: string | null;
  messageCount: number;
  unreadCount?: number;
  /** Aperçu du dernier message et son horodatage (liste de la messagerie). */
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  lastMessageKind?: string | null;
  lastAttachmentName?: string | null;
  lastAttachmentKind?: string | null;
  participants?: ConversationParticipant[];
  peer?: ConversationParticipant | null;
  peerName?: string | null;
  peerAvatarUrl?: string | null;
}

export interface ConversationAttachment {
  publicId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'pdf' | 'audio' | 'document';
  /** URL API protégée à charger avec le jeton de session. */
  url: string;
}

export interface ConversationPollVoter {
  publicId: string;
  name: string;
}

export interface ConversationPollOption {
  id: number;
  label: string;
  votes: number;
  myVote: boolean;
  voters: ConversationPollVoter[];
}

export interface ConversationPoll {
  publicId: string;
  question: string;
  createdBy: number;
  mine: boolean;
  totalVotes: number;
  myVoteOptionId: number | null;
  options: ConversationPollOption[];
}

export interface ConversationMessage {
  id: number;
  body: string;
  kind?: 'text' | 'file' | 'poll' | 'voice';
  isInternal: boolean;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  deleted?: boolean;
  /** Vrai si le message appartient au lecteur ET date de moins de 15 minutes. */
  isEditable?: boolean | number;
  editable?: boolean;
  senderPublicId?: string | null;
  senderFirstName?: string | null;
  senderLastName?: string | null;
  senderBusinessName?: string | null;
  /** Rôle principal de l’expéditeur (client, provider, ops_manager, agent…). */
  senderRole?: string | null;
  attachments?: ConversationAttachment[];
  poll?: ConversationPoll | null;
  /** Accusé réel : le message a été lu par l'interlocuteur de la conversation. */
  readByPeer?: boolean;
}

export interface InternalContact {
  publicId: string;
  name: string;
  email: string | null;
  phone: string | null;
  roleCode: string;
  roleLabel: string;
}

export const supportApi = {
  tickets: (q?: ListQuery) => apiRequest<{ items: SupportTicket[]; total: number } | SupportTicket[]>('/support/tickets', { query: q }),
  createTicket: (body: Record<string, unknown>) => apiRequest<SupportTicket>('/support/tickets', { method: 'POST', body }),
  updateTicket: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<SupportTicket>(`/support/tickets/${publicId}`, { method: 'PATCH', body }),
  /** Conversations liées à une demande, une mission ou une commande. */
  conversations: (query?: { q?: string; filter?: 'all' | 'unread' | 'read' }) =>
    apiRequest<ConversationItem[]>('/support/conversations', { query }),
  /** Contacts internes (administrateur principal) pour démarrer une conversation directe. */
  contacts: () => apiRequest<InternalContact[]>('/support/contacts'),
  createConversation: (body: Record<string, unknown>) =>
    apiRequest<{ publicId: string; subject: string }>('/support/conversations', { method: 'POST', body }),
  messages: (publicId: string) =>
    apiRequest<ConversationMessage[]>(`/support/conversations/${publicId}/messages`),
  postMessage: (
    publicId: string,
    body: { body: string; internal?: boolean; attachmentPublicIds?: string[]; clientKey?: string },
  ) =>
    apiRequest<{ conversationPublicId: string; sent: boolean; id?: number; duplicate?: boolean }>(
      `/support/conversations/${publicId}/messages`,
      { method: 'POST', body },
    ),
  /** Dépôt privé d'une pièce jointe (image, PDF ou audio), avant envoi du message. */
  uploadAttachment: (publicId: string, file: File) =>
    apiUpload<{ filePublicId: string; originalName: string; mimeType: string; sizeBytes: number }>(
      `/support/conversations/${publicId}/attachments`,
      file,
    ),
  /** Accès contrôlé à une pièce jointe (URL de blob à créer avec apiBlobUrl). */
  attachmentUrl: (publicId: string, filePublicId: string) =>
    `/support/conversations/${publicId}/attachments/${filePublicId}`,
  /** Accusé de lecture réel du dernier message affiché. */
  markRead: (publicId: string, lastMessageId: number) =>
    apiRequest<{ conversationPublicId: string; lastReadMessageId: number }>(
      `/support/conversations/${publicId}/read`,
      { method: 'POST', body: { lastMessageId } },
    ),
  createPoll: (publicId: string, body: { question: string; options: string[] }) =>
    apiRequest<{ conversationPublicId: string; messageId: number; pollPublicId: string }>(
      `/support/conversations/${publicId}/polls`,
      { method: 'POST', body },
    ),
  votePoll: (publicId: string, pollPublicId: string, optionId: number) =>
    apiRequest<{ pollPublicId: string; optionId: number; voted: boolean }>(
      `/support/conversations/${publicId}/polls/${pollPublicId}/vote`,
      { method: 'POST', body: { optionId } },
    ),
  /** Modification d'un message pendant les 15 minutes suivant son envoi. */
  editMessage: (publicId: string, messageId: number, body: string) =>
    apiRequest<{ id: number; body: string; edited: boolean }>(
      `/support/conversations/${publicId}/messages/${messageId}`,
      { method: 'PATCH', body: { body } },
    ),
  /** Suppression « pour moi » ou « pour tous » (seuls ses propres messages). */
  deleteMessage: (publicId: string, messageId: number, scope: 'me' | 'all' = 'all') =>
    apiRequest<{ id: number; deleted: boolean; scope: 'me' | 'all' }>(
      `/support/conversations/${publicId}/messages/${messageId}`,
      { method: 'DELETE', query: { scope } },
    ),
  /** Suppression groupée des messages sélectionnés. */
  deleteMessages: (publicId: string, messageIds: number[], scope: 'me' | 'all' = 'all') =>
    apiRequest<{ requested: number; deleted: number; results: { id: number; deleted: boolean; reason?: string }[] }>(
      `/support/conversations/${publicId}/messages/bulk-delete`,
      { method: 'POST', body: { messageIds, scope } },
    ),
  /** Suppression d'une conversation depuis sa liste (modération : pour tous). */
  deleteConversation: (publicId: string) =>
    apiRequest<{ publicId: string; deleted: boolean; scope: 'me' | 'all' }>(
      `/support/conversations/${publicId}`,
      { method: 'DELETE' },
    ),
};

/* ---------- historique des opérations (espaces internes) ---------- */
export interface OperationItem {
  id: number;
  action: string;
  label: string;
  /** Description métier générée côté serveur : jamais vide. */
  description?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  details?: string | null;
  createdAt: string;
  /** Compte concerné par l'opération (jamais l'adresse IP ni une donnée technique). */
  actorName?: string | null;
  actorPublicId?: string | null;
}

export interface AssistantFinding {
  id: string;
  level: 'info' | 'warning' | 'error';
  field: string;
  message: string;
  suggestion?: string;
}

export interface AssistantProvider {
  publicId: string;
  name: string;
  yearsExperience: number | null;
  areas: string[];
  matchScore: number;
  reasons: string[];
}

export interface AssistantAnalysis {
  request: {
    publicId: string;
    reference?: string | null;
    title: string;
    status: string;
    clientName?: string | null;
    categoryName?: string | null;
    location?: string | null;
    kycStatus?: string | null;
    takenInCharge?: boolean;
    assignedAgent?: { publicId: string | null; name: string | null } | null;
  };
  completeness: number;
  findings: AssistantFinding[];
  providers: AssistantProvider[];
  summary: string;
  generatedAt: string;
  disclaimer: string;
  /** Dernière décision humaine enregistrée (verrouille la proposition). */
  decision?: {
    action: AssistantAction;
    note?: string | null;
    decidedAt: string;
    locked: boolean;
  } | null;
}

export type AssistantAction = 'accept' | 'reject' | 'modify' | 'redo' | 'cancel';

export const assistantApi = {
  analyze: (requestPublicId: string) =>
    apiRequest<AssistantAnalysis>(`/assistant/requests/${requestPublicId}`),
  decide: (
    requestPublicId: string,
    body: { action: AssistantAction; note?: string; appliedSuggestions?: string[] },
  ) => apiRequest<{ publicId: string; action: AssistantAction; label: string; reanalyze: boolean }>(
    `/assistant/requests/${requestPublicId}/decision`,
    { method: 'POST', body },
  ),
};

export type OperationMode = 'day' | 'month' | 'all';

export const operationsApi = {
  /** Mes opérations uniquement — le serveur filtre par utilisateur. */
  list: (q: {
    mode: OperationMode;
    date?: string;
    month?: string;
    type?: 'validation' | 'suivi' | 'envoi' | 'autre';
    trash?: '0' | '1';
  }) =>
    apiRequest<{ items: OperationItem[]; total: number; mode: OperationMode; date: string; month: string; trash?: boolean }>(
      '/operations',
      { query: q },
    ),
  remove: (id: number) =>
    apiRequest<{ deleted: boolean; id: number }>(`/operations/${id}`, { method: 'DELETE' }),
  removePermanent: (id: number) =>
    apiRequest<{ deleted: boolean; permanent: boolean; id: number }>(`/operations/${id}/permanent`, { method: 'DELETE' }),
  restore: (id: number) =>
    apiRequest<{ restored: boolean; id: number }>(`/operations/${id}/restore`, { method: 'POST', body: {} }),
  clearTrash: () => apiRequest<{ deleted: number }>('/operations/trash', { method: 'DELETE' }),
  clear: () => apiRequest<{ deleted: number }>('/operations', { method: 'DELETE' }),
  downloadPdf: (q: {
    mode: OperationMode;
    date?: string;
    month?: string;
    type?: 'validation' | 'suivi' | 'envoi' | 'autre';
  }) => {
    const suffix = q.mode === 'month' ? q.month : q.mode === 'day' ? q.date : 'tout';
    const params = new URLSearchParams({ mode: q.mode });
    if (q.mode === 'day' && q.date) params.set('date', q.date);
    if (q.mode === 'month' && q.month) params.set('month', q.month);
    if (q.type) params.set('type', q.type);
    return apiDownload(`/operations/pdf?${params.toString()}`, `all-business-operations-${suffix ?? 'historique'}.pdf`);
  },
};

/* ---------- tableaux de bord ---------- */  /** Série d'évolution quotidienne calculée côté serveur (R9 -- jamais saisie). */
export interface EvolutionSeries {
  labels: string[];
  values: number[];
  /** Cumul de la fenêtre précédente de MÊME longueur, pour la tendance. */
  previous: number | null;
  total: number;
}

export interface OperationalDashboard {
  missionsByStatus: Record<string, number>;
  requestsByStatus: Record<string, number>;
  kycByStatus?: Record<string, number>;
  openTickets: number;
  activeProviders?: number;
  lateMissions?: number;
  evolution?: { requests: EvolutionSeries; missions: EvolutionSeries };
}

export interface FinancialDashboard {
  volumeTransactions: number;
  commissionsNet: number;
  marketplaceSalesVolume?: number;
  marketplaceSalesCount?: number;
  marketplaceCommission?: number;
  payoutsDone?: number;
  dueToProviders?: number;
  refunds?: number;
  pendingValidation?: number;
  reconciliationGaps?: { count: number; total: number };
  treasuryBalances: TreasuryAccount[];
  evolution?: { volume: EvolutionSeries };
}

/* ---------- supervision des cinq scénarios (admin) ---------- */
export interface SimulationStep {
  label: string;
  detail: string;
  done: boolean;
}

export interface SimulationRecord {
  label: string;
  value: string;
  status?: string | null;
  href?: string;
}

export interface SimulationScenario {
  key: string;
  number: number;
  title: string;
  objective: string;
  actor: { label: string; email: string; password: string; role: string };
  steps: SimulationStep[];
  records: SimulationRecord[];
  progress: number;
  state: 'pending' | 'in_progress' | 'completed';
  nextStep: string | null;
  amounts: Record<string, unknown> | null;
}

export interface SimulationOverview {
  scenarios: SimulationScenario[];
  globalProgress: number;
  completedScenarios: number;
  generatedAt: string;
}

export const simulationsApi = {
  /** État temps réel des cinq scénarios, recalculé depuis la base. */
  list: () => apiRequest<SimulationOverview>('/simulations'),
};

export interface AdminDashboard {
  totals: {
    users: number; requests: number; missions: number; providers: number;
    activeUsers: number; internalUsers: number; suspendedAccounts: number;
    kycPending: number; publicationsPending: number;
  };
  usersByType: Record<string, number>;
  requestsByStatus: Record<string, number>;
  missionsByStatus: Record<string, number>;
  publications: Record<string, number>;
  deposits: { settled: number; pending: number };
  recent: { id: number; action: string; entityType: string | null; entityId: string | null; createdAt: string; actorPublicId: string | null }[];
  evolution: { requests: EvolutionSeries; missions: EvolutionSeries };
  generatedAt: string;
}

export const dashboardApi = {
  operational: () => apiRequest<OperationalDashboard>('/dashboard/operational'),
  financial: () => apiRequest<FinancialDashboard>('/dashboard/financial'),
  admin: (q?: { days?: number }) => apiRequest<AdminDashboard>('/dashboard/admin', { query: q }),
};

/* ---------- Messagerie SentDM : SMS, WhatsApp, RCS (14) ---------- */
export type MessageChannel = 'auto' | 'sms' | 'whatsapp' | 'rcs';
export type OutboxStatus =
  | 'logged' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'blocked' | 'filtered';

export interface MessagingConfig {
  /** Fournisseur branché ? false = envoi journalisé uniquement, rien n'est transmis. */
  configured: boolean;
  webhookConfigured: boolean;
  templateName: string;
  channels: MessageChannel[];
  mode: 'sentdm' | 'log';
}

export interface SentTemplate {
  id: string;
  name: string;
  status: string;
}

export interface OutboxItem {
  publicId: string;
  channel: MessageChannel;
  to: string;
  templateId: string | null;
  templateName: string | null;
  provider: string;
  providerMessageId: string | null;
  status: OutboxStatus;
  errorCode: string | null;
  errorMessage: string | null;
  sandbox: boolean;
  createdAt: string;
}

export interface SendMessageResult {
  publicId: string;
  channel: MessageChannel;
  to: string;
  status: OutboxStatus;
  provider: string;
  providerMessageId: string | null;
  delivered: boolean;
  /*   * Message explicite : journalisé, rien n'a été transmis ou confirmation réelle.  */
  note: string;
}

export interface OptOutItem {
  phone: string;
  channel: string;
  reason: string | null;
  createdAt: string;
}

export const messagingApi = {
  config: () => apiRequest<MessagingConfig>('/messaging/config'),
  templates: () => apiRequest<SentTemplate[]>('/messaging/templates'),
  outbox: () => apiRequest<OutboxItem[]>('/messaging/outbox'),
  status: (publicId: string) => apiRequest<OutboxItem>(`/messaging/outbox/${publicId}/status`),
  send: (body: {
    to: string;
    channel?: MessageChannel;
    templateId?: string;
    templateName?: string;
    parameters?: Record<string, string>;
    sandbox?: boolean;
  }) => apiRequest<SendMessageResult>('/messaging/send', { method: 'POST', body }),
  optouts: () => apiRequest<OptOutItem[]>('/messaging/optouts'),
  addOptout: (body: { to: string; channel?: string; reason?: string }) =>
    apiRequest<{ phone: string; channel: string }>('/messaging/optouts', { method: 'POST', body }),
};

/* ---------- paramètres & audit ---------- */
export const settingsApi = {
  list: () => apiRequest<{ key: string; value: string; description?: string }[]>('/settings'),
  update: (key: string, value: string) => apiRequest<unknown>(`/settings/${key}`, { method: 'PATCH', body: { value } }),
  logoUrl: () => apiBlobUrl('/settings/logo'),
  uploadLogo: (file: File) => apiUpload<{ logo: string }>('/settings/logo', file),
  removeLogo: () => apiRequest<{ removed: boolean }>('/settings/logo', { method: 'DELETE' }),
};

export interface AuditItem {
  id: number;
  action: string;
  actorPublicId?: string | null;
  entityType?: string;
  entityPublicId?: string;
  createdAt: string;
  details?: unknown;
}

/* ---------- espace administrateur principal ---------- */
export interface AdminHistoryItem {
  id: number;
  action: string;
  label: string;
  entityType?: string | null;
  entityId?: string | null;
  result: string;
  reason?: string | null;
  details?: Record<string, unknown> | null;
  createdAt: string;
  actorPublicId?: string | null;
  actorName: string;
  actorEmail?: string | null;
  actorRoles: string[];
}

export interface AdminTrashItem {
  publicId: string;
  entityType: string;
  entityId: string;
  label: string;
  deletedAt: string;
  purgeAfter: string;
  authorPublicId?: string | null;
  authorName?: string | null;
  authorEmail?: string | null;
}

export type SanctionStatus = 'pending' | 'active' | 'permanent' | 'lifted';

export interface SanctionItem {
  publicId: string;
  sanctionType: 'warning' | 'suspension' | 'permanent';
  status: SanctionStatus;
  reason: string;
  contactMessage?: string | null;
  conditionsText?: string | null;
  durationDays?: number | null;
  endsAt?: string | null;
  forwardedTo?: string | null;
  forwardedAt?: string | null;
  decisionReason?: string | null;
  createdAt: string;
  decidedAt?: string | null;
  liftedAt?: string | null;
  liftReason?: string | null;
  targetPublicId: string;
  targetName: string;
  targetEmail?: string | null;
  targetAccountType?: string | null;
  targetStatus?: string | null;
  targetRoles: string[];
}

export interface InternalKycItem {
  userPublicId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  fonction?: string | null;
  accountStatus: string;
  roleCode: 'agent_call' | 'ops_manager' | 'finance_validator';
  roleLabel: string;
  reviewPublicId?: string | null;
  status: 'pending' | 'in_review' | 'awaiting_documents' | 'approved' | 'rejected';
  decisionReason?: string | null;
  decidedAt?: string | null;
  documentsCount: number;
}

export interface AdminKycCase {
  publicId: string;
  caseType: 'individual' | 'company' | 'provider';
  status: 'pending' | 'in_review' | 'awaiting_documents' | 'approved' | 'rejected';
  version: number;
  decisionReason?: string | null;
  decidedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  rccm?: string | null;
  niu?: string | null;
  holder: {
    publicId: string;
    name: string;
    businessName?: string | null;
    email?: string | null;
    phone?: string | null;
    accountType?: string | null;
  };
  decidedBy?: string | null;
}

export type AdminHistoryCategory = 'all' | 'admin' | 'agent_call' | 'ops_manager' | 'finance_validator';

export interface TrackingConfig {
  inactivityDays: number;
  autoEnabled: boolean;
  autoMessage: string;
}

export interface TrackingUser {
  publicId: string;
  accountType: string;
  accountTypeLabel: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  lastLogin: string | null;
  createdAt?: string | null;
  logins14: number;
  logins30: number;
  daysSinceLogin: number | null;
}

export interface TrackingOverview {
  period: number;
  config: TrackingConfig;
  summary: { total: number; active14: number; active30: number; inactive: number };
  users: TrackingUser[];
  inactiveUsers: TrackingUser[];
}

export interface TrackingDetail {
  publicId: string;
  accountType: string;
  accountTypeLabel: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  createdAt: string;
  lastLogin: string | null;
  daysSinceLogin: number | null;
  logins14: number;
  logins30: number;
  activeDays14: number;
  activeDays30: number;
  inactivityThresholdDays: number;
  isInactive: boolean;
  activeDays: { day: string; count: number }[];
  inactivityPeriods: { from: string; to: string; days: number }[];
  recentOperations: { action: string; entityType: string | null; entityId: string | null; result: string; createdAt: string }[];
  sessions: { publicId: string; ip: string | null; userAgent: string | null; createdAt: string; revokedAt: string | null }[];
}

export interface TrackingMessage {
  id: number;
  title: string;
  body: string;
  createdAt: string;
  sentAt: string | null;
  recipient: { publicId: string; name: string; email: string | null; accountType: string };
}

export const trackingApi = {
  config: () => apiRequest<TrackingConfig>('/admin/tracking/config'),
  saveConfig: (body: TrackingConfig) =>
    apiRequest<TrackingConfig>('/admin/tracking/config', { method: 'PUT', body }),
  overview: (period: 14 | 30) =>
    apiRequest<TrackingOverview>('/admin/tracking/overview', { query: { period } }),
  user: (publicId: string) => apiRequest<TrackingDetail>(`/admin/tracking/users/${publicId}`),
  messages: () => apiRequest<TrackingMessage[]>('/admin/tracking/messages'),
  sendManual: (recipients: string[], message?: string) =>
    apiRequest<{ sent: number; recipients: string[] }>('/admin/tracking/messages', {
      method: 'POST',
      body: { recipients, ...(message ? { message } : {}) },
    }),
  sendAuto: () => apiRequest<{ sent: number; total: number }>('/admin/tracking/auto-send', { method: 'POST' }),
};

export const adminApi = {
  history: (q?: ListQuery) =>
    apiRequest<AdminHistoryItem[] | { items: AdminHistoryItem[]; total?: number }>('/admin/history', { query: q }),
  historyPdf: (q?: ListQuery) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(q ?? {})) {
      if (value !== undefined && value !== '') search.set(key, String(value));
    }
    const suffix = search.toString();
    return apiDownload(`/admin/history.pdf${suffix ? `?${suffix}` : ''}`, 'all-business-historique.pdf');
  },
  deleteHistory: (id: number) =>
    apiRequest<{ id: number; deleted: boolean }>(`/admin/history/${id}`, { method: 'DELETE' }),
  trash: () => apiRequest<AdminTrashItem[]>('/admin/trash'),
  restoreTrash: (publicId: string) =>
    apiRequest<{ publicId: string; restored: boolean }>(`/admin/trash/${publicId}/restore`, { method: 'POST' }),
  purgeTrash: (publicId: string) =>
    apiRequest<{ publicId: string; deleted: boolean }>(`/admin/trash/${publicId}`, { method: 'DELETE' }),
  sanctions: () => apiRequest<SanctionItem[]>('/admin/sanctions'),
  createSanction: (body: {
    userPublicId: string;
    sanctionType: 'warning' | 'suspension' | 'permanent';
    reason: string;
    contactMessage?: string;
    conditions?: string;
    durationDays?: number;
    notifyUser?: boolean;
  }) => apiRequest<{ publicId: string; status: string }>('/admin/sanctions', { method: 'POST', body }),
  forwardSanction: (publicId: string, note?: string) =>
    apiRequest<{ publicId: string; forwardedTo: string }>(`/admin/sanctions/${publicId}/forward`, {
      method: 'POST',
      body: { ...(note ? { note } : {}) },
    }),
  decideSanction: (publicId: string, decision: 'active' | 'permanent', reason?: string) =>
    apiRequest<{ publicId: string; status: string }>(`/admin/sanctions/${publicId}/decide`, {
      method: 'POST',
      body: { decision, ...(reason ? { reason } : {}) },
    }),
  liftSanction: (publicId: string, reason: string) =>
    apiRequest<{ publicId: string; status: string }>(`/admin/sanctions/${publicId}/lift`, {
      method: 'POST',
      body: { reason },
    }),
  /** Dossiers KYC réels (clients et prestataires), du plus récent au plus ancien. */
  kycCases: (status?: string) =>
    apiRequest<AdminKycCase[]>('/admin/kyc-cases', { query: status ? { status } : undefined }),
  internalKyc: () => apiRequest<InternalKycItem[]>('/admin/kyc-internal'),
  internalKycPdf: (userPublicId: string, roleCode: string) =>
    apiDownload(`/admin/kyc-internal/${userPublicId}/dossier.pdf?roleCode=${encodeURIComponent(roleCode)}`, 'dossier-kyc.pdf'),
  decideInternalKyc: (userPublicId: string, body: { roleCode: string; decision: 'approved' | 'rejected' | 'awaiting_documents' | 'in_review'; reason?: string }) =>
    apiRequest<{ userPublicId: string; status: string }>(`/admin/kyc-internal/${userPublicId}/decision`, {
      method: 'POST',
      body,
    }),
};

export const auditApi = {
  list: (q?: ListQuery) => apiRequest<AuditItem[] | { items: AuditItem[]; total?: number }>('/audit', { query: q }),
  remove: (id: number) => apiRequest<{ id: number; deleted: boolean }>(`/audit/${id}`, { method: 'DELETE' }),
  clear: (filters?: { from?: string; to?: string }) =>
    apiRequest<{ deleted: number }>('/audit', { method: 'DELETE', query: filters }),
};

/* ---------- publicité / espace promotion (module du 03/11) ---------- */
export type AdStatus = 'pending_payment' | 'awaiting_review' | 'published' | 'rejected' | 'expired';
export type AdType = 'banner' | 'featured' | 'targeted';

export interface AdItem {
  publicId: string;
  reference: string;
  title: string;
  message: string;
  adType: AdType;
  targetSector?: string | null;
  durationDays?: number;
  amountFcfa: number;
  status: AdStatus;
  rejectReason?: string | null;
  createdAt?: string | null;
  paidAt?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  receiptReference?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  impressions: number;
  clicks: number;
  /** Annonceur exposé sur la vitrine publique. */
  advertiser?: string;
  owner?: { publicId: string; name: string; accountType: string };
}

export interface AdStats {
  pendingPayment: number;
  awaitingReview: number;
  published: number;
  rejected: number;
  expired: number;
  collectedFcfa: number;
  impressions: number;
}

/** Tarifs identiques à la grille du backend (ads.routes.ts). */
export const AD_PRICING: { days: 1 | 7 | 30; amountFcfa: number; label: string }[] = [
  { days: 1, amountFcfa: 2_000, label: 'Affichage  1 jour' },
  { days: 7, amountFcfa: 10_000, label: 'Affichage  7 jours' },
  { days: 30, amountFcfa: 30_000, label: 'Affichage  30 jours' },
];

export interface AdAccessRequest {
  publicId: string;
  status: 'pending' | 'approved' | 'rejected';
  reason?: string | null;
  createdAt?: string | null;
  reviewedAt?: string | null;
  owner?: { publicId: string; name: string; email: string };
}

export interface AdPricingOption {
  days: number;
  amountFcfa: number;
  label: string;
}

export const adsApi = {
  /** Grille tarifaire active, définie par l'administrateur. */
  pricing: () => apiRequest<{ options: AdPricingOption[] }>('/ads/pricing'),
  savePricing: (options: AdPricingOption[]) =>
    apiRequest<{ options: AdPricingOption[] }>('/ads/pricing', { method: 'PUT', body: { options } }),
  /** Bannières publiées visibles sur la vitrine (public, sans connexion). */
  published: () => apiRequest<AdItem[]>('/ads/published'),
  /** État de MON accès à la fonctionnalité publicitaire (vendeur). */
  access: () => apiRequest<{ request: AdAccessRequest | null; canSubmit: boolean }>('/ads/access'),
  /** Le vendeur demande l'accès à la fonctionnalité publicitaire. */
  requestAccess: () => apiRequest<{ publicId: string; status: string; message?: string }>('/ads/access-request', { method: 'POST', body: {} }),
  /** File des demandes d'accès (agent compétent ad.review). */
  accessRequests: () => apiRequest<AdAccessRequest[]>('/ads/access-requests'),
  reviewAccess: (publicId: string, body: { action: 'approve' | 'reject'; reason?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/ads/access-requests/${publicId}/review`, { method: 'POST', body }),
  mine: () => apiRequest<AdItem[]>('/ads'),
  all: (status?: AdStatus) =>
    apiRequest<AdItem[]>('/ads', { query: { scope: 'all', ...(status ? { status } : {}) } }),
  create: (body: {
    title: string;
    message: string;
    adType: AdType;
    targetSector?: string;
    durationDays: number;
  }) => apiRequest<{ publicId: string; reference: string; amountFcfa: number; amountLabel: string }>('/ads', { method: 'POST', body }),
  /** Paiement SIMULÉ « DÉMONSTRATION » — aucune transaction MTN/Airtel réelle. */
  pay: (publicId: string, body: { method: 'MTN' | 'AIRTEL'; phone: string }) =>
    apiRequest<{
      status: string;
      paymentReference: string;
      receiptReference: string;
      simulation: boolean;
      notice: string;
    }>(`/ads/${publicId}/pay`, { method: 'POST', body }),
  review: (publicId: string, body: { action: 'approve' | 'reject'; reason?: string }) =>
    apiRequest<{ publicId: string; status: string }>(`/ads/${publicId}/review`, { method: 'POST', body }),
  /** Gestion administrateur : création directe d'une publicité publiée. */
  adminCreate: (body: {
    title: string;
    message: string;
    adType: AdType;
    targetSector?: string;
    durationDays: number;
    ownerPublicId?: string;
  }) => apiRequest<{ publicId: string; reference: string; status: string }>('/ads/admin', { method: 'POST', body }),
  /** Gestion administrateur : modification et pilotage de l'affichage. */
  update: (publicId: string, body: {
    title?: string;
    message?: string;
    adType?: AdType;
    targetSector?: string;
    durationDays?: number;
    visible?: boolean;
  }) => apiRequest<{ publicId: string; updated: boolean }>(`/ads/${publicId}`, { method: 'PUT', body }),
  /** Gestion administrateur : suppression définitive. */
  remove: (publicId: string, password?: string) => apiRequest<{ deleted: boolean }>(`/ads/${publicId}`, { method: 'DELETE', body: password ? { password } : undefined }),
  stats: () => apiRequest<AdStats>('/ads/stats'),
};
