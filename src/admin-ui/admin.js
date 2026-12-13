// Back-office FestiVilar — JS vanilla, sans dépendance.
// Règle : aucune donnée n'est injectée via innerHTML, tout passe par
// textContent / createElement (pas de XSS même si un nom HelloAsso est piégé).
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const euros = (cents) => ((cents ?? 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const fmtBytes = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);
const localToIso = (v) => (v ? new Date(v).toISOString() : null);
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

function toast(message, kind = 'ok') {
  const el = h('div', { class: `toast ${kind}` }, message);
  $('#toasts').append(el);
  setTimeout(() => el.remove(), kind === 'err' ? 8000 : 3500);
}

function describeError(err) {
  const details = err.body?.error?.details;
  return details ? `${err.message} : ${details.map((d) => `${d.path} ${d.message}`).join(', ')}` : err.message;
}

async function withButton(btn, fn) {
  if (btn) btn.disabled = true;
  try {
    await fn();
  } catch (err) {
    if (err.status !== 401) toast(describeError(err), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- Auth ----------

function showLogin() {
  $('#app-view').hidden = true;
  $('#savebar').hidden = true;
  $('#login-view').hidden = false;
  $('#login-form input[name=username]').focus();
}

async function showApp() {
  const me = await api('GET', '/me');
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  const ha = me.helloasso.enabled ? `HelloAsso ${me.helloasso.sandbox ? 'test' : 'en ligne'}` : 'HelloAsso non configuré';
  $('#whoami').textContent = `${me.username} · ${ha}`;
  go(location.hash.slice(1) || 'dashboard', { force: true });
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
  if (editor && editor.isDirty() && !confirm('Des modifications ne sont pas enregistrées. Se déconnecter quand même ?')) return;
  await api('POST', '/logout').catch(() => {});
  editor = null;
  showLogin();
});

// ---------- Navigation ----------

const VIEWS = { dashboard: loadDashboard, events: loadEvents, media: loadMedia, webhooks: loadWebhooks };
let current = null;

function go(view, { force = false } = {}) {
  if (!force && view === current) return;
  if (editor && editor.isDirty() && !confirm('Des modifications ne sont pas enregistrées. Les abandonner ?')) {
    history.replaceState(null, '', `#${current}`);
    return;
  }
  editor = null;
  $('#savebar').hidden = true;
  current = view;
  history.replaceState(null, '', `#${view}`);
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const root = $('#view');
  root.replaceChildren(h('p', { class: 'muted' }, 'Chargement…'));
  const loader = view.startsWith('page:') ? () => loadPage(view.slice(5)) : VIEWS[view] || loadDashboard;
  loader()
    .then(() => root.focus({ preventScroll: true }))
    .catch((err) => err.status !== 401 && root.replaceChildren(h('p', { class: 'error' }, describeError(err))));
  window.scrollTo(0, 0);
}

$$('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
window.addEventListener('hashchange', () => go(location.hash.slice(1)));
window.addEventListener('beforeunload', (e) => {
  if (editor && editor.isDirty()) e.preventDefault();
});

const head = (title, text, ...actions) =>
  h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), text ? h('p', {}, text) : null), actions.length ? h('div', { class: 'row' }, actions) : null);

// ---------- Tableau de bord ----------

function syncBadge(ev) {
  if (!ev.haFormSlug) return h('span', { class: 'badge warn' }, 'pas de formulaire HelloAsso');
  if (ev.purgedAt) return h('span', { class: 'badge warn' }, 'purgé (RGPD)');
  if (ev.lastSyncError) return h('span', { class: 'badge err', title: ev.lastSyncError }, 'synchro en erreur');
  if (!ev.lastSyncedAt) return h('span', { class: 'badge warn' }, 'jamais synchronisé');
  return h('span', { class: 'badge ok' }, `synchro ${fmtDate(ev.lastSyncedAt)}`);
}

const STATUS_LABEL = { tba: 'date à fixer', upcoming: 'à venir', ongoing: 'en cours', past: 'terminé' };

function countdown(ev) {
  if (ev.status === 'ongoing') return h('span', { class: 'badge fire' }, "C'est ce soir !");
  if (ev.daysLeft !== null && ev.daysLeft !== undefined) return h('span', { class: 'badge fire' }, `J-${ev.daysLeft}`);
  return h('span', { class: 'badge' }, STATUS_LABEL[ev.status] || ev.status);
}

function gauge(s) {
  if (!s.capacity) return h('p', { class: 'muted small' }, 'Jauge non renseignée : ajoute-la dans Événements pour voir le taux de remplissage.');
  return h('div', { class: 'gauge-wrap' },
    h('div', { class: 'gauge', role: 'progressbar', 'aria-valuenow': String(s.tickets), 'aria-valuemin': '0', 'aria-valuemax': String(s.capacity) },
      h('div', { class: 'gauge-fill', style: `width:${Math.min(100, s.fillRate)}%` }),
    ),
    h('span', { class: 'muted' }, `${s.tickets} / ${s.capacity} places · ${s.fillRate} %`),
  );
}

function dailyChart(daily) {
  if (!daily.length) return null;
  const last = daily.slice(-30);
  const max = Math.max(...last.map((d) => d.tickets));
  return h('div', {},
    h('h3', {}, 'Inscriptions par jour'),
    h('div', { class: 'bars' },
      last.map((d) =>
        h('div', { class: 'bar-col', title: `${d.day} : ${d.tickets} billet(s)` },
          h('span', { class: 'bar-val' }, d.tickets),
          h('div', { class: 'bar', style: `height:${Math.max(4, Math.round((d.tickets / max) * 80))}%` }),
          h('span', { class: 'bar-day' }, `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`),
        ),
      ),
    ),
  );
}

async function loadDashboard() {
  const { events } = await api('GET', '/dashboard');
  $('#view').replaceChildren(
    head('Tableau de bord', 'Les inscriptions en direct, synchronisées avec HelloAsso.'),
    ...(events.length ? events : [null]).map((ev) => {
      if (!ev) return h('p', { class: 'empty' }, 'Aucun événement pour l’instant.');
      const s = ev.stats;
      const ordersBox = h('div', { class: 'table-wrap' });
      const syncBtn = h('button', { class: 'btn' }, '↻ Synchroniser');
      syncBtn.addEventListener('click', () =>
        withButton(syncBtn, async () => {
          const r = await api('POST', `/events/${encodeURIComponent(ev.slug)}/sync`);
          toast(`${r.orders} commande(s) synchronisée(s)`);
          await loadDashboard();
        }),
      );
      const ordersBtn = h('button', { class: 'btn' }, 'Voir les commandes');
      ordersBtn.addEventListener('click', () => withButton(ordersBtn, () => renderOrders(ev.slug, ordersBox)));
      const kpi = (v, l) => h('div', { class: 'kpi' }, h('b', {}, v), h('span', {}, l));
      return h('article', { class: `card${ev.featured ? ' featured' : ''}` },
        h('div', { class: 'row' },
          h('h2', {}, ev.title),
          countdown(ev),
          ev.featured ? h('span', { class: 'badge ok' }, 'à la une sur le site') : null,
          h('span', { class: `badge ${ev.published ? 'ok' : 'warn'}` }, ev.published ? 'publié' : 'brouillon'),
          syncBadge(ev),
        ),
        h('p', { class: 'muted' }, `${fmtDate(ev.startsAt)} · ${ev.venue || 'lieu à définir'}${ev.bookingOpen ? '' : ' · billetterie fermée sur le site'}`),
        h('div', { class: 'kpis' },
          kpi(s.tickets, 'personnes inscrites'),
          kpi(`+${s.last24h}`, 'dernières 24 h'),
          kpi(`+${s.last7d}`, '7 derniers jours'),
          kpi(euros(s.revenueCents), 'billetterie'),
          kpi(s.orders, 'commandes'),
          kpi(s.invalidTickets, 'remboursés / annulés'),
        ),
        gauge(s),
        dailyChart(s.daily),
        s.byTier.length
          ? h('table', {},
              h('tr', {}, h('th', {}, 'Tarif'), h('th', {}, 'Billets'), h('th', {}, 'Montant')),
              s.byTier.map((t) => h('tr', {}, h('td', {}, t.tier), h('td', {}, t.tickets), h('td', {}, euros(t.revenueCents)))),
            )
          : null,
        ev.lastSyncError ? h('p', { class: 'error' }, `Dernière erreur : ${ev.lastSyncError}`) : null,
        h('div', { class: 'row', style: 'margin-top:16px' },
          syncBtn,
          ordersBtn,
          h('a', { class: 'btn', href: `/admin/api/events/${encodeURIComponent(ev.slug)}/tickets.csv` }, '⬇ Liste d’entrée (CSV)'),
          ev.helloasso ? h('a', { class: 'btn ghost', href: ev.helloasso.pageUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Page HelloAsso ↗') : null,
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
    h('table', { style: 'margin-top:16px' },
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

// ---------- Événements et groupes ----------

let currentEvent = null;

async function loadEvents() {
  const { events } = await api('GET', '/events');
  const newBtn = h('button', { class: 'btn primary', onclick: () => editEvent(null) }, '+ Nouvel événement');
  $('#view').replaceChildren(
    head('Événements', 'Date, lieu, prix, formulaire HelloAsso et groupes à l’affiche. L’événement publié le plus proche passe à la une du site.', newBtn),
    h('div', { class: 'split' },
      h('ul', { class: 'list', id: 'event-list' },
        events.length
          ? events.map((ev) =>
              h('li', { class: `clickable${ev.slug === currentEvent ? ' selected' : ''}`, 'data-slug': ev.slug, tabindex: '0', onclick: () => editEvent(ev.slug), onkeydown: (e) => e.key === 'Enter' && editEvent(ev.slug) },
                h('span', {}, h('b', {}, ev.title), h('br'), h('span', { class: 'muted small' }, fmtDate(ev.startsAt))),
                h('span', { class: `badge ${ev.published ? 'ok' : 'warn'}` }, ev.published ? 'publié' : 'brouillon'),
              ),
            )
          : h('li', { class: 'muted' }, 'Aucun événement.'),
      ),
      h('div', { id: 'event-pane' }, h('p', { class: 'empty' }, 'Choisis un événement à gauche, ou crée le prochain.')),
    ),
  );
  if (currentEvent && events.some((e) => e.slug === currentEvent)) await editEvent(currentEvent);
  else if (events[0] && !currentEvent) await editEvent(events[0].slug);
}

function input(name, label, attrs = {}, help) {
  return h('label', {}, label, h('input', { name, ...attrs }), help ? h('small', { class: 'muted small' }, help) : null);
}

async function editEvent(slug) {
  currentEvent = slug;
  const ev = slug ? await api('GET', `/events/${encodeURIComponent(slug)}`) : null;
  $$('#event-list li.clickable').forEach((li) => li.classList.toggle('selected', li.dataset.slug === slug));

  const price = ev?.priceCents !== null && ev?.priceCents !== undefined ? (ev.priceCents / 100).toFixed(2).replace('.00', '') : '';
  const form = h('form', { class: 'card' },
    h('h2', {}, ev ? ev.title : 'Nouvel événement'),
    h('p', { class: 'intro' }, ev ? `Adresse de l’événement : ${ev.slug}` : 'Remplis au moins le titre et l’identifiant.'),
    h('div', { class: 'grid2' },
      input('title', 'Titre', { required: true, maxlength: '200', value: ev?.title ?? '', placeholder: "MDL's Winter Party" }),
      input('slug', 'Identifiant (dans les liens)', { required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*', value: ev?.slug ?? '', disabled: Boolean(ev), placeholder: 'festivilar-2027' }, 'Minuscules et tirets. Non modifiable ensuite.'),
    ),
    h('label', {}, 'Description', h('textarea', { name: 'description', rows: '3', maxlength: '5000', value: ev?.description ?? '' })),
    h('div', { class: 'grid3' },
      input('doorsAt', 'Ouverture des portes', { type: 'datetime-local', value: toLocalInput(ev?.doorsAt) }),
      input('startsAt', 'Début', { type: 'datetime-local', value: toLocalInput(ev?.startsAt) }),
      input('endsAt', 'Fin', { type: 'datetime-local', value: toLocalInput(ev?.endsAt) }),
    ),
    h('div', { class: 'grid2' },
      input('venue', 'Lieu', { maxlength: '300', value: ev?.venue ?? '', placeholder: 'Salle des fêtes Eugène Lacroix' }),
      input('address', 'Adresse', { maxlength: '300', value: ev?.address ?? '', placeholder: '10 avenue Jean Moulin, 30390 Aramon' }),
    ),
    h('div', { class: 'grid3' },
      input('price', 'Tarif (€)', { inputmode: 'decimal', pattern: '[0-9]+([.,][0-9]{1,2})?', value: price, placeholder: '3' }),
      input('capacity', 'Jauge', { type: 'number', min: '1', max: '100000', value: ev?.capacity ?? '' }, 'Pour le taux de remplissage. La vraie limite se règle sur HelloAsso.'),
      input('haFormSlug', 'Formulaire HelloAsso', { pattern: '[a-z0-9\\-]+', value: ev?.haFormSlug ?? '', placeholder: 'mdl-s-winter-party' }, 'La fin de l’URL HelloAsso de l’événement.'),
    ),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'published', checked: Boolean(ev?.published) }), 'Publié sur le site'),
    h('div', { class: 'row', style: 'margin-top:18px' },
      h('button', { type: 'submit', class: 'btn primary' }, 'Enregistrer'),
      ev ? h('button', { type: 'button', class: 'btn danger', onclick: (e) => deleteEvent(e.currentTarget) }, 'Supprimer') : null,
      ev && !ev.purgedAt ? h('button', { type: 'button', class: 'btn danger', onclick: (e) => purgeEvent(e.currentTarget) }, 'Purge RGPD') : null,
    ),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = form.elements;
    const body = {
      title: f.title.value.trim(),
      description: f.description.value.trim() || null,
      startsAt: localToIso(f.startsAt.value),
      endsAt: localToIso(f.endsAt.value),
      doorsAt: localToIso(f.doorsAt.value),
      venue: f.venue.value.trim() || null,
      address: f.address.value.trim() || null,
      priceCents: f.price.value === '' ? null : Math.round(Number(f.price.value.replace(',', '.')) * 100),
      capacity: f.capacity.value === '' ? null : Number(f.capacity.value),
      haFormSlug: f.haFormSlug.value.trim() || null,
      published: f.published.checked,
    };
    withButton(form.querySelector('[type=submit]'), async () => {
      if (currentEvent) await api('PUT', `/events/${encodeURIComponent(currentEvent)}`, body);
      else currentEvent = (await api('POST', '/events', { slug: f.slug.value.trim(), ...body })).slug;
      toast('Événement enregistré');
      await loadEvents();
    });
  });

  $('#event-pane').replaceChildren(form, ev ? artistsCard(ev) : null);
}

function artistsCard(ev) {
  const list = h('div', { class: 'items' });
  const render = (artists) =>
    list.replaceChildren(
      ...(artists.length
        ? artists.map((a) => {
            const name = h('input', { value: a.name, maxlength: '200', 'aria-label': 'Nom' });
            const saveName = () =>
              name.value.trim() && name.value.trim() !== a.name &&
              withButton(null, async () => {
                await api('PUT', `/artists/${a.id}`, { name: name.value.trim() });
                a.name = name.value.trim();
                toast('Nom enregistré');
              });
            name.addEventListener('change', saveName);
            const photo = mediaField(a.imageUrl, 'image', async (m) => {
              await api('PUT', `/artists/${a.id}`, { imageUrl: m ? m.url : null });
              a.imageUrl = m ? m.url : null;
              toast('Photo enregistrée');
              render(artists);
            }, { optional: true });
            return h('div', { class: 'item' },
              h('span', { class: 'grip', 'aria-hidden': 'true' }, '♪'),
              h('div', { class: 'item-body' }, h('label', { class: 'full' }, 'Nom du groupe ou de l’artiste', name), h('div', { class: 'full' }, photo)),
              h('div', { class: 'item-actions' },
                h('button', { type: 'button', class: 'btn danger icon', title: 'Retirer', onclick: (e) => {
                  if (!confirm(`Retirer « ${a.name} » de l’affiche ?`)) return;
                  withButton(e.currentTarget, async () => {
                    await api('DELETE', `/artists/${a.id}`);
                    render(artists.filter((x) => x !== a));
                  });
                } }, '✕'),
              ),
            );
          })
        : [h('p', { class: 'muted' }, 'Aucun groupe pour l’instant : le site affiche le texte de présentation de la programmation.')]),
    );
  render(ev.artists);
  const name = h('input', { placeholder: 'Nom du groupe', maxlength: '200' });
  const add = h('button', { type: 'submit', class: 'btn primary' }, '+ Ajouter');
  const form = h('form', { class: 'row' }, h('div', { style: 'flex:1;min-width:200px' }, name), add);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    withButton(add, async () => {
      const a = await api('POST', `/events/${encodeURIComponent(ev.slug)}/artists`, { name: name.value.trim(), position: ev.artists.length });
      ev.artists.push(a);
      name.value = '';
      render(ev.artists);
      name.focus();
    });
  });
  return h('section', { class: 'card' },
    h('h2', {}, 'Groupes à l’affiche'),
    h('p', { class: 'intro' }, 'Affichés dans « Programmation » sur l’accueil, dans cet ordre.'),
    list,
    form,
  );
}

function deleteEvent(btn) {
  if (!currentEvent || !confirm(`Supprimer l’événement « ${currentEvent} » ?`)) return;
  withButton(btn, async () => {
    await api('DELETE', `/events/${encodeURIComponent(currentEvent)}`);
    currentEvent = null;
    toast('Événement supprimé');
    await loadEvents();
  });
}

function purgeEvent(btn) {
  const typed = prompt(`IRRÉVERSIBLE : anonymiser les noms et emails des acheteurs de « ${currentEvent} ».\nLa synchro HelloAsso sera coupée pour cet événement.\nRetape l’identifiant pour confirmer :`);
  if (typed !== currentEvent) return;
  withButton(btn, async () => {
    const r = await api('POST', `/events/${encodeURIComponent(currentEvent)}/purge`, { confirm: typed });
    toast(`Purge effectuée : ${r.orders} commande(s), ${r.tickets} billet(s) anonymisés`);
    await editEvent(currentEvent);
  });
}

// ---------- Médias : envoi, champ, sélecteur ----------

const ACCEPT = { image: 'image/jpeg,image/png,image/webp,image/avif', video: 'video/mp4,video/webm' };
const MAX_MB = { image: 30, video: 120 };

function uploadOne(file, onProgress) {
  return new Promise((resolve, reject) => {
    const kind = file.type.startsWith('video/') ? 'video' : 'image';
    if (/heic|heif/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) {
      return reject(new Error(`${file.name} : photo HEIC (iPhone). Exporte-la en JPEG, ou envoie-la depuis l’iPhone en choisissant « Plus compatible ».`));
    }
    if (!ACCEPT.image.split(',').concat(ACCEPT.video.split(',')).includes(file.type)) {
      return reject(new Error(`${file.name} : format non accepté (JPEG, PNG, WebP, MP4 ou WebM)`));
    }
    if (file.size > MAX_MB[kind] * 1048576) return reject(new Error(`${file.name} : trop lourd (max ${MAX_MB[kind]} Mo)`));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/admin/api/media');
    xhr.setRequestHeader('content-type', file.type);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let body = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* réponse vide */
      }
      if (xhr.status === 401) showLogin();
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new Error(`${file.name} : ${body?.error?.message || `erreur ${xhr.status}`}`));
    };
    xhr.onerror = () => reject(new Error(`${file.name} : envoi interrompu`));
    xhr.send(file);
  });
}

// Zone de dépôt + barre de progression ; onDone(listeDesMédiasEnvoyés)
function dropZone(kind, onDone) {
  const accept = kind ? ACCEPT[kind] : `${ACCEPT.image},${ACCEPT.video}`;
  const fileInput = h('input', { type: 'file', accept, multiple: true, hidden: true });
  const bar = h('div', { style: 'width:0' });
  const progress = h('div', { class: 'progress', hidden: true }, bar);
  const status = h('span', { class: 'small' });
  const zone = h('div', { class: 'drop', tabindex: '0', role: 'button' },
    h('b', {}, kind === 'video' ? 'Dépose une vidéo ici, ou clique pour choisir' : 'Dépose des photos ici, ou clique pour choisir'),
    h('span', { class: 'small' }, kind === 'video'
      ? 'MP4 muet (H.264), 15 à 30 s, idéalement moins de 8 Mo. Les métadonnées (GPS, téléphone) sont effacées.'
      : 'JPEG, PNG ou WebP. Les photos sont redimensionnées et leurs métadonnées (GPS, téléphone) effacées.'),
    status, progress, fileInput,
  );
  const send = async (files) => {
    if (!files.length) return;
    const done = [];
    progress.hidden = false;
    for (const [i, file] of files.entries()) {
      status.textContent = `Envoi ${i + 1}/${files.length} : ${file.name}`;
      try {
        done.push(await uploadOne(file, (p) => (bar.style.width = `${Math.round(((i + p) / files.length) * 100)}%`)));
      } catch (err) {
        toast(err.message, 'err');
      }
    }
    progress.hidden = true;
    bar.style.width = '0';
    status.textContent = '';
    if (done.length) toast(done.length > 1 ? `${done.length} fichiers ajoutés` : 'Fichier ajouté');
    onDone(done);
  };
  zone.addEventListener('click', () => fileInput.click());
  zone.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), fileInput.click()));
  fileInput.addEventListener('change', () => send([...fileInput.files]).finally(() => (fileInput.value = '')));
  zone.addEventListener('dragover', (e) => (e.preventDefault(), zone.classList.add('over')));
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    send([...e.dataTransfer.files]);
  });
  return zone;
}

function preview(url, kind) {
  if (!url) return h('div', { class: 'thumb' }, h('span', { class: 'muted small' }, 'aucune'));
  return h('div', { class: 'thumb' },
    kind === 'video' || /\.(mp4|webm)$/i.test(url)
      ? h('video', { src: url, muted: true, loop: true, playsinline: true, preload: 'metadata', onmouseenter: (e) => e.target.play().catch(() => {}), onmouseleave: (e) => e.target.pause() })
      : h('img', { src: url, alt: '', loading: 'lazy' }),
  );
}

// Champ média : aperçu + Changer. onPick(média | null)
function mediaField(url, kind, onPick, { optional = false } = {}) {
  return h('div', { class: 'mediafield' },
    preview(url, kind),
    h('div', { class: 'info' },
      h('code', {}, url || 'aucune photo'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn small', onclick: async () => {
          const m = await pick(kind, url);
          if (m) withButton(null, () => onPick(m));
        } }, kind === 'video' ? 'Changer la vidéo' : url ? 'Changer la photo' : 'Choisir une photo'),
        optional && url ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => withButton(null, () => onPick(null)) }, 'Retirer') : null,
      ),
    ),
  );
}

function mediaCard(m, { onClick, current, actions } = {}) {
  const tags = [
    m.kind === 'video' ? null : m.width ? `${m.width}×${m.height}` : null,
    fmtBytes(m.bytes),
  ].filter(Boolean).join(' · ');
  const children = [
    preview(m.url, m.kind),
    m.kind === 'video' ? h('span', { class: 'vtag' }, '▶ vidéo') : null,
    h('div', { class: 'cap' },
      h('b', { title: m.name }, m.name),
      h('span', { class: 'muted' }, tags),
      h('div', { class: 'tags' },
        m.usedIn.length ? m.usedIn.map((p) => h('span', { class: 'badge ok' }, p)) : h('span', { class: 'badge' }, 'non utilisée'),
        m.deletable ? h('span', { class: 'badge' }, 'envoyée') : null,
      ),
    ),
    actions ? h('div', { class: 'acts' }, actions) : null,
  ];
  return onClick
    ? h('button', { type: 'button', class: `mcard${current ? ' current' : ''}`, onclick: onClick }, children)
    : h('div', { class: 'mcard' }, children);
}

let mediaCache = null;
const fetchMedia = async () => (mediaCache = (await api('GET', '/media')).media);

function pick(kind, currentUrl) {
  const dlg = $('#picker');
  $('#picker-title').textContent = kind === 'video' ? 'Choisir une vidéo' : 'Choisir une photo';
  return new Promise((resolve) => {
    let chosen = null;
    const grid = h('div', { class: 'mgrid' });
    const fill = (items) =>
      grid.replaceChildren(
        ...items
          .filter((m) => m.kind === kind)
          .map((m) => mediaCard(m, { current: m.url === currentUrl, onClick: () => ((chosen = m), dlg.close('ok')) })),
      );
    $('#picker-body').replaceChildren(
      dropZone(kind, async (done) => {
        if (done.length === 1) {
          chosen = done[0];
          dlg.close('ok');
        } else fill(await fetchMedia());
      }),
      h('h3', { style: 'margin:20px 0 10px' }, 'Ou choisis dans la médiathèque'),
      grid,
    );
    grid.append(h('p', { class: 'muted' }, 'Chargement…'));
    fetchMedia().then(fill, (err) => toast(describeError(err), 'err'));
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? chosen : null), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}

// ---------- Médiathèque ----------

async function loadMedia() {
  let filter = 'all';
  const grid = h('div', { class: 'mgrid' });
  const filters = h('div', { class: 'filters' });
  const FILTERS = { all: 'Tout', image: 'Photos', video: 'Vidéos', mine: 'Envoyées depuis l’admin', unused: 'Non utilisées' };
  const render = () => {
    filters.replaceChildren(...Object.entries(FILTERS).map(([k, l]) =>
      h('button', { type: 'button', class: k === filter ? 'on' : '', onclick: () => ((filter = k), render()) }, l)));
    const items = mediaCache.filter((m) =>
      filter === 'all' ? true : filter === 'mine' ? m.deletable : filter === 'unused' ? !m.usedIn.length : m.kind === filter);
    grid.replaceChildren(
      ...(items.length ? items.map((m) => mediaCard(m, { actions: [
        h('button', { type: 'button', class: 'btn small', onclick: (e) => {
          navigator.clipboard?.writeText(location.origin + m.url).then(() => toast('Lien copié'), () => toast(m.url));
          e.currentTarget.blur();
        } }, 'Copier le lien'),
        m.deletable ? h('button', { type: 'button', class: 'btn danger small', onclick: (e) => {
          if (!confirm(`Supprimer « ${m.name} » ?`)) return;
          withButton(e.currentTarget, async () => {
            await api('DELETE', `/media/${m.id}`);
            toast('Supprimé');
            await fetchMedia();
            render();
          });
        } }, 'Supprimer') : null,
      ] })) : [h('p', { class: 'empty' }, 'Rien ici.')]),
    );
  };
  await fetchMedia();
  $('#view').replaceChildren(
    head('Photos et vidéos', 'Envoie tes photos et vidéos ici, puis choisis-les dans les pages. Les fichiers d’origine du site ne peuvent pas être supprimés.'),
    dropZone(null, async () => (await fetchMedia(), render())),
    filters,
    grid,
  );
  render();
}

// ---------- Éditeur de pages ----------

let site = null; // { pages, values, defaults }
let editor = null;

async function loadPage(pageId) {
  site = await api('GET', '/site');
  const def = site.pages.find((p) => p.page === pageId);
  if (!def) throw new Error('Page inconnue');
  editor = createEditor(def);
  editor.render();
}

function createEditor(def) {
  const page = def.page;
  let saved = clone(site.values[page]);
  let draft = clone(saved);
  const defaults = site.defaults[page];
  const fields = def.sections.flatMap((s) => s.fields);
  const changedKeys = () => fields.map((f) => f.key).filter((k) => !same(draft[k], saved[k]));

  function updateBar() {
    const n = changedKeys().length;
    $('#savebar').hidden = n === 0;
    $('#savebar-text').textContent = n === 1 ? '1 modification non enregistrée' : `${n} modifications non enregistrées`;
    for (const f of fields) $(`[data-field="${f.key}"]`)?.classList.toggle('dirty', !same(draft[f.key], saved[f.key]));
  }

  function set(key, value, { rerender = false } = {}) {
    draft[key] = value;
    if (rerender) rerenderField(key);
    updateBar();
  }

  function resetLink(f) {
    if (same(draft[f.key], defaults[f.key]) || defaults[f.key] === undefined) return null;
    return h('button', { type: 'button', class: 'reset', title: 'Revenir au contenu d’origine du site', onclick: () => set(f.key, clone(defaults[f.key]), { rerender: true }) }, '↺ origine');
  }

  function textField(f) {
    const multi = f.type === 'textarea' || f.type === 'seo_description';
    const counter = h('span', {});
    const el = h(multi ? 'textarea' : 'input', { id: `f-${f.key}`, maxlength: f.max ? String(f.max) : null, rows: multi ? String(f.rows ?? Math.min(8, Math.max(3, Math.ceil((draft[f.key] ?? '').length / 90)))) : null });
    el.value = draft[f.key] ?? '';
    const count = () => {
      counter.textContent = f.max ? `${el.value.length} / ${f.max}` : '';
      counter.className = f.max && el.value.length > f.max * 0.95 ? 'over' : '';
    };
    count();
    el.addEventListener('input', () => {
      count();
      set(f.key, el.value);
    });
    return [el, h('div', { class: 'meta' }, h('span', {}, f.pattern ? 'Exemple : @festi.vilar' : ''), counter)];
  }

  function listField(f) {
    const items = draft[f.key] ?? [];
    const wrap = h('div', { class: 'items' });
    let dragFrom = null;
    const update = (next) => set(f.key, next, { rerender: true });

    items.forEach((it, i) => {
      const body = h('div', { class: `item-body${f.item.src ? ' media' : ''}` });
      for (const [name, spec] of Object.entries(f.item)) {
        const change = (v) => {
          const next = clone(draft[f.key]);
          next[i][name] = v;
          set(f.key, next);
        };
        if (spec.type === 'image') {
          body.append(h('div', { class: 'full' }, mediaField(it[name], 'image', (m) => {
            const next = clone(draft[f.key]);
            Object.assign(next[i], { [name]: m.url, w: m.width ?? undefined, h: m.height ?? undefined });
            update(next);
          })));
        } else if (spec.type === 'bool') {
          body.append(h('label', { class: 'check full' }, h('input', { type: 'checkbox', checked: Boolean(it[name]), onchange: (e) => change(e.target.checked) }), spec.label));
        } else if (spec.type === 'choice') {
          const sel = h('select', { onchange: (e) => change(e.target.value) }, Object.entries(spec.options).map(([v, l]) => h('option', { value: v }, l)));
          sel.value = it[name] ?? Object.keys(spec.options)[0];
          body.append(h('label', {}, spec.label, sel));
        } else {
          const el = h(spec.type === 'textarea' ? 'textarea' : 'input', { maxlength: spec.max ? String(spec.max) : null, rows: spec.type === 'textarea' ? '2' : null, oninput: (e) => change(e.target.value) });
          el.value = it[name] ?? '';
          body.append(h('label', { class: spec.type === 'textarea' || (name === 'alt' && !f.item.size) ? 'full' : null }, spec.label, el));
        }
      }
      const move = (d) => {
        const next = clone(draft[f.key]);
        const [x] = next.splice(i, 1);
        next.splice(i + d, 0, x);
        update(next);
      };
      const grip = h('span', { class: 'grip', title: 'Glisser pour déplacer', 'aria-hidden': 'true' }, '⠿');
      const row = h('div', { class: 'item' },
        grip,
        body,
        h('div', { class: 'item-actions' },
          h('button', { type: 'button', class: 'btn ghost icon', title: 'Monter', 'aria-label': 'Monter', disabled: i === 0, onclick: () => move(-1) }, '↑'),
          h('button', { type: 'button', class: 'btn ghost icon', title: 'Descendre', 'aria-label': 'Descendre', disabled: i === items.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { type: 'button', class: 'btn danger icon', title: 'Supprimer', 'aria-label': 'Supprimer', onclick: () => {
            const next = clone(draft[f.key]);
            next.splice(i, 1);
            update(next);
          } }, '✕'),
        ),
      );
      grip.addEventListener('pointerdown', () => (row.draggable = true));
      row.addEventListener('dragstart', (e) => {
        dragFrom = i;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(i));
      });
      row.addEventListener('dragend', () => ((row.draggable = false), row.classList.remove('dragging')));
      row.addEventListener('dragover', (e) => (e.preventDefault(), row.classList.add('over')));
      row.addEventListener('dragleave', () => row.classList.remove('over'));
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('over');
        if (dragFrom === null || dragFrom === i) return;
        const next = clone(draft[f.key]);
        const [x] = next.splice(dragFrom, 1);
        next.splice(i, 0, x);
        update(next);
      });
      wrap.append(row);
    });

    const blank = () => {
      const o = {};
      for (const [name, spec] of Object.entries(f.item)) {
        o[name] = spec.type === 'bool' ? false : spec.type === 'choice' ? Object.keys(spec.options).at(-1) : '';
      }
      return o;
    };
    const add = h('button', { type: 'button', class: 'add', disabled: items.length >= (f.max ?? 50) }, `+ Ajouter un${f.itemLabel === 'photo' ? 'e' : ''} ${f.itemLabel ?? 'élément'}`);
    add.addEventListener('click', async () => {
      const item = blank();
      if (f.item.src) {
        const m = await pick('image');
        if (!m) return;
        Object.assign(item, { src: m.url, w: m.width ?? undefined, h: m.height ?? undefined });
      }
      update([...(draft[f.key] ?? []), item]);
      requestAnimationFrame(() => {
        const last = $(`[data-field="${f.key}"] .item:last-of-type`);
        last?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        last?.querySelector('input:not([type=checkbox]),textarea')?.focus({ preventScroll: true });
      });
    });
    return [h('p', { class: 'help muted small' }, `${items.length} ${f.itemLabel ?? 'élément'}${items.length > 1 ? 's' : ''}`), wrap, add];
  }

  function fieldEl(f) {
    let control;
    if (f.type === 'image' || f.type === 'video') control = [mediaField(draft[f.key], f.type, (m) => set(f.key, m.url, { rerender: true }))];
    else if (f.type === 'list') control = listField(f);
    else control = textField(f);
    return h('div', { class: 'field', 'data-field': f.key },
      h('label', { class: 'lbl', for: f.type === 'list' || f.type === 'image' || f.type === 'video' ? null : `f-${f.key}` }, f.label, resetLink(f)),
      f.help ? h('p', { class: 'help' }, f.help) : null,
      control,
    );
  }

  function rerenderField(key) {
    const f = fields.find((x) => x.key === key);
    const old = $(`[data-field="${key}"]`);
    if (f && old) old.replaceWith(fieldEl(f));
  }

  async function save() {
    const keys = changedKeys();
    if (!keys.length) return;
    const btn = $('#savebar-save');
    await withButton(btn, async () => {
      const values = Object.fromEntries(keys.map((k) => [k, draft[k]]));
      site = await api('PUT', `/site/${page}`, { values });
      saved = clone(site.values[page]);
      draft = clone(saved);
      Object.assign(defaults, site.defaults[page]);
      updateBar();
      render({ keepScroll: true });
      toast('Enregistré : c’est en ligne sur le site');
    });
  }

  function render({ keepScroll = false } = {}) {
    const y = window.scrollY;
    $('#view').replaceChildren(
      head(def.label, 'Clique sur un texte pour le modifier. Tant que tu n’as pas enregistré, rien ne change sur le site.',
        h('a', { class: 'btn', href: def.path, target: '_blank', rel: 'noopener' }, 'Voir la page ↗')),
      h('nav', { class: 'toc', 'aria-label': 'Sections' }, def.sections.map((s) => h('a', { href: `#s-${s.id}`, onclick: (e) => {
        e.preventDefault();
        $(`#s-${s.id}`).scrollIntoView({ behavior: 'smooth', block: 'start' });
      } }, s.title))),
      ...def.sections.map((s) =>
        h('section', { class: 'card', id: `s-${s.id}`, style: 'scroll-margin-top:70px' },
          h('h2', {}, s.title),
          h('p', { class: 'intro' }, s.intro ?? ''),
          s.fields.map(fieldEl),
        ),
      ),
    );
    updateBar();
    if (keepScroll) window.scrollTo(0, y);
  }

  return {
    render,
    save,
    isDirty: () => changedKeys().length > 0,
    cancel() {
      draft = clone(saved);
      render({ keepScroll: true });
    },
  };
}

$('#savebar-save').addEventListener('click', () => editor?.save());
$('#savebar-cancel').addEventListener('click', () => editor?.cancel());
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && editor) {
    e.preventDefault();
    editor.save();
  }
});

// ---------- Webhooks ----------

async function loadWebhooks() {
  const { webhooks } = await api('GET', '/webhooks');
  $('#view').replaceChildren(
    head('Webhooks HelloAsso', 'Les 50 derniers avis de paiement reçus de HelloAsso (pour le débogage).'),
    h('div', { class: 'card table-wrap' },
      webhooks.length
        ? h('table', {},
            h('tr', {}, ['#', 'Reçu', 'Type', 'Traité', 'Erreur / info'].map((t) => h('th', {}, t))),
            webhooks.map((w) =>
              h('tr', {},
                h('td', {}, w.id),
                h('td', {}, fmtDate(w.received_at)),
                h('td', {}, w.event_type || '—'),
                h('td', {}, w.processed ? '✔' : '✖'),
                h('td', {}, w.error || ''),
              ),
            ),
          )
        : h('p', { class: 'muted' }, 'Aucun webhook reçu.'),
    ),
  );
}

// ---------- Démarrage ----------

showApp().catch(() => showLogin());
