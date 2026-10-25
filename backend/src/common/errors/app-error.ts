/** Erreur applicative centralisée → gérée par error-handler.middleware. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message: string, details?: unknown): AppError {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }
  static unauthorized(message = 'Authentification requise'): AppError {
    return new AppError(401, 'UNAUTHORIZED', message);
  }
  static forbidden(message = 'Accès refusé', details?: unknown): AppError {
    return new AppError(403, 'FORBIDDEN', message, details);
  }
  static notFound(message = 'Ressource introuvable'): AppError {
    return new AppError(404, 'NOT_FOUND', message);
  }
  static conflict(message: string, details?: unknown): AppError {
    return new AppError(409, 'CONFLICT', message, details);
  }
  static validation(message = 'Données invalides', details?: unknown): AppError {
    return new AppError(422, 'VALIDATION_ERROR', message, details);
  }
  /** Transition de statut interdite (§3.5) */
  static invalidTransition(message: string, details?: unknown): AppError {
    return new AppError(409, 'INVALID_TRANSITION', message, details);
  }
}
