import crypto from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../middlewares/errorHandler.js';

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();

// POST /webhooks/helloasso/:secret
// HelloAsso ne signe pas ses notifications : le secret dans l'URL filtre le
// bruit, et la vraie protection est le re-fetch de la commande via l'API.
export function webhooksRouter({ db, config, services, logger }) {
  const router = express.Router();
  const expected = config.helloasso.webhookSecret;
  const insertLog = db.prepare('INSERT INTO webhook_log (event_type, payload) VALUES (?, ?)');
  const markLog = db.prepare('UPDATE webhook_log SET processed = ?, error = ? WHERE id = ?');

  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res, next) => next(new HttpError(429, 'RATE_LIMITED', 'Trop de requêtes')),
    }),
  );

  // Vérifié AVANT de parser le corps : un inconnu ne nous fait pas parser 1 Mo de JSON
  const checkSecret = (req, res, next) => {
    // Comparaison en temps constant (hash -> longueurs identiques)
    if (!expected || !crypto.timingSafeEqual(sha256(req.params.secret), sha256(expected))) {
      return next(new HttpError(404, 'NOT_FOUND', 'Route introuvable'));
    }
    next();
  };

  router.post('/helloasso/:secret', checkSecret, express.json({ limit: '1mb' }), (req, res) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') throw new HttpError(400, 'INVALID_PAYLOAD', 'Payload invalide');

    const eventType = typeof payload.eventType === 'string' ? payload.eventType.slice(0, 50) : null;
    const { lastInsertRowid: logId } = insertLog.run(eventType, JSON.stringify(payload));

    // On répond tout de suite (sinon HelloAsso considère l'envoi en échec) et
    // on traite ensuite.
    res.status(200).json({ received: true });

    const done = services.sync
      .handleWebhook(payload)
      .then((result) => {
        markLog.run(1, result?.ignored ? `ignoré : ${result.ignored}` : null, logId);
        logger.info({ logId, ...result }, 'Webhook HelloAsso traité');
      })
      .catch((err) => {
        markLog.run(0, String(err.message).slice(0, 500), logId);
        logger.error({ err, logId }, 'Webhook HelloAsso en échec (rattrapé par la prochaine synchro)');
      });
    // Exposé pour les tests uniquement
    req.app.locals.lastWebhook = done;
  });

  return router;
}
