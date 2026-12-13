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

// Conserver le fonctionnement natif au clavier et sans animation.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
for (const details of document.querySelectorAll('details')) {
  const summary = details.querySelector('summary')
  let animation
  let expanded = details.open
  summary.addEventListener('click', e => {
    if (reducedMotion.matches || !details.animate) return
    e.preventDefault()
    const from = details.offsetHeight
    expanded = animation ? !expanded : !details.open
    animation?.cancel()
    details.open = expanded
    const to = details.offsetHeight
    details.open = true
    details.classList.toggle('closing', !expanded)
    animation = details.animate({ height: [from + 'px', to + 'px'] }, {
      duration: Math.min(480, 200 + Math.abs(to - from) * 0.25),
      easing: 'cubic-bezier(.22, 1, .36, 1)'
    })
    animation.onfinish = () => {
      animation = null
      details.open = expanded
      details.classList.remove('closing')
      if (!expanded) return
      const { top, bottom } = details.getBoundingClientRect()
      const distance = Math.min(top - 20, bottom - innerHeight + 20)
      if (distance > 0) window.scrollBy({ top: distance, behavior: 'smooth' })
    }
  })
}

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
  for (const { key, value } of blocks) {
    if (typeof value === 'string') fill('[data-block="' + CSS.escape(key) + '"]', value.replace(/\s*[↗↑→]\s*$/, ''))
  }
  const title = document.querySelector('h1')
  if (title && title.textContent.length > 24) title.classList.add('long')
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
  if (Number.isInteger(ev.priceCents)) {
    const price = ev.priceCents ? euros(ev.priceCents) : 'Entrée gratuite'
    fill('[data-price]', ev.priceCents ? price + " l'entrée" : price)
    const cta = document.querySelector('.title .cta')
    if (cta && ev.bookingOpen) cta.textContent = cta.textContent.replace(/ · [\d\s,]+€$/, ' · ' + price)
  }
  if (ev.venue || ev.address) {
    const query = encodeURIComponent([ev.venue, ev.address].filter(Boolean).join(', '))
    document.querySelectorAll('[data-map]').forEach(a => { a.href = 'https://www.google.com/maps/search/?api=1&query=' + query })
  }
  if (ev.status === 'tba') {
    fill('[data-date], [data-date-long]', 'Date à venir')
    fill('[data-hours]', 'Horaires à venir')
  } else if (valid(ev.startsAt)) {
    fill('[data-date]', day(ev.startsAt) + ' · ' + hour(ev.startsAt))
    fill('[data-date-long]', day(ev.startsAt))
    fill('[data-hours]', hour(ev.startsAt) + (valid(ev.endsAt) ? ' - ' + hour(ev.endsAt) : ''))
    show('[data-doors]', valid(ev.doorsAt) ? 'Ouverture des portes : ' + hour(ev.doorsAt) : '')
  }
}

function countdown(ev) {
  if (ev.status === 'ongoing') return show('[data-countdown]', "C'est ce soir !")
  if (ev.status !== 'upcoming' || !valid(ev.startsAt)) return show('[data-countdown]', '')
  // Comparer les jours à Paris, même lors des changements d'heure.
  const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ })
  const dayNumber = date => Date.parse(paris.format(date)) / 864e5
  const days = dayNumber(new Date(ev.startsAt)) - dayNumber(new Date())
  if (days <= 0) return show('[data-countdown]', 'C’est aujourd’hui !')
  show('[data-countdown]', days === 1 ? "C'est demain !" : 'Plus que ' + days + ' jours')
}

function artists(list) {
  const ul = document.querySelector('[data-artists]')
  if (!ul) return
  if (list?.length) {
    const intro = document.querySelector('[data-block=lineup_intro]')
    intro.textContent = intro.textContent.replace(/ (Les noms des groupes arrivent|Line-up complet) bientôt\.$/, '')
  }
  ul.replaceChildren(...(list || []).map(a => {
    const li = document.createElement('li')
    li.textContent = a.name
    return li
  }))
}

// ---------- Widget HelloAsso (/reservation) ----------
const form = document.querySelector('.form')

function unavailable(title, message) {
  form?.removeAttribute('aria-busy')
  fill('[data-cta]', title)
  fill('.form h2', title)
  fill('.form p', message)
}

function booking(ev) {
  if (ev?.status === 'past') return unavailable('Billetterie fermée', 'La soirée est terminée. Merci à toutes et à tous !')
  if (!ev) return unavailable('Billetterie à venir', 'Aucune soirée annoncée pour le moment.')
  if (ev.status === 'tba' && !ev.bookingOpen) return unavailable('Billetterie à venir', 'La date et l’ouverture des réservations seront annoncées ici.')
  if (!ev.bookingOpen) return unavailable('Billetterie fermée', 'Les réservations ne sont pas ouvertes pour cette soirée.')
  const url = ev.helloasso?.widgetUrl
  if (typeof url !== 'string' || !WIDGET.test(url)) {
    return unavailable('Billetterie indisponible', 'Le formulaire est indisponible. Réessaie dans quelques instants.')
  }
  if (!form) return
  const link = document.createElement('a')
  link.href = url.replace(/\/widget$/, '')
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = 'Ouvrir sur HelloAsso'
  const frame = document.createElement('iframe')
  frame.id = 'haWidget'
  frame.title = 'Réservation de places sur HelloAsso'
  frame.src = url
  frame.setAttribute('allow', "payment 'self' https://paymenthub.helloassopay.com https://helloasso.com")
  frame.setAttribute('allowtransparency', 'true')
  const heading = form.querySelector('h2')
  const timer = setTimeout(() => { heading.textContent = 'Le chargement prend du temps…' }, 8000)
  frame.onload = () => {
    clearTimeout(timer)
    heading.textContent = 'Réserve ta place'
  }
  form.querySelector('p').replaceChildren(link)

  // Hauteur automatique envoyée par le widget (remplace le onload inline fourni par HelloAsso, bloqué par la CSP)
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || !HELLOASSO.test(e.origin)) return
    const height = Number(e.data?.height)
    if (Number.isFinite(height) && height > 200 && height < 10000) frame.style.height = Math.ceil(height) + 'px'
  })
  form.querySelector('small').before(frame)
  form.removeAttribute('aria-busy')
}

async function featured(request) {
  const { event: ev } = await request
  if (ev && page !== 'about') event(ev)
  if (!ev && form) document.querySelector('.booking').querySelectorAll('h2, p').forEach(node => { node.hidden = true })
  booking(ev)
  if (page !== 'home' || !ev) return
  countdown(ev)
  artists(ev.artists)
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
  if (slow || reducedMotion.matches) return video.remove()
  video.querySelectorAll('source[data-src]').forEach(s => {
    if (s.dataset.media && !matchMedia(s.dataset.media).matches) return s.remove()
    s.src = s.dataset.src
  })
  if (!video.querySelector('source[src]')) return video.remove()
  // La vidéo joue d'abord cachée derrière la photo et apparaît dès qu'elle a 1 s d'avance
  // en mémoire. Si le réseau cale vraiment (plus d'1,5 s bloquée), retour à la photo.
  const ahead = () => {
    const b = video.buffered
    return b.length ? b.end(b.length - 1) - video.currentTime : 0
  }
  const reveal = () => {
    if (!video.paused && (video.readyState === 4 || (video.readyState >= 3 && ahead() >= 1))) video.classList.add('on')
  }
  let stall
  video.addEventListener('timeupdate', reveal)
  video.addEventListener('canplaythrough', reveal)
  video.addEventListener('playing', () => { clearTimeout(stall); reveal() })
  video.addEventListener('waiting', () => {
    clearTimeout(stall)
    stall = setTimeout(() => video.classList.remove('on'), 1500)
  })
  const start = () => video.play().catch(err => {
    // Lecture refusée (économie d'énergie) : on garde la photo
    if (err.name === 'NotAllowedError') { observer.disconnect(); video.remove() }
  })
  let visible = false
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (!visible) return video.pause()
    if (video.preload === 'none') {
      video.preload = 'auto'
      video.load()
    }
    start()
  })
  observer.observe(video)
  // Safari peut mettre la lecture en pause tant que les données ne sont pas là : on relance
  video.addEventListener('canplay', () => { if (visible && video.paused) start() }, { once: true })
}

// ---------- Démarrage ----------
// Le contenu d'abord, puis l'événement : « Billetterie fermée » doit avoir le dernier mot sur les boutons.
async function start() {
  heroVideo()
  // Les deux requêtes partent en même temps (un aller-retour réseau de moins) ;
  // l'événement est appliqué après le contenu pour garder le dernier mot sur les boutons.
  const request = page === '404' ? null : get('featured')
  request?.catch(() => {})
  if (page === 'home' || page === 'about') await content(page).catch(console.warn)
  const story = document.querySelector('[data-block=story_long]')
  if (story) {
    story.replaceChildren(...story.textContent.trim().split(/\n\s*\n/).map(text => {
      const paragraph = document.createElement('p')
      paragraph.textContent = text
      return paragraph
    }))
  }
  if (page === '404') return
  try {
    await featured(request)
  } catch (error) {
    console.warn(error)
    unavailable('Billetterie indisponible', 'Impossible de charger la billetterie. Réessaie dans quelques instants.')
  }
}
start()
