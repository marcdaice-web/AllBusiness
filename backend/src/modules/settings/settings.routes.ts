import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { upload } from '../../common/middlewares/upload.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { allSettings, getSetting, updateSetting } from '../../common/utils/settings.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import { execute, queryOne } from '../../config/database.js';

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

/** GET /api/v1/settings/logo — fichier du logo (authentifié). */
settingsRouter.get('/logo', authenticate, async (_req, res) => {
  const fid = await getSetting('company.logo');
  if (!fid) throw AppError.notFound('Aucun logo');
  const info = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    'SELECT storage_path, mime_type, original_name FROM stored_files WHERE public_id = ?',
    [fid],
  );
  if (!info) throw AppError.notFound('Logo introuvable');
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', info.storage_path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier logo introuvable');
  res.setHeader('Content-Type', info.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(info.original_name).replace(/["\\]/g, '')}"`);
  res.sendFile(fullPath);
});

/** POST /api/v1/settings/logo — import/modification du logo (admin). */
settingsRouter.post(
  '/logo',
  authenticate,
  requirePermission('settings.manage'),
  upload.single('file'),
  async (req, res) => {
    const file = (req as unknown as { file?: { originalname: string; filename: string; mimetype: string; size: number } }).file;
    if (!file) throw AppError.badRequest('Aucun fichier fourni (champ « file »)');
    const auth = req.auth!;
    const fid = await registerUploadedFile(auth.id, 'company_logo', file);
    await updateSetting('company.logo', fid, { id: auth.id, publicId: auth.publicId });
    ok(res, { logo: fid }, undefined, 201);
  },
);

/** DELETE /api/v1/settings/logo — suppression du logo. */
settingsRouter.delete('/logo', authenticate, requirePermission('settings.manage'), async (req, res) => {
  const auth = req.auth!;
  await updateSetting('company.logo', '', { id: auth.id, publicId: auth.publicId });
  ok(res, { removed: true });
});
