# KORO

Fil vidéo court, messagerie temps réel et commande en 2 clics, dans une seule application mobile-first pensée pour les réseaux 3G/4G irréguliers.

- **Découvrir** : vidéos verticales plein écran, préchargement limité à la vidéo suivante, résolution adaptée au réseau.
- **Discuter** : messagerie Socket.IO avec présence en ligne, « écrit… », accusés ✓ / ✓✓ / ✓✓ bleu, photos, vidéos et vocaux, file d'envoi hors ligne.
- **Acheter** : chaque vidéo peut porter une offre (produit, service, réservation). « Commander » → « Confirmer » crée la commande, ouvre la discussion avec le vendeur et y dépose une carte commande que les deux parties font avancer en direct.

Le produit est décrit dans [SPECIFICATIONS.md](SPECIFICATIONS.md) : rôles, parcours, machine d'états des commandes, stratégie réseau faible.

---

## Architecture

```
KORO/
├── backend/                 API Node.js 20+ (ESM) — Express 5, PostgreSQL, Redis, Socket.IO
│   ├── migrations/          001…003 *.sql, numérotées et idempotentes
│   ├── src/
│   │   ├── config/          env (validé par zod), db (pool + withTransaction), redis (reconnexion + repli)
│   │   ├── middlewares/     auth (JWT), validate (zod), rateLimit (Redis/mémoire), upload, error
│   │   ├── routes/ → controllers/ → services/ → repositories/
│   │   ├── sockets/         handshake JWT, rooms user:<id> et conv:<id>, présence, émetteur découplé
│   │   ├── validators/      schémas zod de tous les payloads REST et Socket.IO
│   │   ├── scripts/         migrate, seed, local-db (PostgreSQL sans Docker)
│   │   └── utils/
│   └── tests/               tests d'intégration (vrai PostgreSQL, vrai serveur Socket.IO)
├── frontend/                React 19 + Vite — PWA mobile-first
│   ├── public/              manifest, service worker (shell uniquement), icône
│   └── src/
│       ├── api/             client Axios (refresh automatique) + endpoints
│       ├── sockets/         client Socket.IO (reconnexion, refresh du jeton au handshake)
│       ├── stores/          Zustand : session, messagerie (file d'envoi persistée), toasts
│       ├── components/      ui, layout, feed, offers, chat
│       └── pages/           Feed, Explorer, Publier, Messages, Discussion, Profil, Connexion…
├── docker-compose.yml       PostgreSQL 16 + Redis 7 pour le développement
└── render.yaml              blueprint de production (API + PostgreSQL + Redis)
```

**Choix structurants**

| Sujet | Choix |
|---|---|
| Pagination | Curseurs opaques partout. Le feed fige un instant d'ancrage au premier chargement : l'ordre reste stable et une vidéo publiée pendant le défilement n'apparaît pas au milieu. |
| Classement du feed | `(likes×3 + commentaires×4 + partages×5 + vues×0,1) / (âge_h + 2)^1,5`, calculé en SQL sur 30 jours glissants. |
| Cache | Pages du feed en Redis 30 s, invalidées par version (`feed:version`) : aucune suppression en masse. L'état propre au spectateur (like, abonnement) est ajouté après lecture du cache. |
| Commandes | Une transaction : verrou de l'offre (`FOR UPDATE`) → contrôle et décrément du stock → conversation → commande et historique → carte dans le fil. Diffusion Socket.IO après `COMMIT`. L'annulation restitue le stock. |
| Messages | `clientId` généré côté client, unique par expéditeur en base : un renvoi après coupure n'est jamais dupliqué. Ordre total par `seq`. |
| Sessions | Access token JWT de 15 min, gardé en mémoire. Refresh token opaque de 30 jours, stocké hashé et renouvelé à chaque usage. Réutiliser un jeton révoqué révoque toute la famille. |
| Sans Redis | L'API reste fonctionnelle : cache désactivé, rate limit et présence en mémoire. |

---

## Lancer en local

Prérequis : **Node.js 20+** et npm. Docker est facultatif.

### 1. Bases de données

Avec Docker :

```bash
docker-compose up -d            # PostgreSQL 16 (5432) + Redis 7 (6379)
```

Sans Docker, ce script lance un vrai PostgreSQL 16 local avec les mêmes identifiants :

```bash
cd backend && npm install
npm run db:local                # laisser ce terminal ouvert (données dans backend/.pg-dev/)
```

Dans ce cas, Redis est absent et l'API bascule automatiquement sur ses replis en mémoire.

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
# Générer le secret JWT et le coller dans JWT_ACCESS_SECRET :
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

npm run migrate                 # applique migrations/001…003
npm run seed                    # données de démo (VIDE les tables, refusé en production)
npm run dev                     # http://localhost:4000 (rechargement auto)
```

Comptes de démo, tous avec le mot de passe `Password123!` :

| Rôle | E-mail |
|---|---|
| Acheteuse | `aya@koro.local` |
| Acheteur | `ibrahim@koro.local` |
| Vendeuse mode | `awa@koro.local` |
| Restaurant | `moussa@koro.local` |
| Salon de coiffure | `fatou@koro.local` |
| Réparation téléphones | `koffi@koro.local` |
| Admin | `admin@koro.local` |

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env            # VITE_API_URL et VITE_SOCKET_URL
npm run dev                     # http://localhost:5173
```

**Tester sur un téléphone.** Placez le téléphone sur le même Wi-Fi que l'ordinateur et ouvrez `http://<IP-du-PC>:5173`. Dans `frontend/.env`, remplacez `localhost` par cette IP. Ajoutez `http://<IP-du-PC>:5173` à `CORS_ORIGIN` et mettez `PUBLIC_URL=http://<IP-du-PC>:4000` dans `backend/.env`.

### 4. Tests

```bash
cd backend
npm test
```

Les **44 tests d'intégration** utilisent un vrai PostgreSQL 16, démarré pour chaque fichier dans un dossier temporaire, et un vrai serveur HTTP et Socket.IO. Ils couvrent :

- **auth** : inscription, connexion, rotation et réutilisation du refresh token, rôles, profils et abonnements ;
- **feed** : pagination complète sans doublon, stabilité de l'ordre, ancre temporelle, filtres, likes, vues, commentaires, offres épinglées ;
- **commandes** : atomicité, refus de survente sous 6 commandes simultanées, toutes les transitions, restitution du stock, droits d'accès ;
- **sockets** : handshake, rooms, déduplication, accusés de réception et de lecture, saisie, cartes commande en direct, présence multi-appareils.

En CI, définissez `TEST_DATABASE_URL` pour utiliser une base existante. Son schéma `public` est alors recréé.

### Scripts

| Dossier | Commande | Effet |
|---|---|---|
| backend | `npm run dev` / `npm start` | API + Socket.IO |
| backend | `npm run migrate` | Migrations en attente (verrou consultatif, checksum) |
| backend | `npm run seed` | Données de démo |
| backend | `npm run db:local` | PostgreSQL 16 local sans Docker |
| backend | `npm test` | Tests d'intégration |
| frontend | `npm run dev` / `npm run build` / `npm run preview` | Vite |

---

## API

Toutes les routes sont préfixées par `/api`. Les erreurs ont toujours la forme `{ "error": { "code", "message", "details?" } }`.

| Domaine | Routes |
|---|---|
| Santé | `GET /health` · `GET /meta` (catégories, types d'offre) |
| Auth | `POST /auth/register` · `/login` · `/refresh` · `/logout` · `GET /auth/me` |
| Profils | `GET /users/:username\|:id` · `PATCH /users/me` · `POST /users/me/become-merchant` · `PUT\|DELETE /users/:id/follow` · `GET /users/:id/{followers,videos,offers}` |
| Vidéos | `GET /videos/feed?cursor&limit&city&category` · `POST /videos` · `GET\|PATCH\|DELETE /videos/:id` · `PUT\|DELETE /videos/:id/like` · `POST /videos/:id/{view,share}` · `GET\|POST /videos/:id/comments` · `DELETE /videos/:id/comments/:commentId` |
| Offres | `GET /offers?q&city&category&type&cursor` · `POST /offers` · `GET\|PATCH /offers/:id` · `PUT /offers/:id/active` |
| Uploads | `POST /uploads` (multipart `file` ; vidéo, image ou audio ; 50 Mo max) |
| Messagerie | `GET\|POST /conversations` · `GET /conversations/unread-count` · `GET /conversations/:id` · `GET\|POST /conversations/:id/messages?before\|after` · `POST /conversations/:id/read` |
| Commandes | `POST /orders` · `GET /orders?role=buyer\|merchant&status&cursor` · `GET /orders/:id` · `PATCH /orders/:id/status` |

**Socket.IO** : connexion avec `io(URL, { auth: { token } })`.

| Sens | Événements |
|---|---|
| Client → serveur, avec accusé `{ ok, … }` | `conversation:join`, `conversation:leave`, `message:send`, `message:delivered`, `message:read`, `typing:start`, `typing:stop`, `presence:query` |
| Serveur → client | `message:new`, `message:delivered`, `message:read`, `typing:start`, `typing:stop`, `order:updated`, `user:online`, `user:offline` |

---

## Déploiement en production

```
          Vercel (CDN)                      Render (ou VPS)
   ┌──────────────────────┐     HTTPS     ┌────────────────────────────────┐
   │ frontend/dist (PWA)  │ ────────────▶ │ koro-api : Express + Socket.IO │
   └──────────────────────┘   WebSocket   │   N instances                  │
                                          └───────┬───────────────┬────────┘
                                                  │               │
                                       PostgreSQL 16 managé   Redis managé
                                     (Render, Neon, Supabase)  (cache, rate limit,
                                                               présence, adaptateur
                                                               Socket.IO)
```

### Backend sur Render

1. Poussez le dépôt sur GitHub, puis dans Render choisissez **New → Blueprint** et sélectionnez le dépôt. [render.yaml](render.yaml) crée l'API, PostgreSQL 16 et Redis.
2. Renseignez `CORS_ORIGIN` (l'URL Vercel, par exemple `https://koro.vercel.app`) et `PUBLIC_URL` (l'URL publique de l'API).
3. Les migrations s'exécutent avant chaque déploiement (`preDeployCommand`). Ne lancez jamais `npm run seed` en production : le script le refuse.

Vérifiez le blueprint dans l'interface Render avant la première synchronisation, car les noms de propriétés évoluent avec la plateforme. En particulier, le service Redis s'appelle désormais « Key Value ».

**Sur un VPS** (Ubuntu + Nginx + PM2 ou systemd) : appliquez le même `npm ci --omit=dev`, `npm run migrate` puis `npm start`. Nginx doit relayer les WebSockets :

```nginx
location / {
  proxy_pass http://127.0.0.1:4000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header Host $host;
  client_max_body_size 55m;
}
```

**Plusieurs instances.** Mettez `SOCKET_REDIS_ADAPTER=true` pour partager les rooms Socket.IO via Redis. Activez aussi l'affinité de session (*sticky sessions*) sur le répartiteur, nécessaire au repli long-polling. La présence et le rate limit sont déjà partagés par Redis.

**Bases managées.** Mettez `DB_SSL=true` si le fournisseur impose TLS, ce qui est le cas de Neon et Supabase, et des connexions externes à Render. Côté Redis, `REDIS_URL` accepte `rediss://` pour TLS (Upstash, Redis Cloud).

### Frontend sur Vercel

1. Importez le dépôt avec le **Root Directory** `frontend`. Vercel détecte Vite : build `npm run build`, sortie `dist`.
2. Définissez `VITE_API_URL=https://<api>/api` et `VITE_SOCKET_URL=https://<api>`.
3. [frontend/vercel.json](frontend/vercel.json) redirige les routes de la SPA vers `index.html` et sert les ressources hachées avec un cache immuable.

### Avant d'ouvrir au public

- **Médias** : les uploads sont écrits sur le disque de l'API, qui doit donc être persistant (disque Render inclus dans le blueprint). Avec plusieurs instances, passez à un stockage objet (S3, Cloudflare R2) derrière un CDN. Il suffit de remplacer le stockage de [upload.middleware.js](backend/src/middlewares/upload.middleware.js).
- **Vidéo adaptative** : le schéma prévoit plusieurs variantes par vidéo (`sources` : 360p, 540p, 720p) et le client choisit selon le réseau. Le transcodage n'est pas inclus : ajoutez un worker FFmpeg ou un service vidéo (Mux, Cloudflare Stream) qui remplit `sources`.
- **Secrets** : `JWT_ACCESS_SECRET` d'au moins 32 caractères, aléatoire, propre à chaque environnement. Aucun secret n'est versionné, et `.env` est ignoré par Git.
- **Hors périmètre du MVP** : paiement en ligne, notifications push et modération automatique.
#   K O R O  
 