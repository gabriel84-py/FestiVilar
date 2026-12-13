// FestiVilar · front. Données servies par le back (voir README du back, « Contrat front / back »).
// Règles : tout passe par textContent (jamais innerHTML), aucun script inline (CSP).
const page = document.body.dataset.page

// ---------- Menu mobile ----------
const menu = document.querySelector('nav')
const button = document.querySelector('header button')
button.hidden = false
function toggle(open) {
  button.setAttribute('aria-expanded', open)
  button.textContent = open ? 'Fermer' : 'Menu'
}
button.onclick = () => toggle(button.getAttribute('aria-expanded') !== 'true')
menu.onclick = () => toggle(false)
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
    toggle(false)
    button.focus()
  }
})

// ---------- Utilitaires ----------
async function get(path) {
  const response = await fetch('/api/' + path, { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(path + ' ' + response.status)
  return response.json()
}

function fill(selector, value) {
  if (typeof value === 'string' && value.trim()) {
    document.querySelectorAll(selector).forEach(node => { node.textContent = value })
  }
}

function show(selector, value) {
  document.querySelectorAll(selector).forEach(node => {
    node.hidden = !value
    if (value) node.textContent = value
  })
}

const TZ = 'Europe/Paris'
const valid = iso => typeof iso === 'string' && Number.isFinite(Date.parse(iso))
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1)

// « samedi 20 février 2027 »
function day(iso) {
  return capitalize(new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }))
}

// « 19h », « 18h45 », « minuit »
function hour(iso) {
  const [h, m] = new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).split(':')
  if (h === '00' && m === '00') return 'minuit'
  return Number(h) + 'h' + (m === '00' ? '' : m)
}

// « Aramon » depuis « 10 avenue Jean Moulin, 30390 Aramon »
const city = address => (address || '').split(',').pop().replace(/\b\d{5}\b/, '').trim()

const euros = cents => (cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: cents % 100 ? 2 : 0 }) + ' €'

// Seules les URL de widget HelloAsso sont acceptées (prod ou sandbox de test)
const HELLOASSO = /^https:\/\/www\.helloasso(-sandbox)?\.com$/
const WIDGET = /^https:\/\/www\.helloasso(-sandbox)?\.com\/associations\/[\w-]+\/evenements\/[\w-]+\/widget$/

// ---------- Contenu éditable (admin → /api/content/:page) ----------
async function content(name) {
  const { blocks } = await get('content/' + name)
  for (const { key, value } of blocks) fill('[data-block="' + key + '"]', value)
  const title = document.querySelector('h1')
  if (title && title.textContent.length > 10) title.classList.add('long')
  const instagram = blocks.find(b => b.key === 'instagram' || b.key === 'contact')
  const handle = instagram && /@([\w.]{1,30})/.exec(instagram.value)
  if (handle) document.querySelectorAll('[data-instagram]').forEach(a => { a.href = 'https://www.instagram.com/' + handle[1] + '/' })
}

// ---------- Événement à la une (/api/featured) ----------
function event(ev) {
  fill('[data-event]', ev.title)
  fill('[data-venue]', ev.venue)
  fill('[data-address]', ev.address)
  fill('[data-place]', [ev.venue, city(ev.address)].filter(Boolean).join(', '))
  if (Number.isInteger(ev.priceCents)) fill('[data-price]', ev.priceCents ? euros(ev.priceCents) + " l'entrée" : 'Entrée gratuite')
  if (ev.venue || ev.address) {
    const query = encodeURIComponent([ev.venue, ev.address].filter(Boolean).join(', '))
    document.querySelectorAll('[data-map]').forEach(a => { a.href = 'https://www.google.com/maps/search/?api=1&query=' + query })
  }
  if (valid(ev.startsAt)) {
    fill('[data-date]', day(ev.startsAt) + ' · ' + hour(ev.startsAt))
    fill('[data-date-long]', day(ev.startsAt))
    fill('[data-hours]', hour(ev.startsAt) + (valid(ev.endsAt) ? ' - ' + hour(ev.endsAt) : ''))
    show('[data-doors]', valid(ev.doorsAt) ? 'Ouverture des portes : ' + hour(ev.doorsAt) : '')
  }
}

function countdown(ev) {
  if (ev.status === 'ongoing') return show('[data-countdown]', "C'est ce soir !")
  if (ev.status !== 'upcoming' || !valid(ev.startsAt)) return show('[data-countdown]', '')
  const days = Math.ceil((Date.parse(ev.startsAt) - Date.now()) / 864e5)
  show('[data-countdown]', days <= 1 ? "C'est demain !" : 'Plus que ' + days + ' jours')
}

function artists(list) {
  const ul = document.querySelector('[data-artists]')
  if (!ul) return
  ul.replaceChildren(...(list || []).map(a => {
    const li = document.createElement('li')
    li.textContent = a.name
    return li
  }))
}

// Billetterie fermée : les boutons restent mais ne promettent plus de place
function closed() {
  document.querySelectorAll('[data-cta]').forEach(a => { a.textContent = 'Billetterie fermée' })
}

// ---------- Widget HelloAsso (/reservation) ----------
const form = document.querySelector('.form')

function booking(ev) {
  const url = ev && ev.bookingOpen && ev.helloasso && ev.helloasso.widgetUrl
  if (typeof url !== 'string' || !WIDGET.test(url)) {
    fill('.form h2', ev && ev.status === 'past' ? 'Billetterie fermée' : 'Billetterie bientôt disponible')
    fill('.form p', ev && ev.status === 'past' ? 'La soirée est passée, merci à toutes et à tous ! Rendez-vous au FestiVilar.' : 'Le formulaire de réservation arrive très vite. Suis @festi.vilar pour ne pas le rater.')
    return
  }
  const link = document.createElement('a')
  link.href = url.replace(/\/widget$/, '')
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = 'Le formulaire ne s’affiche pas ? Ouvrir la billetterie sur HelloAsso ↗'
  const frame = document.createElement('iframe')
  frame.id = 'haWidget'
  frame.title = 'Réservation de places sur HelloAsso'
  frame.src = url
  frame.setAttribute('allow', "payment 'self' https://paymenthub.helloassopay.com https://helloasso.com")
  frame.setAttribute('allowtransparency', 'true')
  form.querySelector('h2').textContent = 'Réserve ta place'
  form.querySelector('p').replaceChildren(link)
  form.querySelector('small').before(frame)

  // Hauteur automatique envoyée par le widget (remplace le onload inline fourni par HelloAsso, bloqué par la CSP)
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || !HELLOASSO.test(e.origin)) return
    const height = Number(e.data && e.data.height)
    if (Number.isFinite(height) && height > 200 && height < 10000) frame.style.height = height + 'px'
  })
}

async function featured() {
  const { event: ev } = await get('featured')
  if (!ev) {
    if (form) booking(null)
    return
  }
  event(ev)
  countdown(ev)
  artists(ev.artists)
  if (!ev.bookingOpen) closed()
  if (form) booking(ev)
}

// ---------- Vidéo du hero (accueil) ----------
// Partout, téléphone compris : MP4 vertical léger (≈2,5 Mo) en portrait, 720p en paysage.
// La photo reste affichée tant que la vidéo n'est pas prête, puis la vidéo apparaît en fondu
// (même si le réseau est lent : pas de délai qui abandonne).
// On garde seulement la photo si : « réduire les animations », économie de données, 2G,
// ou lecture automatique refusée (mode économie d'énergie de l'iPhone).
function heroVideo() {
  const video = document.querySelector('[data-hero-video]')
  if (!video) return
  const c = navigator.connection
  const slow = c && (c.saveData || /2g$/.test(c.effectiveType || ''))
  if (slow || matchMedia('(prefers-reduced-motion: reduce)').matches) return video.remove()
  video.querySelectorAll('source[data-src]').forEach(s => {
    if (s.dataset.media && !matchMedia(s.dataset.media).matches) return s.remove()
    s.src = s.dataset.src
  })
  if (!video.querySelector('source[src]')) return video.remove()
  video.preload = 'auto'
  const show = () => video.classList.add('on')
  video.addEventListener('playing', show, { once: true })
  video.load()
  const start = () => video.play().catch(err => {
    // Lecture refusée (économie d'énergie) : on garde la photo
    if (err && err.name === 'NotAllowedError') video.remove()
  })
  start()
  // Safari peut mettre la lecture en pause tant que les données ne sont pas là : on relance
  video.addEventListener('canplay', () => { if (video.paused) start() }, { once: true })
}

// ---------- Démarrage ----------
// Le contenu d'abord, puis l'événement : « Billetterie fermée » doit avoir le dernier mot sur les boutons.
async function start() {
  heroVideo()
  if (page === 'home' || page === 'about') await content(page).catch(console.warn)
  if (page !== 'home' && page !== 'reservation') return
  try {
    await featured()
  } catch (error) {
    console.warn(error)
    if (form) {
      fill('.form h2', 'Billetterie indisponible')
      fill('.form p', 'Impossible de charger la billetterie. Réessaie dans quelques instants.')
    }
  }
}
start()
