/// <reference types="vite/client" />
// Client HTTP centralisé : tous les appels API passent ici (§18 du cahier).
// Le JWT est mémorisé ct client ; aucune donnée privé n'est mise en cache.
import type { ApiResponse } from '@shared/types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api/v1';
const BASE = API_BASE;

/** Résout une URL d'asset renvoyée par l'API (chemin relatif) vers l'origine du backend. */
export function resolveApiUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('/') && /^https?:\/\//i.test(API_BASE)) {
    // Seules les URL de l'API changent d'origine : les visuels du dossier
    // public/ du frontend (/img/...) restent servis par le frontend.
    if (!path.startsWith('/api/')) return path;
    try { return new URL(API_BASE).origin + path; } catch { return path; }
  }
  return path;
}

let accessToken: string | null = localStorage.getItem('ab_access_token');
let onUnauthorized: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

/**
 * Marqueur de session (non sensible) : posé à chaque connexion réussie pour
 * savoir si ce navigateur possède un cookie de renouvellement `ab_refresh`.
 * Sans lui, chaque visite anonyme tentait un appel `/auth/refresh` voué au
 * 401 (« Aucune session à renouveler ») dans la console, alors qu'il n'y a
 * tout simplement aucune session à restaurer.
 */
const SESSION_MARKER = 'ab_has_session';

export function hasRefreshSession(): boolean {
  return localStorage.getItem(SESSION_MARKER) === '1';
}

function setSessionMarker(present: boolean): void {
  if (present) localStorage.setItem(SESSION_MARKER, '1');
  else localStorage.removeItem(SESSION_MARKER);
}

// Sessions ouvertes avant l'introduction du marqueur : la présence d'un jeton
// d'accès en mémoire implique une connexion réussie, donc un cookie de
// renouvellement doit exister — on pose le marqueur pour ne pas les casser.
if (accessToken) setSessionMarker(true);

export const tokenStore = {
  get: () => accessToken ?? '',
  set(token: string | null): void {
    accessToken = token;
    if (token) {
      localStorage.setItem('ab_access_token', token);
      setSessionMarker(true);
    } else {
      localStorage.removeItem('ab_access_token');
      setSessionMarker(false);
    }
  },
  setUnauthorizedHandler(handler: (() => void) | null): void {
    onUnauthorized = handler;
  },
};

/**
 * Renouvellement silencieux de la session à partir du cookie httpOnly `ab_refresh`.
 * Le jeton d'accès vit 8 h ; sans ce renouvellement, un simple rafraîchissement
 * après expiration (ou une coupure réseau) déconnectait l'utilisateur alors que sa
 * session serveur (7 jours) était toujours valide.
 * Un seul renouvellement est exécuté à la fois, quel que soit le nombre d'appels 401.
 * Sans marqueur de session (visiteur jamais connecté), on ne fait aucun appel
 * réseau : il n'y a rien à renouveler et l'on évite le 401 systématique.
 */
export async function renewSession(): Promise<boolean> {
  if (!hasRefreshSession()) return false;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(new URL(`${BASE}/auth/refresh`, window.location.origin), {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: '{}',
          credentials: 'include',
        });
        if (!res.ok) return false;
        const payload = (await res.json()) as ApiResponse<{ accessToken?: string } | null>;
        const token = payload && 'data' in payload ? payload.data?.accessToken : null;
        if (!token) {
          setSessionMarker(false);
          return false;
        }
        tokenStore.set(token);
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/** Chemins pour lesquels un 401 est une réponse métier (pas une session à renouveler). */
function isAuthCredentialPath(path: string): boolean {
  return path === '/auth/login' || path === '/auth/refresh' || path === '/auth/google' || path === '/auth/password/forgot';
}

/** Erreur applicative normale (4xx) : pas une anomalie réseau. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** Interne : empêche une boucle de renouvellement sur un même appel. */
  retried?: boolean;
}

/** Téléchargement binaire authentifié (ex. PDF) : fetch + Bearer + déclenchement du navigateur. */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const url = new URL(`${BASE}${path}`, window.location.origin);
  const headers: Record<string, string> = { Accept: 'application/pdf' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(url.toString(), { method: 'GET', headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'network', 'Serveur injoignable — vérifiez votre connexion.');
  }

  if (res.status === 401) {
    if (await renewSession()) return apiDownload(path, fallbackName);
    tokenStore.set(null);
    onUnauthorized?.();
  }
  if (!res.ok) {
    let message = `Erreur HTTP ${res.status}`;
    let code = 'download_error';
    try {
      const payload = (await res.json()) as ApiResponse<{ error?: { message?: string; code?: string } } | null>;
      if (payload && typeof payload === 'object' && 'error' in payload && payload.error) {
        message = payload.error.message ?? message;
        code = payload.error.code ?? code;
      }
    } catch {
      /* corps non JSON : on garde le message générique */
    }
    throw new ApiError(res.status, code, message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = match?.[1] ?? fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

/**
 * Charge un binaire privé (ex. photo de profil) avec le jeton Bearer et renvoie
 * une URL d'objet locale pour <img> -- jamais exposé publiquement (17.5).
 */
export async function apiBlobUrl(path: string, fallbackMime = 'image/jpeg'): Promise<string> {
  const headers: Record<string, string> = { Accept: fallbackMime };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let res = await fetch(new URL(`${BASE}${path}`, window.location.origin), {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (res.status === 401 && (await renewSession())) {
    const retryHeaders: Record<string, string> = { Accept: fallbackMime };
    if (accessToken) retryHeaders.Authorization = `Bearer ${accessToken}`;
    res = await fetch(new URL(`${BASE}${path}`, window.location.origin), {
      method: 'GET',
      headers: retryHeaders,
      credentials: 'include',
    });
  }
  if (!res.ok) throw new ApiError(res.status, 'blob_error', `Fichier indisponible (${res.status})`);
  const blob = await res.blob();
  return URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: fallbackMime }));
}

/**
 * Téléversement multipart authentifié (pièces KYC, preuves d'exécution, justificatifs).
 * Aucune Pièce ne doit transiter par un objet JSON : multipart only (6.5).
 */
export async function apiUpload<T>(path: string, file: File, extraFields: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`, window.location.origin);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const form = new FormData();
  form.append('file', file, file.name);
  for (const [key, value] of Object.entries(extraFields)) form.append(key, value);

  let res: Response;
  try {
    res = await fetch(url.toString(), { method: 'POST', headers, body: form, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'network', 'Serveur injoignable -- vérifiez votre connexion.');
  }

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }
  if (!res.ok) {
    if (res.status === 401) {
      if (await renewSession()) {
        return apiUpload<T>(path, file, extraFields);
      }
      tokenStore.set(null);
      onUnauthorized?.();
    }
    const message = payload && 'error' in payload ? payload.error.message : `Erreur HTTP ${res.status}`;
    const code = payload && 'error' in payload ? payload.error.code : 'upload_error';
    throw new ApiError(res.status, code, message, payload && 'error' in payload ? payload.error.details : undefined);
  }
  if (payload && 'data' in payload) return payload.data as T;
  return {} as T;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'network', 'Serveur injoignable — vérifiez votre connexion.');
  }

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    // Session expirée : on tente d'abord un renouvellement transparent, puis on
    // rejoue la requête. Seul un échec réel du renouvellement déconnecte.
    if (res.status === 401 && !options.retried && !isAuthCredentialPath(path)) {
      if (await renewSession()) {
        return apiRequest<T>(path, { ...options, retried: true });
      }
      tokenStore.set(null);
      onUnauthorized?.();
    } else if (res.status === 401 && !isAuthCredentialPath(path)) {
      tokenStore.set(null);
      onUnauthorized?.();
    }
    const isLogin = path === '/auth/login';
    const rawMessage = payload && 'error' in payload ? payload.error.message : `Erreur HTTP ${res.status}`;
    const message = res.status === 401 && !isLogin ? '' : rawMessage;
    const code = payload && 'error' in payload ? payload.error.code : 'http_error';
    throw new ApiError(res.status, code, message, payload && 'error' in payload ? payload.error.details : undefined);
  }
  if (payload && 'data' in payload) return payload.data as T;
  return {} as T;
}
