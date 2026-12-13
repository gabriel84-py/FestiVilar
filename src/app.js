import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { apiRouter } from './routes/api.js';
import { adminApiRouter } from './routes/admin.js';
import { webhooksRouter } from './routes/webhooks.js';
import { pagesRouter, pageNotFound } from './routes/pages.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { noStore } from './middlewares/security.js';

const ADMIN_UI_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'admin-ui');

export function createApp({ config, logger, db, services, adminOptions = {} }) {
  const app = express();

  app.disable('x-powered-by');
  // Derrière Caddy en prod : nécessaire pour avoir la vraie IP (rate-limit, logs)
  if (config.isProd) app.set('trust proxy', 1);

  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Le secret du webhook est dans l'URL : on ne le logge jamais
      serializers: {
        req: (req) => ({ method: req.method, url: req.url.replace(/^(\/webhooks\/helloasso\/)[^/?]+/, '$1***') }),
      },
    }),
  );

  const helloassoOrigins = ['https://www.helloasso.com', 'https://www.helloasso-sandbox.com'];
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          // Widget de billetterie HelloAsso sur /reservation
          frameSrc: helloassoOrigins,
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'", ...helloassoOrigins],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
      strictTransportSecurity: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );

  // Le webhook a son propre parser (limite plus haute) : monté avant le parser global
  app.use('/webhooks', webhooksRouter({ db, config, services, logger }));

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiRouter({ db, config, services }));
  app.use('/admin/api', adminApiRouter({ db, config, services, ...adminOptions }));
  app.use(
    '/admin',
    noStore,
    express.static(ADMIN_UI_DIR, { index: 'index.html', dotfiles: 'ignore', redirect: true }),
  );
  // Médiathèque : noms aléatoires, donc cache long sans risque
  app.use(
    '/media',
    express.static(config.mediaDir, { index: false, dotfiles: 'ignore', immutable: true, maxAge: '365d', fallthrough: true }),
  );
  app.use(pagesRouter(config, services));
  app.use(pageNotFound(config));

  app.use(errorHandler(config));

  return app;
}
