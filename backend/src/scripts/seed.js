// Données de démonstration. ATTENTION : vide toutes les tables métier.
// Refuse de s'exécuter en production.
import bcrypt from 'bcryptjs';
import { pool, withTransaction, closeDb } from '../config/db.js';
import { env } from '../config/env.js';

if (env.isProd) {
  console.error('Seed refusé : NODE_ENV=production.');
  process.exit(1);
}

const PASSWORD = 'Password123!';
// Médias de démonstration publics (clips libres de droits en 360p et 720p,
// images Picsum). Les vraies vidéos sont uploadées via POST /api/uploads.
const TV = 'https://test-videos.co.uk/vids';
const clip = (name, slug) => ({
  360: `${TV}/${name}/mp4/h264/360/${slug}_360_10s_1MB.mp4`,
  720: `${TV}/${name}/mp4/h264/720/${slug}_720_10s_1MB.mp4`,
});
const CLIPS = {
  bunny: clip('bigbuckbunny', 'Big_Buck_Bunny'),
  jellyfish: clip('jellyfish', 'Jellyfish'),
  sintel: clip('sintel', 'Sintel'),
};
const img = (seed, w = 600, h = 600) => `https://picsum.photos/seed/koro-${seed}/${w}/${h}`;

const users = [
  { key: 'admin', username: 'admin', email: 'admin@koro.local', role: 'admin', name: 'Équipe KORO', city: 'Abidjan', district: 'Plateau', bio: 'Compte administrateur.' },
  { key: 'awa', username: 'awa.couture', email: 'awa@koro.local', role: 'creator_merchant', name: 'Awa Couture', city: 'Abidjan', district: 'Cocody', bio: 'Tenues en wax sur mesure. Livraison 48 h dans tout Abidjan.' },
  { key: 'moussa', username: 'chez_moussa', email: 'moussa@koro.local', role: 'creator_merchant', name: 'Chez Moussa', city: 'Abidjan', district: 'Yopougon', bio: 'Garba, alloco et jus naturels. Commandez avant 12 h.' },
  { key: 'fatou', username: 'fatou.beauty', email: 'fatou@koro.local', role: 'creator_merchant', name: 'Fatou Beauty', city: 'Dakar', district: 'Plateau', bio: 'Tresses, nattes et soins. Sur rendez-vous.' },
  { key: 'koffi', username: 'koffi.tech', email: 'koffi@koro.local', role: 'creator_merchant', name: 'Koffi Tech', city: 'Abidjan', district: 'Adjamé', bio: 'Réparation de téléphones et accessoires.' },
  { key: 'aya', username: 'aya', email: 'aya@koro.local', role: 'buyer', name: 'Aya K.', city: 'Abidjan', district: 'Marcory', bio: '' },
  { key: 'ibrahim', username: 'ibrahim', email: 'ibrahim@koro.local', role: 'buyer', name: 'Ibrahim D.', city: 'Dakar', district: 'Médina', bio: '' },
];

const offers = [
  { key: 'robe', merchant: 'awa', type: 'product', title: 'Robe wax « Soleil »', description: 'Robe mi-longue en wax 100 % coton. Tailles S à XL, retouches offertes.', price: 18000, stock: 12, category: 'mode', city: 'Abidjan', district: 'Cocody', image: img('robe') },
  { key: 'chemise', merchant: 'awa', type: 'product', title: 'Chemise homme bogolan', description: 'Coupe ajustée, manches courtes.', price: 12500, stock: 3, category: 'mode', city: 'Abidjan', district: 'Cocody', image: img('chemise') },
  { key: 'garba', merchant: 'moussa', type: 'product', title: 'Garba complet + jus de bissap', description: 'Attiéké, thon frit, piment, oignons. Livraison Yopougon et Adjamé.', price: 1500, stock: null, category: 'restauration', city: 'Abidjan', district: 'Yopougon', image: img('garba') },
  { key: 'tresses', merchant: 'fatou', type: 'booking', title: 'Tresses africaines (3 h)', description: 'Réservation d’un créneau au salon. Mèches comprises.', price: 15000, stock: null, category: 'beaute', city: 'Dakar', district: 'Plateau', image: img('tresses') },
  { key: 'ecran', merchant: 'koffi', type: 'service', title: 'Remplacement d’écran smartphone', description: 'Écran d’origine ou compatible, garantie 3 mois. Intervention en 1 h.', price: 25000, stock: null, category: 'tech', city: 'Abidjan', district: 'Adjamé', image: img('ecran') },
];

const videos = [
  { creator: 'awa', offer: 'robe', clip: 'bunny', poster: 'forbiggerblazes', caption: 'Nouvelle collection wax 🌞 Disponible en 4 tailles #mode #abidjan', category: 'mode', city: 'Abidjan', district: 'Cocody', hoursAgo: 2, likes: 120, comments: 0, views: 2400 },
  { creator: 'moussa', offer: 'garba', clip: 'jellyfish', poster: 'forbiggerfun', caption: 'Le garba du midi est prêt 🔥 Commandez, on livre en 30 min', category: 'restauration', city: 'Abidjan', district: 'Yopougon', hoursAgo: 5, likes: 310, comments: 0, views: 8100 },
  { creator: 'fatou', offer: 'tresses', clip: 'sintel', poster: 'forbiggerjoyrides', caption: 'Avant / après : tresses collées ✨ Réservez votre créneau', category: 'beaute', city: 'Dakar', district: 'Plateau', hoursAgo: 9, likes: 95, comments: 0, views: 1500 },
  { creator: 'koffi', offer: 'ecran', clip: 'bunny', poster: 'forbiggermeltdowns', caption: 'Écran cassé ? Réparé en 1 h chrono 📱', category: 'tech', city: 'Abidjan', district: 'Adjamé', hoursAgo: 20, likes: 60, comments: 0, views: 900 },
  { creator: 'awa', offer: 'chemise', clip: 'sintel', poster: 'forbiggerescapes', caption: 'Chemises bogolan pour homme, plus que 3 pièces !', category: 'mode', city: 'Abidjan', district: 'Cocody', hoursAgo: 30, likes: 45, comments: 0, views: 700 },
  { creator: 'moussa', offer: null, clip: 'jellyfish', poster: 'subaruoutbackonstreetanddirt', caption: 'En route pour la livraison 🛵', category: 'restauration', city: 'Abidjan', district: 'Yopougon', hoursAgo: 48, likes: 12, comments: 0, views: 300 },
];

async function seed(client) {
  await client.query(`TRUNCATE order_status_history, messages, orders, conversation_participants,
    conversations, video_comments, video_likes, videos, offers, follows, refresh_tokens, profiles, users CASCADE`);

  const hash = await bcrypt.hash(PASSWORD, 10);
  const u = {};
  for (const x of users) {
    const { rows } = await client.query(
      `INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id`,
      [x.username, x.email, hash, x.role],
    );
    u[x.key] = rows[0].id;
    await client.query(
      `INSERT INTO profiles (user_id, display_name, bio, city, district, avatar_url) VALUES ($1, $2, $3, $4, $5, $6)`,
      [u[x.key], x.name, x.bio, x.city, x.district, `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(x.name)}`],
    );
  }

  const o = {};
  for (const x of offers) {
    const { rows } = await client.query(
      `INSERT INTO offers (merchant_id, type, title, description, price_amount, currency, stock, category, city, district, image_url)
       VALUES ($1, $2, $3, $4, $5, 'XOF', $6, $7, $8, $9, $10) RETURNING id`,
      [u[x.merchant], x.type, x.title, x.description, x.price, x.stock, x.category, x.city, x.district, x.image],
    );
    o[x.key] = rows[0].id;
  }

  const v = [];
  for (const x of videos) {
    const url = CLIPS[x.clip][720];
    const sources = [{ height: 360, url: CLIPS[x.clip][360] }, { height: 720, url }];
    const { rows } = await client.query(
      `INSERT INTO videos (creator_id, caption, video_url, poster_url, sources, duration_seconds, category, city, district,
                           offer_id, likes_count, views_count, created_at)
       VALUES ($1, $2, $3, $4, $5, 15, $6, $7, $8, $9, $10, $11, now() - make_interval(hours => $12)) RETURNING id`,
      [u[x.creator], x.caption, url, img(x.poster, 540, 960), JSON.stringify(sources),
        x.category, x.city, x.district, x.offer ? o[x.offer] : null, x.likes, x.views, x.hoursAgo],
    );
    v.push(rows[0].id);
    await client.query('UPDATE profiles SET videos_count = videos_count + 1 WHERE user_id = $1', [u[x.creator]]);
  }

  // Likes et commentaires réels des acheteurs
  for (const [userKey, idx] of [['aya', 0], ['aya', 1], ['ibrahim', 1], ['ibrahim', 2]]) {
    await client.query('INSERT INTO video_likes (user_id, video_id) VALUES ($1, $2)', [u[userKey], v[idx]]);
    await client.query('UPDATE videos SET likes_count = likes_count + 1 WHERE id = $1', [v[idx]]);
  }
  for (const [userKey, idx, body] of [
    ['aya', 0, 'Elle existe en bleu ?'],
    ['ibrahim', 1, 'Vous livrez à Adjamé ?'],
    ['aya', 1, 'Le meilleur garba du quartier 😋'],
  ]) {
    await client.query('INSERT INTO video_comments (video_id, user_id, body) VALUES ($1, $2, $3)', [v[idx], u[userKey], body]);
    await client.query('UPDATE videos SET comments_count = comments_count + 1 WHERE id = $1', [v[idx]]);
  }

  // Abonnements
  for (const [a, b] of [['aya', 'awa'], ['aya', 'moussa'], ['ibrahim', 'fatou'], ['ibrahim', 'moussa']]) {
    await client.query('INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2)', [u[a], u[b]]);
    await client.query('UPDATE profiles SET following_count = following_count + 1 WHERE user_id = $1', [u[a]]);
    await client.query('UPDATE profiles SET followers_count = followers_count + 1 WHERE user_id = $1', [u[b]]);
  }

  // Conversation Aya ↔ Awa avec une commande acceptée
  const [ua, ub] = [u.aya, u.awa].sort();
  const { rows: [conv] } = await client.query(
    `INSERT INTO conversations (user_a, user_b, context_offer_id, context_video_id) VALUES ($1, $2, $3, $4) RETURNING id`,
    [ua, ub, o.robe, v[0]],
  );
  await client.query(
    `INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)`,
    [conv.id, u.aya, u.awa],
  );

  const insertMsg = (senderId, type, body, extra = {}) =>
    client.query(
      `INSERT INTO messages (conversation_id, sender_id, type, body, offer_id, order_id, status, read_at, delivered_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'read', now(), now()) RETURNING seq`,
      [conv.id, senderId, type, body, extra.offerId ?? null, extra.orderId ?? null],
    );

  await insertMsg(u.aya, 'offer', 'Bonjour, je suis intéressée par cette robe.', { offerId: o.robe });
  await insertMsg(u.awa, 'text', 'Bonjour Aya ! Elle est disponible en M et L. Quelle taille ?');
  await insertMsg(u.aya, 'text', 'Taille M s’il vous plaît.');

  const { rows: [order] } = await client.query(
    `INSERT INTO orders (buyer_id, merchant_id, offer_id, conversation_id, video_id, quantity, unit_price_amount,
                         total_amount, currency, offer_snapshot, note, status, stock_reserved)
     VALUES ($1, $2, $3, $4, $5, 1, 18000, 18000, 'XOF', $6, 'Taille M', 'accepted', true) RETURNING id`,
    [u.aya, u.awa, o.robe, conv.id, v[0], JSON.stringify({ title: 'Robe wax « Soleil »', type: 'product', image_url: offers[0].image })],
  );
  await client.query('UPDATE offers SET stock = stock - 1 WHERE id = $1', [o.robe]);
  await client.query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by) VALUES ($1, NULL, 'pending', $2), ($1, 'pending', 'accepted', $3)`,
    [order.id, u.aya, u.awa],
  );
  await insertMsg(null, 'order', 'Commande créée : Robe wax « Soleil » × 1', { orderId: order.id });
  const { rows: [last] } = await insertMsg(u.awa, 'text', 'Commande acceptée, livraison demain matin 🙏');

  await client.query(
    `UPDATE conversations SET last_message_at = now(), last_message_preview = 'Commande acceptée, livraison demain matin 🙏' WHERE id = $1`,
    [conv.id],
  );
  await client.query('UPDATE conversation_participants SET last_read_seq = $2 WHERE conversation_id = $1', [conv.id, last.seq]);

  return { users: users.length, offers: offers.length, videos: videos.length };
}

try {
  const counts = await withTransaction(seed);
  console.log(`Seed terminé : ${counts.users} utilisateurs, ${counts.offers} offres, ${counts.videos} vidéos, 1 conversation, 1 commande.`);
  console.log(`Comptes de démo (mot de passe : ${PASSWORD}) :`);
  for (const x of users) console.log(`  ${x.role.padEnd(17)} ${x.email}`);
} catch (err) {
  console.error('Échec du seed :', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
  void pool;
}
