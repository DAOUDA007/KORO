import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createOffer, createUser, createVideo, startTestEnv } from './helpers.js';

let env;
let app;
let merchant;
let buyer;

before(async () => {
  env = await startTestEnv();
  app = env.app;
  merchant = await createUser(request, app, { role: 'creator_merchant', name: 'shop' });
  buyer = await createUser(request, app, { name: 'client' });
});

after(async () => {
  await env?.stop();
});

const stockOf = async (offerId) => (await env.pool.query('SELECT stock FROM offers WHERE id = $1', [offerId])).rows[0].stock;
const patchStatus = (who, orderId, status) => request(app).patch(`/api/orders/${orderId}/status`).set(who.auth).send({ status });

describe('Création de commande (transaction ACID)', () => {
  test('crée commande, historique, conversation et carte commande ; décrémente le stock', async () => {
    const offer = await createOffer(request, app, merchant, { stock: 5, priceAmount: 12000 });
    const video = await createVideo(request, app, merchant, { offerId: offer.id });

    const res = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id, quantity: 2, note: 'Taille M', videoId: video.id });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const { order, message } = res.body;
    assert.equal(order.status, 'pending');
    assert.equal(order.totalAmount, 24000);
    assert.equal(order.offer.title, offer.title, 'instantané de l’offre');
    assert.deepEqual(order.allowedTransitions, ['cancelled'], 'l’acheteur peut seulement annuler');
    assert.equal(order.history.length, 1);
    assert.equal(message.type, 'order');
    assert.equal(message.order.id, order.id);
    assert.equal(await stockOf(offer.id), 3);

    const conv = await request(app).get(`/api/conversations/${order.conversationId}`).set(merchant.auth);
    assert.equal(conv.status, 200);
    assert.equal(conv.body.conversation.unreadCount, 1, 'le vendeur a une notification non lue');
    assert.equal(conv.body.conversation.contextOffer.id, offer.id);
    const buyerConv = await request(app).get(`/api/conversations/${order.conversationId}`).set(buyer.auth);
    assert.equal(buyerConv.body.conversation.unreadCount, 0, 'pas de non-lu pour l’auteur de la commande');
  });

  test('stock insuffisant : 409 et aucune écriture partielle', async () => {
    const offer = await createOffer(request, app, merchant, { stock: 1 });
    const before = (await env.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n;
    const res = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id, quantity: 2 });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'OUT_OF_STOCK');
    assert.equal(res.body.error.details.available, 1);
    assert.equal((await env.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n, before);
    assert.equal(await stockOf(offer.id), 1);
  });

  test('commandes simultanées : jamais de survente', async () => {
    const offer = await createOffer(request, app, merchant, { stock: 3 });
    const buyers = await Promise.all([0, 1, 2, 3, 4, 5].map(() => createUser(request, app)));
    const results = await Promise.all(buyers.map((b) => request(app).post('/api/orders').set(b.auth).send({ offerId: offer.id })));
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 201, 201, 409, 409, 409]);
    assert.equal(await stockOf(offer.id), 0);
  });

  test('stock illimité (null) pour les services', async () => {
    const offer = await createOffer(request, app, merchant, { type: 'service', stock: null });
    const res = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id, quantity: 50 });
    assert.equal(res.status, 201);
    assert.equal(await stockOf(offer.id), null);
  });

  test('refus : propre offre, offre désactivée, quantité invalide', async () => {
    const offer = await createOffer(request, app, merchant);
    assert.equal((await request(app).post('/api/orders').set(merchant.auth).send({ offerId: offer.id })).body.error.code, 'SELF_ORDER');
    assert.equal((await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id, quantity: 0 })).status, 400);
    await request(app).put(`/api/offers/${offer.id}/active`).set(merchant.auth).send({ isActive: false });
    const res = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'OFFER_UNAVAILABLE');
  });

  test('une seule conversation par paire acheteur / vendeur', async () => {
    const a = await createOffer(request, app, merchant);
    const b = await createOffer(request, app, merchant);
    const o1 = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: a.id });
    const o2 = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: b.id });
    const open = await request(app).post('/api/conversations').set(buyer.auth).send({ offerId: a.id });
    assert.equal(o1.body.order.conversationId, o2.body.order.conversationId);
    assert.equal(open.body.conversation.id, o1.body.order.conversationId);
    assert.equal(open.status, 200, 'conversation existante');
  });
});

describe('Cycle de vie de la commande', () => {
  test('parcours complet pending → accepted → in_progress → completed (réception confirmée par l’acheteur)', async () => {
    const offer = await createOffer(request, app, merchant, { stock: 4 });
    const { body: { order } } = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id });

    assert.equal((await patchStatus(buyer, order.id, 'accepted')).body.error.code, 'TRANSITION_FORBIDDEN');
    assert.equal((await patchStatus(merchant, order.id, 'completed')).body.error.code, 'INVALID_TRANSITION');

    const accepted = await patchStatus(merchant, order.id, 'accepted');
    assert.equal(accepted.status, 200);
    assert.deepEqual(accepted.body.order.allowedTransitions.sort(), ['cancelled', 'in_progress']);

    assert.equal((await patchStatus(merchant, order.id, 'in_progress')).status, 200);
    const done = await patchStatus(buyer, order.id, 'completed');
    assert.equal(done.status, 200);
    assert.equal(done.body.order.status, 'completed');
    assert.deepEqual(done.body.order.allowedTransitions, []);
    assert.deepEqual(done.body.order.history.map((h) => h.toStatus), ['pending', 'accepted', 'in_progress', 'completed']);

    assert.equal((await patchStatus(merchant, order.id, 'cancelled')).status, 409, 'état terminal');
    assert.equal(await stockOf(offer.id), 3, 'stock consommé');

    const msgs = await request(app).get(`/api/conversations/${order.conversationId}/messages`).set(buyer.auth).query({ limit: 100 });
    const cards = msgs.body.items.filter((m) => m.order?.id === order.id);
    assert.equal(cards.length, 4, 'une carte par étape');
    assert.ok(cards.every((m) => m.order.status === 'completed'), 'les cartes reflètent le statut courant');
  });

  test('annulation : stock restitué ; l’acheteur ne peut annuler qu’en attente', async () => {
    const offer = await createOffer(request, app, merchant, { stock: 2 });
    const o1 = (await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id })).body.order;
    assert.equal(await stockOf(offer.id), 1);
    assert.equal((await patchStatus(buyer, o1.id, 'cancelled')).status, 200);
    assert.equal(await stockOf(offer.id), 2);

    const o2 = (await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id })).body.order;
    await patchStatus(merchant, o2.id, 'accepted');
    assert.equal((await patchStatus(buyer, o2.id, 'cancelled')).status, 403);
    assert.equal((await patchStatus(merchant, o2.id, 'cancelled')).status, 200);
    assert.equal(await stockOf(offer.id), 2);
  });

  test('un tiers ne voit ni ne modifie la commande', async () => {
    const stranger = await createUser(request, app);
    const offer = await createOffer(request, app, merchant);
    const order = (await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id })).body.order;
    assert.equal((await request(app).get(`/api/orders/${order.id}`).set(stranger.auth)).status, 403);
    assert.equal((await patchStatus(stranger, order.id, 'cancelled')).status, 403);
    assert.equal((await request(app).get(`/api/conversations/${order.conversationId}/messages`).set(stranger.auth)).status, 403);
  });

  test('listes « passées » et « reçues » paginées', async () => {
    const shop = await createUser(request, app, { role: 'creator_merchant' });
    const offer = await createOffer(request, app, shop, { stock: null });
    for (let i = 0; i < 3; i += 1) await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id });

    const received = await request(app).get('/api/orders').set(shop.auth).query({ role: 'merchant', limit: 2 });
    assert.equal(received.body.items.length, 2);
    assert.ok(received.body.nextCursor);
    const rest = await request(app).get('/api/orders').set(shop.auth).query({ role: 'merchant', limit: 2, cursor: received.body.nextCursor });
    assert.equal(rest.body.items.length, 1);
    assert.deepEqual(received.body.items[0].allowedTransitions.sort(), ['accepted', 'cancelled']);

    const pending = await request(app).get('/api/orders').set(shop.auth).query({ role: 'merchant', status: 'completed' });
    assert.equal(pending.body.items.length, 0);
    assert.equal((await request(app).get('/api/orders').set(buyer.auth).query({ role: 'all' })).status, 403);
  });
});
