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
  status: string;
  avatarUrl?: string | null;
  theme?: string | null;
}

export interface AdminUser extends UserProfile {
  identifier?: string | null;
  address?: string | null;
  addressLine?: string | null;
  city?: string | null;
  zone?: string | null;
  birthDate?: string | null;
  age?: number | null;
  roles?: string[];
  createdAt?: string;
  businessName?: string | null;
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
  clientPublicId?: string;
  /** Budget indicatif de la demande (FCFA) — champ requis du parcours. */
  budgetFcfa?: number | null;
  desiredStartDate?: string | null;
  desiredEndDate?: string | null;
  constraintsText?: string | null;
  categoryName?: string | null;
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
  amount: number;
  status: MissionStatus;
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
  evidences: { kind: string; note?: string; createdAt: string }[];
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
  theme?: 'light' | 'dark' | 'system';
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
  /** Réinitialisation du mot de passe par l'administrateur principal. */
  resetPassword: (publicId: string, password?: string) =>
    apiRequest<{ publicId: string; password: string }>(`/users/${publicId}/reset-password`, {
      method: 'POST',
      body: { ...(password ? { password } : {}) },
    }),
  adminAvatarUrl: (publicId: string) => apiBlobUrl(`/users/${publicId}/avatar`),
  suspend: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PATCH', body: { status: 'suspended', reason } }),
  activate: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PATCH', body: { status: 'active', reason } }),
  /** Fiche utilisateur (5.1) -- le titulaire modifie ses informations ; seul l'envoi est modifié */
  updateMe: (body: UpdateProfileInput) => apiRequest<Partial<UserProfile>>('/users/me', { method: 'PATCH', body }),
  /** Photo de profil : Téléversement (< 3 Mo, images), lecture privé, suppression */
  uploadAvatar: (file: File) => apiUpload<{ avatarUrl: string }>('/users/me/avatar', file),
  removeAvatar: () => apiRequest<{ removed: boolean }>('/users/me/avatar', { method: 'DELETE' }),
  /** Lecture privé de la photo avec jeton Bearer (aucune URL publique, 17.5) */
  avatarUrl: () => apiBlobUrl('/users/me/avatar'),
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
  /** Affectation  un intern q.2/4.9 */
  assign: (publicId: string, agentPublicId: string, note?: string) =>
    apiRequest<RequestDetail>(`/requests/${publicId}/assign`, { method: 'PUT', body: { agentPublicId, note } }),
  /** Transitions contrôlées (3.5) : in_review / assigned / mission_created / closed / cancelled */
  setStatus: (publicId: string, status: string, reason?: string) =>
    apiRequest<RequestDetail>(`/requests/${publicId}/status`, { method: 'PATCH', body: { status, reason } }),
  /** Pièce jointe ou image d'une demande (Scénario 1) — multipart, stockage privé. */
  uploadAttachment: (publicId: string, file: File) =>
    apiUpload<{ filePublicId: string; originalName: string; mimeType: string }>(
      `/requests/${publicId}/attachments`,
      file,
    ),
  /** Téléchargement contrôlé d'une pièce jointe de la demande. */
  downloadAttachment: (publicId: string, filePublicId: string, fallbackName: string) =>
    apiDownload(`/requests/${publicId}/attachments/${filePublicId}`, fallbackName),
};

export interface RequestAttachment {
  publicId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface RequestDetail extends RequestItem {
  missions?: { publicId: string; status: string; amount: number }[];
  history?: { id: number; fromStatus: string | null; toStatus: string; reason?: string | null; createdAt: string }[];
  attachments?: RequestAttachment[];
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
}

export interface ProviderDirectoryResponse {
  items: ProviderRow[];
  sectors: { id: number; name: string; subsectors: { id: number; name: string }[] }[];
  total: number;
}

export const providersApi = {
  me: () => apiRequest<Record<string, unknown>>('/providers/me'),
  updateMe: (body: Record<string, unknown>) => apiRequest<unknown>('/providers/me', { method: 'PUT', body }),
  /** Annuaire des prestataires avec recherche par nom et filtres secteur/sous-secteur.
   *  Réponse réelle: { items, sectors, total } (module backend des prestataires). */
  list: (q?: ListQuery) => apiRequest<ProviderDirectoryResponse>('/providers', { query: q }),
  /** Recherche combinée : nom + secteur + sous-secteur (client, opérations, administrateur). */
  search: (filters: ListQuery) => apiRequest<ProviderDirectoryResponse>('/providers', { query: filters }),
  /** Fiche publique d'un prestataire (consultation du profil). */
  profile: (publicId: string) => apiRequest<ProviderProfile>(`/providers/${publicId}`),
  eligibility: (publicId: string) => apiRequest<{ eligible: boolean; reasons?: string[] }>(`/providers/${publicId}/eligibility`),
};

/* ---------- publications produits des vendeurs (5.1) ---------- */
export type ProductOwnership = 'personal' | 'shop' | 'other';

export interface ProductItem {
  publicId: string;
  name: string;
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
  createdAt?: string;
  seller?: { publicId: string; name: string; accountType?: string; city?: string | null; zone?: string | null };
}

export interface ProductInput {
  name: string;
  description: string;
  priceFcfa: number;
  promoPriceFcfa?: number | null;
  imageUrl?: string;
  categoryId?: number;
  ownership?: ProductOwnership;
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
  status: string;
  soldAt: string;
}

export const productsApi = {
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
  remove: (publicId: string) =>
    apiRequest<{ deleted: boolean }>(`/products/${publicId}`, { method: 'DELETE' }),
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
  sales: (format: 'pdf' | 'xlsx' = 'pdf') => apiDownload(`/exports/sales.${format}`, `all-business-ventes.${format}`),
};

/* ---------- KYC ---------- */
export interface KycCase {
  publicId: string;
  caseType?: string;
  status: KycStatus;
  currentVersion: number;
  decisionReason?: string | null;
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
  rccm?: string | null;
  niu?: string | null;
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
  /** File d’examen : filtres statut + type de compte (4.8) */
  queue: (q?: ListQuery) => apiRequest<{ items: KycCase[]; total: number } | KycCase[]>('/kyc/queue', { query: q }),
  case: (publicId: string) => apiRequest<KycCaseDetail>(`/kyc/cases/${publicId}`),
  decide: (publicId: string, decision: string, reason?: string) =>
    apiRequest<{ caseId: string; status: string }>(`/kyc/cases/${publicId}/decision`, { method: 'POST', body: { decision, reason } }),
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
}

export const missionsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: MissionDetail[]; total: number } | MissionDetail[]>('/missions', { query: q }),
  get: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}`),
  orders: () => apiRequest<MissionOrderRow[]>('/missions/orders'),
  create: (body: Record<string, unknown>) => apiRequest<MissionDetail>('/missions', { method: 'POST', body }),
  sendOrder: (publicId: string, signatureName: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/send-order`, { method: 'POST', body: { signatureName } }),
  respond: (publicId: string, decision: 'accept' | 'decline', reason?: string, signatureName?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/respond`, {
      method: 'POST',
      body: { decision, reason, ...(signatureName ? { signatureName } : {}) },
    }),
  /** Signature électronique du prestataire + acceptation de l'ordre. */
  signAndAccept: (publicId: string, signatureName: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/respond`, {
      method: 'POST',
      body: { decision: 'accept', signatureName },
    }),
  /** Modèle d'ordre de mission modifiable (responsable des opérations). */
  orderTemplate: () => apiRequest<MissionOrderTemplate>('/missions/order-template'),
  updateOrderTemplate: (content: MissionOrderTemplate) =>
    apiRequest<{ id: number; content: MissionOrderTemplate }>('/missions/order-template', { method: 'PUT', body: content }),
  downloadOrderTemplateWord: () => apiDownload('/missions/order-template/word', 'modele-ordre-mission-all-business.doc'),
  /** Historique : suppression d'une ligne ou de tout l'historique (supervision). */
  deleteHistory: (publicId: string, historyId?: number) =>
    apiRequest<{ deleted: number }>(`/missions/${publicId}/history${historyId ? `/${historyId}` : ''}`, { method: 'DELETE' }),
  deleteRequestHistory: (publicId: string, historyId?: number) =>
    apiRequest<{ deleted: number }>(`/requests/${publicId}/history${historyId ? `/${historyId}` : ''}`, { method: 'DELETE' }),
  start: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/start`, { method: 'POST', body: {} }),
  addEvidence: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<unknown>(`/missions/${publicId}/evidences`, { method: 'POST', body }),
  end: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/end`, { method: 'POST', body: {} }),
  confirm: (publicId: string, outcome: 'confirmed' | 'issue', note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/confirm`, { method: 'POST', body: { outcome, note } }),
  close: (publicId: string, note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/close`, { method: 'POST', body: note ? { note } : {} }),
  /** Ordre de mission PDF signé ALL BUSINESS (scénario 3). */
  downloadOrderPdf: (publicId: string) =>
    apiDownload(`/missions/${publicId}/order.pdf`, `ordre-mission-${publicId}.pdf`),
};

/* ---------- paiements ---------- */
export const paymentsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: PaymentItem[]; total: number } | PaymentItem[]>('/payments', { query: q }),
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
  pay: (publicId: string) => apiRequest<PayoutItem & { receiptReference?: string }>(`/payouts/${publicId}/pay`, { method: 'POST', body: {} }),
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
};

/* ---------- notifications & support ---------- */
export interface NotificationItem {
  id: number;
  event: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
}

export interface SupportTicket {
  publicId: string;
  reference?: string;
  subject: string;
  description: string;
  status: string;
  createdAt: string;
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
};

export interface ConversationItem {
  publicId: string;
  subject: string;
  createdAt: string;
  requestPublicId?: string | null;
  missionPublicId?: string | null;
  messageCount: number;
}

export interface ConversationMessage {
  id: number;
  body: string;
  isInternal: boolean;
  createdAt: string;
  editedAt?: string | null;
  /** Vrai si le message appartient au lecteur ET date de moins de 5 minutes. */
  isEditable?: boolean | number;
  senderPublicId?: string | null;
}

export const supportApi = {
  tickets: (q?: ListQuery) => apiRequest<{ items: SupportTicket[]; total: number } | SupportTicket[]>('/support/tickets', { query: q }),
  createTicket: (body: Record<string, unknown>) => apiRequest<SupportTicket>('/support/tickets', { method: 'POST', body }),
  updateTicket: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<SupportTicket>(`/support/tickets/${publicId}`, { method: 'PATCH', body }),
  /** Conversations liées à une demande ou une mission (échanges client ↔ agent). */
  conversations: () => apiRequest<ConversationItem[]>('/support/conversations'),
  createConversation: (body: Record<string, unknown>) =>
    apiRequest<{ publicId: string; subject: string }>('/support/conversations', { method: 'POST', body }),
  messages: (publicId: string) =>
    apiRequest<ConversationMessage[]>(`/support/conversations/${publicId}/messages`),
  postMessage: (publicId: string, body: { body: string; internal?: boolean }) =>
    apiRequest<{ conversationPublicId: string; sent: boolean; id?: number }>(
      `/support/conversations/${publicId}/messages`,
      { method: 'POST', body },
    ),
  /** Modification d'un message pendant les 10 minutes suivant son envoi. */
  editMessage: (publicId: string, messageId: number, body: string) =>
    apiRequest<{ id: number; body: string; edited: boolean }>(
      `/support/conversations/${publicId}/messages/${messageId}`,
      { method: 'PATCH', body: { body } },
    ),
  /** Suppression définitive d'un message que l'on a envoyé. */
  deleteMessage: (publicId: string, messageId: number) =>
    apiRequest<{ id: number; deleted: boolean }>(
      `/support/conversations/${publicId}/messages/${messageId}`,
      { method: 'DELETE' },
    ),
};

/* ---------- historique des opérations (espaces internes) ---------- */
export interface OperationItem {
  id: number;
  action: string;
  label: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: string | null;
  createdAt: string;
}

export type OperationMode = 'day' | 'month' | 'all';

export const operationsApi = {
  /** Mes opérations uniquement — le serveur filtre par utilisateur. */
  list: (q: { mode: OperationMode; date?: string; month?: string }) =>
    apiRequest<{ items: OperationItem[]; total: number; mode: OperationMode; date: string; month: string }>(
      '/operations',
      { query: q },
    ),
  remove: (id: number) =>
    apiRequest<{ deleted: boolean; id: number }>(`/operations/${id}`, { method: 'DELETE' }),
  clear: () => apiRequest<{ deleted: number }>('/operations', { method: 'DELETE' }),
  downloadPdf: (q: { mode: OperationMode; date?: string; month?: string }) => {
    const suffix = q.mode === 'month' ? q.month : q.mode === 'day' ? q.date : 'tout';
    return apiDownload(`/operations/pdf?mode=${q.mode}${q.date ? `&date=${q.date}` : ''}${q.month ? `&month=${q.month}` : ''}`, `all-business-operations-${suffix ?? 'historique'}.pdf`);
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

export const dashboardApi = {
  operational: () => apiRequest<OperationalDashboard>('/dashboard/operational'),
  financial: () => apiRequest<FinancialDashboard>('/dashboard/financial'),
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

export const auditApi = {
  list: (q?: ListQuery) => apiRequest<AuditItem[] | { items: AuditItem[] }>('/audit', { query: q }),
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

export const adsApi = {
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
    durationDays: 1 | 7 | 30;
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
  stats: () => apiRequest<AdStats>('/ads/stats'),
};
