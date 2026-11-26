import http from 'node:http';
import { env } from './config/env.js';
import { closeDb, checkDb } from './config/db.js';
import { closeRedis } from './config/redis.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);

try {
  await checkDb();
} catch (err) {
  logger.error('PostgreSQL injoignable. Vérifiez DATABASE_URL et que la base tourne.', { error: err.message });
  process.exit(1);
}

const io = await initSockets(server);

server.listen(env.PORT, () => logger.info(`KORO API prête sur http://localhost:${env.PORT}`));

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} reçu, arrêt en cours`);
  const force = setTimeout(() => process.exit(1), 10_000).unref();
  // io.close() ferme aussi le serveur HTTP
  await new Promise((resolve) => io.close(() => resolve()));
  await Promise.allSettled([closeDb(), closeRedis()]);
  clearTimeout(force);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => logger.error('Promesse rejetée non gérée', { error: err?.message, stack: err?.stack }));
