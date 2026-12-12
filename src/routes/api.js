import express from 'express';
import { HttpError } from '../middlewares/errorHandler.js';

export function apiRouter() {
  const router = express.Router();

  router.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
  });

  // Toute route /api inconnue -> 404 JSON (jamais la page HTML)
  router.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route API introuvable')));

  return router;
}
