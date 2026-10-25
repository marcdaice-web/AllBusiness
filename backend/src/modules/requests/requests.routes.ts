import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './requests.service.js';

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const requestsRouter = Router();

requestsRouter.use(authenticate);

const createSchema = z.object({
  categoryId: z.number().int().positive().optional(),
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(5000),
  location: z.string().trim().min(2).max(200),
  desiredStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  desiredEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  constraintsText: z.string().max(1000).optional(),
  contactPhone: z.string().regex(/^\+?[0-9]{8,15}$/).optional(),
});

/** POST /api/v1/requests — création d'une demande (§8.1) */
requestsRouter.post('/', requirePermission('request.create'), validate(createSchema), async (req, res) => {
  ok(res, await service.createRequest(actor(req), req.body), undefined, 201);
});

const listQuerySchema = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z.enum(['submitted', 'in_review', 'assigned', 'mission_created', 'closed', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/requests — liste (propriété des données : own/all) */
requestsRouter.get('/', validate(listQuerySchema, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuerySchema> }).validatedQuery;
  ok(res, await service.listRequests(actor(req), filters));
});

/** GET /api/v1/requests/:publicId — détail d'une demande */
requestsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getRequest(actor(req), req.params.publicId));
});

/** PUT /api/v1/requests/:publicId/assign — affectation (§8.2) */
requestsRouter.put(
  '/:publicId/assign',
  requirePermission('request.assign'),
  validate(z.object({ agentPublicId: z.string().min(3).max(40), note: z.string().max(500).optional() })),
  async (req, res) => {
    ok(res, await service.assignRequest(actor(req), req.params.publicId, req.body.agentPublicId, req.body.note));
  },
);

/** PATCH /api/v1/requests/:publicId/status — transitions contrôlées (§3.5) */
requestsRouter.patch(
  '/:publicId/status',
  validate(
    z.object({
      status: z.enum(['in_review', 'assigned', 'mission_created', 'closed', 'cancelled']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.changeRequestStatus(actor(req), req.params.publicId, req.body.status, req.body.reason));
  },
);
