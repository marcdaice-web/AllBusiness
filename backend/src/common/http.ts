import type { Response } from 'express';

/** Enveloppe de réponse cohérente : { success, data, meta? }. */
export function ok<T>(res: Response, data: T, meta?: Record<string, unknown>, status = 200): void {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}
