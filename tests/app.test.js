import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createTestContext } from './helpers.js';

let ctx;
before(async () => (ctx = await createTestContext()));
after(() => ctx.cleanup());

test('GET / redirige vers /home', async () => {
  const res = await request(ctx.app).get('/');
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/home');
});

for (const page of ['home', 'about', 'reservation']) {
  test(`GET /${page} sert ${page}.html`, async () => {
    const res = await request(ctx.app).get(`/${page}`);
    assert.equal(res.status, 200);
    assert.match(res.text, new RegExp(`<h1>${page}</h1>`));
  });
}

test('GET /assets/style.css sert les assets', async () => {
  const res = await request(ctx.app).get('/assets/style.css');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /css/);
});

test('route inconnue -> 404 HTML du front', async () => {
  const res = await request(ctx.app).get('/nimporte-quoi');
  assert.equal(res.status, 404);
  assert.match(res.text, /<h1>404<\/h1>/);
});

test("pas d'accès aux fichiers hors whitelist ni traversal", async () => {
  for (const url of ['/secret.txt', '/home.html', '/assets/../secret.txt', '/assets/%2e%2e/secret.txt', '/admin/../secret.txt']) {
    const res = await request(ctx.app).get(url);
    assert.notEqual(res.status, 200, url);
    assert.doesNotMatch(res.text, /ne doit pas fuiter/, url);
  }
});

test('GET /api/health', async () => {
  const res = await request(ctx.app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.database, 'ok');
});

test('route /api inconnue -> 404 JSON', async () => {
  const res = await request(ctx.app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('headers de sécurité présents, x-powered-by absent', async () => {
  const res = await request(ctx.app).get('/home');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.match(res.headers['content-security-policy'], /frame-src[^;]*helloasso\.com/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('JSON invalide -> 400 propre', async () => {
  const res = await request(ctx.app)
    .post('/api/health')
    .set('content-type', 'application/json')
    .send('{pas du json');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_JSON');
});

test('config invalide -> erreur explicite', () => {
  assert.throws(() => loadConfig({ PORT: 'abc' }), /Configuration invalide/);
  assert.throws(() => loadConfig({ HELLOASSO_WEBHOOK_SECRET: 'court' }), /32 caractères/);
  assert.throws(() => loadConfig({ ADMIN_PASSWORD_HASH: 'motdepasseenclair' }), /argon2/);
  assert.throws(() => loadConfig({ HELLOASSO_API_URL: 'http://api.helloasso.com' }), /HELLOASSO_API_URL/);
});

test('config : PUBLIC_STATS=false est bien faux, URL web HelloAsso déduite', () => {
  assert.equal(loadConfig({ PUBLIC_STATS: 'false' }).publicStats, false);
  assert.equal(loadConfig({ PUBLIC_STATS: 'true' }).publicStats, true);
  assert.equal(loadConfig({}).helloasso.webUrl, 'https://www.helloasso-sandbox.com');
  assert.equal(loadConfig({ HELLOASSO_API_URL: 'https://api.helloasso.com' }).helloasso.webUrl, 'https://www.helloasso.com');
  assert.equal(loadConfig({}).helloasso.enabled, false);
});
