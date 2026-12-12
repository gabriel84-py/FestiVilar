import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createTestContext, haOrder, login, ADMIN_PASSWORD } from './helpers.js';
import { TEASING_SLUG } from '../src/db/seed.js';

async function withCtx(opts, fn) {
  const ctx = await createTestContext(opts);
  try {
    await fn(ctx, request.agent(ctx.app));
  } finally {
    ctx.cleanup();
  }
}

test("l'UI admin est servie, sans cache ni indexation", () =>
  withCtx({}, async (ctx, agent) => {
    const res = await agent.get('/admin/');
    assert.equal(res.status, 200);
    assert.match(res.text, /FestiVilar · Admin/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.headers['x-robots-tag'], /noindex/);
  }));

test('API admin sans session -> 401', () =>
  withCtx({}, async (ctx, agent) => {
    for (const url of ['/admin/api/me', '/admin/api/dashboard', `/admin/api/events/${TEASING_SLUG}/tickets.csv`]) {
      const res = await agent.get(url);
      assert.equal(res.status, 401, url);
    }
  }));

test('mauvais mot de passe / mauvais identifiant -> 401 identique', () =>
  withCtx({}, async (ctx, agent) => {
    const a = await agent.post('/admin/api/login').send({ username: 'admin', password: 'faux' });
    const b = await agent.post('/admin/api/login').send({ username: 'root', password: ADMIN_PASSWORD });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.deepEqual(a.body, b.body);
  }));

test('connexion : cookie HttpOnly SameSite=Strict, puis déconnexion', () =>
  withCtx({}, async (ctx, agent) => {
    const res = await login(agent);
    assert.equal(res.status, 200);
    const cookie = res.headers['set-cookie'][0];
    assert.match(cookie, /^fv_admin=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);

    assert.equal((await agent.get('/admin/api/me')).status, 200);
    // Le token n'est pas stocké en clair
    const token = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) FROM admin_sessions WHERE token_hash = ?').pluck().get(token), 0);

    assert.equal((await agent.post('/admin/api/logout')).status, 204);
    assert.equal((await agent.get('/admin/api/me')).status, 401);
  }));

test('session expirée -> 401', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    ctx.db.prepare("UPDATE admin_sessions SET expires_at = '2000-01-01T00:00:00Z'").run();
    assert.equal((await agent.get('/admin/api/me')).status, 401);
  }));

test('brute-force du login limité', () =>
  withCtx({ adminOptions: { loginRateLimit: { windowMs: 60_000, limit: 3 } } }, async (ctx, agent) => {
    for (let i = 0; i < 3; i++) await agent.post('/admin/api/login').send({ username: 'admin', password: 'x' });
    const res = await agent.post('/admin/api/login').send({ username: 'admin', password: ADMIN_PASSWORD });
    assert.equal(res.status, 429);
  }));

test('admin non configuré -> 503 au login', () =>
  withCtx({ env: { ADMIN_PASSWORD_HASH: '' } }, async (ctx, agent) => {
    assert.equal((await login(agent)).status, 503);
  }));

test('CSRF : Origin étrangère ou corps non-JSON refusés', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const evil = await agent
      .put('/admin/api/content/home/hero_title')
      .set('Origin', 'https://evil.example')
      .send({ value: 'pwned' });
    assert.equal(evil.status, 403);

    const crossSite = await agent.post('/admin/api/logout').set('Sec-Fetch-Site', 'cross-site');
    assert.equal(crossSite.status, 403);

    const form = await agent
      .put('/admin/api/content/home/hero_title')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('value=pwned');
    assert.equal(form.status, 415);

    const ok = await agent
      .put('/admin/api/content/home/hero_title')
      .set('Origin', 'http://localhost:3000')
      .send({ value: 'FestiVilar 2027' });
    assert.equal(ok.status, 200);
    const pub = await agent.get('/api/content/home');
    assert.equal(pub.body.blocks.find((b) => b.key === 'hero_title').value, 'FestiVilar 2027');
  }));

test('CRUD événement + validation', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const bad = await agent.post('/admin/api/events').send({ slug: 'Pas Bon', title: '' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');

    const created = await agent.post('/admin/api/events').send({
      slug: 'festival-2027',
      title: 'FestiVilar 2027',
      startsAt: '2027-06-20T18:00:00+02:00',
      haFormSlug: 'festivilar-2027',
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.published, false);

    assert.equal((await agent.post('/admin/api/events').send({ slug: 'festival-2027', title: 'x' })).status, 409);

    const upd = await agent.put('/admin/api/events/festival-2027').send({ published: true, venue: 'Le pré' });
    assert.equal(upd.body.published, true);
    assert.equal(upd.body.venue, 'Le pré');

    // champ inconnu refusé (pas de mass-assignment)
    assert.equal((await agent.put('/admin/api/events/festival-2027').send({ purged_at: null })).status, 400);

    assert.equal((await agent.delete('/admin/api/events/festival-2027')).status, 204);
    assert.equal((await agent.get('/admin/api/events/festival-2027')).status, 404);
  }));

test('suppression refusée si des commandes existent', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const ev = ctx.services.repos.events.bySlug(TEASING_SLUG);
    ctx.services.sync.upsertOrder(ev, haOrder(1));
    assert.equal((await agent.delete(`/admin/api/events/${TEASING_SLUG}`)).status, 409);
  }));

test('artistes : URL javascript: refusée', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const bad = await agent.post(`/admin/api/events/${TEASING_SLUG}/artists`).send({ name: 'X', imageUrl: 'javascript:alert(1)' });
    assert.equal(bad.status, 400);
    const ok = await agent.post(`/admin/api/events/${TEASING_SLUG}/artists`).send({ name: 'X', imageUrl: '/assets/x.jpg' });
    assert.equal(ok.status, 201);
    assert.equal((await agent.put(`/admin/api/artists/${ok.body.id}`).send({ name: 'Y' })).body.name, 'Y');
    assert.equal((await agent.delete(`/admin/api/artists/${ok.body.id}`)).status, 204);
  }));

test('dashboard + export CSV protégé contre les formules', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const ev = ctx.services.repos.events.bySlug(TEASING_SLUG);
    ctx.services.sync.upsertOrder(ev, haOrder(1, {
      items: [{ id: 11, type: 'Registration', name: 'Plein', amount: 1500, state: 'Processed', user: { firstName: '=HYPERLINK("http://evil")', lastName: 'Martin' } }],
    }));

    const dash = await agent.get('/admin/api/dashboard');
    const teasing = dash.body.events.find((e) => e.slug === TEASING_SLUG);
    assert.equal(teasing.stats.tickets, 1);
    assert.equal(teasing.stats.revenueCents, 1500);

    const csv = await agent.get(`/admin/api/events/${TEASING_SLUG}/tickets.csv`);
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.match(csv.headers['content-disposition'], /attachment/);
    assert.match(csv.text, /"'=HYPERLINK\(""http:\/\/evil""\)"/);
    assert.match(csv.text, /"15,00"/);
  }));

test('purge RGPD : confirmation requise, données anonymisées, synchro coupée', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const ev = ctx.services.repos.events.update(ctx.services.repos.events.bySlug(TEASING_SLUG).id, { haFormSlug: 'teasing' });
    ctx.services.sync.upsertOrder(ev, haOrder(1));

    assert.equal((await agent.post(`/admin/api/events/${TEASING_SLUG}/purge`).send({})).status, 400);
    const res = await agent.post(`/admin/api/events/${TEASING_SLUG}/purge`).send({ confirm: TEASING_SLUG });
    assert.deepEqual(res.body, { orders: 1, tickets: 1 });

    const row = ctx.db.prepare('SELECT payer_email FROM orders').get();
    assert.equal(row.payer_email, null);
    assert.equal(ctx.db.prepare('SELECT first_name, ticket_url FROM tickets').get().first_name, null);
    // les compteurs restent
    const dash = await agent.get('/admin/api/dashboard');
    assert.equal(dash.body.events.find((e) => e.slug === TEASING_SLUG).stats.tickets, 1);
    // la synchro est refusée
    assert.equal((await agent.post(`/admin/api/events/${TEASING_SLUG}/sync`)).status, 409);
  }));

test('contenu : clé invalide refusée, suppression', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    assert.equal((await agent.put('/admin/api/content/home/Bad-Key').send({ value: 'x' })).status, 400);
    assert.equal((await agent.put('/admin/api/content/admin/x').send({ value: 'x' })).status, 404);
    assert.equal((await agent.put('/admin/api/content/about/faq').send({ value: 'Q/R', position: 5 })).status, 200);
    assert.equal((await agent.delete('/admin/api/content/about/faq')).status, 204);
    assert.equal((await agent.delete('/admin/api/content/about/faq')).status, 404);
  }));

test('dashboard : Winter Party à la une, jauge, rythme des inscriptions', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const { repos, sync } = ctx.services;
    const ev = repos.events.update(repos.events.bySlug(TEASING_SLUG).id, { capacity: 200 });
    const recent = new Date(Date.now() - 3600 * 1000).toISOString();
    sync.upsertOrder(ev, { ...haOrder(1), date: recent });
    sync.upsertOrder(ev, haOrder(2)); // 2027-02-01 dans le futur : compte dans 24 h aussi
    repos.events.create({ slug: 'vieux', title: 'Ancien', startsAt: '2025-01-01T20:00:00+01:00', published: true });

    const dash = await agent.get('/admin/api/dashboard');
    const [first] = dash.body.events;
    assert.equal(first.slug, TEASING_SLUG);
    assert.equal(first.featured, true);
    assert.equal(first.status, 'upcoming');
    assert.ok(first.daysLeft > 0);
    assert.equal(first.stats.tickets, 2);
    assert.equal(first.stats.capacity, 200);
    assert.equal(first.stats.fillRate, 1);
    assert.ok(first.stats.last24h >= 1);
    assert.equal(first.stats.daily.length, 2);
    assert.equal(dash.body.events.at(-1).slug, 'vieux');
  }));

test('événement : dates incohérentes refusées', () =>
  withCtx({}, async (ctx, agent) => {
    await login(agent);
    const bad = await agent.put(`/admin/api/events/${TEASING_SLUG}`).send({ endsAt: '2027-02-20T18:00:00+01:00' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.details[0].path, 'endsAt');
    const doors = await agent.put(`/admin/api/events/${TEASING_SLUG}`).send({ doorsAt: '2027-02-20T18:45:00+01:00', capacity: 250, priceCents: 300 });
    assert.equal(doors.status, 200);
    assert.equal(doors.body.doorsAt, '2027-02-20T18:45:00+01:00');
    assert.equal(doors.body.capacity, 250);
    assert.equal((await agent.put(`/admin/api/events/${TEASING_SLUG}`).send({ capacity: 0 })).status, 400);
  }));
