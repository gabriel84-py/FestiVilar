import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { apiRouter } from './routes/api.js';
import { pagesRouter, pageNotFound } from './routes/pages.js';
import { errorHandler } from './middlewares/errorHandler.js';

export function createApp({ config, logger, db }) {
  const app = express();

  app.disable('x-powered-by');
  // Derrière Caddy en prod : nécessaire pour avoir la vraie IP (rate-limit, logs)
  if (config.isProd) app.set('trust proxy', 1);

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          // Widget de billetterie HelloAsso sur /reservation
          frameSrc: ['https://www.helloasso.com', 'https://www.helloasso-sandbox.com'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
    }),
  );

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiRouter({ db }));
  app.use(pagesRouter(config));
  app.use(pageNotFound(config));

  app.use(errorHandler(config));

  return app;
}
