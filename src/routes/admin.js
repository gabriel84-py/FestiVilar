import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../middlewares/errorHandler.js';
import {
  requireAdmin,
  sameOriginOnly,
  noStore,
  sessionCookieName,
  sessionCookieOptions,
} from '../middlewares/security.js';
import { toAdminEvent, toArtist } from '../db/repos.js';
import { toCsv, centsToEuros } from '../lib/csv.js';
import { timingErrors } from '../lib/eventTiming.js';
import { purgeEventPersonalData } from '../services/maintenance.js';
import {
  parse,
  PAGES,
  eventCreateSchema,
  eventUpdateSchema,
  contentBlockSchema,
  contentKeySchema,
  artistCreateSchema,
  artistUpdateSchema,
  loginSchema,
  idSchema,
} from '../lib/validation.js';

// API du back-office : /admin/api/*
export function adminApiRouter({ db, config, services, loginRateLimit = { windowMs: 15 * 60_000, limit: 10 } }) {
  const router = express.Router();
  const { repos, auth, sync } = services;
  const ha = config.helloasso;
  const cookieName = sessionCookieName(config);

  router.use(noStore);
  router.use(sameOriginOnly(config, { allowBinary: (req) => req.method === 'POST' && req.path === '/media' }));

  // ---------- Authentification ----------

  const loginLimiter = rateLimit({
    ...loginRateLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (req, res, next) =>
      next(new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Trop de tentatives, réessaie dans quelques minutes')),
  });

  router.post('/login', loginLimiter, async (req, res) => {
    if (!config.admin.enabled) {
      throw new HttpError(503, 'ADMIN_DISABLED', 'Admin non configuré (ADMIN_PASSWORD_HASH manquant)');
    }
    const { username, password } = parse(loginSchema, req.body);
    if (!(await auth.verifyCredentials(username, password))) {
      req.log?.warn({ ip: req.ip }, 'Échec de connexion admin');
      throw new HttpError(401, 'BAD_CREDENTIALS', 'Identifiants incorrects');
    }
    const { token, expiresAt } = auth.createSession(config.admin.username, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    req.log?.info({ ip: req.ip }, 'Connexion admin');
    res.cookie(cookieName, token, sessionCookieOptions(config, expiresAt));
    res.json({ username: config.admin.username, expiresAt: expiresAt.toISOString() });
  });

  const authed = requireAdmin({ auth, config });

  router.post('/logout', authed, (req, res) => {
    auth.destroySession(req.admin.token);
    res.clearCookie(cookieName, sessionCookieOptions(config));
    res.status(204).end();
  });

  router.get('/me', authed, (req, res) => {
    res.json({
      username: req.admin.username,
      helloasso: { enabled: ha.enabled, sandbox: ha.isSandbox, orgSlug: ha.orgSlug ?? null },
      publicStats: config.publicStats,
    });
  });

  // Tout ce qui suit nécessite d'être connecté
  router.use(authed);

  // Dates cohérentes une fois fusionnées avec l'existant (portes <= début < fin)
  const checkTiming = (existing, input) => {
    const pick = (key, col) => (input[key] !== undefined ? input[key] : existing?.[col] ?? null);
    const errors = timingErrors({
      starts_at: pick('startsAt', 'starts_at'),
      ends_at: pick('endsAt', 'ends_at'),
      doors_at: pick('doorsAt', 'doors_at'),
    });
    if (errors.length) throw new HttpError(400, 'VALIDATION_ERROR', 'Données invalides', errors);
  };

  const findEvent = (slug) => {
    const event = repos.events.bySlug(slug);
    if (!event) throw new HttpError(404, 'NOT_FOUND', 'Événement introuvable');
    return event;
  };

  // ---------- Dashboard ----------

  // L'événement à la une (la Winter Party jusqu'au 20/02/2027) arrive en
  // premier, puis les autres à venir, puis les passés.
  router.get('/dashboard', (req, res) => {
    const featured = repos.events.featured();
    const rank = (e) => (e.id === featured?.id ? 0 : e.status === 'past' ? 2 : 1);
    const events = repos.events
      .all()
      .map((e) => ({
        ...toAdminEvent(e, { helloasso: ha }),
        featured: e.id === featured?.id,
        stats: repos.stats.forEvent(e),
      }))
      .sort((a, b) => rank(a) - rank(b));
    res.json({ events });
  });

  // ---------- Événements ----------

  router.get('/events', (req, res) => {
    res.json({ events: repos.events.all().map((e) => toAdminEvent(e, { helloasso: ha })) });
  });

  router.post('/events', (req, res) => {
    const input = parse(eventCreateSchema, req.body);
    checkTiming(null, input);
    if (repos.events.bySlug(input.slug)) throw new HttpError(409, 'SLUG_TAKEN', 'Ce slug existe déjà');
    const event = repos.events.create(input);
    res.status(201).json(toAdminEvent(event, { helloasso: ha }));
  });

  router.get('/events/:slug', (req, res) => {
    const event = findEvent(req.params.slug);
    res.json({
      ...toAdminEvent(event, { helloasso: ha }),
      artists: repos.artists.byEvent(event.id).map(toArtist),
      stats: repos.stats.forEvent(event),
    });
  });

  router.put('/events/:slug', (req, res) => {
    const event = findEvent(req.params.slug);
    const input = parse(eventUpdateSchema, req.body);
    checkTiming(event, input);
    res.json(toAdminEvent(repos.events.update(event.id, input), { helloasso: ha }));
  });

  router.delete('/events/:slug', (req, res) => {
    const event = findEvent(req.params.slug);
    if (repos.events.orderCount(event.id) > 0) {
      throw new HttpError(409, 'ORDERS_EXIST', 'Impossible : des commandes sont rattachées à cet événement');
    }
    repos.events.delete(event.id);
    res.status(204).end();
  });

  // ---------- Commandes / billets ----------

  router.get('/events/:slug/orders', (req, res) => {
    const event = findEvent(req.params.slug);
    res.json({ orders: repos.orders.withTickets(event.id) });
  });

  router.get('/events/:slug/tickets.csv', (req, res) => {
    const event = findEvent(req.params.slug);
    const rows = repos.orders.forExport(event.id).map((t) => [
      t.last_name,
      t.first_name,
      t.tier_name,
      centsToEuros(t.amount_cents),
      t.state,
      t.ha_item_id,
      t.ha_order_id,
      [t.payer_first_name, t.payer_last_name].filter(Boolean).join(' '),
      t.payer_email,
      t.ordered_at,
    ]);
    const csv = toCsv(
      ['Nom', 'Prénom', 'Tarif', 'Montant (€)', 'Statut', 'N° billet', 'N° commande', 'Acheteur', 'Email acheteur', 'Date commande'],
      rows,
    );
    req.log?.info({ event: event.slug, rows: rows.length }, 'Export CSV de la liste d\'entrée');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.attachment(`liste-entree-${event.slug}.csv`);
    res.send(csv);
  });

  router.post('/events/:slug/sync', async (req, res) => {
    const event = findEvent(req.params.slug);
    if (!services.helloasso) throw new HttpError(503, 'HELLOASSO_DISABLED', 'HelloAsso non configuré');
    if (!event.ha_form_slug) throw new HttpError(400, 'NO_FORM', 'Aucun formulaire HelloAsso lié à cet événement');
    if (event.purged_at) throw new HttpError(409, 'PURGED', 'Événement purgé, synchro désactivée');
    try {
      const result = await sync.syncEvent(event);
      res.json({ ...result, stats: repos.stats.forEvent(repos.events.bySlug(event.slug)) });
    } catch (err) {
      throw new HttpError(502, 'HELLOASSO_ERROR', `Synchro HelloAsso en échec : ${err.message}`);
    }
  });

  // Anonymisation RGPD (irréversible). Confirmation obligatoire dans le corps.
  router.post('/events/:slug/purge', (req, res) => {
    const event = findEvent(req.params.slug);
    if (req.body?.confirm !== event.slug) {
      throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Envoie { "confirm": "<slug>" } pour confirmer');
    }
    const result = purgeEventPersonalData(db, event.id);
    req.log?.warn({ event: event.slug, ...result }, 'Purge RGPD effectuée');
    res.json(result);
  });

  // ---------- Artistes ----------

  router.post('/events/:slug/artists', (req, res) => {
    const event = findEvent(req.params.slug);
    const input = parse(artistCreateSchema, req.body);
    res.status(201).json(toArtist(repos.artists.create(event.id, input)));
  });

  const findArtist = (rawId) => {
    const artist = repos.artists.byId(parse(idSchema, rawId));
    if (!artist) throw new HttpError(404, 'NOT_FOUND', 'Artiste introuvable');
    return artist;
  };

  router.put('/artists/:id', (req, res) => {
    const artist = findArtist(req.params.id);
    const input = parse(artistUpdateSchema, req.body);
    res.json(toArtist(repos.artists.update(artist.id, input)));
  });

  router.delete('/artists/:id', (req, res) => {
    repos.artists.delete(findArtist(req.params.id).id);
    res.status(204).end();
  });

  // ---------- Contenu des pages ----------

  const checkPage = (page) => {
    if (!PAGES.includes(page)) throw new HttpError(404, 'NOT_FOUND', 'Page inconnue');
    return page;
  };

  router.get('/content/:page', (req, res) => {
    const page = checkPage(req.params.page);
    res.json({
      page,
      blocks: repos.content.byPage(page).map((b) => ({
        key: b.key,
        value: b.value,
        position: b.position,
        updatedAt: b.updated_at,
      })),
    });
  });

  router.put('/content/:page/:key', (req, res) => {
    const page = checkPage(req.params.page);
    const key = parse(contentKeySchema, req.params.key);
    const { value, position } = parse(contentBlockSchema, req.body);
    repos.content.upsert(page, key, value, position ?? 0);
    res.json({ page, key, value, position: position ?? 0 });
  });

  router.delete('/content/:page/:key', (req, res) => {
    const page = checkPage(req.params.page);
    const key = parse(contentKeySchema, req.params.key);
    if (!repos.content.delete(page, key)) throw new HttpError(404, 'NOT_FOUND', 'Bloc introuvable');
    res.status(204).end();
  });

  // ---------- Site : tout le contenu modifiable, page par page ----------

  router.get('/site', (req, res) => {
    res.json(services.site.snapshot());
  });

  router.put('/site/:page', (req, res) => {
    const snapshot = services.site.save(req.params.page, req.body?.values);
    req.log?.info({ page: req.params.page, keys: Object.keys(req.body?.values ?? {}) }, 'Contenu du site modifié');
    res.json(snapshot);
  });

  // ---------- Médiathèque ----------

  router.get('/media', async (req, res) => {
    res.json({ media: await services.media.list() });
  });

  // Corps brut (image/* ou video/*), nom d'origine dans X-File-Name
  router.post('/media', async (req, res) => {
    const media = await services.media.upload(req);
    req.log?.info({ file: media.url, kind: media.kind, bytes: media.bytes }, 'Média importé');
    res.status(201).json(media);
  });

  router.delete('/media/:id', (req, res) => {
    services.media.remove(parse(idSchema, req.params.id));
    res.status(204).end();
  });

  // ---------- Webhooks reçus (debug) ----------

  router.get('/webhooks', (req, res) => {
    const rows = db
      .prepare('SELECT id, event_type, received_at, processed, error FROM webhook_log ORDER BY id DESC LIMIT 50')
      .all();
    res.json({ webhooks: rows });
  });

  router.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route admin introuvable')));

  return router;
}
