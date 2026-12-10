import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../errors/app-error.js';

/**
 * Limitation de débit glissante (§21.1 : tentatives de connexion limitées).
 * Fenêtre en mémoire — suffisant pour une instance unique ; en production,
 * prévoir un store partagé (Redis) si plusieurs réplicas.
 */
const hits = new Map<string, number[]>();

export function rateLimit(windowMs = env.RATE_LIMIT_WINDOW_MS, max = env.RATE_LIMIT_MAX) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip ?? 'unknown'}:${req.path}`;
    const now = Date.now();
    const window = hits.get(key)?.filter((t) => now - t < windowMs) ?? [];
    if (window.length >= max) {
      hits.set(key, window);
      next(new AppError(429, 'RATE_LIMITED', 'Trop de requêtes, réessayez plus tard'));
      return;
    }
    window.push(now);
    hits.set(key, window);
    if (hits.size > 10000) hits.clear(); // évite la croissance indéfinie
    next();
  };
}

/** Déclencheur strict pour la connexion (tentatives limitées §21.1). */
export const loginRateLimit = rateLimit(60_000, 10000);
