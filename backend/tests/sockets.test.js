import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { io as connectClient } from 'socket.io-client';
import { createOffer, createUser, startTestEnv } from './helpers.js';

let env;
let app;
let merchant;
let buyer;
let conversationId;
let offer;
const sockets = [];

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = connectClient(env.baseUrl, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

/** Attend le prochain `event` satisfaisant `match`, avec délai. */
function next(socket, event, match = () => true, ms = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`délai dépassé en attendant ${event}`));
    }, ms);
    function handler(payload) {
      if (!match(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

/** Vérifie qu'aucun `event` correspondant n'arrive pendant `ms`. */
function none(socket, event, match = () => true, ms = 400) {
  return new Promise((resolve, reject) => {
    const handler = (payload) => match(payload) && reject(new Error(`${event} inattendu`));
    socket.on(event, handler);
    setTimeout(() => {
      socket.off(event, handler);
      resolve();
    }, ms);
  });
}

const ack = (socket, event, payload) => socket.timeout(3000).emitWithAck(event, payload);

before(async () => {
  env = await startTestEnv();
  app = env.app;
  merchant = await createUser(request, app, { role: 'creator_merchant', name: 'vendeur' });
  buyer = await createUser(request, app, { name: 'acheteur' });
  offer = await createOffer(request, app, merchant, { stock: 10 });
  const open = await request(app).post('/api/conversations').set(buyer.auth).send({ offerId: offer.id });
  conversationId = open.body.conversation.id;
});

after(async () => {
  sockets.forEach((s) => s.disconnect());
  await env?.stop();
});

describe('Socket.IO : authentification', () => {
  test('handshake sans jeton ou avec jeton invalide refusé', async () => {
    await assert.rejects(connect(undefined), /UNAUTHORIZED/);
    await assert.rejects(connect('nope'), /INVALID_TOKEN/);
  });
});

describe('Socket.IO : messagerie temps réel', () => {
  let sBuyer;
  let sMerchant;

  before(async () => {
    sMerchant = await connect(merchant.accessToken);
    sBuyer = await connect(buyer.accessToken);
  });

  test('conversation:join réservé aux participants', async () => {
    assert.equal((await ack(sBuyer, 'conversation:join', { conversationId })).ok, true);
    assert.equal((await ack(sMerchant, 'conversation:join', { conversationId })).ok, true);
    const stranger = await createUser(request, app);
    const sStranger = await connect(stranger.accessToken);
    const res = await ack(sStranger, 'conversation:join', { conversationId });
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'NOT_PARTICIPANT');
  });

  test('message:send → message:new chez le destinataire, une seule fois', async () => {
    const clientId = randomUUID();
    const received = next(sMerchant, 'message:new', (m) => m.clientId === clientId);
    const res = await ack(sBuyer, 'message:send', { conversationId, clientId, type: 'text', body: 'Bonjour !' });
    assert.equal(res.ok, true);
    assert.equal(res.message.status, 'sent');
    const msg = await received;
    assert.equal(msg.body, 'Bonjour !');
    assert.equal(msg.senderId, buyer.user.id);
    // Présent dans conv:<id> ET user:<id> : aucune double réception
    await none(sMerchant, 'message:new', (m) => m.clientId === clientId);
  });

  test('renvoi hors ligne du même clientId : dédupliqué, pas rediffusé', async () => {
    const clientId = randomUUID();
    const delivered = next(sMerchant, 'message:new', (m) => m.clientId === clientId);
    const first = await ack(sBuyer, 'message:send', { conversationId, clientId, type: 'text', body: 'Une fois' });
    // La diffusion du premier envoi peut arriver après l'accusé : l'attendre d'abord
    await delivered;
    const silence = none(sMerchant, 'message:new', (m) => m.clientId === clientId, 500);
    const again = await ack(sBuyer, 'message:send', { conversationId, clientId, type: 'text', body: 'Une fois' });
    assert.equal(again.duplicate, true);
    assert.equal(again.message.id, first.message.id);
    await silence;
    const { rows } = await env.pool.query('SELECT count(*)::int AS n FROM messages WHERE client_id = $1', [clientId]);
    assert.equal(rows[0].n, 1);
  });

  test('payload invalide et type réservé au serveur refusés', async () => {
    const empty = await ack(sBuyer, 'message:send', { conversationId, type: 'text', body: '' });
    assert.equal(empty.error.code, 'VALIDATION_ERROR');
    const forged = await ack(sBuyer, 'message:send', { conversationId, type: 'order', body: 'fausse commande' });
    assert.equal(forged.error.code, 'VALIDATION_ERROR');
  });

  test('accusés : delivered puis read notifiés à l’expéditeur, non-lus remis à zéro', async () => {
    const sent = await ack(sBuyer, 'message:send', { conversationId, clientId: randomUUID(), type: 'text', body: 'Vous livrez ?' });
    const seq = sent.message.seq;

    const delivered = next(sBuyer, 'message:delivered', (p) => p.messageIds.includes(sent.message.id));
    assert.equal((await ack(sMerchant, 'message:delivered', { conversationId, upToSeq: seq })).ok, true);
    assert.equal((await delivered).conversationId, conversationId);

    const read = next(sBuyer, 'message:read', (p) => p.readerId === merchant.user.id && p.upToSeq === seq);
    const res = await ack(sMerchant, 'message:read', { conversationId, upToSeq: seq });
    assert.equal(res.unreadCount, 0);
    await read;

    const { rows } = await env.pool.query('SELECT status FROM messages WHERE id = $1', [sent.message.id]);
    assert.equal(rows[0].status, 'read');
    const conv = await request(app).get(`/api/conversations/${conversationId}`).set(merchant.auth);
    assert.equal(conv.body.conversation.unreadCount, 0);
  });

  test('typing:start / typing:stop relayés à l’autre participant uniquement', async () => {
    const seen = next(sMerchant, 'typing:start', (p) => p.conversationId === conversationId);
    const notSelf = none(sBuyer, 'typing:start');
    assert.equal((await ack(sBuyer, 'typing:start', { conversationId })).ok, true);
    assert.equal((await seen).userId, buyer.user.id);
    await notSelf;
    const stop = next(sMerchant, 'typing:stop');
    sBuyer.emit('typing:stop', { conversationId });
    await stop;
  });

  test('commande : carte message:new + order:updated en temps réel à chaque transition', async () => {
    const cardForMerchant = next(sMerchant, 'message:new', (m) => m.type === 'order');
    const createdForMerchant = next(sMerchant, 'order:updated', (o) => o.status === 'pending');
    const created = await request(app).post('/api/orders').set(buyer.auth).send({ offerId: offer.id, quantity: 1 });
    assert.equal(created.status, 201);
    const orderId = created.body.order.id;
    assert.equal((await cardForMerchant).order.id, orderId);
    assert.equal((await createdForMerchant).id, orderId);

    const acceptedForBuyer = next(sBuyer, 'order:updated', (o) => o.id === orderId && o.status === 'accepted');
    const noteForBuyer = next(sBuyer, 'message:new', (m) => m.type === 'order' && m.order.status === 'accepted');
    await request(app).patch(`/api/orders/${orderId}/status`).set(merchant.auth).send({ status: 'accepted' });
    await acceptedForBuyer;
    assert.match((await noteForBuyer).body, /acceptée par le vendeur/);
  });
});

describe('Socket.IO : présence en ligne', () => {
  test('user:online / user:offline diffusés aux contacts, presence:query cohérent', async () => {
    const sMerchant = await connect(merchant.accessToken);
    const online = next(sMerchant, 'user:online', (p) => p.userId === buyer.user.id);
    // Seule connexion de l'acheteur dans ce bloc : il passe en ligne
    const others = sockets.filter((s) => s.connected && s.auth?.token === buyer.accessToken);
    others.forEach((s) => s.disconnect());
    await new Promise((r) => setTimeout(r, 150));
    const sBuyer = await connect(buyer.accessToken);
    await online;

    const state = await ack(sMerchant, 'presence:query', { userIds: [buyer.user.id] });
    assert.equal(state.presence[buyer.user.id].online, true);

    const offline = next(sMerchant, 'user:offline', (p) => p.userId === buyer.user.id);
    sBuyer.disconnect();
    const evt = await offline;
    assert.ok(evt.lastSeenAt);
    const after = await ack(sMerchant, 'presence:query', { userIds: [buyer.user.id] });
    assert.equal(after.presence[buyer.user.id].online, false);
  });

  test('plusieurs appareils : hors ligne seulement à la dernière déconnexion', async () => {
    const watcher = await connect(merchant.accessToken);
    const phone = await connect(buyer.accessToken);
    const laptop = await connect(buyer.accessToken);
    await new Promise((r) => setTimeout(r, 150));
    const early = none(watcher, 'user:offline', (p) => p.userId === buyer.user.id, 400);
    phone.disconnect();
    await early;
    const offline = next(watcher, 'user:offline', (p) => p.userId === buyer.user.id);
    laptop.disconnect();
    await offline;
  });
});
