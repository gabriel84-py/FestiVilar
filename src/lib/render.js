// Rendu côté serveur du contenu modifiable dans l'admin.
//
// Le HTML du front reste la source des valeurs par défaut : on n'y remplace
// que ce qui a été modifié. Toutes les valeurs sont échappées : aucun HTML
// venant de l'admin n'arrive tel quel dans la page.
import { fieldsOf } from './siteSchema.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const blockRe = (key) =>
  new RegExp(`(<([a-z][a-z0-9]*)\\b[^>]*\\sdata-block="${reEsc(key)}"[^>]*>)([\\s\\S]*?)(</\\2>)`, 'gi');

const listRe = (key) =>
  new RegExp(`(<(ul|ol|div)\\b[^>]*\\sdata-list="${reEsc(key)}"[^>]*>)([\\s\\S]*?)(</\\2>)`, 'i');

const TITLE_RE = /(<title>)([\s\S]*?)(<\/title>)/i;
const DESC_RE = /(<meta\s+name="description"\s+content=")([^"]*)(")/i;

const DEFAULT_INSTAGRAM = 'festi.vilar';

// ---------- Valeurs par défaut lues dans le HTML ----------

const DECODE = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => DECODE[n] ?? m);

const textOf = (html) => decode(html.replace(/<[^>]*>/g, '')).trim();

export function extractDefaults(html, page) {
  const out = {};
  for (const f of fieldsOf(page)) {
    if (f.type === 'text' || f.type === 'textarea') {
      const m = blockRe(f.key).exec(html);
      if (m) out[f.key] = textOf(m[3]);
    } else if (f.type === 'seo_title') {
      const m = TITLE_RE.exec(html);
      if (m) out[f.key] = textOf(m[2]);
    } else if (f.type === 'seo_description') {
      const m = DESC_RE.exec(html);
      if (m) out[f.key] = decode(m[2]);
    } else if ('default' in f) {
      out[f.key] = f.default;
    }
  }
  return out;
}

// ---------- Listes ----------

const dims = (it) => (it.w && it.h ? ` width="${it.w}" height="${it.h}"` : '');

const LISTS = {
  gallery: (items) =>
    items
      .map((it, i) => {
        const cls = it.size === 'band' || it.size === 'big' ? ` class="${it.size}"` : '';
        const lazy = i === 0 && it.size === 'band' ? '' : ' loading="lazy"';
        return `<li${cls}><img src="${esc(it.src)}"${dims(it)}${lazy} alt="${esc(it.alt ?? '')}"></li>`;
      })
      .join('\n        '),
  about_gallery: (items) =>
    items
      .map((it) => `<li><img src="${esc(it.src)}"${dims(it)} loading="lazy" alt="${esc(it.alt ?? '')}"></li>`)
      .join('\n      '),
  stats: (items) =>
    items.map((it) => `<li><strong>${esc(it.value)}</strong><span>${esc(it.label)}</span></li>`).join('\n        '),
  team: (items) =>
    items
      .map(
        (it) =>
          `<li${it.wide ? ' class="all"' : ''}><h3>${esc(it.name)}</h3>` +
          (it.role ? `<p class="role">${esc(it.role)}</p>` : '') +
          (it.text ? `<p>${esc(it.text)}</p>` : '') +
          '</li>',
      )
      .join('\n        '),
};

// ---------- Rendu ----------

// values : { clé: valeur décodée } de la page ; instagram : handle sans @
export function renderPage(html, page, values, { instagram } = {}) {
  let out = html;

  if (instagram && instagram !== DEFAULT_INSTAGRAM) {
    out = out
      .replaceAll(`https://www.instagram.com/${DEFAULT_INSTAGRAM}/`, `https://www.instagram.com/${esc(instagram)}/`)
      .replaceAll(`@${DEFAULT_INSTAGRAM}`, `@${esc(instagram)}`);
  }

  const styles = [];
  for (const f of fieldsOf(page)) {
    const v = values[f.key];
    if (v === undefined || v === null || v === '') continue;

    switch (f.type) {
      case 'text':
      case 'textarea':
        out = out.replace(blockRe(f.key), (_, open, _tag, _inner, close) => open + esc(v) + close);
        break;
      case 'seo_title':
        out = out.replace(TITLE_RE, (_, a, _b, c) => a + esc(v) + c);
        break;
      case 'seo_description':
        out = out.replace(DESC_RE, (_, a, _b, c) => a + esc(v) + c);
        break;
      case 'image':
        if (v === f.default) break;
        if (f.cssVar) styles.push(`${f.cssVar}:url("${esc(v)}")`);
        else out = out.replaceAll(`"${f.default}"`, `"${esc(v)}"`);
        break;
      case 'video':
        if (v === f.default) break;
        out = out.replace(/(<video\b[^>]*\sdata-hero-video[^>]*>)([\s\S]*?)(<\/video>)/i, (_, open, _inner, close) => {
          const type = /\.webm$/i.test(v) ? 'video/webm' : 'video/mp4';
          return `${open}\n        <source data-src="${esc(v)}" type="${type}">\n      ${close}`;
        });
        break;
      case 'list':
        if (LISTS[f.key] && Array.isArray(v)) {
          out = out.replace(listRe(f.key), (_, open, _tag, _inner, close) => `${open}\n        ${LISTS[f.key](v)}\n      ${close}`);
        }
        break;
    }
  }

  if (styles.length) out = out.replace('</head>', `  <style>body[data-page]{${styles.join(';')}}</style>\n</head>`);
  return out;
}
