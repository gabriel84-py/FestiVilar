import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from '../middlewares/errorHandler.js';
import { SITE, fieldsOf, findField, fieldSchema, encodeValue, decodeValue } from '../lib/siteSchema.js';
import { extractDefaults, renderPage } from '../lib/render.js';

export const PAGE_FILES = { home: 'home.html', about: 'about.html', reservation: 'reservation.html' };

// Contenu modifiable des pages : lecture, enregistrement et rendu.
export function createSiteService({ db, config, repos }) {
  const cache = new Map();

  // HTML du front, relu seulement s'il a changé sur le disque
  function template(page) {
    const file = path.join(config.frontDir, PAGE_FILES[page]);
    let st;
    try {
      st = fs.statSync(file);
    } catch {
      return null;
    }
    const hit = cache.get(page);
    if (hit && hit.mtime === st.mtimeMs) return hit.html;
    const html = fs.readFileSync(file, 'utf8');
    cache.set(page, { mtime: st.mtimeMs, html });
    return html;
  }

  function stored(page) {
    const out = {};
    for (const b of repos.content.byPage(page)) {
      const f = findField(page, b.key);
      if (!f) continue;
      const v = decodeValue(f, b.value);
      if (v !== undefined && v !== '') out[b.key] = v;
    }
    return out;
  }

  function defaults(page) {
    const html = template(page);
    const out = html ? extractDefaults(html, page) : {};
    for (const f of fieldsOf(page)) if (f.type === 'list') out[f.key] = f.default;
    return out;
  }

  const instagram = () => {
    const v = stored('home').instagram;
    return v ? v.replace(/^@/, '') : undefined;
  };

  function render(page) {
    const html = template(page);
    if (html === null) return null;
    return renderPage(html, page, stored(page), { instagram: instagram(), credits: stored('home').photo_credits });
  }

  // Pour l'admin : schéma + valeurs affichées + valeurs d'origine
  function snapshot() {
    return {
      pages: SITE,
      values: Object.fromEntries(SITE.map((p) => [p.page, { ...defaults(p.page), ...stored(p.page) }])),
      defaults: Object.fromEntries(SITE.map((p) => [p.page, defaults(p.page)])),
    };
  }

  // values : { clé: valeur | null } ; null ou valeur d'origine = retour au texte du site
  function save(page, values) {
    if (!PAGE_FILES[page]) throw new HttpError(404, 'NOT_FOUND', 'Page inconnue');
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Données invalides');
    }
    const def = defaults(page);
    const ops = [];
    const errors = [];
    for (const [key, raw] of Object.entries(values)) {
      const f = findField(page, key);
      if (!f) {
        errors.push({ path: key, message: 'champ inconnu' });
        continue;
      }
      if (raw === null) {
        ops.push({ key, del: true });
        continue;
      }
      const parsed = fieldSchema(f).safeParse(raw);
      if (!parsed.success) {
        errors.push(...parsed.error.issues.map((i) => ({ path: [key, ...i.path].join('.'), message: i.message })));
        continue;
      }
      const v = parsed.data;
      const same = JSON.stringify(v) === JSON.stringify(def[key]);
      if (same || v === '') ops.push({ key, del: true });
      else ops.push({ key, value: encodeValue(f, v) });
    }
    if (errors.length) throw new HttpError(400, 'VALIDATION_ERROR', 'Données invalides', errors);

    const order = new Map(fieldsOf(page).map((f, i) => [f.key, i]));
    db.transaction(() => {
      for (const op of ops) {
        if (op.del) repos.content.delete(page, op.key);
        else repos.content.upsert(page, op.key, op.value, order.get(op.key));
      }
    })();
    return snapshot();
  }

  return { template, render, snapshot, save, stored };
}
