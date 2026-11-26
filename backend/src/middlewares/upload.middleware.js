import multer from 'multer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';

// Type MIME accepté -> [famille, extension imposée]. L'extension ne vient
// jamais du nom de fichier client.
export const ALLOWED_TYPES = {
  'video/mp4': ['video', '.mp4'],
  'video/webm': ['video', '.webm'],
  'video/quicktime': ['video', '.mov'],
  'image/jpeg': ['image', '.jpg'],
  'image/png': ['image', '.png'],
  'image/webp': ['image', '.webp'],
  'audio/webm': ['audio', '.webm'],
  'audio/ogg': ['audio', '.ogg'],
  'audio/mpeg': ['audio', '.mp3'],
  'audio/mp4': ['audio', '.m4a'],
  'audio/aac': ['audio', '.aac'],
};

const root = path.resolve(env.UPLOAD_DIR);

// Arborescence structurée : uploads/<famille>/<AAAA>/<MM>/<uuid>.<ext>
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const [kind] = ALLOWED_TYPES[file.mimetype];
    const now = new Date();
    const dir = path.join(root, kind, String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'));
    mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    cb(null, `${randomUUID()}${ALLOWED_TYPES[file.mimetype][1]}`);
  },
});

export const uploadSingle = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    // Les navigateurs ajoutent parfois « ;codecs=opus » au type des enregistrements
    file.mimetype = file.mimetype.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES[file.mimetype]) return cb(badRequest(`Type de fichier non supporté : ${file.mimetype}`, undefined, 'UNSUPPORTED_MEDIA'));
    cb(null, true);
  },
}).single('file');

export function publicUrlFor(filePath) {
  const relative = path.relative(root, filePath).split(path.sep).join('/');
  return `${env.publicUrl}/uploads/${relative}`;
}
