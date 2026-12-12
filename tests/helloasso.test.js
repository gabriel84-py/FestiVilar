import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createTestContext, fakeHelloAsso, haOrder, login, WEBHOOK_SECRET } from './helpers.js';
import { TEASING_SLUG } from '../src/db/seed.js';
import { createHelloAssoClient } from '../src/services/helloasso.js';
import { mapOrder } from '../src/services/sync.js';

async function withCtx(ha, opts, fn) {
  const ctx = await createTestContext({ ...opts, fetch: ha.fetch });
  try {
    const ev = ctx.services.repos.events.update(ctx.services.repos.events.bySlug(TEASING_SLUG).id, { haFormSlug: 'teasing' });
    await fn(ctx, ev);
  } finally {
    ctx.cleanup();
  }
}

const count = (db, sql) => db.prepare(sql).pluck().get();

test('mapOrder : ne garde que les billets, valide les champs', () => {
  const o = mapOrder(haOrder(5, {
    items: [
      { id: 1, type: 'Registration', name: 'Plein', amount: 1000, state: 'Processed', ticketUrl: 'javascript:alert(1)' },
      { id: 2, type: 'Donation', amount: 300, state: 'Processed' },
      { id: 3, type: 'Registration', name: 'Réduit', amount: -5, state: 'Refunded' },
    ],
  }));
  assert.equal(o.tickets.length, 2);
  assert.equal(o.tickets[0].ticketUrl, null); // URL non https rejetée
  assert.equal(o.tickets[1].amountCents, 0); // montant négatif neutralisé
  assert.equal(o.status, 'Processed');
  assert.throws(() => mapOrder({ id: 'abc' }), /id valide/);
});

test('client HelloAsso : token réutilisé, pagination, retry sur 503', async () => {
  const orders = Array.from({ length: 5 }, (_, i) => haOrder(i + 1));
  const ha = fakeHelloAsso({ orders, pageSize: 2 });
  const client = createHelloAssoClient({ apiUrl: 'https://api.helloasso-sandbox.com', clientId: 'a', clientSecret: 'b', fetch: ha.fetch, retryDelayMs: 1 });

  // PAGE_SIZE du client = 100, le faux serveur coupe à 2 -> le client s'arrête
  // car data.length < 100 : on vérifie au moins la 1re page + le token
  const got = [];
  for await (const o of client.listFormOrders('mdl-test', 'Event', 'teasing')) got.push(o.id);
  assert.deepEqual(got, [1, 2]);

  ha.state.failNext = 2;
  const order = await client.getOrder(3);
  assert.equal(order.id, 3);
  assert.equal(ha.state.tokenCount, 1, 'un seul token demandé');
  const tokenCall = ha.calls.find((c) => c.path === '/oauth2/token');
  assert.equal(tokenCall.method, 'POST');
});

test('client HelloAsso : pagination complète sur plusieurs pages de 100', async () => {
  const orders = Array.from({ length: 230 }, (_, i) => haOrder(i + 1));
  const ha = fakeHelloAsso({ orders });
  const client = createHelloAssoClient({ apiUrl: 'https://api.helloasso-sandbox.com', clientId: 'a', clientSecret: 'b', fetch: ha.fetch });
  let n = 0;
  for await (const _ of client.listFormOrders('mdl-test', 'Event', 'teasing')) n++;
  assert.equal(n, 230);
  assert.equal(ha.calls.filter((c) => c.path.endsWith('/orders')).length, 3);
});

test('synchro : upsert idempotent + mise à jour des remboursements', async () => {
  const ha = fakeHelloAsso({ orders: [haOrder(1), haOrder(2), haOrder(3, { formSlug: 'autre-form' })] });
  await withCtx(ha, {}, async (ctx, ev) => {
    const r = await ctx.services.sync.syncEvent(ev);
    assert.equal(r.orders, 2);
    await ctx.services.sync.syncEvent(ev); // 2e passage : pas de doublon
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM orders'), 2);
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM tickets'), 2);

    ha.state.orders[0].items[0].state = 'Refunded';
    await ctx.services.sync.syncEvent(ev);
    const stats = ctx.services.repos.stats.forEvent(ctx.services.repos.events.bySlug(TEASING_SLUG));
    assert.equal(stats.tickets, 1);
    assert.equal(stats.invalidTickets, 1);
    assert.ok(stats.lastSyncedAt);
  });
});

test('synchro en échec : erreur enregistrée sur l\'event', async () => {
  const ha = fakeHelloAsso();
  ha.state.failNext = 10;
  await withCtx(ha, {}, async (ctx, ev) => {
    const results = await ctx.services.sync.syncAll();
    assert.match(results[0].error, /HTTP 503/);
    assert.match(ctx.services.repos.events.bySlug(TEASING_SLUG).last_sync_error, /503/);
  });
});

test('webhook : mauvais secret -> 404, rien en base', async () => {
  const ha = fakeHelloAsso({ orders: [haOrder(1)] });
  await withCtx(ha, {}, async (ctx) => {
    const res = await request(ctx.app).post('/webhooks/helloasso/mauvais-secret').send({ eventType: 'Order', data: { id: 1 } });
    assert.equal(res.status, 404);
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM webhook_log'), 0);
  });
});

test('webhook : désactivé si pas de secret configuré', async () => {
  const ha = fakeHelloAsso();
  await withCtx(ha, { env: { HELLOASSO_WEBHOOK_SECRET: '' } }, async (ctx) => {
    const res = await request(ctx.app).post('/webhooks/helloasso/undefined').send({ eventType: 'Order' });
    assert.equal(res.status, 404);
  });
});

test('webhook Order : la commande est RELUE via l\'API, le payload est ignoré', async () => {
  const ha = fakeHelloAsso({ orders: [haOrder(1)] });
  await withCtx(ha, {}, async (ctx) => {
    // Payload falsifié : faux nom, faux montant -> doit être ignoré
    const forged = { eventType: 'Order', data: { id: 1, formSlug: 'teasing', amount: { total: 999999 }, payer: { email: 'pirate@evil' } } };
    const res = await request(ctx.app).post(`/webhooks/helloasso/${WEBHOOK_SECRET}`).send(forged);
    assert.equal(res.status, 200);
    await ctx.app.locals.lastWebhook;

    const order = ctx.db.prepare('SELECT * FROM orders').get();
    assert.equal(order.total_cents, 1000);
    assert.equal(order.payer_email, 'ada1@example.org');
    assert.ok(ha.calls.some((c) => c.path === '/v5/orders/1'));
    assert.equal(count(ctx.db, 'SELECT processed FROM webhook_log'), 1);
  });
});

test('webhook : commande inexistante chez HelloAsso -> erreur loggée, rien en base', async () => {
  const ha = fakeHelloAsso();
  await withCtx(ha, {}, async (ctx) => {
    await request(ctx.app).post(`/webhooks/helloasso/${WEBHOOK_SECRET}`).send({ eventType: 'Order', data: { id: 424242 } });
    await ctx.app.locals.lastWebhook;
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM orders'), 0);
    const log = ctx.db.prepare('SELECT processed, error FROM webhook_log').get();
    assert.equal(log.processed, 0);
    assert.match(log.error, /404/);
  });
});

test('webhook Payment (remboursement) + formulaire non suivi ignoré', async () => {
  const ha = fakeHelloAsso({ orders: [haOrder(1), haOrder(2, { formSlug: 'adhesion-mdl' })] });
  await withCtx(ha, {}, async (ctx) => {
    await request(ctx.app).post(`/webhooks/helloasso/${WEBHOOK_SECRET}`).send({ eventType: 'Payment', data: { order: { id: 1 } } });
    await ctx.app.locals.lastWebhook;
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM orders'), 1);

    // Commande d'une autre campagne de la MDL : rien n'est stocké
    await request(ctx.app).post(`/webhooks/helloasso/${WEBHOOK_SECRET}`).send({ eventType: 'Order', data: { id: 2 } });
    await ctx.app.locals.lastWebhook;
    assert.equal(count(ctx.db, 'SELECT COUNT(*) FROM orders'), 1);
    assert.match(ctx.db.prepare('SELECT error FROM webhook_log ORDER BY id DESC').pluck().get(), /non suivi/);
  });
});

test('sync manuelle depuis l\'admin', async () => {
  const ha = fakeHelloAsso({ orders: [haOrder(1)] });
  await withCtx(ha, {}, async (ctx) => {
    const agent = request.agent(ctx.app);
    await login(agent);
    const res = await agent.post(`/admin/api/events/${TEASING_SLUG}/sync`);
    assert.equal(res.status, 200);
    assert.equal(res.body.stats.tickets, 1);
  });
});
