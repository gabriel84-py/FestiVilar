-- 001 : schéma initial FestiVilar

-- Événements (concert de teasing, festival, ...)
CREATE TABLE events (
  id              INTEGER PRIMARY KEY,
  slug            TEXT    NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'),
  title           TEXT    NOT NULL,
  description     TEXT,
  starts_at       TEXT,                                  -- ISO 8601, NULL = date pas encore fixée
  venue           TEXT,
  ha_form_type    TEXT    NOT NULL DEFAULT 'Event',
  ha_form_slug    TEXT,                                  -- NULL = formulaire HelloAsso pas encore lié
  published       INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Commandes HelloAsso : 1 commande = 1 payeur, N billets
CREATE TABLE orders (
  id               INTEGER PRIMARY KEY,
  ha_order_id      INTEGER NOT NULL UNIQUE,              -- clé d'idempotence (webhook + polling)
  event_id         INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  payer_first_name TEXT,
  payer_last_name  TEXT,
  payer_email      TEXT,
  total_cents      INTEGER NOT NULL CHECK (total_cents >= 0),
  status           TEXT    NOT NULL,                     -- Processed, Refunded, Canceled, ...
  ordered_at       TEXT    NOT NULL,
  synced_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_orders_event ON orders(event_id);

-- Billets (items d'une commande)
CREATE TABLE tickets (
  id              INTEGER PRIMARY KEY,
  ha_item_id      INTEGER NOT NULL UNIQUE,
  order_id        INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  tier_name       TEXT    NOT NULL,
  amount_cents    INTEGER NOT NULL CHECK (amount_cents >= 0),
  first_name      TEXT,
  last_name       TEXT,
  state           TEXT    NOT NULL                       -- Processed, Refunded, ...
);
CREATE INDEX idx_tickets_order ON tickets(order_id);
CREATE INDEX idx_tickets_state ON tickets(state);

-- Contenu éditable des pages (/home, /about)
CREATE TABLE content_blocks (
  id              INTEGER PRIMARY KEY,
  page            TEXT    NOT NULL CHECK (page IN ('home', 'about')),
  key             TEXT    NOT NULL,
  value           TEXT    NOT NULL,
  position        INTEGER NOT NULL DEFAULT 0,
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (page, key)
);

-- Artistes liés à un événement
CREATE TABLE artists (
  id              INTEGER PRIMARY KEY,
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name            TEXT    NOT NULL,
  bio             TEXT,
  image_url       TEXT,
  position        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_artists_event ON artists(event_id);

-- Journal des webhooks reçus (debug + rejeu)
CREATE TABLE webhook_log (
  id              INTEGER PRIMARY KEY,
  event_type      TEXT,
  payload         TEXT    NOT NULL,
  received_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed       INTEGER NOT NULL DEFAULT 0 CHECK (processed IN (0, 1)),
  error           TEXT
);

-- updated_at automatique
CREATE TRIGGER trg_events_updated AFTER UPDATE ON events
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE events SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;

CREATE TRIGGER trg_content_updated AFTER UPDATE ON content_blocks
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE content_blocks SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;
