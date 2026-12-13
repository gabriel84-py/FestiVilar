import pino from 'pino';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { openDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { createServices } from './services/index.js';
import { startScheduler } from './services/maintenance.js';

const config = loadConfig();

const logger = pino({
  level: config.logLevel,
  redact: ['req.headers.cookie', 'res.headers["set-cookie"]'],
  ...(config.isProd ? {} : { transport: { target: 'pino-pretty', options: { colorize: true } } }),
});

const db = openDb(config.databasePath);
migrate(db, { logger }); // la base est toujours à jour au démarrage
seed(db, { logger }); // idempotent : n'écrase jamais les modifs de l'admin

if (!config.helloasso.enabled) logger.warn('HelloAsso non configuré : synchro et webhook désactivés');
else logger.info(`HelloAsso : ${config.helloasso.isSandbox ? 'SANDBOX' : 'PRODUCTION'} (${config.helloasso.orgSlug})`);
if (!config.helloasso.webhookSecret) logger.warn('HELLOASSO_WEBHOOK_SECRET absent : webhook désactivé (polling seul)');
if (!config.admin.enabled) logger.warn('ADMIN_PASSWORD_HASH absent : back-office inaccessible (npm run hash-password)');
if (config.isProd && !config.publicOrigin.startsWith('https://')) logger.warn('PUBLIC_URL devrait être en https en production');

const services = createServices({ config, db, logger });
const app = createApp({ config, logger, db, services });
const stopScheduler = startScheduler({
  db,
  config,
  sync: config.helloasso.enabled ? services.sync : null,
  auth: services.auth,
  logger,
});

const server = app.listen(config.port, config.host, () => {
  logger.info(`FestiVilar back démarré sur http://${config.host ?? 'localhost'}:${config.port} (${config.env})`);
});

// Arrêt propre (docker stop, Ctrl+C)
function shutdown(signal) {
  logger.info(`${signal} reçu, arrêt...`);
  stopScheduler();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
