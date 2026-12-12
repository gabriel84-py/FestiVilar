import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import argon2 from 'argon2';
import pino from 'pino';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { createServices } from '../src/services/index.js';

export const ADMIN_PASSWORD = 'motdepasse-de-test-123';
export const WEBHOOK_SECRET = 'x'.repeat(40);
let adminHash;

export function makeFront() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festivilar-front-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  for (const p of ['home', 'about', 'reservation', '404']) fs.writeFileSync(path.join(dir, `${p}.html`), `<h1>${p}</h1>`);
  fs.writeFileSync(path.join(dir, 'assets', 'style.css'), 'body{}');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'ne doit pas fuiter');
  return dir;
}

// Contexte de test complet : base en mémoire, faux front, services, app.
export async function createTestContext({ env = {}, fetch, adminOptions } = {}) {
  adminHash ??= await argon2.hash(ADMIN_PASSWORD);
  const frontDir = makeFront();
  const config = loadConfig({
    NODE_ENV: 'test',
    FRONT_DIR: frontDir,
    DATABASE_PATH: ':memory:',
    PUBLIC_URL: 'http://localhost:3000',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: adminHash,
    HELLOASSO_API_URL: 'https://api.helloasso-sandbox.com',
    HELLOASSO_CLIENT_ID: 'client-id',
    HELLOASSO_CLIENT_SECRET: 'client-secret',
    HELLOASSO_ORG_SLUG: 'mdl-test',
    HELLOASSO_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ...env,
  });
  const logger = pino({ level: 'silent' });
  const db = openDb(':memory:');
  migrate(db);
  seed(db);
  const services = createServices({ config, db, logger, fetch: fetch ?? fakeHelloAsso().fetch });
  const app = createApp({ config, logger, db, services, adminOptions });
  return {
    config, db, services, app, frontDir,
    cleanup: () => {
      db.close();
      fs.rmSync(frontDir, { recursive: true, force: true });
    },
  };
}

// ---- Faux HelloAsso ----

export function haOrder(id, { formSlug = 'teasing', items, payer, total } = {}) {
  const its = items ?? [{ id: id * 10, type: 'Registration', name: 'Plein tarif', amount: 1000, state: 'Processed', user: { firstName: 'Ada', lastName: 'Lovelace' }, ticketUrl: `https://www.helloasso-sandbox.com/ticket/${id}` }];
  return {
    id,
    date: '2027-02-01T18:00:00+01:00',
    formSlug,
    formType: 'Event',
    organizationSlug: 'mdl-test',
    payer: payer ?? { firstName: 'Ada', lastName: 'Lovelace', email: `ada${id}@example.org` },
    amount: { total: total ?? its.reduce((n, i) => n + i.amount, 0) },
    items: its,
  };
}

export function fakeHelloAsso({ orders = [], pageSize = 100 } = {}) {
  const calls = [];
  const state = { orders, tokenCount: 0, failNext: 0 };
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function fetch(input, init = {}) {
    const url = new URL(String(input));
    calls.push({ method: init.method ?? 'GET', path: url.pathname, query: Object.fromEntries(url.searchParams), headers: init.headers ?? {} });

    if (url.pathname === '/oauth2/token') {
      state.tokenCount++;
      return json({ access_token: `tok-${state.tokenCount}`, refresh_token: 'refresh', expires_in: 1800 });
    }
    if (state.failNext > 0) {
      state.failNext--;
      return json({ message: 'boom' }, 503);
    }
    if (init.headers?.authorization !== `Bearer tok-${state.tokenCount}`) return json({}, 401);

    const m = url.pathname.match(/^\/v5\/organizations\/([^/]+)\/forms\/([^/]+)\/([^/]+)\/orders$/);
    if (m) {
      const all = state.orders.filter((o) => o.formSlug === m[3]);
      const start = Number(url.searchParams.get('continuationToken') ?? 0);
      const size = Math.min(Number(url.searchParams.get('pageSize')), pageSize);
      const data = all.slice(start, start + size);
      return json({ data, pagination: { continuationToken: String(start + size) } });
    }
    const o = url.pathname.match(/^\/v5\/orders\/(\d+)$/);
    if (o) {
      const order = state.orders.find((x) => x.id === Number(o[1]));
      return order ? json(order) : json({}, 404);
    }
    return json({}, 404);
  }

  return { fetch, calls, state };
}

export async function login(agent, password = ADMIN_PASSWORD) {
  return agent.post('/admin/api/login').send({ username: 'admin', password });
}
