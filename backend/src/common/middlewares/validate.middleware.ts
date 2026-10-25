import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../errors/app-error.js';

/** Validation des entrées avec Zod (§17.3) : body, params ou query. */
export function validate(schema: ZodType, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join('.') || source,
        message: i.message,
      }));
      next(AppError.validation('Données invalides', details));
      return;
    }
    // Sanitisé : seules les clés du schéma sont conservées.
    (req as unknown as Record<string, unknown>)[source === 'query' ? 'validatedQuery' : source] =
      result.data;
    if (source === 'body') req.body = result.data;
    next();
  };
}
