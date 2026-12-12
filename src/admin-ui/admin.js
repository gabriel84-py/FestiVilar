// Back-office FestiVilar — JS vanilla.
// Règle : aucune donnée n'est injectée via innerHTML, tout passe par
// textContent / createElement (pas de XSS même si un nom HelloAsso est piégé).
'use strict';

const $ = (sel) => document.querySelector(sel);

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const euros = (cents) => ((cents ?? 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

// ---------- API ----------

class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Erreur HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function api(method, path, body) {
  const res = await fetch(`/admin/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/login') {
    showLogin();
    throw new ApiError(401, data);
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

function flash(message, isError = false) {
  const el = $('#flash');
  el.textContent = message;
  el.className = isError ? 'flash err' : 'flash';
  el.hidden = false;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (el.hidden = true), 5000);
}

function describeError(err) {
  const details = err.body?.error?.details;
  return details ? `${err.message} : ${details.map((d) => `${d.path} ${d.message}`).join(', ')}` : err.message;
}

async function withButton(btn, fn) {
  btn.disabled = true;
  try {
    await fn();
  } catch (err) {
    if (err.status !== 401) flash(describeError(err), true);
  } finally {
    btn.disabled = false;
  }
}

// ---------- Auth ----------

function showLogin() {
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
}

async function showApp() {
  const me = await api('GET', '/me');
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  const ha = me.helloasso.enabled ? `HelloAsso ${me.helloasso.sandbox ? 'SANDBOX' : 'PROD'} (${me.helloasso.orgSlug})` : 'HelloAsso non configuré';
  $('#whoami').textContent = `${me.username} · ${ha}`;
  openTab('dashboard');
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  $('#login-error').textContent = '';
  try {
    await api('POST', '/login', { username: f.username.value, password: f.password.value });
    f.reset();
    await showApp();
  } catch (err) {
    $('#login-error').textContent = err.message;
  }
});

$('#logout').addEventListener('click', async () => {
  await api('POST', '/logout').catch(() => {});
  showLogin();
});

// ---------- Onglets ----------

const loaders = { dashboard: loadDashboard, events: loadEvents, content: loadContent, webhooks: loadWebhooks };

function openTab(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach((p) => (p.hidden = p.id !== `tab-${name}`));
  loaders[name]().catch((err) => err.status !== 401 && flash(describeError(err), true));
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));

// ---------- Tableau de bord ----------

function syncBadge(ev) {
  if (!ev.haFormSlug) return h('span', { class: 'badge warn' }, 'pas de formulaire HelloAsso');
  if (ev.purgedAt) return h('span', { class: 'badge warn' }, 'purgé (RGPD)');
  if (ev.lastSyncError) return h('span', { class: 'badge err', title: ev.lastSyncError }, 'synchro en erreur');
  if (!ev.lastSyncedAt) return h('span', { class: 'badge warn' }, 'jamais synchronisé');
  return h('span', { class: 'badge ok' }, `synchro ${fmtDate(ev.lastSyncedAt)}`);
}

async function loadDashboard() {
  const { events } = await api('GET', '/dashboard');
  const root = $('#tab-dashboard');
  root.replaceChildren(
    ...(events.length ? events : [null]).map((ev) => {
      if (!ev) return h('p', { class: 'muted' }, 'Aucun événement.');
      const s = ev.stats;
      const ordersBox = h('div', { class: 'table-wrap' });
      const syncBtn = h('button', { class: 'secondary' }, 'Synchroniser maintenant');
      syncBtn.addEventListener('click', () =>
        withButton(syncBtn, async () => {
          const r = await api('POST', `/events/${encodeURIComponent(ev.slug)}/sync`);
          flash(`${r.orders} commande(s) synchronisée(s)`);
          await loadDashboard();
        }),
      );
      const ordersBtn = h('button', { class: 'secondary' }, 'Voir les commandes');
      ordersBtn.addEventListener('click', () => withButton(ordersBtn, () => renderOrders(ev.slug, ordersBox)));

      return h('article', { class: 'card' },
        h('div', { class: 'row' },
          h('h2', {}, ev.title),
          h('span', { class: `badge ${ev.published ? 'ok' : 'warn'}` }, ev.published ? 'publié' : 'brouillon'),
          syncBadge(ev),
        ),
        h('p', { class: 'muted' }, `${fmtDate(ev.startsAt)} · ${ev.venue || 'lieu à définir'}`),
        h('div', { class: 'stats' },
          h('div', {}, h('div', { class: 'big' }, s.tickets), h('div', { class: 'muted' }, 'personnes attendues')),
          h('div', {}, h('div', { class: 'big' }, s.orders), h('div', { class: 'muted' }, 'commandes')),
          h('div', {}, h('div', { class: 'big' }, euros(s.revenueCents)), h('div', { class: 'muted' }, 'billetterie')),
          h('div', {}, h('div', { class: 'big' }, s.invalidTickets), h('div', { class: 'muted' }, 'remboursés / annulés')),
        ),
        s.byTier.length
          ? h('table', {},
              h('tr', {}, h('th', {}, 'Tarif'), h('th', {}, 'Billets'), h('th', {}, 'Montant')),
              s.byTier.map((t) => h('tr', {}, h('td', {}, t.tier), h('td', {}, t.tickets), h('td', {}, euros(t.revenueCents)))),
            )
          : null,
        ev.lastSyncError ? h('p', { class: 'error' }, `Dernière erreur : ${ev.lastSyncError}`) : null,
        h('div', { class: 'row', style: 'margin-top:12px' },
          syncBtn,
          ordersBtn,
          h('a', { href: `/admin/api/events/${encodeURIComponent(ev.slug)}/tickets.csv` }, 'Exporter la liste d\'entrée (CSV)'),
          ev.helloasso ? h('a', { href: ev.helloasso.pageUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Page HelloAsso ↗') : null,
        ),
        ordersBox,
      );
    }),
  );
}

async function renderOrders(slug, box) {
  const { orders } = await api('GET', `/events/${encodeURIComponent(slug)}/orders`);
  if (!orders.length) return box.replaceChildren(h('p', { class: 'muted' }, 'Aucune commande.'));
  box.replaceChildren(
    h('table', {},
      h('tr', {}, ['Date', 'Acheteur', 'Email', 'Billets', 'Total', 'Statut'].map((t) => h('th', {}, t))),
      orders.map((o) =>
        h('tr', {},
          h('td', {}, fmtDate(o.orderedAt)),
          h('td', {}, [o.payer.firstName, o.payer.lastName].filter(Boolean).join(' ') || '—'),
          h('td', {}, o.payer.email || '—'),
          h('td', {}, o.tickets.map((t) =>
            h('div', {},
              `${[t.firstName, t.lastName].filter(Boolean).join(' ') || '—'} · ${t.tier} · ${t.state} `,
              t.ticketUrl ? h('a', { href: t.ticketUrl, target: '_blank', rel: 'noopener noreferrer' }, 'billet ↗') : null,
            ),
          )),
          h('td', {}, euros(o.totalCents)),
          h('td', {}, o.status),
        ),
      ),
    ),
  );
}

// ---------- Événements ----------

let currentEvent = null; // slug en cours d'édition, null = création

async function loadEvents() {
  const { events } = await api('GET', '/events');
  $('#event-list').replaceChildren(
    ...events.map((ev) =>
      h('li', { class: `clickable${ev.slug === currentEvent ? ' selected' : ''}`, onclick: () => editEvent(ev.slug) },
        h('span', {}, ev.title),
        h('span', { class: `badge ${ev.published ? 'ok' : 'warn'}` }, ev.published ? 'publié' : 'brouillon'),
      ),
    ),
  );
}

function fillEventForm(ev) {
  const f = $('#event-form');
  f.hidden = false;
  f.slug.value = ev?.slug ?? '';
  f.slug.disabled = Boolean(ev);
  f.title.value = ev?.title ?? '';
  f.description.value = ev?.description ?? '';
  f.startsAt.value = toLocalInput(ev?.startsAt);
  f.venue.value = ev?.venue ?? '';
  f.haFormSlug.value = ev?.haFormSlug ?? '';
  f.published.checked = Boolean(ev?.published);
  $('#event-form-title').textContent = ev ? `Modifier : ${ev.title}` : 'Nouvel événement';
  $('#event-delete').hidden = !ev;
  $('#event-purge').hidden = !ev || Boolean(ev.purgedAt);
  $('#artists-block').hidden = !ev;
}

async function editEvent(slug) {
  currentEvent = slug;
  const ev = await api('GET', `/events/${encodeURIComponent(slug)}`);
  fillEventForm(ev);
  renderArtists(ev.artists);
  loadEvents();
}

function renderArtists(artists) {
  $('#artist-list').replaceChildren(
    ...artists.map((a) => {
      const del = h('button', { type: 'button', class: 'danger' }, 'Retirer');
      del.addEventListener('click', () =>
        withButton(del, async () => {
          await api('DELETE', `/artists/${a.id}`);
          await editEvent(currentEvent);
        }),
      );
      return h('li', {}, h('span', {}, a.name), del);
    }),
  );
}

$('#event-new').addEventListener('click', () => {
  currentEvent = null;
  fillEventForm(null);
  loadEvents();
});

$('#event-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('button[type=submit]');
  const body = {
    title: f.title.value.trim(),
    description: f.description.value.trim() || null,
    startsAt: f.startsAt.value ? new Date(f.startsAt.value).toISOString() : null,
    venue: f.venue.value.trim() || null,
    haFormSlug: f.haFormSlug.value.trim() || null,
    published: f.published.checked,
  };
  withButton(btn, async () => {
    if (currentEvent) {
      await api('PUT', `/events/${encodeURIComponent(currentEvent)}`, body);
    } else {
      const created = await api('POST', '/events', { slug: f.slug.value.trim(), ...body });
      currentEvent = created.slug;
    }
    flash('Événement enregistré');
    await editEvent(currentEvent);
  });
});

$('#event-delete').addEventListener('click', (e) => {
  if (!currentEvent || !confirm(`Supprimer l'événement « ${currentEvent} » ?`)) return;
  withButton(e.target, async () => {
    await api('DELETE', `/events/${encodeURIComponent(currentEvent)}`);
    currentEvent = null;
    $('#event-form').hidden = true;
    flash('Événement supprimé');
    await loadEvents();
  });
});

$('#event-purge').addEventListener('click', (e) => {
  if (!currentEvent) return;
  const typed = prompt(`IRRÉVERSIBLE : anonymiser les noms et emails des acheteurs de « ${currentEvent} ».\nLa synchro HelloAsso sera coupée pour cet événement.\nRetape le slug pour confirmer :`);
  if (typed !== currentEvent) return;
  withButton(e.target, async () => {
    const r = await api('POST', `/events/${encodeURIComponent(currentEvent)}/purge`, { confirm: typed });
    flash(`Purge effectuée : ${r.orders} commande(s), ${r.tickets} billet(s) anonymisés`);
    await editEvent(currentEvent);
  });
});

$('#artist-add').addEventListener('click', (e) => {
  const name = $('#artist-name').value.trim();
  if (!name || !currentEvent) return;
  const imageUrl = $('#artist-image').value.trim() || null;
  withButton(e.target, async () => {
    await api('POST', `/events/${encodeURIComponent(currentEvent)}/artists`, { name, imageUrl });
    $('#artist-name').value = '';
    $('#artist-image').value = '';
    await editEvent(currentEvent);
  });
});

// ---------- Contenu ----------

async function loadContent() {
  const page = $('#content-page').value;
  const { blocks } = await api('GET', `/content/${page}`);
  $('#content-blocks').replaceChildren(
    ...blocks.map((b) => {
      const ta = h('textarea', { maxlength: '20000' });
      ta.value = b.value;
      const pos = h('input', { type: 'number', min: '0', max: '1000', style: 'width:90px;flex:0' });
      pos.value = b.position;
      const save = h('button', { type: 'button' }, 'Enregistrer');
      save.addEventListener('click', () =>
        withButton(save, async () => {
          await api('PUT', `/content/${page}/${encodeURIComponent(b.key)}`, { value: ta.value, position: Number(pos.value) || 0 });
          flash(`« ${b.key} » enregistré`);
        }),
      );
      const del = h('button', { type: 'button', class: 'danger' }, 'Supprimer');
      del.addEventListener('click', () => {
        if (!confirm(`Supprimer le bloc « ${b.key} » ?`)) return;
        withButton(del, async () => {
          await api('DELETE', `/content/${page}/${encodeURIComponent(b.key)}`);
          await loadContent();
        });
      });
      return h('div', { class: 'block' },
        h('div', { class: 'row' }, h('strong', {}, b.key), h('span', { class: 'muted' }, `modifié ${fmtDate(b.updatedAt)}`)),
        ta,
        h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'muted' }, 'Position'), pos, save, del),
      );
    }),
  );
}

$('#content-page').addEventListener('change', () => loadContent().catch((err) => flash(describeError(err), true)));

$('#content-add').addEventListener('submit', (e) => {
  e.preventDefault();
  const key = e.target.key.value.trim();
  const page = $('#content-page').value;
  withButton(e.target.querySelector('button'), async () => {
    await api('PUT', `/content/${page}/${encodeURIComponent(key)}`, { value: '', position: 99 });
    e.target.reset();
    await loadContent();
  });
});

// ---------- Webhooks ----------

async function loadWebhooks() {
  const { webhooks } = await api('GET', '/webhooks');
  $('#webhook-table').replaceChildren(
    h('tr', {}, ['#', 'Reçu', 'Type', 'Traité', 'Erreur / info'].map((t) => h('th', {}, t))),
    ...webhooks.map((w) =>
      h('tr', {},
        h('td', {}, w.id),
        h('td', {}, fmtDate(w.received_at)),
        h('td', {}, w.event_type || '—'),
        h('td', {}, w.processed ? '✔' : '✖'),
        h('td', {}, w.error || ''),
      ),
    ),
  );
}

// ---------- Démarrage ----------

showApp().catch(() => showLogin());
