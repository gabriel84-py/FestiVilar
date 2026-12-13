// Aperçu local du front sans le back : node preview.mjs puis http://127.0.0.1:3000/home
// Pour tester avec les vraies données, lancer plutôt le back (npm run dev) avec FRONT_DIR pointant ici.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2' }
const widget = 'https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party'
const api = {
  '/api/content/home': { page: 'home', blocks: [] },
  '/api/content/about': { page: 'about', blocks: [] },
  '/api/featured': {
    event: {
      slug: 'winter-party', title: "MDL's Winter Party - by FestiVilar", status: 'upcoming', bookingOpen: true,
      startsAt: '2027-02-20T19:00:00+01:00', endsAt: '2027-02-21T00:00:00+01:00', doorsAt: null,
      venue: 'Salle des fêtes Eugène Lacroix', address: '10 avenue Jean Moulin, 30390 Aramon', priceCents: 300, artists: [],
      helloasso: { pageUrl: widget, widgetUrl: widget + '/widget' }
    }
  }
}
const pages = { '/home': '/home.html', '/reservation': '/reservation.html', '/about': '/about.html' }

createServer(async ({ url }, res) => {
  const path = url.split('?')[0]
  if (path === '/') return res.writeHead(302, { Location: '/home' }).end()
  if (api[path]) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(api[path]))
  const file = pages[path] || path
  if (/^(\/[\w-]+\.html|\/assets\/(?:img\/)?[\w-][\w.-]*)$/.test(file)) {
    try {
      const body = await readFile(new URL('.' + file, import.meta.url))
      return res.writeHead(200, { 'Content-Type': types[file.split('.').pop()] || 'text/plain' }).end(body)
    } catch (error) {
      if (error.code !== 'ENOENT') return res.writeHead(500).end()
    }
  }
  res.writeHead(404, { 'Content-Type': 'text/html' }).end(await readFile(new URL('./404.html', import.meta.url)))
}).listen(3000, '127.0.0.1', () => console.log('http://127.0.0.1:3000/home'))
