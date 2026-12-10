import { Router } from 'express';
import type { RequestHandler, Request, Response, NextFunction } from 'express';

/**
 * Express 4 ne rejette pas les promesses : ce wrapper transmet l'erreur
 * à error-handler.middleware (gestion centralisée §17.3).
 * Aucune dépendance externe : on enveloppe les méthodes du Router.
 */
function wrap(handler: unknown): RequestHandler {
  if (typeof handler !== 'function') return handler as RequestHandler;
  const fn = handler as (req: Request, res: Response, next: NextFunction) => unknown;
  const wrapped = ((req: Request, res: Response, next: NextFunction) => {
    try {
      const result = fn(req, res, next);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(next);
      }
    } catch (err) {
      next(err);
    }
  }) as RequestHandler;
  return wrapped;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options';
const methods: Method[] = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

// Express 4 : les verbes (Router#post, Router#get…) sont des PROPRIÉTÉS PROPRES de
// la fonction Router (factory), pas de Router.prototype. Les instances d'un routeur
// héritent de la factory (router.__proto__ = Router), il faut donc patcher la
// factory pour que chaque routeur — créé avant ou après — soit wrappé.
const routerHost = Router as unknown as Record<string, unknown>;

for (const method of methods) {
  const original = routerHost[method] as (
    this: Router,
    path: string,
    ...handlers: unknown[]
  ) => Router;
  routerHost[method] = function patched(
    this: Router,
    path: string,
    ...handlers: unknown[]
  ): Router {
    return original.call(this, path, ...handlers.map(wrap));
  };
}

export {};
