import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// Applique dans l'ordre les fichiers NNN_nom.sql pas encore passés.
// Chaque migration tourne dans une transaction : tout ou rien.
// Règle : ne jamais modifier une migration déjà poussée, en ajouter une nouvelle.
export function migrate(db, { dir = MIGRATIONS_DIR, logger } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').pluck().all(),
  );

  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f))
    .sort();

  const record = db.prepare('INSERT INTO schema_migrations (version) VALUES (?)');
  const done = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      record.run(file);
    })();
    logger?.info(`Migration appliquée : ${file}`);
    done.push(file);
  }

  return done;
}
