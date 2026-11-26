import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import path from 'node:path';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { rateLimit } from './middlewares/rateLimit.middleware.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';

export const corsOptions = {
  origin(origin, callback) {
    // Requêtes sans Origin (curl, applis natives, tests) : autorisées
    if (!origin || env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
};

export function createApp() {
  const app = express();

  // Derrière Render / Nginx : l'IP réelle vient de X-Forwarded-For
  if (env.isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      // Les médias sont lus depuis une autre origine (le frontend)
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors(corsOptions));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));

  // Fichiers uploadés (vidéos, images, vocaux). Noms aléatoires : cache long.
  app.use(
    '/uploads',
    express.static(path.resolve(env.UPLOAD_DIR), { maxAge: '30d', immutable: true, fallthrough: false, index: false }),
  );

  app.use('/api', rateLimit({ name: 'api' }), apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
