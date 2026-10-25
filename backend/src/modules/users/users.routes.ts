import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './users.service.js';
import {
  assignRolesSchema,
  createUserSchema,
  listUsersQuerySchema,
  updateStatusSchema,
} from './users.schema.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const usersRouter = Router();

usersRouter.use(authenticate);

/** GET /api/v1/users — liste filtrable des comptes (§4.13) */
usersRouter.get(
  '/',
  requirePermission('users.manage', 'audit.view', 'kyc.view_queue'),
  validate(listUsersQuerySchema, 'query'),
  async (req, res) => {
    const filters = (req as unknown as { validatedQuery: Parameters<typeof service.listUsers>[1] })
      .validatedQuery;
    ok(res, await service.listUsers(actor(req), filters));
  },
);

/** POST /api/v1/users — création d'un compte interne */
usersRouter.post('/', requirePermission('users.manage'), validate(createUserSchema), async (req, res) => {
  ok(res, await service.createInternalUser(actor(req), req.body), undefined, 201);
});

/** PUT /api/v1/users/:publicId/roles — attribution des rôles */
usersRouter.put(
  '/:publicId/roles',
  requirePermission('roles.assign'),
  validate(assignRolesSchema),
  async (req, res) => {
    ok(res, await service.assignRoles(actor(req), req.params.publicId, req.body.roles));
  },
);

/** PUT /api/v1/users/:publicId/status — suspension / réactivation */
usersRouter.put(
  '/:publicId/status',
  requirePermission('users.manage'),
  validate(updateStatusSchema),
  async (req, res) => {
    const { status, reason } = req.body;
    ok(res, await service.updateStatus(actor(req), req.params.publicId, status, reason));
  },
);

export const rolesRouter = Router();
rolesRouter.use(authenticate);

/** GET /api/v1/roles — rôles et effectifs */
rolesRouter.get('/', requirePermission('roles.assign', 'users.manage'), async (_req, res) => {
  ok(res, await service.listRoles());
});

/** GET /api/v1/roles/permissions — permissions unitaires (§5.3) */
rolesRouter.get('/permissions', requirePermission('roles.assign'), async (_req, res) => {
  ok(res, await service.listPermissions());
});
