import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createTestContext, haOrder } from './helpers.js';
import { TEASING_SLUG } from '../src/db/seed.js';

async function withCtx(opts, fn) {
  const ctx = await createTestContext(opts);
  try {
    await fn(ctx);
  } finally {
    ctx.cleanup();
  }
}

const publish = (ctx, fields = {}) =>
  ctx.services.repos.events.update(ctx.services.repos.events.bySlug(TEASING_SLUG).id, {
    published: true,
    haFormSlug: 'teasing',
    ...fields,
  });

test('GET /api/content/home renvoie les blocs du seed', () =>
  withCtx({}, async (ctx) => {
    const res = await request(ctx.app).get('/api/content/home');
    assert.equal(res.status, 200);
    assert.equal(res.body.page, 'home');
    assert.ok(res.body.blocks.find((b) => b.key === 'hero_title'));
  }));

test('GET /api/content/<inconnue> -> 404', () =>
  withCtx({}, async (ctx) => {
    assert.equal((await request(ctx.app).get('/api/content/admin')).status, 404);
  }));

test('un event non publié est invisible', () =>
  withCtx({}, async (ctx) => {
    assert.deepEqual((await request(ctx.app).get('/api/events')).body.events, []);
    assert.equal((await request(ctx.app).get(`/api/events/${TEASING_SLUG}`)).status, 404);
  }));

test('event publié : détail + URL du widget HelloAsso + artistes', () =>
  withCtx({}, async (ctx) => {
    publish(ctx, { venue: 'Salle des fêtes' });
    const ev = ctx.services.repos.events.bySlug(TEASING_SLUG);
    ctx.services.repos.artists.create(ev.id, { name: 'Les Testeurs', imageUrl: 'https://example.org/a.jpg' });

    const list = await request(ctx.app).get('/api/events');
    assert.equal(list.body.events.length, 1);

    const res = await request(ctx.app).get(`/api/events/${TEASING_SLUG}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.venue, 'Salle des fêtes');
    assert.equal(res.body.artists[0].name, 'Les Testeurs');
    assert.equal(
      res.body.helloasso.widgetUrl,
      'https://www.helloasso-sandbox.com/associations/mdl-test/evenements/teasing/widget',
    );
    // Aucune donnée interne n'est exposée
    assert.equal(res.body.id, undefined);
    assert.equal(res.body.last_sync_error, undefined);
  }));

test('stats publiques désactivées par défaut', () =>
  withCtx({}, async (ctx) => {
    publish(ctx);
    assert.equal((await request(ctx.app).get(`/api/events/${TEASING_SLUG}/stats`)).status, 404);
  }));

test('stats publiques activées : nombre de billets valides uniquement', () =>
  withCtx({ env: { PUBLIC_STATS: 'true' } }, async (ctx) => {
    const ev = publish(ctx);
    ctx.services.sync.upsertOrder(ev, haOrder(1));
    ctx.services.sync.upsertOrder(ev, haOrder(2, {
      items: [
        { id: 21, type: 'Registration', name: 'Plein', amount: 1000, state: 'Processed' },
        { id: 22, type: 'Registration', name: 'Plein', amount: 1000, state: 'Refunded' },
        { id: 23, type: 'Donation', name: 'Don', amount: 500, state: 'Processed' },
      ],
    }));
    const res = await request(ctx.app).get(`/api/events/${TEASING_SLUG}/stats`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { slug: TEASING_SLUG, ticketsSold: 2 });
  }));
