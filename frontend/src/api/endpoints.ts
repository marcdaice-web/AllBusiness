// Endpoints typés regroupés par domaine (§20 — référence API).
// Les noms de champs suivent les réponses réelles du backend (camelCase).
import { apiDownload, apiRequest } from './client';
import type { AccountType, KycStatus, MissionStatus, PaymentMethod, PaymentStatus, PayoutStatus, ReceiptStatus, RequestStatus } from '@shared/enums';

/* ---------- Contrats minimaux consommés par l'UI ---------- */

export interface MeResponse {
  user: {
    publicId: string;
    email: string;
    phone: string;
    firstName: string;
    lastName: string;
    accountType: AccountType;
    emailVerified: boolean;
    status: string;
  };
  roles: string[];
  permissions: string[];
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: MeResponse['user'];
  roles: string[];
  permissions: string[];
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
}

export interface MissionSchedule {
  id: number;
  kind: string;
  amount: number;
  label?: string;
}

export interface MissionDetail {
  publicId: string;
  requestPublicId?: string;
  providerPublicId: string;
  amount: number;
  status: MissionStatus;
  commissionRatePct: number;
  depositAmount: number;
  createdAt: string;
  schedules: MissionSchedule[];
  orders: { version: number; status: string; sentAt?: string; response?: string }[];
  history: { fromStatus: string | null; toStatus: string; reason?: string | null; createdAt: string }[];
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
  user: MeResponse['user'];
  roles: string[];
  permissions: string[];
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
};

/* ---------- users & rôles ---------- */
export const usersApi = {
  list: (q?: ListQuery) => apiRequest<MeResponse['user'][] | { items: MeResponse['user'][] }>('/users', { query: q }),
  create: (body: Record<string, unknown>) => apiRequest<MeResponse['user']>('/users', { method: 'POST', body }),
  suspend: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PATCH', body: { status: 'suspended', reason } }),
  activate: (publicId: string, reason: string) =>
    apiRequest<unknown>(`/users/${publicId}/status`, { method: 'PATCH', body: { status: 'active', reason } }),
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
};

export interface RequestDetail extends RequestItem {
  missions?: { publicId: string; status: string; amount: number }[];
  history?: { fromStatus: string | null; toStatus: string; reason?: string | null; createdAt: string }[];
}

/* ---------- prestataires & catalogue ---------- */
export const providersApi = {
  me: () => apiRequest<Record<string, unknown>>('/providers/me'),
  updateMe: (body: Record<string, unknown>) => apiRequest<unknown>('/providers/me', { method: 'PUT', body }),
  list: (q?: ListQuery) => apiRequest<Record<string, unknown>[]>('/providers', { query: q }),
  eligibility: (publicId: string) => apiRequest<{ eligible: boolean; reasons?: string[] }>(`/providers/${publicId}/eligibility`),
};

export const catalogApi = {
  sectors: () => apiRequest<Record<string, unknown>[]>('/categories'),
};

/* ---------- KYC ---------- */
export interface KycCase {
  publicId: string;
  caseType?: string;
  status: KycStatus;
  currentVersion: number;
  decisionReason?: string | null;
  userPublicId?: string;
  user_public_id?: string;
  createdAt?: string;
}

export const kycApi = {
  submit: (body: Record<string, unknown>) => apiRequest<{ publicId: string }>('/kyc/submit', { method: 'POST', body }),
  me: () => apiRequest<KycCase | null>('/kyc/me'),
  queue: (q?: ListQuery) => apiRequest<KycCase[]>('/kyc/queue', { query: q }),
  case: (publicId: string) => apiRequest<Record<string, unknown>>(`/kyc/cases/${publicId}`),
  decide: (publicId: string, decision: string, reason?: string) =>
    apiRequest<{ caseId: string; status: string }>(`/kyc/cases/${publicId}/decision`, { method: 'POST', body: { decision, reason } }),
};

/* ---------- missions ---------- */
export const missionsApi = {
  list: (q?: ListQuery) => apiRequest<{ items: MissionDetail[]; total: number } | MissionDetail[]>('/missions', { query: q }),
  get: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}`),
  create: (body: Record<string, unknown>) => apiRequest<MissionDetail>('/missions', { method: 'POST', body }),
  sendOrder: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/send-order`, { method: 'POST', body: {} }),
  respond: (publicId: string, decision: 'accept' | 'decline', reason?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/respond`, { method: 'POST', body: { decision, reason } }),
  start: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/start`, { method: 'POST', body: {} }),
  addEvidence: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<unknown>(`/missions/${publicId}/evidences`, { method: 'POST', body }),
  end: (publicId: string) => apiRequest<MissionDetail>(`/missions/${publicId}/end`, { method: 'POST', body: {} }),
  confirm: (publicId: string, outcome: 'confirmed' | 'issue', note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/confirm`, { method: 'POST', body: { outcome, note } }),
  close: (publicId: string, note?: string) =>
    apiRequest<MissionDetail>(`/missions/${publicId}/close`, { method: 'POST', body: note ? { note } : {} }),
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
};

export const supportApi = {
  tickets: (q?: ListQuery) => apiRequest<{ items: SupportTicket[]; total: number } | SupportTicket[]>('/support/tickets', { query: q }),
  createTicket: (body: Record<string, unknown>) => apiRequest<SupportTicket>('/support/tickets', { method: 'POST', body }),
  updateTicket: (publicId: string, body: Record<string, unknown>) =>
    apiRequest<SupportTicket>(`/support/tickets/${publicId}`, { method: 'PATCH', body }),
};

/* ---------- tableaux de bord ---------- */
export interface OperationalDashboard {
  missionsByStatus: Record<string, number>;
  requestsByStatus: Record<string, number>;
  openTickets: number;
  lateMissions?: number;
}

export interface FinancialDashboard {
  volumeTransactions: number;
  commissionsTotal: number;
  payoutsTotal?: number;
  pendingValidations?: number;
  treasuryBalances: TreasuryAccount[];
}

export const dashboardApi = {
  operational: () => apiRequest<OperationalDashboard>('/dashboard/operational'),
  financial: () => apiRequest<FinancialDashboard>('/dashboard/financial'),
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
