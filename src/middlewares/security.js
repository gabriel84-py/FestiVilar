import { HttpError } from './errorHandler.js';

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue; // premier cookie gagne (anti cookie-tossing)
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* valeur mal encodée : ignorée */
    }
  }
  return out;
}

// Préfixe __Host- en prod : cookie forcément Secure, sans Domain, Path=/,
// donc impossible à écraser depuis un sous-domaine.
export const sessionCookieName = (config) => (config.isProd ? '__Host-fv_admin' : 'fv_admin');

export function sessionCookieOptions(config, expiresAt) {
  return {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

export function requireAdmin({ auth, config }) {
  const name = sessionCookieName(config);
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[name];
    const session = auth.getSession(token);
    if (!session) return next(new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise'));
    req.admin = { username: session.username, token };
    next();
  };
}

// Anti-CSRF pour le back-office, en plus du cookie SameSite=Strict :
//  - requêtes qui modifient : Origin doit être celle du site ;
//  - corps obligatoirement en JSON (un formulaire HTML cross-site ne peut pas
//    envoyer d'application/json sans preflight CORS, que l'on n'autorise pas).
export function sameOriginOnly(config, { allowBinary = () => false } = {}) {
  const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
  return (req, res, next) => {
    if (SAFE.has(req.method)) return next();

    const origin = req.get('origin');
    if (origin) {
      if (origin !== config.publicOrigin) return next(new HttpError(403, 'BAD_ORIGIN', 'Origine refusée'));
    } else {
      const site = req.get('sec-fetch-site');
      if (site && site !== 'same-origin' && site !== 'none') {
        return next(new HttpError(403, 'BAD_ORIGIN', 'Origine refusée'));
      }
    }

    const hasBody = Number(req.get('content-length') ?? 0) > 0 || req.get('transfer-encoding');
    // Exception : l'envoi de fichiers (corps binaire image/* ou video/*). Un formulaire
    // cross-site ne peut pas envoyer ces types sans preflight CORS, refusé ici.
    if (hasBody && !req.is('application/json') && !(allowBinary(req) && req.is(['image/*', 'video/*']))) {
      return next(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Corps attendu en application/json'));
    }
    next();
  };
}

export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
}
