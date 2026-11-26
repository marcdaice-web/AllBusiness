import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../errors/app-error.js';

/**
 * Téléversement (§21.3) : type, taille et nom contrôlés ; stockage PRIVÉ
 * distinct de frontend/public (§17.5) — aucun document accessible par URL.
 */
const PRIVATE_STORAGE = path.resolve(process.cwd(), env.STORAGE_DIR);

fs.mkdirSync(PRIVATE_STORAGE, { recursive: true });

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRIVATE_STORAGE),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    const safeExt = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '.bin';
    cb(null, `${crypto.randomBytes(24).toString('hex')}${safeExt}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(AppError.validation(`Type de fichier non autorisé: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

/** Photo de profil : images uniquement, 3 Mo maxi (même espace privé). */
const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const avatarUpload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME.has(file.mimetype)) {
      cb(AppError.validation('La photo de profil doit être une image PNG, JPEG ou WebP'));
      return;
    }
    cb(null, true);
  },
});

/** Visuel d'une annonce produit : images uniquement, 5 Mo maxi (même espace privé). */
export const productImageUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME.has(file.mimetype)) {
      cb(AppError.validation("L'image du produit doit être une image PNG, JPEG ou WebP"));
      return;
    }
    cb(null, true);
  },
});

export { PRIVATE_STORAGE };
