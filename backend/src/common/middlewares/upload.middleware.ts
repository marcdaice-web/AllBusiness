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

/**
 * En production, STORAGE_DIR pointe sur le disque persistant Render
 * (/var/data/storage). Si le disque n'est pas monté, le dossier n'est pas
 * créable (EACCES : /var/data n'existe pas) et le service refusait de démarrer.
 * On retombe alors sur ./storage pour que l'API reste disponible, en le
 * signalant clairement : sans disque, les fichiers sont perdus au redéploiement.
 */
function ensureStorageDir(): string {
  const configured = path.resolve(process.cwd(), env.STORAGE_DIR);
  try {
    fs.mkdirSync(configured, { recursive: true });
    return configured;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code ?? 'erreur inconnue';
    const fallback = path.resolve(process.cwd(), 'storage');
    fs.mkdirSync(fallback, { recursive: true });
    console.warn(
      `[storage] STORAGE_DIR="${configured}" inaccessible (${code}) — repli sur "${fallback}". ` +
        'Les fichiers seront perdus à chaque déploiement : monter un disque Render sur /var/data.',
    );
    // Les routes résolvent les fichiers via process.env.STORAGE_DIR : on aligne.
    process.env.STORAGE_DIR = fallback;
    return fallback;
  }
}

const PRIVATE_STORAGE = ensureStorageDir();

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

/** Pièces jointes de messagerie : images, PDF et fichiers audio (15 Mo maxi). */
const CHAT_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
]);
export const chatUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    // Un enregistrement vocal navigateur arrive en « audio/webm;codecs=opus » :
    // les paramètres de codec ne font pas partie du type MIME et faisaient
    // échouer l'envoi alors que la note vocale semblait prête côté expéditeur.
    const mime = file.mimetype.split(';')[0].trim().toLowerCase();
    if (!CHAT_MIME.has(mime)) {
      cb(AppError.validation('Type de pièce jointe non autorisé (image, PDF ou audio)'));
      return;
    }
    file.mimetype = mime;
    cb(null, true);
  },
});

/** Photo d'un modèle d'ordre de mission : transcrite en document Word/PDF (5 Mo maxi). */
export const templateImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME.has(file.mimetype)) {
      cb(AppError.validation('Le modèle importé doit être une image PNG, JPEG ou WebP'));
      return;
    }
    cb(null, true);
  },
});

export { PRIVATE_STORAGE };
