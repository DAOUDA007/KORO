import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createOffer, createUser, createVideo, startTestEnv } from './helpers.js';

let env;
let app;
let creator;
let viewer;
const videoIds = [];

before(async () => {
  env = await startTestEnv();
  app = env.app;
  creator = await createUser(request, app, { role: 'creator_merchant' });
  viewer = await createUser(request, app);
  // 11 vidéos d'âges différents ; certaines plus engageantes que d'autres
  for (let i = 0; i < 11; i += 1) {
    const v = await createVideo(request, app, creator, {
      caption: `Vidéo ${i}`, category: i % 2 ? 'mode' : 'restauration', city: i < 8 ? 'Abidjan' : 'Dakar',
    });
    videoIds.push(v.id);
    await env.pool.query(
      `UPDATE videos SET created_at = now() - make_interval(hours => $2), likes_count = $3, views_count = $4 WHERE id = $1`,
      [v.id, i * 3, (i * 7) % 11, i * 10],
    );
  }
});

after(async () => {
  await env?.stop();
});

async function readWholeFeed(query, limit = 4, headers = {}) {
  const pages = [];
  let cursor;
  do {
    const res = await request(app).get('/api/videos/feed').query({ limit, ...query, ...(cursor ? { cursor } : {}) }).set(headers);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    pages.push(res.body.items);
    cursor = res.body.nextCursor;
  } while (cursor && pages.length < 20);
  return pages;
}

describe('Feed paginé par curseur', () => {
  test('parcours complet : toutes les vidéos, sans doublon, pages de taille fixe', async () => {
    const pages = await readWholeFeed({});
    const ids = pages.flat().map((v) => v.id);
    assert.equal(ids.length, 11);
    assert.equal(new Set(ids).size, 11);
    assert.deepEqual(pages.map((p) => p.length), [4, 4, 3]);
  });

  test('ordre par score décroissant, stable entre les pages', async () => {
    const res = await request(app).get('/api/videos/feed').query({ limit: 20 });
    const whole = res.body.items.map((v) => v.id);
    const paged = (await readWholeFeed({}, 3)).flat().map((v) => v.id);
    assert.deepEqual(paged, whole);
  });

  test('une vidéo publiée en cours de défilement n’apparaît pas au milieu du parcours', async () => {
    const first = await request(app).get('/api/videos/feed').query({ limit: 4 });
    const fresh = await createVideo(request, app, creator, { caption: 'Toute fraîche' });
    let cursor = first.body.nextCursor;
    const rest = [];
    while (cursor) {
      const res = await request(app).get('/api/videos/feed').query({ limit: 4, cursor });
      rest.push(...res.body.items.map((v) => v.id));
      cursor = res.body.nextCursor;
    }
    assert.equal(rest.includes(fresh.id), false, 'ancre temporelle figée');
    const restart = await request(app).get('/api/videos/feed').query({ limit: 20 });
    assert.ok(restart.body.items.some((v) => v.id === fresh.id), 'visible au prochain chargement');
    await request(app).delete(`/api/videos/${fresh.id}`).set(creator.auth);
  });

  test('filtres ville et catégorie', async () => {
    const dakar = (await readWholeFeed({ city: 'dakar' })).flat();
    assert.equal(dakar.length, 3);
    assert.ok(dakar.every((v) => v.city === 'Dakar'));
    const mode = (await readWholeFeed({ category: 'mode' })).flat();
    assert.ok(mode.length > 0 && mode.every((v) => v.category === 'mode'));
  });

  test('curseur falsifié : 400 INVALID_CURSOR', async () => {
    const res = await request(app).get('/api/videos/feed').query({ cursor: Buffer.from('{"a":"x"}').toString('base64url') });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_CURSOR');
  });

  test('état du spectateur : like reflété dans le feed', async () => {
    const target = videoIds[0];
    await request(app).put(`/api/videos/${target}/like`).set(viewer.auth);
    const items = (await readWholeFeed({}, 20, viewer.auth)).flat();
    assert.equal(items.find((v) => v.id === target).viewer.liked, true);
    const anon = (await readWholeFeed({}, 20)).flat();
    assert.equal(anon.find((v) => v.id === target).viewer.liked, false);
  });
});

describe('Interactions vidéo', () => {
  test('like / unlike idempotents', async () => {
    const id = videoIds[1];
    const a = await request(app).put(`/api/videos/${id}/like`).set(viewer.auth);
    const b = await request(app).put(`/api/videos/${id}/like`).set(viewer.auth);
    assert.equal(b.body.likes, a.body.likes);
    const c = await request(app).delete(`/api/videos/${id}/like`).set(viewer.auth);
    assert.equal(c.body.likes, a.body.likes - 1);
    const d = await request(app).delete(`/api/videos/${id}/like`).set(viewer.auth);
    assert.equal(d.body.likes, c.body.likes);
  });

  test('like anonyme refusé', async () => {
    assert.equal((await request(app).put(`/api/videos/${videoIds[0]}/like`)).status, 401);
  });

  test('une vue n’est comptée qu’une fois par spectateur', async () => {
    const id = videoIds[2];
    const first = await request(app).post(`/api/videos/${id}/view`).set(viewer.auth);
    const second = await request(app).post(`/api/videos/${id}/view`).set(viewer.auth);
    assert.equal(first.body.counted, true);
    assert.equal(second.body.counted, false);
  });

  test('commentaires : ajout, compteur, pagination', async () => {
    const id = videoIds[3];
    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).post(`/api/videos/${id}/comments`).set(viewer.auth).send({ body: `Commentaire ${i}` });
      assert.equal(res.status, 201);
      assert.equal(res.body.comments, i + 1);
    }
    const page1 = await request(app).get(`/api/videos/${id}/comments`).query({ limit: 2 });
    assert.equal(page1.body.items.length, 2);
    assert.equal(page1.body.items[0].body, 'Commentaire 2', 'plus récent en premier');
    const page2 = await request(app).get(`/api/videos/${id}/comments`).query({ limit: 2, cursor: page1.body.nextCursor });
    assert.equal(page2.body.items.length, 1);
    assert.equal(page2.body.nextCursor, null);
  });

  test('un acheteur ne peut pas publier ; un créateur ne peut épingler que ses offres', async () => {
    const buyerPublish = await request(app).post('/api/videos').set(viewer.auth).send({ videoUrl: 'https://cdn.test/x.mp4' });
    assert.equal(buyerPublish.status, 403);

    const other = await createUser(request, app, { role: 'creator_merchant' });
    const foreignOffer = await createOffer(request, app, other);
    const res = await request(app).post('/api/videos').set(creator.auth).send({ videoUrl: 'https://cdn.test/x.mp4', offerId: foreignOffer.id });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'OFFER_NOT_OWNED');
  });

  test('offre épinglée visible dans le feed, masquée une fois désactivée', async () => {
    const offer = await createOffer(request, app, creator, { title: 'Sac raphia' });
    const video = await createVideo(request, app, creator, { offerId: offer.id });
    let item = (await readWholeFeed({}, 20)).flat().find((v) => v.id === video.id);
    assert.equal(item.offer.id, offer.id);

    await request(app).put(`/api/offers/${offer.id}/active`).set(creator.auth).send({ isActive: false });
    item = (await readWholeFeed({}, 20)).flat().find((v) => v.id === video.id);
    assert.equal(item.offer, null);
    assert.equal((await request(app).get(`/api/offers/${offer.id}`)).status, 404, 'invisible au public');
    assert.equal((await request(app).get(`/api/offers/${offer.id}`).set(creator.auth)).status, 200, 'visible du marchand');
  });
});
