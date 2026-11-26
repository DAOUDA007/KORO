// Environnement de test d'intégration : vrai PostgreSQL, vrai serveur HTTP + Socket.IO.
//
// - Avec TEST_DATABASE_URL (CI avec un service Postgres) : le schéma public est
//   recréé puis migré.
// - Sinon : un PostgreSQL 16 éphémère est lancé (paquet embedded-postgres) sur
//   un port libre, dans un dossier temporaire supprimé à la fin.
//
// Redis est désactivé : les tests couvrent ainsi les replis mémoire (rate
// limit, présence, cache off), comportement par défaut en développement.
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

export async function startTestEnv() {
  let embedded = null;
  let dataDir = null;
  let databaseUrl = process.env.TEST_DATABASE_URL;

  if (!databaseUrl) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const port = await freePort();
    dataDir = await mkdtemp(path.join(os.tmpdir(), 'koro-pg-'));
    embedded = new EmbeddedPostgres({
      databaseDir: dataDir, user: 'koro', password: 'koro', port, persistent: false, onLog: () => {},
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
    });
    await embedded.initialise();
    await embedded.start();
    await embedded.createDatabase('koro_test');
    databaseUrl = `postgres://koro:koro@localhost:${port}/koro_test`;
  }

  // La configuration est lue à l'import : définir l'environnement AVANT
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    REDIS_URL: '',
    JWT_ACCESS_SECRET: 'test-secret-'.padEnd(64, 'x'),
    JWT_ACCESS_TTL: '15m',
    CORS_ORIGIN: '*',
    PUBLIC_URL: 'http://localhost:4000',
    UPLOAD_DIR: path.join(os.tmpdir(), 'koro-test-uploads'),
    // Limites hautes : les tests ne doivent pas se faire limiter par accident
    RATE_LIMIT_MAX: '10000',
    AUTH_RATE_LIMIT_MAX: '10000',
  });

  const { pool, closeDb } = await import('../src/config/db.js');
  if (process.env.TEST_DATABASE_URL) {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
  const { runMigrations } = await import('../src/scripts/migrate.js');
  await runMigrations(pool, { log: () => {} });

  const { createApp } = await import('../src/app.js');
  const { initSockets } = await import('../src/sockets/index.js');
  const app = createApp();
  const server = http.createServer(app);
  const io = await initSockets(server);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://localhost:${server.address().port}`;

  async function stop() {
    await new Promise((resolve) => io.close(() => resolve()));
    await closeDb();
    if (embedded) {
      await embedded.stop();
      await rm(dataDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  return { app, server, io, pool, baseUrl, stop };
}

let counter = 0;

/** Crée un compte via l'API et renvoie { user, accessToken, refreshToken, auth }. */
export async function createUser(request, app, { role = 'buyer', name } = {}) {
  counter += 1;
  const handle = `${name ?? role.slice(0, 5)}_${process.pid}_${counter}`.slice(0, 30);
  const res = await request(app)
    .post('/api/auth/register')
    .send({ username: handle, email: `${handle}@test.koro`, password: 'Password123!', displayName: handle, role, city: 'Abidjan' });
  if (res.status !== 201) throw new Error(`register ${res.status}: ${JSON.stringify(res.body)}`);
  return { ...res.body, auth: { Authorization: `Bearer ${res.body.accessToken}` } };
}

export async function createOffer(request, app, merchant, overrides = {}) {
  const res = await request(app)
    .post('/api/offers')
    .set(merchant.auth)
    .send({ title: 'Robe wax', priceAmount: 15000, stock: 5, category: 'mode', city: 'Abidjan', ...overrides });
  if (res.status !== 201) throw new Error(`offer ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.offer;
}

export async function createVideo(request, app, creator, overrides = {}) {
  const res = await request(app)
    .post('/api/videos')
    .set(creator.auth)
    .send({ videoUrl: 'https://cdn.test/v.mp4', caption: 'Test', category: 'mode', city: 'Abidjan', ...overrides });
  if (res.status !== 201) throw new Error(`video ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.video;
}
