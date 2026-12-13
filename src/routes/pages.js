import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

// Correspondance route -> fichier du front. Liste fermée : aucun chemin
// fourni par l'utilisateur n'arrive jusqu'au système de fichiers.
const PAGES = {
  '/home': 'home.html',
  '/about': 'about.html',
  '/reservation': 'reservation.html',
};

export function pagesRouter(config, services) {
  const router = express.Router();

  router.get('/', (req, res) => res.redirect(302, '/home'));
  // Lien court pour les affiches, stories et QR codes : festivilar.fr/billetterie
  router.get(['/billetterie', '/billets'], (req, res) => res.redirect(302, '/reservation'));

  // Assets statiques du front (CSS, JS, images)
  router.use(
    '/assets',
    express.static(path.join(config.frontDir, 'assets'), {
      index: false,
      dotfiles: 'ignore',
      fallthrough: true,
      maxAge: config.isProd ? '7d' : 0,
    }),
  );

  // Pages rendues avec le contenu modifié dans l'admin
  for (const [route, file] of Object.entries(PAGES)) {
    const page = route.slice(1);
    router.get(route, (req, res, next) => {
      const html = services?.site.render(page);
      if (html === null || html === undefined) return sendFrontFile(res, next, config, file);
      res.set('Cache-Control', 'no-cache');
      res.type('html').send(html);
    });
  }

  return router;
}

// 404 HTML pour les routes inconnues (hors /api, géré séparément)
export function pageNotFound(config) {
  return (req, res, next) => {
    res.status(404);
    sendFrontFile(res, next, config, '404.html', () =>
      res.type('text/plain').send('404 - Page introuvable'),
    );
  };
}

function sendFrontFile(res, next, config, file, onMissing) {
  const fullPath = path.join(config.frontDir, file);
  if (!fs.existsSync(fullPath)) {
    if (onMissing) return onMissing();
    // Le front n'est pas encore là (dev) : on le dit clairement.
    return res
      .status(503)
      .type('text/plain')
      .send(`Front non disponible : ${file} introuvable dans FRONT_DIR`);
  }
  res.sendFile(fullPath, (err) => {
    if (err && !res.headersSent) next(err);
  });
}
