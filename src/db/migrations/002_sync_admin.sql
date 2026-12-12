-- 002 : état de synchro HelloAsso, purge RGPD, sessions admin

ALTER TABLE events ADD COLUMN last_synced_at  TEXT;
ALTER TABLE events ADD COLUMN last_sync_error TEXT;
ALTER TABLE events ADD COLUMN purged_at       TEXT;   -- données perso anonymisées (RGPD), la synchro est alors coupée

-- URL du billet HelloAsso (pour pouvoir le renvoyer depuis l'admin).
-- Donnée sensible : quiconque a l'URL a le billet. Visible uniquement dans l'admin.
ALTER TABLE tickets ADD COLUMN ticket_url TEXT;

CREATE INDEX idx_events_form ON events(ha_form_type, ha_form_slug);
CREATE INDEX idx_webhook_log_received ON webhook_log(received_at);

-- Sessions du back-office. On ne stocke que le hash SHA-256 du token :
-- une fuite de la base ne permet pas de voler une session.
CREATE TABLE admin_sessions (
  id          INTEGER PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  username    TEXT NOT NULL,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX idx_admin_sessions_expires ON admin_sessions(expires_at);
