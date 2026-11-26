import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './support.service.js';

const actor = (req: { auth?: { id: number; publicId: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, permissions: a.permissions };
};

export const supportRouter = Router();
export const notificationsRouter = Router();

supportRouter.use(authenticate);

/* ------------------------------ Réclamations ------------------------------ */

/** POST /api/v1/support/tickets — ouverture d'une réclamation (§19.8). */
supportRouter.post(
  '/tickets',
  requirePermission('ticket.create'),
  validate(
    z.object({
      subject: z.string().trim().min(4).max(160),
      description: z.string().trim().min(10).max(5000),
      requestPublicId: z.string().min(3).max(40).optional(),
      missionPublicId: z.string().min(3).max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.createTicket(actor(req), req.body), undefined, 201);
  },
);

const ticketListQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/support/tickets — liste (own par défaut). */
supportRouter.get('/tickets', validate(ticketListQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof ticketListQuery> }).validatedQuery;
  ok(res, await service.listTickets(actor(req), filters));
});

/** PATCH /api/v1/support/tickets/:reference — prise en charge / résolution (agent uniquement). */
supportRouter.patch(
  '/tickets/:reference',
  requirePermission('ticket.handle'),
  validate(
    z.object({
      status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
      resolution: z.string().trim().max(1000).optional(),
      assigneePublicId: z.string().min(3).max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.updateTicket(actor(req), req.params.reference, req.body));
  },
);

/* ------------------------------ Conversations ------------------------------ */

/** POST /api/v1/support/conversations — création liée à une demande / mission (§19.8). */
supportRouter.post(
  '/conversations',
  requirePermission('message.participate'),
  validate(
    z.object({
      subject: z.string().trim().min(4).max(160),
      requestPublicId: z.string().min(3).max(40).optional(),
      missionPublicId: z.string().min(3).max(40).optional(),
      initialMessage: z.string().trim().max(5000).optional(),
      participantPublicIds: z.array(z.string().min(3).max(40)).max(10).optional(),
      includeSupportAgent: z.boolean().optional(),
      notifyParticipants: z.boolean().optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.createConversation(actor(req), req.body), undefined, 201);
  },
);

/** GET /api/v1/support/conversations — mes conversations. */
supportRouter.get('/conversations', async (req, res) => {
  ok(res, await service.listConversations(actor(req)));
});

/** GET /api/v1/support/conversations/:publicId/messages — notes internes exclues pour les non-agents. */
supportRouter.get('/conversations/:publicId/messages', async (req, res) => {
  ok(res, await service.listMessages(actor(req), req.params.publicId));
});

/** POST /api/v1/support/conversations/:publicId/messages — envoi (§19.8). */
supportRouter.post(
  '/conversations/:publicId/messages',
  validate(z.object({ body: z.string().trim().min(1).max(5000), internal: z.boolean().optional() })),
  async (req, res) => {
    ok(res, await service.postMessage(actor(req), req.params.publicId, req.body.body, req.body.internal ?? false), undefined, 201);
  },
);

/** DELETE /api/v1/support/conversations/:publicId/messages/:messageId — supprimer son message. */
supportRouter.delete('/conversations/:publicId/messages/:messageId', async (req, res) => {
  ok(res, await service.deleteMessage(actor(req), req.params.publicId, Number(req.params.messageId)));
});

/** PATCH /api/v1/support/conversations/:publicId/messages/:messageId — modification pendant 10 minutes. */
supportRouter.patch(
  '/conversations/:publicId/messages/:messageId',
  validate(z.object({ body: z.string().trim().min(1).max(5000) })),
  async (req, res) => {
    ok(
      res,
      await service.editMessage(
        actor(req),
        req.params.publicId,
        Number(req.params.messageId),
        req.body.body,
      ),
    );
  },
);

/* ------------------------------ Notifications ------------------------------ */

/** GET /api/v1/notifications — mes notifications (§14). */
notificationsRouter.use(authenticate);
notificationsRouter.get(
  '/',
  validate(
    z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
    'query',
  ),
  async (req, res) => {
    const { page, pageSize } = (req as unknown as { validatedQuery: { page: number; pageSize: number } }).validatedQuery;
    ok(res, await service.myNotifications(actor(req), page, pageSize));
  },
);

/** POST /api/v1/notifications/:id/delivered — accusé de réception en-app. */
notificationsRouter.post('/:id/delivered', async (req, res) => {
  ok(res, await service.markDelivered(actor(req), Number(req.params.id)));
});

/** POST /api/v1/notifications/read-all — tout marquer comme lu (interface 01/11). */
notificationsRouter.post('/read-all', async (req, res) => {
  ok(res, await service.markAllDelivered(actor(req)));
});

/** DELETE /api/v1/notifications/:id — corbeille du panneau de notifications (01/11). */
notificationsRouter.delete('/:id', async (req, res) => {
  ok(res, await service.deleteNotification(actor(req), Number(req.params.id)));
});
