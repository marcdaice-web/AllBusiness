import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { allSettings, updateSetting } from '../../common/utils/settings.js';

export const settingsRouter = Router();

settingsRouter.use(authenticate);

/**
 * GET /api/v1/settings — paramètres centralisés (§3.7, §16) :
 * les valeurs sensibles ne sont jamais exposées en lecture.
 */
settingsRouter.get('/', async (_req, res) => {
  const rows = await allSettings();
  ok(res, rows.filter((r) => !('is_sensitive' in r ? (r as { is_sensitive?: number }).is_sensitive : false)));
});

/** PATCH /api/v1/settings/:key — mise à jour journalisée (§16, R11). */
settingsRouter.patch(
  '/:key',
  requirePermission('settings.manage'),
  validate(z.object({ value: z.string().min(1).max(2000) })),
  async (req, res) => {
    const auth = req.auth!;
    await updateSetting(req.params.key, req.body.value, { id: auth.id, publicId: auth.publicId });
    ok(res, { key: req.params.key, updated: true });
  },
);
