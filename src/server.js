import pino from 'pino';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { openDb } from './db/index.js';
import { migrate } from './db/migrate.js';

const config = loadConfig();

const logger = pino({
  level: config.logLevel,
  ...(config.isProd ? {} : { transport: { target: 'pino-pretty', options: { colorize: true } } }),
});

const db = openDb(config.databasePath);
migrate(db, { logger }); // la base est toujours à jour au démarrage

const app = createApp({ config, logger, db });

const server = app.listen(config.port, () => {
  logger.info(`FestiVilar back démarré sur http://localhost:${config.port} (${config.env})`);
});

// Arrêt propre (docker stop, Ctrl+C)
function shutdown(signal) {
  logger.info(`${signal} reçu, arrêt...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
