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
    ctx.services.repos.events.update(ctx.services.repos.events.bySlug(TEASING_SLUG).id, { published: false });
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

test('la Winter Party est seedée, publiée et à la une avec ses infos pratiques', () =>
  withCtx({}, async (ctx) => {
    const res = await request(ctx.app).get('/api/featured');
    assert.equal(res.status, 200);
    const ev = res.body.event;
    assert.equal(ev.slug, 'winter-party');
    assert.equal(ev.title, "MDL's Winter Party - by FestiVilar");
    assert.equal(ev.startsAt, '2027-02-20T19:00:00+01:00');
    assert.equal(ev.address, '10 avenue Jean Moulin, 30390 Aramon');
    assert.equal(ev.priceCents, 300);
    assert.equal(ev.status, 'upcoming');
    assert.equal(ev.bookingOpen, true);
    assert.equal(
      ev.helloasso.widgetUrl,
      'https://www.helloasso-sandbox.com/associations/mdl-test/evenements/mdl-s-winter-party/widget',
    );
    assert.match(ev.helloasso.widgetButtonUrl, /\/widget-bouton$/);
    assert.equal(ev.ticketsSold, undefined); // PUBLIC_STATS=false
    assert.equal(ev.capacity, undefined); // jauge : admin uniquement
  }));

test('après la soirée : plus à la une, billetterie fermée', () =>
  withCtx({}, async (ctx) => {
    const ev = ctx.services.repos.events.bySlug(TEASING_SLUG);
    ctx.services.repos.events.update(ev.id, { startsAt: '2026-01-10T19:00:00+01:00', endsAt: '2026-01-11T00:00:00+01:00' });
    assert.deepEqual((await request(ctx.app).get('/api/featured')).body, { event: null });
    const detail = await request(ctx.app).get(`/api/events/${TEASING_SLUG}`);
    assert.equal(detail.body.status, 'past');
    assert.equal(detail.body.bookingOpen, false);
  }));

test('le prochain événement publié prend le relais à la une', () =>
  withCtx({}, async (ctx) => {
    const { repos } = ctx.services;
    repos.events.update(repos.events.bySlug(TEASING_SLUG).id, { startsAt: '2026-01-10T19:00:00+01:00', endsAt: null });
    repos.events.create({ slug: 'festival-2027', title: 'FestiVilar 2027', startsAt: '2027-06-20T18:00:00+02:00', published: true });
    assert.equal((await request(ctx.app).get('/api/featured')).body.event.slug, 'festival-2027');
  }));

test('/api/featured expose le compteur si PUBLIC_STATS=true', () =>
  withCtx({ env: { PUBLIC_STATS: 'true' } }, async (ctx) => {
    const ev = ctx.services.repos.events.update(ctx.services.repos.events.bySlug(TEASING_SLUG).id, { haFormSlug: 'teasing' });
    ctx.services.sync.upsertOrder(ev, haOrder(1));
    assert.equal((await request(ctx.app).get('/api/featured')).body.event.ticketsSold, 1);
  }));

test('/billetterie redirige vers /reservation', () =>
  withCtx({}, async (ctx) => {
    const res = await request(ctx.app).get('/billetterie');
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/reservation');
  }));

test('le seed fournit tous les blocs de contenu utilisés par le front', () =>
  withCtx({}, async (ctx) => {
    const keys = (page) => request(ctx.app).get(`/api/content/${page}`).then((r) => r.body.blocks.map((b) => b.key));
    const home = await keys('home');
    for (const k of ['hero_kicker', 'hero_title', 'hero_subtitle', 'intro', 'cta_label', 'lineup_intro', 'booking_help', 'on_site', 'return_reminder', 'instagram']) {
      assert.ok(home.includes(k), `bloc home.${k} manquant`);
    }
    const about = await keys('about');
    for (const k of ['title', 'tagline', 'story', 'story_long', 'history', 'organisation', 'contact']) assert.ok(about.includes(k), `bloc about.${k} manquant`);
  }));
