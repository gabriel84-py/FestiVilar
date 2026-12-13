import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { seed, TEASING_SLUG } from '../src/db/seed.js';

function freshDb() {
  const db = openDb(':memory:');
  migrate(db);
  return db;
}

test('les migrations créent toutes les tables', () => {
  const db = freshDb();
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .pluck()
    .all();
  for (const t of ['events', 'orders', 'tickets', 'content_blocks', 'artists', 'webhook_log', 'schema_migrations']) {
    assert.ok(tables.includes(t), `table ${t} manquante`);
  }
});

test('migrate est idempotent', () => {
  const db = freshDb();
  assert.deepEqual(migrate(db), []);
});

test('les foreign keys sont actives', () => {
  const db = freshDb();
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.throws(
    () => db.prepare("INSERT INTO orders (ha_order_id, event_id, total_cents, status, ordered_at) VALUES (1, 999, 0, 'Processed', '2027-01-01')").run(),
    /FOREIGN KEY/,
  );
});

test('le slug d\'event est contraint', () => {
  const db = freshDb();
  assert.throws(() => db.prepare("INSERT INTO events (slug, title) VALUES ('Pas Bon!', 'x')").run(), /CHECK/);
  db.prepare("INSERT INTO events (slug, title) VALUES ('festival-2027', 'x')").run();
});

test('seed crée l\'event teasing et le contenu, sans écraser au 2e passage', () => {
  const db = freshDb();
  const first = seed(db);
  assert.equal(first.events, 1);
  assert.ok(first.content > 0);

  db.prepare("UPDATE content_blocks SET value = 'modifié admin' WHERE page='home' AND key='hero_title'").run();
  const second = seed(db);
  assert.deepEqual(second, { events: 0, content: 0 });

  const v = db.prepare("SELECT value FROM content_blocks WHERE page='home' AND key='hero_title'").pluck().get();
  assert.equal(v, 'modifié admin');

  const ev = db.prepare('SELECT * FROM events WHERE slug = ?').get(TEASING_SLUG);
  assert.equal(ev.published, 1);
  assert.equal(ev.ha_form_slug, 'mdl-s-winter-party');
  assert.equal(ev.price_cents, 300);
});

test('migration 003 : l\'ancien event provisoire devient la Winter Party', () => {
  const db = openDb(':memory:');
  const dir = new URL('../src/db/migrations/', import.meta.url).pathname;
  // On simule une base créée avant la 003 : 001 + 002 + ancien seed
  const before = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-mig-'));
  for (const f of ['001_init.sql', '002_sync_admin.sql']) fs.copyFileSync(path.join(dir, f), path.join(before, f));
  migrate(db, { dir: before });
  db.prepare("INSERT INTO events (slug, title, published) VALUES ('concert-teasing', 'Concert de teasing', 0)").run();
  db.prepare("INSERT INTO content_blocks (page, key, value) VALUES ('home', 'hero_title', 'FestiVilar'), ('home', 'intro', 'texte perso')").run();
  migrate(db, { dir });
  fs.rmSync(before, { recursive: true, force: true });

  const ev = db.prepare("SELECT * FROM events WHERE slug = 'winter-party'").get();
  assert.equal(ev.ha_form_slug, 'mdl-s-winter-party');
  assert.equal(ev.published, 1);
  const val = (key) => db.prepare("SELECT value FROM content_blocks WHERE page='home' AND key=?").pluck().get(key);
  assert.equal(val('hero_title'), "MDL's Winter Party");
  assert.equal(val('intro'), 'texte perso'); // texte modifié : on n'y touche pas
});

test('migration 005 : textes À propos mis à jour seulement s\'ils sont d\'origine', () => {
  const db = openDb(':memory:');
  const dir = new URL('../src/db/migrations/', import.meta.url).pathname;
  const before = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-mig5-'));
  for (const f of ['001_init.sql', '002_sync_admin.sql', '003_winter_party.sql', '004_front_content.sql']) fs.copyFileSync(path.join(dir, f), path.join(before, f));
  migrate(db, { dir: before });
  db.prepare("INSERT INTO content_blocks (page, key, value) VALUES ('about', 'story', ?), ('about', 'organisation', 'texte de l''admin')")
    .run("Le FestiVilar est le festival porté par les lycéens. La MDL's Winter Party le fait vivre entre deux éditions : une soirée conviviale où les groupes lycéens jouent devant leurs amis, leurs familles et le public local.");
  migrate(db, { dir });
  fs.rmSync(before, { recursive: true, force: true });
  const val = (key) => db.prepare("SELECT value FROM content_blocks WHERE page='about' AND key=?").pluck().get(key);
  assert.match(val('story'), /imaginé, financé et monté par des lycéens/);
  assert.equal(val('organisation'), 'texte de l\'admin');
});

test('suppression d\'une commande -> billets supprimés (cascade)', () => {
  const db = freshDb();
  seed(db);
  const eventId = db.prepare('SELECT id FROM events WHERE slug = ?').pluck().get(TEASING_SLUG);
  const { lastInsertRowid: orderId } = db
    .prepare("INSERT INTO orders (ha_order_id, event_id, total_cents, status, ordered_at) VALUES (42, ?, 1500, 'Processed', '2027-01-01')")
    .run(eventId);
  db.prepare("INSERT INTO tickets (ha_item_id, order_id, tier_name, amount_cents, state) VALUES (1, ?, 'Plein', 1500, 'Processed')").run(orderId);
  db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
  assert.equal(db.prepare('SELECT COUNT(*) FROM tickets').pluck().get(), 0);
});
