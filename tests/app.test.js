import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';

let frontDir;
let app;

before(() => {
  // Faux front minimal dans un dossier temporaire
  frontDir = fs.mkdtempSync(path.join(os.tmpdir(), 'festivilar-front-'));
  fs.mkdirSync(path.join(frontDir, 'assets'));
  for (const p of ['home', 'about', 'reservation', '404']) {
    fs.writeFileSync(path.join(frontDir, `${p}.html`), `<h1>${p}</h1>`);
  }
  fs.writeFileSync(path.join(frontDir, 'assets', 'style.css'), 'body{}');
  fs.writeFileSync(path.join(frontDir, 'secret.txt'), 'ne doit pas fuiter');

  const config = loadConfig({ NODE_ENV: 'test', FRONT_DIR: frontDir, DATABASE_PATH: ':memory:' });
  const db = openDb(config.databasePath);
  migrate(db);
  app = createApp({ config, logger: pino({ level: 'silent' }), db });
});

after(() => fs.rmSync(frontDir, { recursive: true, force: true }));

test('GET / redirige vers /home', async () => {
  const res = await request(app).get('/');
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/home');
});

for (const page of ['home', 'about', 'reservation']) {
  test(`GET /${page} sert ${page}.html`, async () => {
    const res = await request(app).get(`/${page}`);
    assert.equal(res.status, 200);
    assert.match(res.text, new RegExp(`<h1>${page}</h1>`));
  });
}

test('GET /assets/style.css sert les assets', async () => {
  const res = await request(app).get('/assets/style.css');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /css/);
});

test('route inconnue -> 404 HTML du front', async () => {
  const res = await request(app).get('/nimporte-quoi');
  assert.equal(res.status, 404);
  assert.match(res.text, /<h1>404<\/h1>/);
});

test('pas d\'accès aux fichiers hors whitelist ni traversal', async () => {
  for (const url of ['/secret.txt', '/home.html', '/assets/../secret.txt', '/assets/%2e%2e/secret.txt']) {
    const res = await request(app).get(url);
    assert.notEqual(res.status, 200, url);
    assert.doesNotMatch(res.text, /ne doit pas fuiter/, url);
  }
});

test('GET /api/health', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.database, 'ok');
});

test('route /api inconnue -> 404 JSON', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('headers de sécurité présents, x-powered-by absent', async () => {
  const res = await request(app).get('/home');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.match(res.headers['content-security-policy'], /frame-src[^;]*helloasso\.com/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('JSON invalide -> 400 propre', async () => {
  const res = await request(app)
    .post('/api/health')
    .set('content-type', 'application/json')
    .send('{pas du json');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_JSON');
});

test('config invalide -> erreur explicite', () => {
  assert.throws(() => loadConfig({ PORT: 'abc' }), /Configuration invalide/);
});
