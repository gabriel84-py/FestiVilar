import express from 'express';
import { HttpError } from '../middlewares/errorHandler.js';
import { toPublicEvent } from '../db/repos.js';
import { PAGES } from '../lib/validation.js';

// API publique, consommée par le front. Lecture seule.
export function apiRouter({ db, config, services }) {
  const router = express.Router();
  const { repos } = services;
  const ping = db.prepare('SELECT 1');

  // Petit cache navigateur / proxy sur le contenu public
  const publicCache = (res) => res.set('Cache-Control', 'public, max-age=60');

  router.get('/health', (req, res) => {
    let database = 'ok';
    try {
      ping.get();
    } catch (err) {
      req.log?.error({ err }, 'Healthcheck : base inaccessible');
      database = 'error';
    }
    const ok = database === 'ok';
    res.set('Cache-Control', 'no-store');
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      database,
      uptime: Math.round(process.uptime()),
    });
  });

  router.get('/content/:page', (req, res) => {
    const { page } = req.params;
    if (!PAGES.includes(page)) throw new HttpError(404, 'NOT_FOUND', 'Page inconnue');
    publicCache(res);
    res.json({
      page,
      blocks: repos.content.byPage(page).map((b) => ({ key: b.key, value: b.value })),
    });
  });

  router.get('/events', (req, res) => {
    publicCache(res);
    res.json({
      events: repos.events.published().map((e) => toPublicEvent(e, { helloasso: config.helloasso })),
    });
  });

  // Événement à la une : ce que /home et /reservation doivent afficher.
  // Jusqu'au 20/02/2027 minuit : la MDL's Winter Party. Ensuite, le prochain
  // événement publié, ou null (le front affiche alors la présentation du festival).
  router.get('/featured', (req, res) => {
    const event = repos.events.featured();
    publicCache(res);
    if (!event) return res.json({ event: null });
    res.json({
      event: {
        ...toPublicEvent(event, { artists: repos.artists.byEvent(event.id), helloasso: config.helloasso }),
        ...(config.publicStats ? { ticketsSold: repos.stats.forEvent(event).tickets } : {}),
      },
    });
  });

  const findPublished = (slug) => {
    const event = repos.events.bySlug(slug);
    if (!event || event.published !== 1) throw new HttpError(404, 'NOT_FOUND', 'Événement introuvable');
    return event;
  };

  router.get('/events/:slug', (req, res) => {
    const event = findPublished(req.params.slug);
    publicCache(res);
    res.json(
      toPublicEvent(event, { artists: repos.artists.byEvent(event.id), helloasso: config.helloasso }),
    );
  });

  // Compteur public : désactivé par défaut (PUBLIC_STATS=false).
  // N'expose que le nombre de billets, jamais de montant ni de nom.
  router.get('/events/:slug/stats', (req, res) => {
    if (!config.publicStats) throw new HttpError(404, 'NOT_FOUND', 'Route API introuvable');
    const event = findPublished(req.params.slug);
    res.set('Cache-Control', 'public, max-age=30');
    res.json({ slug: event.slug, ticketsSold: repos.stats.forEvent(event).tickets });
  });

  // Toute route /api inconnue -> 404 JSON (jamais la page HTML)
  router.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route API introuvable')));

  return router;
}
