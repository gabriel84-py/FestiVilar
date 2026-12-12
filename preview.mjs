// Aperçu local de la branche front sans serveur Express.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' }
createServer(async ({ url }, res) => {
  const path = url.split('?')[0]
  if (path === '/') return res.writeHead(302, { Location: '/home' }).end()
  if (path === '/api/events' || path === '/api/content/home') {
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(path.endsWith('home') ? '{"blocks":[]}' : '[]')
  }
  const file = /^\/(home|reservation)$/.test(path) ? path + '.html' : path
  if (/^\/(home\.html|reservation\.html|assets\/[\w.-]+)$/.test(file)) {
    try {
      const body = await readFile(new URL('.' + file, import.meta.url))
      return res.writeHead(200, { 'Content-Type': types[file.split('.').pop()] || 'text/plain' }).end(body)
    } catch (error) {
      if (error.code !== 'ENOENT') return res.writeHead(500).end()
    }
  }
  res.writeHead(404).end()
}).listen(3000, '127.0.0.1', () => console.log('http://127.0.0.1:3000/home'))