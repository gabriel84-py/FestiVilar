// Usage : node src/db/cli.js <migrate|seed>
import { loadConfig } from '../config.js';
import { openDb } from './index.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

const logger = { info: (m) => console.log(m) };
const command = process.argv[2];
const config = loadConfig();
const db = openDb(config.databasePath);

try {
  if (command === 'migrate') {
    const done = migrate(db, { logger });
    if (done.length === 0) console.log('Base déjà à jour.');
  } else if (command === 'seed') {
    migrate(db, { logger });
    seed(db, { logger });
  } else {
    console.error('Usage : node src/db/cli.js <migrate|seed>');
    process.exitCode = 1;
  }
} finally {
  db.close();
}
