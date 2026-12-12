// Accès aux données. Uniquement des requêtes préparées : aucune valeur
// utilisateur n'est jamais concaténée dans du SQL.

// Billets qui comptent comme « personne attendue »
export const VALID_TICKET_STATES = ['Processed', 'Registered'];
const VALID_STATES_SQL = VALID_TICKET_STATES.map((s) => `'${s}'`).join(', ');

// Champs modifiables d'un event : nom côté API -> colonne SQL (liste blanche)
const EVENT_FIELDS = {
  title: 'title',
  description: 'description',
  startsAt: 'starts_at',
  venue: 'venue',
  haFormSlug: 'ha_form_slug',
  published: 'published',
};

const ARTIST_FIELDS = { name: 'name', bio: 'bio', imageUrl: 'image_url', position: 'position' };

export function createRepos(db) {
  const nowIso = () => new Date().toISOString();

  const s = {
    eventBySlug: db.prepare('SELECT * FROM events WHERE slug = ?'),
    eventById: db.prepare('SELECT * FROM events WHERE id = ?'),
    eventByForm: db.prepare('SELECT * FROM events WHERE ha_form_type = ? AND ha_form_slug = ?'),
    eventsAll: db.prepare('SELECT * FROM events ORDER BY starts_at IS NULL, starts_at, id'),
    eventsPublished: db.prepare(
      'SELECT * FROM events WHERE published = 1 ORDER BY starts_at IS NULL, starts_at, id',
    ),
    eventsSyncable: db.prepare(
      'SELECT * FROM events WHERE ha_form_slug IS NOT NULL AND purged_at IS NULL',
    ),
    eventInsert: db.prepare(`
      INSERT INTO events (slug, title, description, starts_at, venue, ha_form_type, ha_form_slug, published)
      VALUES (@slug, @title, @description, @startsAt, @venue, 'Event', @haFormSlug, @published)
    `),
    eventDelete: db.prepare('DELETE FROM events WHERE id = ?'),
    eventOrderCount: db.prepare('SELECT COUNT(*) FROM orders WHERE event_id = ?').pluck(),
    eventSyncOk: db.prepare('UPDATE events SET last_synced_at = ?, last_sync_error = NULL WHERE id = ?'),
    eventSyncError: db.prepare('UPDATE events SET last_sync_error = ? WHERE id = ?'),

    contentByPage: db.prepare(
      'SELECT key, value, position, updated_at FROM content_blocks WHERE page = ? ORDER BY position, key',
    ),
    contentUpsert: db.prepare(`
      INSERT INTO content_blocks (page, key, value, position) VALUES (?, ?, ?, ?)
      ON CONFLICT (page, key) DO UPDATE SET value = excluded.value, position = excluded.position
    `),
    contentDelete: db.prepare('DELETE FROM content_blocks WHERE page = ? AND key = ?'),

    artistsByEvent: db.prepare('SELECT * FROM artists WHERE event_id = ? ORDER BY position, id'),
    artistById: db.prepare('SELECT * FROM artists WHERE id = ?'),
    artistInsert: db.prepare(
      'INSERT INTO artists (event_id, name, bio, image_url, position) VALUES (?, ?, ?, ?, ?)',
    ),
    artistDelete: db.prepare('DELETE FROM artists WHERE id = ?'),

    ordersWithTickets: db.prepare(`
      SELECT o.id AS order_id, o.ha_order_id, o.payer_first_name, o.payer_last_name, o.payer_email,
             o.total_cents, o.status, o.ordered_at,
             t.id AS ticket_id, t.ha_item_id, t.tier_name, t.amount_cents, t.first_name, t.last_name,
             t.state, t.ticket_url
      FROM orders o
      LEFT JOIN tickets t ON t.order_id = o.id
      WHERE o.event_id = ?
      ORDER BY o.ordered_at DESC, t.id
    `),
    ticketsForExport: db.prepare(`
      SELECT t.last_name, t.first_name, t.tier_name, t.amount_cents, t.state, t.ha_item_id,
             o.ha_order_id, o.payer_email, o.payer_first_name, o.payer_last_name, o.ordered_at
      FROM tickets t
      JOIN orders o ON o.id = t.order_id
      WHERE o.event_id = ?
      ORDER BY t.last_name COLLATE NOCASE, t.first_name COLLATE NOCASE, t.id
    `),

    statsByTier: db.prepare(`
      SELECT t.tier_name AS tier, COUNT(*) AS tickets, COALESCE(SUM(t.amount_cents), 0) AS revenue_cents
      FROM tickets t JOIN orders o ON o.id = t.order_id
      WHERE o.event_id = ? AND t.state IN (${VALID_STATES_SQL})
      GROUP BY t.tier_name ORDER BY tickets DESC
    `),
    statsCounts: db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM orders WHERE event_id = @id) AS orders,
        (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.id = t.order_id
          WHERE o.event_id = @id AND t.state IN (${VALID_STATES_SQL})) AS tickets,
        (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.id = t.order_id
          WHERE o.event_id = @id AND t.state NOT IN (${VALID_STATES_SQL})) AS invalid_tickets
    `),
  };

  const events = {
    all: () => s.eventsAll.all(),
    published: () => s.eventsPublished.all(),
    syncable: () => s.eventsSyncable.all(),
    bySlug: (slug) => s.eventBySlug.get(slug),
    byForm: (formType, formSlug) => s.eventByForm.get(formType, formSlug),
    create(input) {
      const { lastInsertRowid } = s.eventInsert.run({
        slug: input.slug,
        title: input.title,
        description: input.description ?? null,
        startsAt: input.startsAt ?? null,
        venue: input.venue ?? null,
        haFormSlug: input.haFormSlug ?? null,
        published: input.published ? 1 : 0,
      });
      return s.eventById.get(lastInsertRowid);
    },
    update(id, input) {
      const sets = [];
      const params = {};
      for (const [key, column] of Object.entries(EVENT_FIELDS)) {
        if (input[key] === undefined) continue;
        sets.push(`${column} = @${key}`);
        params[key] = key === 'published' ? (input[key] ? 1 : 0) : input[key];
      }
      if (sets.length) db.prepare(`UPDATE events SET ${sets.join(', ')} WHERE id = @id`).run({ ...params, id });
      return s.eventById.get(id);
    },
    delete: (id) => s.eventDelete.run(id).changes,
    orderCount: (id) => s.eventOrderCount.get(id),
    markSynced: (id) => s.eventSyncOk.run(nowIso(), id),
    markSyncError: (id, message) => s.eventSyncError.run(String(message).slice(0, 500), id),
  };

  const content = {
    byPage: (page) => s.contentByPage.all(page),
    upsert: (page, key, value, position = 0) => s.contentUpsert.run(page, key, value, position),
    delete: (page, key) => s.contentDelete.run(page, key).changes,
  };

  const artists = {
    byEvent: (eventId) => s.artistsByEvent.all(eventId),
    byId: (id) => s.artistById.get(id),
    create(eventId, a) {
      const { lastInsertRowid } = s.artistInsert.run(
        eventId, a.name, a.bio ?? null, a.imageUrl ?? null, a.position ?? 0,
      );
      return s.artistById.get(lastInsertRowid);
    },
    update(id, input) {
      const sets = [];
      const params = {};
      for (const [key, column] of Object.entries(ARTIST_FIELDS)) {
        if (input[key] === undefined) continue;
        sets.push(`${column} = @${key}`);
        params[key] = input[key];
      }
      if (sets.length) db.prepare(`UPDATE artists SET ${sets.join(', ')} WHERE id = @id`).run({ ...params, id });
      return s.artistById.get(id);
    },
    delete: (id) => s.artistDelete.run(id).changes,
  };

  const orders = {
    // Commandes de l'event avec leurs billets imbriqués
    withTickets(eventId) {
      const byId = new Map();
      for (const r of s.ordersWithTickets.all(eventId)) {
        if (!byId.has(r.order_id)) {
          byId.set(r.order_id, {
            haOrderId: r.ha_order_id,
            payer: { firstName: r.payer_first_name, lastName: r.payer_last_name, email: r.payer_email },
            totalCents: r.total_cents,
            status: r.status,
            orderedAt: r.ordered_at,
            tickets: [],
          });
        }
        if (r.ticket_id) {
          byId.get(r.order_id).tickets.push({
            haItemId: r.ha_item_id,
            tier: r.tier_name,
            amountCents: r.amount_cents,
            firstName: r.first_name,
            lastName: r.last_name,
            state: r.state,
            ticketUrl: r.ticket_url,
          });
        }
      }
      return [...byId.values()];
    },
    forExport: (eventId) => s.ticketsForExport.all(eventId),
  };

  const stats = {
    forEvent(event) {
      const counts = s.statsCounts.get({ id: event.id });
      const byTier = s.statsByTier.all(event.id).map((r) => ({
        tier: r.tier,
        tickets: r.tickets,
        revenueCents: r.revenue_cents,
      }));
      return {
        tickets: counts.tickets, // = personnes attendues
        orders: counts.orders,
        invalidTickets: counts.invalid_tickets, // remboursés, annulés...
        revenueCents: byTier.reduce((n, t) => n + t.revenueCents, 0),
        byTier,
        lastSyncedAt: event.last_synced_at,
        lastSyncError: event.last_sync_error,
      };
    },
  };

  return { events, content, artists, orders, stats };
}

// ---- Sérialisation (snake_case SQL -> camelCase API) ----

export function helloassoUrls(event, helloassoConfig) {
  if (!event.ha_form_slug || !helloassoConfig.orgSlug) return null;
  const base = `${helloassoConfig.webUrl}/associations/${encodeURIComponent(helloassoConfig.orgSlug)}/evenements/${encodeURIComponent(event.ha_form_slug)}`;
  return { pageUrl: base, widgetUrl: `${base}/widget` };
}

export function toArtist(a) {
  return { id: a.id, name: a.name, bio: a.bio, imageUrl: a.image_url, position: a.position };
}

export function toPublicEvent(event, { artists, helloasso }) {
  return {
    slug: event.slug,
    title: event.title,
    description: event.description,
    startsAt: event.starts_at,
    venue: event.venue,
    ...(artists ? { artists: artists.map(toArtist) } : {}),
    helloasso: helloassoUrls(event, helloasso),
  };
}

export function toAdminEvent(event, { helloasso }) {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    description: event.description,
    startsAt: event.starts_at,
    venue: event.venue,
    haFormType: event.ha_form_type,
    haFormSlug: event.ha_form_slug,
    published: event.published === 1,
    lastSyncedAt: event.last_synced_at,
    lastSyncError: event.last_sync_error,
    purgedAt: event.purged_at,
    createdAt: event.created_at,
    updatedAt: event.updated_at,
    helloasso: helloassoUrls(event, helloasso),
  };
}
