import express from 'express';
import { HttpError } from '../middlewares/errorHandler.js';

export function apiRouter({ db }) {
  const router = express.Router();
  const ping = db.prepare('SELECT 1');

  router.get('/health', (req, res) => {
    let database = 'ok';
    try {
      ping.get();
    } catch (err) {
      req.log?.error({ err }, 'Healthcheck : base inaccessible');
      database = 'error';
    }
    const ok = database === 'ok';
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      database,
      uptime: Math.round(process.uptime()),
    });
  });

  // Toute route /api inconnue -> 404 JSON (jamais la page HTML)
  router.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route API introuvable')));

  return router;
}
