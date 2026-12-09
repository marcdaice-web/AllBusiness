import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { chatUpload } from '../../common/middlewares/upload.middleware.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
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
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      /** Justificatif téléversé via POST /kyc/documents (purpose mission_evidence). */
      attachmentFileId: z.string().min(3).max(40).optional(),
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
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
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
      /** Facultatif : contacter un acteur interne ne doit exiger ni objet ni demande. */
      subject: z.string().trim().max(160).optional(),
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

/** GET /api/v1/support/contacts — contacts internes (administrateur principal). */
supportRouter.get('/contacts', async (req, res) => {
  ok(res, await service.listInternalContacts(actor(req)));
});

/** GET /api/v1/support/conversations — mes conversations (recherche et filtre non lues). */
supportRouter.get(
  '/conversations',
  validate(
    z.object({
      q: z.string().trim().max(160).optional(),
      filter: z.enum(['all', 'unread', 'read']).optional(),
    }),
    'query',
  ),
  async (req, res) => {
    const query = (req as unknown as { validatedQuery: { q?: string; filter?: 'all' | 'unread' | 'read' } })
      .validatedQuery;
    ok(res, await service.listConversations(actor(req), query));
  },
);

/** POST /api/v1/support/conversations/:publicId/attachments — dépôt d'une pièce jointe (privé). */
supportRouter.post(
  '/conversations/:publicId/attachments',
  chatUpload.single('file'),
  async (req, res) => {
    const file = (req as unknown as {
      file?: { originalname: string; filename: string; mimetype: string; size: number };
    }).file;
    if (!file) throw AppError.badRequest('Aucun fichier fourni (champ « file »)');
    const a = actor(req);
    if (!a.permissions.has('message.participate')) {
      throw AppError.forbidden('Permission de messagerie manquante');
    }
    // L'appartenance à la conversation est vérifiée avant tout enregistrement.
    await service.listMessages(a, req.params.publicId);
    const filePublicId = await registerUploadedFile(a.id, 'other', file);
    ok(
      res,
      {
        filePublicId,
        originalName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      },
      undefined,
      201,
    );
  },
);

/** GET /api/v1/support/conversations/:publicId/attachments/:filePublicId — lecture contrôlée. */
supportRouter.get('/conversations/:publicId/attachments/:filePublicId', async (req, res) => {
  const info = await service.getConversationAttachment(
    actor(req),
    req.params.publicId,
    req.params.filePublicId,
  );
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.storage_path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Pièce jointe introuvable');
  res.setHeader('Content-Type', info.mime_type);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${path.basename(info.original_name).replace(/["\\]/g, '')}"`,
  );
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(fullPath);
});

/** GET /api/v1/support/conversations/:publicId/participants/:userId/avatar — photo privée. */
supportRouter.get('/conversations/:publicId/participants/:participantPublicId/avatar', async (req, res) => {
  const info = await service.getParticipantAvatar(
    actor(req),
    req.params.publicId,
    req.params.participantPublicId,
  );
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.storage_path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Photo de profil introuvable');
  res.setHeader('Content-Type', info.mime_type);
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(fullPath);
});

/** GET /api/v1/support/conversations/:publicId/messages — notes internes exclues pour les non-agents. */
supportRouter.get('/conversations/:publicId/messages', async (req, res) => {
  ok(res, await service.listMessages(actor(req), req.params.publicId));
});

/** POST /api/v1/support/conversations/:publicId/messages — envoi (§19.8). */
supportRouter.post(
  '/conversations/:publicId/messages',
  validate(
    z.object({
      body: z.string().trim().max(5000).optional().default(''),
      internal: z.boolean().optional(),
      /** Pièces jointes déjà téléversées via /conversations/:publicId/attachments. */
      attachmentPublicIds: z.array(z.string().min(3).max(40)).max(5).optional(),
      /** Clé de réessai : un renvoi identique ne crée pas de doublon. */
      clientKey: z.string().trim().min(6).max(64).optional(),
    }),
  ),
  async (req, res) => {
    const body = req.body as {
      body?: string;
      internal?: boolean;
      attachmentPublicIds?: string[];
      clientKey?: string;
    };
    ok(
      res,
      await service.postMessage(actor(req), req.params.publicId, body.body ?? '', body.internal ?? false, {
        attachmentPublicIds: body.attachmentPublicIds,
        clientKey: body.clientKey,
      }),
      undefined,
      201,
    );
  },
);

/** POST /api/v1/support/conversations/:publicId/read — accusé de lecture réel. */
supportRouter.post(
  '/conversations/:publicId/read',
  validate(z.object({ lastMessageId: z.coerce.number().int().min(0) })),
  async (req, res) => {
    ok(
      res,
      await service.markConversationRead(actor(req), req.params.publicId, Number(req.body.lastMessageId)),
    );
  },
);

/** POST /api/v1/support/conversations/:publicId/polls — création d'un sondage. */
supportRouter.post(
  '/conversations/:publicId/polls',
  validate(
    z.object({
      question: z.string().trim().min(4).max(300),
      options: z.array(z.string().trim().min(1).max(160)).min(2).max(8),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await service.createPoll(actor(req), req.params.publicId, req.body as { question: string; options: string[] }),
      undefined,
      201,
    );
  },
);

/** POST /api/v1/support/conversations/:publicId/polls/:pollPublicId/vote — voter. */
supportRouter.post(
  '/conversations/:publicId/polls/:pollPublicId/vote',
  validate(z.object({ optionId: z.coerce.number().int().positive() })),
  async (req, res) => {
    ok(
      res,
      await service.votePoll(
        actor(req),
        req.params.publicId,
        req.params.pollPublicId,
        Number(req.body.optionId),
      ),
    );
  },
);

/** POST /api/v1/support/conversations/:publicId/messages/bulk-delete — suppression groupée. */
supportRouter.post(
  '/conversations/:publicId/messages/bulk-delete',
  validate(
    z.object({
      messageIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
      scope: z.enum(['me', 'all']).optional().default('all'),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await service.deleteMessagesBulk(
        actor(req),
        req.params.publicId,
        req.body.messageIds,
        req.body.scope,
      ),
    );
  },
);

/** DELETE /api/v1/support/conversations/:publicId — suppression depuis la liste. */
supportRouter.delete('/conversations/:publicId', async (req, res) => {
  ok(res, await service.deleteConversation(actor(req), req.params.publicId));
});

/** DELETE /api/v1/support/conversations/:publicId/messages/:messageId?scope=me|all */
supportRouter.delete(
  '/conversations/:publicId/messages/:messageId',
  validate(z.object({ scope: z.enum(['me', 'all']).optional().default('all') }), 'query'),
  async (req, res) => {
    const { scope } = (req as unknown as { validatedQuery: { scope: 'me' | 'all' } }).validatedQuery;
    ok(
      res,
      await service.deleteMessage(actor(req), req.params.publicId, Number(req.params.messageId), scope),
    );
  },
);

/** PATCH /api/v1/support/conversations/:publicId/messages/:messageId — modification pendant 15 minutes. */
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

/** POST /api/v1/notifications/:id/reply — réponse directe depuis une notification. */
notificationsRouter.post(
  '/:id/reply',
  validate(z.object({ body: z.string().trim().min(1).max(5000) })),
  async (req, res) => {
    ok(res, await service.replyFromNotification(actor(req), Number(req.params.id), req.body.body), undefined, 201);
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
