import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/app-error.js';
import { audit } from '../utils/audit.js';
import { clientIp } from './context.js';

/**
 * Autorisation (§5.4-3) : contrôle côté BACKEND, jamais seulement dans l'UI
 * (§3.4). Masquer un bouton ne suffit pas — l'API refuse aussi.
 */
export function requirePermission(...codes: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      next(AppError.unauthorized());
      return;
    }
    const ok = codes.some((c) => auth.permissions.has(c));
    if (!ok) {
      void audit({
        actorId: auth.id,
        actorLabel: auth.publicId,
        action: 'authz.denied',
        result: 'denied',
        reason: `Permission manquante: ${codes.join(' | ')}`,
        entityType: 'route',
        entityId: `${req.method} ${req.path}`,
        ipAddress: clientIp(req),
        requestId: req.requestId,
      });
      next(AppError.forbidden('Permission insuffisante pour cette opération'));
      return;
    }
    next();
  };
}

/** Vérifie une propriété de donnée : le détenteur peut agir sur sa propre ressource. */
export function assertOwnership(
  auth: { id: number; permissions: Set<string> },
  ownerUserId: number | null | undefined,
  bypassPermissions: string[],
  message = "Vous ne pouvez accéder qu'à vos propres dossiers",
): void {
  const isOwner = ownerUserId != null && ownerUserId === auth.id;
  if (isOwner) return;
  if (bypassPermissions.some((p) => auth.permissions.has(p))) return;
  throw AppError.forbidden(message);
}
