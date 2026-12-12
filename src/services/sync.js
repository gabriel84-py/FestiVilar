import { VALID_TICKET_STATES } from '../db/repos.js';

// Seuls les items de type « Registration » sont des billets.
// Les dons, contributions ou options ajoutés à la commande ne comptent pas.
const TICKET_ITEM_TYPES = new Set(['Registration']);
const VALID = new Set(VALID_TICKET_STATES);

const str = (v, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

// Transforme une commande HelloAsso en lignes pour nos tables
export function mapOrder(order) {
  if (!order || !Number.isSafeInteger(order.id)) throw new Error('Commande HelloAsso sans id valide');
  const items = (Array.isArray(order.items) ? order.items : []).filter((i) => TICKET_ITEM_TYPES.has(i?.type));
  const tickets = items
    .filter((i) => Number.isSafeInteger(i.id))
    .map((i) => ({
      haItemId: i.id,
      tierName: str(i.name, 200) ?? 'Billet',
      amountCents: int(i.amount),
      firstName: str(i.user?.firstName, 100),
      lastName: str(i.user?.lastName, 100),
      state: str(i.state, 50) ?? 'Unknown',
      ticketUrl: typeof i.ticketUrl === 'string' && /^https:\/\//.test(i.ticketUrl) ? i.ticketUrl.slice(0, 1000) : null,
    }));

  const validCount = tickets.filter((t) => VALID.has(t.state)).length;
  return {
    haOrderId: order.id,
    payerFirstName: str(order.payer?.firstName, 100),
    payerLastName: str(order.payer?.lastName, 100),
    payerEmail: str(order.payer?.email, 254),
    totalCents: int(order.amount?.total ?? tickets.reduce((n, t) => n + t.amountCents, 0)),
    status: validCount > 0 ? 'Processed' : (tickets[0]?.state ?? 'Unknown'),
    orderedAt: str(order.date, 50) ?? new Date().toISOString(),
    tickets,
  };
}

export function createSyncService({ db, repos, helloasso, config, logger }) {
  const upsertOrderStmt = db.prepare(`
    INSERT INTO orders (ha_order_id, event_id, payer_first_name, payer_last_name, payer_email,
                        total_cents, status, ordered_at, synced_at)
    VALUES (@haOrderId, @eventId, @payerFirstName, @payerLastName, @payerEmail,
            @totalCents, @status, @orderedAt, @syncedAt)
    ON CONFLICT (ha_order_id) DO UPDATE SET
      payer_first_name = excluded.payer_first_name,
      payer_last_name  = excluded.payer_last_name,
      payer_email      = excluded.payer_email,
      total_cents      = excluded.total_cents,
      status           = excluded.status,
      synced_at        = excluded.synced_at
    WHERE orders.event_id = excluded.event_id
    RETURNING id
  `);
  const upsertTicketStmt = db.prepare(`
    INSERT INTO tickets (ha_item_id, order_id, tier_name, amount_cents, first_name, last_name, state, ticket_url)
    VALUES (@haItemId, @orderId, @tierName, @amountCents, @firstName, @lastName, @state, @ticketUrl)
    ON CONFLICT (ha_item_id) DO UPDATE SET
      tier_name    = excluded.tier_name,
      amount_cents = excluded.amount_cents,
      first_name   = excluded.first_name,
      last_name    = excluded.last_name,
      state        = excluded.state,
      ticket_url   = excluded.ticket_url
    WHERE tickets.order_id = excluded.order_id
  `);

  const upsertOrder = db.transaction((event, order) => {
    const o = mapOrder(order);
    const row = upsertOrderStmt.get({ ...o, eventId: event.id, syncedAt: new Date().toISOString() });
    if (!row) throw new Error(`Commande ${o.haOrderId} déjà rattachée à un autre événement`);
    for (const t of o.tickets) upsertTicketStmt.run({ ...t, orderId: row.id });
    return o;
  });

  function requireClient() {
    if (!helloasso) throw new Error('HelloAsso non configuré (HELLOASSO_CLIENT_ID / SECRET / ORG_SLUG)');
  }

  async function syncEvent(event) {
    requireClient();
    if (!event.ha_form_slug) throw new Error(`L'événement ${event.slug} n'a pas de formulaire HelloAsso`);
    if (event.purged_at) throw new Error(`L'événement ${event.slug} a été purgé (RGPD), synchro désactivée`);
    let count = 0;
    try {
      for await (const order of helloasso.listFormOrders(config.helloasso.orgSlug, event.ha_form_type, event.ha_form_slug)) {
        upsertOrder(event, order);
        count++;
      }
      repos.events.markSynced(event.id);
      logger?.info({ event: event.slug, orders: count }, 'Synchro HelloAsso OK');
      return { event: event.slug, orders: count };
    } catch (err) {
      repos.events.markSyncError(event.id, err.message);
      logger?.error({ err, event: event.slug }, 'Synchro HelloAsso en échec');
      throw err;
    }
  }

  let running = null;
  // Synchro de tous les events liés à un formulaire. Jamais deux en parallèle.
  function syncAll() {
    running ??= (async () => {
      const results = [];
      try {
        for (const event of repos.events.syncable()) {
          try {
            results.push(await syncEvent(event));
          } catch (err) {
            results.push({ event: event.slug, error: err.message });
          }
        }
        return results;
      } finally {
        running = null;
      }
    })();
    return running;
  }

  // Traitement d'une notification HelloAsso. Le payload n'est PAS fiable
  // (webhooks non signés) : on n'en garde que l'id de commande et on relit
  // la commande via l'API authentifiée.
  async function handleWebhook(payload) {
    requireClient();
    const type = payload?.eventType;
    let orderId;
    if (type === 'Order') orderId = payload?.data?.id;
    else if (type === 'Payment') orderId = payload?.data?.order?.id;
    else return { ignored: `eventType non géré : ${String(type).slice(0, 50)}` };

    if (!Number.isSafeInteger(orderId)) throw new Error('Webhook sans id de commande exploitable');

    const order = await helloasso.getOrder(orderId);
    const orgSlug = order?.organizationSlug;
    if (orgSlug && orgSlug.toLowerCase() !== config.helloasso.orgSlug.toLowerCase()) {
      return { ignored: 'commande d\'une autre organisation' };
    }
    const formType = order?.formType ?? 'Event';
    const formSlug = order?.formSlug;
    const event = formSlug ? repos.events.byForm(formType, formSlug) : undefined;
    if (!event) return { ignored: `formulaire non suivi : ${String(formSlug).slice(0, 100)}` };
    if (event.purged_at) return { ignored: 'événement purgé' };

    upsertOrder(event, order);
    return { orderId, event: event.slug };
  }

  return { syncEvent, syncAll, handleWebhook, upsertOrder };
}
