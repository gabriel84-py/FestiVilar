-- 006 : médiathèque de l'admin (photos et vidéos envoyées, servies sous /media/)
CREATE TABLE IF NOT EXISTS media (
  id          INTEGER PRIMARY KEY,
  file        TEXT NOT NULL UNIQUE,            -- nom aléatoire sur le disque (MEDIA_DIR)
  kind        TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  width       INTEGER,
  height      INTEGER,
  bytes       INTEGER NOT NULL,
  name        TEXT NOT NULL,                   -- nom d'origine, affiché dans l'admin uniquement
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- La page Billetterie devient modifiable : on élargit la contrainte sur page
-- (SQLite ne sait pas modifier un CHECK : on reconstruit la table).
CREATE TABLE content_blocks_new (
  id              INTEGER PRIMARY KEY,
  page            TEXT    NOT NULL CHECK (page IN ('home', 'about', 'reservation')),
  key             TEXT    NOT NULL,
  value           TEXT    NOT NULL,
  position        INTEGER NOT NULL DEFAULT 0,
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (page, key)
);
INSERT INTO content_blocks_new (id, page, key, value, position, updated_at)
  SELECT id, page, key, value, position, updated_at FROM content_blocks;
DROP TABLE content_blocks;
ALTER TABLE content_blocks_new RENAME TO content_blocks;

CREATE TRIGGER trg_content_updated AFTER UPDATE ON content_blocks
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE content_blocks SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;
