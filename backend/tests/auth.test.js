import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createUser, startTestEnv } from './helpers.js';

let env;
let app;

before(async () => {
  env = await startTestEnv();
  app = env.app;
});

after(async () => {
  await env?.stop();
});

describe('Authentification', () => {
  test('inscription : 201, tokens, rôle et profil, sans hash de mot de passe', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'awa_test', email: 'Awa@Test.koro', password: 'Password123!', displayName: 'Awa', role: 'creator_merchant',
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.accessToken);
    assert.ok(res.body.refreshToken);
    assert.equal(res.body.user.role, 'creator_merchant');
    assert.equal(res.body.user.email, 'awa@test.koro', 'e-mail normalisé en minuscules');
    assert.equal(res.body.user.profile.displayName, 'Awa');
    assert.equal(JSON.stringify(res.body).includes('password'), false);
  });

  test('inscription en double : 409 avec les champs en conflit', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'AWA_TEST', email: 'awa@test.koro', password: 'Password123!', displayName: 'Copie',
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'ALREADY_EXISTS');
    assert.deepEqual(res.body.error.details.fields.sort(), ['email', 'username']);
  });

  test('inscription invalide : 400 VALIDATION_ERROR détaillée', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'a', email: 'nope', password: '123' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    const paths = res.body.error.details.map((d) => d.path);
    assert.ok(paths.includes('username') && paths.includes('email') && paths.includes('password'));
  });

  test("le rôle admin ne peut pas être choisi à l'inscription", async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'pirate', email: 'pirate@test.koro', password: 'Password123!', displayName: 'X', role: 'admin',
    });
    assert.equal(res.status, 400);
  });

  test('connexion par e-mail ou nom d’utilisateur, mauvais mot de passe refusé', async () => {
    const byEmail = await request(app).post('/api/auth/login').send({ identifier: 'awa@test.koro', password: 'Password123!' });
    assert.equal(byEmail.status, 200);
    const byName = await request(app).post('/api/auth/login').send({ identifier: 'Awa_Test', password: 'Password123!' });
    assert.equal(byName.status, 200);
    const bad = await request(app).post('/api/auth/login').send({ identifier: 'awa@test.koro', password: 'wrong-password' });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'INVALID_CREDENTIALS');
    const unknown = await request(app).post('/api/auth/login').send({ identifier: 'inconnu', password: 'whatever1' });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error.code, 'INVALID_CREDENTIALS', 'même réponse : pas d’énumération de comptes');
  });

  test('/auth/me exige un jeton valide', async () => {
    const user = await createUser(request, app);
    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    const bad = await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi');
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'INVALID_TOKEN');
    const ok = await request(app).get('/api/auth/me').set(user.auth);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.id, user.user.id);
  });

  test('refresh : rotation, et la réutilisation d’un ancien jeton révoque toute la famille', async () => {
    const user = await createUser(request, app);
    const first = await request(app).post('/api/auth/refresh').send({ refreshToken: user.refreshToken });
    assert.equal(first.status, 200);
    assert.notEqual(first.body.refreshToken, user.refreshToken);

    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken: user.refreshToken });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.body.error.code, 'REFRESH_TOKEN_REUSED');

    // Le jeton légitime le plus récent est lui aussi révoqué (détection de vol)
    const after = await request(app).post('/api/auth/refresh').send({ refreshToken: first.body.refreshToken });
    assert.equal(after.status, 401);
  });

  test('logout révoque le refresh token', async () => {
    const user = await createUser(request, app);
    assert.equal((await request(app).post('/api/auth/logout').send({ refreshToken: user.refreshToken })).status, 204);
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: user.refreshToken });
    assert.equal(res.status, 401);
  });

  test('devenir vendeur renvoie un access token portant le nouveau rôle', async () => {
    const user = await createUser(request, app);
    const res = await request(app).post('/api/users/me/become-merchant').set(user.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'creator_merchant');
    const publish = await request(app)
      .post('/api/videos')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .send({ videoUrl: 'https://cdn.test/a.mp4' });
    assert.equal(publish.status, 201);
  });
});

describe('Profils et abonnements', () => {
  test('suivre est idempotent et met à jour les compteurs', async () => {
    const fan = await createUser(request, app);
    const star = await createUser(request, app, { role: 'creator_merchant' });
    for (let i = 0; i < 2; i += 1) {
      assert.equal((await request(app).put(`/api/users/${star.user.id}/follow`).set(fan.auth)).status, 200);
    }
    const profile = await request(app).get(`/api/users/${star.user.username}`).set(fan.auth);
    assert.equal(profile.body.user.profile.followersCount, 1);
    assert.equal(profile.body.user.isFollowing, true);

    await request(app).delete(`/api/users/${star.user.id}/follow`).set(fan.auth);
    const after = await request(app).get(`/api/users/${star.user.id}`).set(fan.auth);
    assert.equal(after.body.user.profile.followersCount, 0);
    assert.equal(after.body.user.isFollowing, false);
  });

  test('on ne peut pas se suivre soi-même', async () => {
    const user = await createUser(request, app);
    const res = await request(app).put(`/api/users/${user.user.id}/follow`).set(user.auth);
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'SELF_FOLLOW');
  });

  test('mise à jour du profil validée', async () => {
    const user = await createUser(request, app);
    const ok = await request(app).patch('/api/users/me').set(user.auth).send({ bio: 'Couturière', city: 'Bouaké' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.profile.city, 'Bouaké');
    const bad = await request(app).patch('/api/users/me').set(user.auth).send({ avatarUrl: 'javascript:alert(1)' });
    assert.equal(bad.status, 400);
  });
});
