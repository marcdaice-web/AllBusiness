// Client HTTP centralisé : tous les appels API passent ici (§18 du cahier).
// Le JWT est mémorisé côté client ; aucune donnée privée n'est mise en cache.
import type { ApiResponse } from '@shared/types';

const BASE = '/api/v1';

let accessToken: string | null = localStorage.getItem('ab_access_token');
let onUnauthorized: (() => void) | null = null;

export const tokenStore = {
  get: () => accessToken ?? '',
  set(token: string | null): void {
    accessToken = token;
    if (token) localStorage.setItem('ab_access_token', token);
    else localStorage.removeItem('ab_access_token');
  },
  setUnauthorizedHandler(handler: (() => void) | null): void {
    onUnauthorized = handler;
  },
};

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
    if (res.status === 401) {
      tokenStore.set(null);
      onUnauthorized?.();
    }
    const message = payload && 'error' in payload ? payload.error.message : `Erreur HTTP ${res.status}`;
    const code = payload && 'error' in payload ? payload.error.code : 'http_error';
    throw new ApiError(res.status, code, message, payload && 'error' in payload ? payload.error.details : undefined);
  }
  if (payload && 'data' in payload) return payload.data as T;
  return {} as T;
}
