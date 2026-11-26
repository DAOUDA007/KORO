# KORO — Spécifications produit

KORO réunit trois usages dans une seule application mobile-first :

1. **Découvrir** : un fil de vidéos courtes verticales, rapide même en 3G/4G instable.
2. **Discuter** : une messagerie temps réel (présence, accusés de réception, médias et vocaux).
3. **Acheter** : une vitrine marchande et une commande directe en 2 clics depuis une vidéo ou une conversation (produits, services, réservations locales).

---

## 1. Rôles utilisateurs

| Rôle | Peut | Ne peut pas |
|---|---|---|
| `buyer` | Regarder le fil, liker, commenter, partager, suivre un créateur, ouvrir une offre, discuter avec un vendeur, passer et annuler ses commandes (tant qu'elles sont `pending`), confirmer la réception (`completed`). | Publier une vidéo ou une offre. |
| `creator_merchant` | Tout ce que fait `buyer`, plus : publier des vidéos, créer, éditer, activer ou désactiver des offres, épingler une offre sur une vidéo, accepter, démarrer, terminer ou annuler les commandes reçues. | Agir sur les offres ou commandes d'un autre marchand. |
| `admin` | Tout. Désactiver un compte, une vidéo ou une offre. Consulter toutes les commandes. | — |

Un `buyer` peut passer `creator_merchant` depuis son profil (« Devenir vendeur »). L'opération est immédiate et irréversible côté utilisateur.

---

## 2. Parcours critiques

### 2.1 Inscription / connexion
1. L'utilisateur saisit nom d'utilisateur, e-mail (ou téléphone) et mot de passe (8 caractères minimum).
2. Le serveur hashe le mot de passe (bcrypt, coût 10), crée `users` et `profiles` dans une même transaction et renvoie un **access token** (JWT, 15 min) et un **refresh token** (opaque, 30 jours, stocké hashé en base).
3. Le client garde l'access token en mémoire et le refresh token dans `localStorage`. Quand une requête reçoit `401 TOKEN_EXPIRED`, l'intercepteur Axios appelle `/auth/refresh` une seule fois, met en file les requêtes concurrentes, puis les rejoue.
4. Chaque refresh **fait tourner** le jeton : l'ancien est révoqué. Réutiliser un jeton révoqué révoque toute la famille de jetons de l'utilisateur (détection de vol).

### 2.2 Fil vidéo → interaction
1. Le fil est public : un visiteur non connecté peut regarder. Liker, commenter et commander exigent une connexion.
2. Le client charge des pages de 8 vidéos via `GET /api/videos/feed?cursor=…&city=…&category=…`.
3. Le classement combine fraîcheur et engagement récent :
   `score = (likes×3 + comments×4 + shares×5 + views×0.1) / (âge_en_heures + 2)^1.5`.
   Le score est recalculé en SQL à chaque requête non cachée. Le curseur encode `(score, id)` pour une pagination stable.
4. Like / unlike est idempotent (`PUT` / `DELETE /api/videos/:id/like`). Une vue est comptée au plus une fois par utilisateur ou par IP toutes les 30 minutes (clé Redis).
5. Le partage utilise `navigator.share` quand il existe, sinon il copie le lien. Le compteur `shares_count` est incrémenté côté serveur.

### 2.3 Offre liée → discussion → commande
1. Une vidéo peut porter une offre épinglée (`videos.offer_id`). Le bouton **Commander** ouvre le tiroir `OfferBottomSheet` : prix, devise, stock, ville, quartier, description.
2. **Clic 1** : « Commander ». **Clic 2** : « Confirmer » (quantité 1 par défaut, note facultative).
3. Le serveur, dans **une transaction ACID** :
   - verrouille l'offre (`SELECT … FOR UPDATE`) et vérifie qu'elle est active et en stock ;
   - décrémente le stock (si l'offre est de type `product` avec un stock suivi) ;
   - trouve ou crée la conversation acheteur ↔ vendeur (contexte : offre et vidéo) ;
   - insère `orders` et la première ligne de `order_status_history` ;
   - insère un message système `type = 'order'` qui référence la commande (la « carte commande »).
4. Après le `COMMIT`, Socket.IO diffuse `message:new` et `order:updated` dans `conv:<id>` et dans les rooms `user:<id>` de l'acheteur et du vendeur.
5. « Discuter » (sans commander) ouvre ou crée la même conversation, avec un message de contexte qui cite l'offre.

### 2.4 Cycle de vie d'une commande

```
pending ──accept──▶ accepted ──start──▶ in_progress ──complete──▶ completed
   │                   │                     │
   └──────cancel───────┴────────cancel───────┘──▶ cancelled
```

| Transition | Qui peut la faire |
|---|---|
| `pending → accepted` | vendeur |
| `accepted → in_progress` | vendeur |
| `in_progress → completed` | vendeur ou acheteur (confirmation de réception) |
| `pending → cancelled` | acheteur ou vendeur |
| `accepted / in_progress → cancelled` | vendeur |

- Toute transition est faite en transaction : verrouillage de la commande, contrôle de la transition, écriture de l'historique, message système dans la conversation.
- Une annulation **restitue le stock**.
- Une transition invalide renvoie `409 INVALID_TRANSITION`.

### 2.5 Messagerie
- Types : `text`, `image`, `video`, `audio` (vocal), `offer` (carte offre), `order` (carte commande), `system`.
- Statuts par message : `sent` (enregistré sur le serveur) → `delivered` (reçu par l'appareil du destinataire) → `read` (affiché à l'écran).
- Présence : `user:online` / `user:offline` diffusés aux contacts ; état stocké dans Redis (compteur de sockets par utilisateur, TTL de sécurité 120 s rafraîchi par heartbeat), avec repli en mémoire si Redis manque.
- Indicateur de saisie : `typing:start` / `typing:stop`, jamais persisté.

---

## 3. Stratégie réseau faible (3G/4G irrégulière)

| Problème | Réponse |
|---|---|
| Listes longues et lentes | **Pagination par curseur** partout (feed, messages, commentaires, offres). Pas d'`OFFSET` : coût constant, aucun doublon quand de nouvelles vidéos arrivent. |
| Vidéos lourdes | Chaque vidéo déclare des **variantes** (`sources` : 360p, 540p, 720p). Le client choisit selon `navigator.connection.effectiveType` et `saveData` : `slow-2g/2g → aucune lecture auto, poster seul`, `3g → 360p`, `4g → 540p/720p`. Upload limité à 50 Mo. Le transcodage est hors périmètre du MVP : en local, la variante d'origine sert pour toutes les résolutions. |
| Bande passante gaspillée | **Préchargement N+1 seulement** : la vidéo courante est en `preload="auto"`, la suivante en `preload="metadata"` puis `auto` quand la courante a assez de tampon. Les autres n'ont pas de `src`. Les posters sont des images légères. |
| Réponses répétées | Les pages chaudes du feed (sans curseur ou à curseur court, par filtre) sont **cachées 30 s dans Redis**. Le cache est invalidé par version : publier une vidéo incrémente `feed:version`, ce qui rend toutes les anciennes clés obsolètes sans `SCAN`. Compression gzip des réponses HTTP. |
| Messages perdus pendant une coupure | **File d'attente côté client** : chaque message reçoit un `clientId` (UUID) et part dans une file persistée en `localStorage`. Il est renvoyé à la reconnexion. Le serveur déduplique sur `(sender_id, client_id)`. L'interface affiche « en attente », puis ✓ (`sent`), ✓✓ (`delivered`), ✓✓ en bleu (`read`). |
| Reconnexion | Socket.IO reconnecte automatiquement (backoff exponentiel plafonné à 10 s). À la reconnexion, le client recharge les messages postérieurs au dernier reçu. |
| Démarrage lent | PWA : le shell de l'application est mis en cache par un service worker. Les médias ne sont jamais mis en cache par le service worker. |

---

## 4. Exigences non fonctionnelles

- **Sécurité** : JWT court + refresh rotatif, bcrypt, validation `zod` de tous les payloads, `helmet`, CORS restreint à `CORS_ORIGIN`, rate limiting (Redis, repli mémoire), erreurs centralisées sans fuite de pile en production, aucun secret dans le code.
- **Intégrité** : montants stockés en entiers (unité mineure de la devise : centimes, ou francs pour XOF), commandes en transactions, contraintes `CHECK` sur les statuts, clés étrangères partout.
- **Performance** : index sur toutes les clés de pagination et de jointure, requêtes du feed en une seule passe SQL.
- **Disponibilité dégradée** : l'API fonctionne sans Redis en développement (cache désactivé, rate limit et présence en mémoire).

## 5. Hors périmètre du MVP
Paiement en ligne (la commande est réglée hors application ou à la livraison), transcodage vidéo, notifications push natives, modération automatique.
