import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

// Ouvre (et crée si besoin) la base SQLite avec les bons réglages.
// `filename` peut valoir ':memory:' pour les tests.
export function openDb(filename) {
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }
  const db = new Database(filename);
  db.pragma('journal_mode = WAL'); // lectures concurrentes pendant les écritures (sync)
  db.pragma('foreign_keys = ON'); // désactivé par défaut dans SQLite !
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL'); // sûr en WAL, bien plus rapide que FULL
  return db;
}
