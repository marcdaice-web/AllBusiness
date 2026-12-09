import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import * as service from './missions.service.js';
import { renderMissionOrderPdf } from './missions.pdf.js';
import { loadProviderActivity, renderProviderActivityPdf } from './missions.activity.pdf.js';
import {
  analyseTemplateImage,
  readActiveTemplate,
  renderTemplateDocx,
  renderTemplatePdf,
  renderTemplateWord,
  saveTemplate,
} from './mission-template.service.js';
import { templateImageUpload } from '../../common/middlewares/upload.middleware.js';

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string> } }): service.Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return { id: a.id, publicId: a.publicId, accountType: a.accountType, permissions: a.permissions };
};

export const missionsRouter = Router();

missionsRouter.use(authenticate);

const templateSchema = z.object({
  intro: z.string().trim().min(10).max(2000),
  paymentTerms: z.string().trim().min(5).max(2000),
  obligations: z.string().trim().min(5).max(2000),
  startConditions: z.string().trim().min(5).max(2000),
  closureConditions: z.string().trim().min(5).max(2000),
  incidentTerms: z.string().trim().min(5).max(2000),
  footerNote: z.string().trim().min(5).max(1000),
  agentBlockTitle: z.string().trim().min(3).max(160),
  agentSignatureLabel: z.string().trim().min(3).max(160),
  providerBlockTitle: z.string().trim().min(3).max(160),
  providerSignatureLabel: z.string().trim().min(3).max(160),
  importedImage: z.string().max(8_000_000).nullable().optional(),
  importedImageName: z.string().trim().max(200).nullable().optional(),
  importedZones: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(40),
        label: z.string().trim().min(1).max(80),
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        width: z.number().min(0.1).max(1),
        size: z.number().min(6).max(16),
        align: z.enum(['left', 'right', 'center']),
      }),
    )
    .max(20)
    .nullable()
    .optional(),
  importedWidth: z.number().int().positive().nullable().optional(),
  importedHeight: z.number().int().positive().nullable().optional(),
});

/** Modèle d'ordre de mission — lecture par les acteurs habilités. */
missionsRouter.get(
  '/order-template',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    ok(res, await readActiveTemplate());
  },
);

/** Modèle Word (.doc) — ouvrable et modifiable dans Microsoft Word. */
missionsRouter.get(
  '/order-template/word',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    const current = await readActiveTemplate();
    const file = renderTemplateWord(current);
    res.setHeader('Content-Type', 'application/msword; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="modele-ordre-mission-all-business.doc"');
    res.send(file);
  },
);

/** Modèle Word .docx — export au format Word exigé par la consigne. */
missionsRouter.get(
  '/order-template/docx',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    const current = await readActiveTemplate();
    const file = await renderTemplateDocx(current);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="modele-ordre-mission-all-business.docx"');
    res.send(file);
  },
);

/** Modèle PDF — export au format PDF. */
missionsRouter.get(
  '/order-template/pdf',
  requirePermission('mission.manage_template'),
  async (_req, res) => {
    const current = await readActiveTemplate();
    const file = await renderTemplatePdf(current);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="modele-ordre-mission-all-business.pdf"');
    res.send(file);
  },
);

/**
 * POST /api/v1/missions/order-template/import — nouveau modèle à partir d'une
 * photo : l'image est transcrite dans le modèle actif puis exportable en Word
 * (.docx) ou PDF, au choix de l'administrateur.
 */
missionsRouter.post(
  '/order-template/import',
  requirePermission('mission.manage_template'),
  templateImageUpload.single('file'),
  async (req, res) => {
    const file = (req as unknown as {
      file?: { originalname: string; mimetype: string; buffer: Buffer };
    }).file;
    if (!file) throw new Error('Aucune image fournie (champ « file »)');
    const dataUrl = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const current = await readActiveTemplate();
    // Analyse réelle de l'image : dimensions puis structuration des rubriques.
    const analysis = analyseTemplateImage(file.buffer);
    const saved = await saveTemplate(actor(req), {
      ...current.content,
      importedImage: dataUrl,
      importedImageName: file.originalname,
      importedZones: analysis.zones,
      importedWidth: analysis.width,
      importedHeight: analysis.height,
    });
    ok(
      res,
      {
        id: saved.id,
        importedImageName: file.originalname,
        importedWidth: analysis.width,
        importedHeight: analysis.height,
        zones: analysis.zones,
        content: saved.content,
      },
      undefined,
      201,
    );
  },
);

/** Enregistrement du modèle complété par le responsable des opérations.
 *  La photo importée n'est jamais renvoyée par l'interface (limite du corps
 *  JSON) : elle est conservée depuis le modèle actif. */
missionsRouter.put(
  '/order-template',
  requirePermission('mission.manage_template'),
  validate(templateSchema),
  async (req, res) => {
    const current = await readActiveTemplate();
    ok(
      res,
      await saveTemplate(actor(req), {
        ...(req.body as typeof current.content),
        importedImage: current.content.importedImage ?? null,
        importedImageName: current.content.importedImageName ?? null,
        importedZones: (req.body as typeof current.content).importedZones ?? current.content.importedZones ?? null,
        importedWidth: (req.body as typeof current.content).importedWidth ?? current.content.importedWidth ?? null,
        importedHeight: (req.body as typeof current.content).importedHeight ?? current.content.importedHeight ?? null,
      }),
    );
  },
);

/** Suppression de la photo importée du modèle. */
missionsRouter.delete(
  '/order-template/import',
  requirePermission('mission.manage_template'),
  async (req, res) => {
    const current = await readActiveTemplate();
    const saved = await saveTemplate(actor(req), {
      ...current.content,
      importedImage: null,
      importedImageName: null,
      importedZones: null,
      importedWidth: null,
      importedHeight: null,
    });
    ok(res, { id: saved.id, content: saved.content });
  },
);

const createSchema = z.object({
  requestPublicId: z.string().min(3).max(40),
  providerPublicId: z.string().min(3).max(40),
  title: z.string().trim().min(4).max(160).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  location: z.string().trim().min(2).max(200).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  amount: z.number().int().positive(),
  depositAmount: z.number().int().min(0).optional(),
  depositPct: z.number().min(0).max(100).optional(),
  // Commission ALL BUSINESS : de 5 % à 30 % maximum, par pas de 5 % (consigne 08/11).
  commissionRatePct: z
    .number()
    .min(5, 'La commission minimale est de 5 %')
    .max(30, 'La commission maximale est de 30 %')
    .refine((value) => value % 5 === 0, 'La commission doit être un multiple de 5 %')
    .optional(),
  obligations: z.string().max(2000).optional(),
  paymentTerms: z.string().max(2000).optional(),
  startConditions: z.string().max(2000).optional(),
  closureConditions: z.string().max(2000).optional(),
  incidentTerms: z.string().max(2000).optional(),
});

/** POST /api/v1/missions — création de l'ordre de mission (§8.3, R1) */
missionsRouter.post('/', validate(createSchema), async (req, res) => {
  ok(res, await service.createMission(actor(req), req.body), undefined, 201);
});

const listQuery = z.object({
  scope: z.enum(['own', 'all']).optional(),
  status: z
    .enum([
      'draft_order', 'order_sent', 'accepted', 'refused', 'deposit_pending', 'in_progress',
      'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed', 'cancelled',
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** GET /api/v1/missions — liste selon la propriété des données */
missionsRouter.get('/', validate(listQuery, 'query'), async (req, res) => {
  const filters = (req as unknown as { validatedQuery: z.infer<typeof listQuery> }).validatedQuery;
  ok(res, await service.listMissions(actor(req), filters));
});

/** GET /api/v1/missions/orders — registre lisible des ordres et signatures. */
missionsRouter.get('/orders', async (req, res) => {
  ok(res, await service.listMissionOrders(actor(req)));
});

/**
 * GET /api/v1/missions/activity.pdf — historique d'activité du prestataire
 * (missions, documents signés, incidents, reversements), filtrable par période.
 */
missionsRouter.get(
  '/activity.pdf',
  validate(
    z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    'query',
  ),
  async (req, res) => {
    const a = actor(req);
    const filters = (req as unknown as { validatedQuery: { from?: string; to?: string } }).validatedQuery;
    const activity = await loadProviderActivity(a.id, filters);
    const pdf = await renderProviderActivityPdf(activity);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="all-business-activite-prestataire.pdf"');
    res.send(pdf);
  },
);

/** GET /api/v1/missions/:publicId/order.pdf — ordre de mission PDF (scénario 3). */
missionsRouter.get('/:publicId/order.pdf', async (req, res) => {
  const document = await service.getMissionOrderDocument(actor(req), req.params.publicId);
  const pdf = await renderMissionOrderPdf(document as never);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="ordre-mission-${req.params.publicId}.pdf"`,
  );
  res.send(pdf);
});

/** GET /api/v1/missions/:publicId — dossier complet (§3.1) */
missionsRouter.get('/:publicId', async (req, res) => {
  ok(res, await service.getMissionDetail(actor(req), req.params.publicId));
});

const orderAction = z.object({ reason: z.string().trim().max(500).optional() });

/** POST /api/v1/missions/:publicId/send-order — envoi de l'ordre (§8.3) */
missionsRouter.post(
  '/:publicId/send-order',
  requirePermission('mission.send_order'),
  validate(z.object({ signatureName: z.string().trim().min(3).max(160) })),
  async (req, res) => {
    ok(res, await service.sendOrder(actor(req), req.params.publicId, req.body.signatureName));
  },
);

/** POST /api/v1/missions/:publicId/respond — acceptation / refus (§8.4) */
missionsRouter.post(
  '/:publicId/respond',
  validate(
    z.object({
      decision: z.enum(['accept', 'decline']),
      reason: z.string().trim().max(500).optional(),
      signatureName: z.string().trim().min(3).max(160).optional(),
      /** Tracé manuscrit (canvas) : PNG en data URL, taille limitée. */
      signatureImage: z.string().trim().max(2_500_000).optional(),
    }),
  ),
  async (req, res) => {
    const { decision, reason, signatureName, signatureImage } = req.body;
    ok(
      res,
      await service.respondToOrder(
        actor(req),
        req.params.publicId,
        decision,
        reason,
        signatureName,
        signatureImage,
      ),
    );
  },
);

/** GET /api/v1/missions/:publicId/order/status — état du circuit de signature. */
missionsRouter.get('/:publicId/order/status', async (req, res) => {
  const detail = (await service.getMissionDetail(actor(req), req.params.publicId)) as Record<string, any>;
  const order = (detail.orders ?? [])[0] ?? null;
  ok(res, {
    order,
    missing: service.orderMissingFields(detail),
    steps: {
      agentSigned: Boolean(order?.agentSignedAt),
      sent: Boolean(order?.sentAt),
      providerSigned: Boolean(order?.providerSignedAt),
      opsVerified: Boolean(order?.opsVerifiedAt),
      opsSigned: Boolean(order?.opsSignedAt),
      financeSubmitted: Boolean(order?.financeSubmittedAt),
      financeValidated: order?.financeDecision === 'approved',
    },
  });
});

/** POST /api/v1/missions/:publicId/order/verify — vérification de la signature prestataire. */
missionsRouter.post('/:publicId/order/verify', async (req, res) => {
  ok(res, await service.verifyOrderSignature(actor(req), req.params.publicId));
});

/** POST /api/v1/missions/:publicId/order/ops-sign — signature finale des opérations. */
missionsRouter.post(
  '/:publicId/order/ops-sign',
  validate(
    z.object({
      signatureName: z.string().trim().min(3).max(160),
      signatureImage: z.string().trim().max(2_500_000).optional(),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await service.signOrderByOperations(
        actor(req),
        req.params.publicId,
        req.body.signatureName,
        req.body.signatureImage,
      ),
    );
  },
);

/** PATCH /api/v1/missions/:publicId/provider — réaffectation sans nouvelle validation financière. */
missionsRouter.patch(
  '/:publicId/provider',
  validate(
    z.object({
      providerPublicId: z.string().trim().min(3).max(40),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await service.reassignMissionProvider(
        actor(req),
        req.params.publicId,
        req.body.providerPublicId,
        req.body.reason,
      ),
    );
  },
);

/** POST /api/v1/missions/:publicId/order/finance-submit — transmission au financier. */
missionsRouter.post('/:publicId/order/finance-submit', async (req, res) => {
  ok(res, await service.submitOrderToFinance(actor(req), req.params.publicId));
});

/** PATCH /api/v1/missions/:publicId/details — préparation et corrections de l'ordre. */
missionsRouter.patch(
  '/:publicId/details',
  validate(
    z.object({
      title: z.string().trim().min(4).max(160).optional(),
      description: z.string().trim().min(10).max(5000).optional(),
      location: z.string().trim().min(2).max(200).optional(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.updateMissionDetails(actor(req), req.params.publicId, req.body));
  },
);

/** POST /api/v1/missions/:publicId/order/return — retour pour correction motivé. */
missionsRouter.post(
  '/:publicId/order/return',
  validate(z.object({ reason: z.string().trim().min(5).max(500) })),
  async (req, res) => {
    ok(res, await service.returnOrderForCorrection(actor(req), req.params.publicId, req.body.reason));
  },
);

/** POST /api/v1/missions/:publicId/order/finance-validate — validation financière. */
missionsRouter.post(
  '/:publicId/order/finance-validate',
  validate(
    z.object({
      decision: z.enum(['approve', 'reject']),
      reason: z.string().trim().max(500).optional(),
      signatureName: z.string().trim().max(160).optional(),
      signatureImage: z.string().trim().max(2_500_000).optional(),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await service.validateOrderFinance(
        actor(req),
        req.params.publicId,
        req.body.decision,
        req.body.reason,
        req.body.signatureName,
        req.body.signatureImage,
      ),
    );
  },
);

/** POST /api/v1/missions/:publicId/start — démarrage bloqué sans acompte (§8.5, R2) */
missionsRouter.post('/:publicId/start', validate(z.object({ note: z.string().max(2000).optional() })), async (req, res) => {
  ok(res, await service.startMission(actor(req), req.params.publicId, req.body.note));
});

/** POST /api/v1/missions/:publicId/evidences — preuves d'exécution (§8.6) */
missionsRouter.post(
  '/:publicId/evidences',
  validate(
    z.object({
      kind: z.enum(['progress', 'issue', 'end_proof']),
      note: z.string().max(2000).optional(),
      storedFileId: z.string().max(40).optional(),
    }),
  ),
  async (req, res) => {
    ok(res, await service.addEvidence(actor(req), req.params.publicId, req.body), undefined, 201);
  },
);

/** POST /api/v1/missions/:publicId/end — fin de prestation (§8.6) */
missionsRouter.post('/:publicId/end', async (req, res) => {
  ok(res, await service.endMission(actor(req), req.params.publicId));
});

/** POST /api/v1/missions/:publicId/confirm — confirmation client (§8.7) */
missionsRouter.post(
  '/:publicId/confirm',
  validate(
    z.object({
      outcome: z.enum(['confirmed', 'issue']),
      note: z.string().trim().max(2000).optional(),
    }),
  ),
  async (req, res) => {
    const { outcome, note } = req.body;
    ok(res, await service.confirmExecution(actor(req), req.params.publicId, outcome, note));
  },
);

/** DELETE /api/v1/missions/:publicId/history — vider l'historique (supervision). */
missionsRouter.delete(
  '/:publicId/history',
  requirePermission('mission.view_all'),
  async (req, res) => {
    ok(res, await service.deleteMissionHistory(actor(req), req.params.publicId));
  },
);

/** DELETE /api/v1/missions/:publicId/history/:historyId — supprimer une ligne. */
missionsRouter.delete(
  '/:publicId/history/:historyId',
  requirePermission('mission.view_all'),
  async (req, res) => {
    const historyId = Number(req.params.historyId);
    if (!Number.isInteger(historyId) || historyId <= 0) return ok(res, { deleted: 0 });
    ok(res, await service.deleteMissionHistory(actor(req), req.params.publicId, historyId));
  },
);

/** PATCH /api/v1/missions/:publicId/status — attente / annulation / clôture (§8.8) */
missionsRouter.patch(
  '/:publicId/status',
  validate(
    z.object({
      status: z.enum(['on_hold', 'cancelled', 'closed', 'in_progress']),
      reason: z.string().trim().max(500).optional(),
    }),
  ),
  async (req, res) => {
    const { status, reason } = req.body;
    ok(res, await service.changeMissionStatus(actor(req), req.params.publicId, status, reason));
  },
);
