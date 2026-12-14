import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/app-error.js';
import { logger } from '../utils/logger.js';
import { audit } from '../utils/audit.js';
import { recordServerError } from '../utils/error-buffer.js';
import { clientIp } from './context.js';

export function notFound(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `Route introuvable: ${req.method} ${req.path}` },
  });
}

/** Gestion centralisée des erreurs (§17.3) — aucun détail interne fuité. */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Erreur interne du serveur';
  let details: unknown;

  if (err instanceof AppError) {
    status = err.status;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err && typeof err === 'object' && 'code' in err) {
    const e = err as { code?: string; message?: string };
    // Erreurs MySQL : on ne divulgue jamais le schéma.
    if (typeof e.code === 'string' && e.code.startsWith('ER_')) {
      if (e.code === 'ER_DUP_ENTRY') {
        status = 409;
        code = 'DUPLICATE';
        message = 'Cette référence existe déjà (doublon refusé)';
      } else {
        logger.error('mysql-error', { code: e.code, route: req.path });
      }
    }
  }

  if (status >= 500) {
    const message = err instanceof Error ? err.message : String(err);
    const dbCode = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
    logger.error('unhandled-error', {
      route: `${req.method} ${req.path}`,
      message,
      requestId: req.requestId,
    });
    recordServerError({
      at: new Date().toISOString(),
      route: `${req.method} ${req.path}`,
      code: dbCode || null,
      message,
      requestId: req.requestId,
    });
  }

  if (status === 403 || status === 401) {
    void audit({
      actorId: req.auth?.id,
      actorLabel: req.auth?.publicId,
      action: 'request.denied',
      result: 'denied',
      reason: message,
      entityType: 'route',
      entityId: `${req.method} ${req.path}`,
      ipAddress: clientIp(req),
      requestId: req.requestId,
    }).catch(() => undefined);
  }

  res.status(status).json({
    success: false,
    error: { code, message, ...(details !== undefined ? { details } : {}) },
  });
}
