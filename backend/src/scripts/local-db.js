// PostgreSQL 16 local sans Docker (paquet embedded-postgres, dev uniquement).
// Mêmes identifiants que docker-compose.yml : koro / koro, base "koro", port 5432.
// Usage : npm run db:local   (Ctrl+C pour arrêter, les données restent dans .pg-dev/)
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const databaseDir = path.join(root, '.pg-dev');
const port = Number(process.env.LOCAL_PG_PORT ?? 5432);
const isNew = !existsSync(databaseDir);

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'koro',
  password: 'koro',
  port,
  persistent: true,
  // Windows initialise sinon en WIN1252, incompatible avec les emojis
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

if (isNew) await pg.initialise();
await pg.start();
if (isNew) await pg.createDatabase('koro');

console.log(`PostgreSQL 16 prêt : postgres://koro:koro@localhost:${port}/koro (Ctrl+C pour arrêter)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
