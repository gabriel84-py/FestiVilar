import pino from 'pino';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();

const logger = pino({
  level: config.logLevel,
  ...(config.isProd ? {} : { transport: { target: 'pino-pretty', options: { colorize: true } } }),
});

const app = createApp({ config, logger });

const server = app.listen(config.port, () => {
  logger.info(`FestiVilar back démarré sur http://localhost:${config.port} (${config.env})`);
});

// Arrêt propre (docker stop, Ctrl+C)
function shutdown(signal) {
  logger.info(`${signal} reçu, arrêt...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
