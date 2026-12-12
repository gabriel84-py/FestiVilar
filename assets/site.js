const slug = 'concert-teasing'
const menu = document.querySelector('nav')
const button = document.querySelector('button')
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

async function content() {
  const { blocks } = await get('content/home')
  for (const { key, value } of blocks) {
    if (['intro', 'hero_title', 'hero_subtitle'].includes(key)) fill('[data-block="' + key + '"]', value)
  }
  const title = document.querySelector('h1')
  if (title.textContent.length > 10) title.classList.add('long')
}

const form = document.querySelector('.form')
function booking(url) {
  if (typeof url !== 'string' || !/^https:\/\/www\.helloasso\.com\/associations\/[\w-]+\/evenements\/[\w-]+\/widget\/?$/.test(url)) return
  const link = document.createElement('a')
  link.href = url.replace(/\/widget\/?$/, '')
  link.textContent = 'Ouvrir la billetterie sur HelloAsso ↗'
  const frame = document.createElement('iframe')
  frame.title = 'Réservation de places sur HelloAsso'
  frame.src = url
  form.querySelector('h2').textContent = 'Réserve tes places'
  form.querySelector('p').replaceChildren(link)
  form.querySelector('small').before(frame)
}

async function concert() {
  const events = await get('events')
  if (!(events.events ?? events).some(event => event.slug === slug)) return
  const event = await get('events/' + slug)
  fill('[data-event]', event.title)
  fill('[data-venue]', event.venue)
  if (event.startsAt && Number.isFinite(Date.parse(event.startsAt))) {
    fill('[data-date]', new Date(event.startsAt).toLocaleString('fr-FR', {
      dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris'
    }))
  }
  if (form) return booking(event.helloasso?.widgetUrl)
  const artists = event.artists ?? []
  fill('[data-description]', event.description || (artists.length ? 'Sur scène' : ''))
  for (const artist of artists) {
    const item = document.createElement('li')
    item.textContent = artist.name
    document.querySelector('ul').append(item)
  }
}

if (!form) content().catch(console.warn)
concert().catch(error => {
  console.warn(error)
  if (form) {
    fill('.form h2', 'Billetterie indisponible')
    fill('.form p', 'Impossible de charger la billetterie HelloAsso. Réessaie dans quelques instants.')
  }
})