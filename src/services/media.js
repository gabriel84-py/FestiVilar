import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import sharp from 'sharp';
import { HttpError } from '../middlewares/errorHandler.js';
import { SITE, decodeValue } from '../lib/siteSchema.js';

// Médiathèque : photos et vidéos envoyées depuis l'admin.
//
// Sécurité :
//  - type vérifié sur les premiers octets (pas sur l'extension ni le Content-Type) ;
//  - photos ré-encodées en WebP par sharp : EXIF / GPS supprimés, taille limitée ;
//  - vidéos MP4 : boîtes de métadonnées (udta, meta, uuid : GPS, appareil, date) mises à zéro ;
//  - nom de fichier aléatoire, jamais celui envoyé ; pas de SVG (XSS).

export const UPLOAD_TYPES = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/avif': 'image',
  'video/mp4': 'video',
  'video/webm': 'video',
};
export const MAX_BYTES = { image: 30 * 1024 * 1024, video: 120 * 1024 * 1024 };
const MAX_SIDE = 2560;
const MEDIA_EXT = /\.(webp|jpe?g|png|avif|mp4|webm)$/i;

function sniff(head) {
  const ascii = (a, b) => head.toString('latin1', a, b);
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image';
  if (head.readUInt32BE(0) === 0x89504e47) return 'image';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image';
    if (/^(heic|heix|mif1|msf1|hevc)$/.test(brand)) return 'heic';
    return 'mp4';
  }
  if (head.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
}

// ---------- MP4 : effacement des métadonnées sans toucher aux offsets ----------

const SCRUB = new Set(['udta', 'meta', 'uuid', 'XMP_']);
const DESCEND = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts']);

function boxes(buf, start, end, visit, depth = 0) {
  let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    let header = 8;
    if (size === 1) {
      if (p + 16 > end) break;
      size = Number(buf.readBigUInt64BE(p + 8));
      header = 16;
    } else if (size === 0) size = end - p;
    if (size < header || p + size > end) break;
    visit({ type, start: p, header, end: p + size, depth });
    p += size;
  }
}

function scrubBuffer(buf, start, end, info, depth = 0) {
  boxes(buf, start, end, (b) => {
    if (SCRUB.has(b.type)) {
      buf.write('free', b.start + 4, 'latin1');
      buf.fill(0, b.start + b.header, b.end);
      info.scrubbed++;
    } else if (DESCEND.has(b.type) && depth < 8) {
      scrubBuffer(buf, b.start + b.header, b.end, info, depth + 1);
    } else if (b.type === 'tkhd' && !info.width) {
      const v = buf[b.start + b.header];
      const at = b.start + b.header + (v === 1 ? 88 : 76);
      if (at + 8 <= b.end) {
        const w = buf.readUInt32BE(at) >>> 16;
        const h = buf.readUInt32BE(at + 4) >>> 16;
        if (w && h) Object.assign(info, { width: w, height: h });
      }
    }
  });
}

export function sanitizeMp4(file) {
  const fd = fs.openSync(file, 'r+');
  try {
    const total = fs.fstatSync(fd).size;
    const info = { scrubbed: 0, width: null, height: null, moov: false };
    const head = Buffer.alloc(16);
    let p = 0;
    while (p + 8 <= total) {
      fs.readSync(fd, head, 0, 16, p);
      let size = head.readUInt32BE(0);
      const type = head.toString('latin1', 4, 8);
      let header = 8;
      if (size === 1) {
        size = Number(head.readBigUInt64BE(8));
        header = 16;
      } else if (size === 0) size = total - p;
      if (size < header || p + size > total) throw new HttpError(400, 'BAD_MEDIA', 'Fichier MP4 abîmé');
      if (type === 'moov') {
        if (size > 64 * 1024 * 1024) throw new HttpError(400, 'BAD_MEDIA', 'Fichier MP4 non pris en charge');
        const buf = Buffer.alloc(size);
        fs.readSync(fd, buf, 0, size, p);
        scrubBuffer(buf, header, size, info);
        fs.writeSync(fd, buf, 0, size, p);
        info.moov = true;
      } else if (SCRUB.has(type)) {
        const zeros = Buffer.alloc(Math.min(size - header, 1024 * 1024));
        for (let o = p + header; o < p + size; o += zeros.length) {
          fs.writeSync(fd, zeros, 0, Math.min(zeros.length, p + size - o), o);
        }
        fs.writeSync(fd, Buffer.from('free', 'latin1'), 0, 4, p + 4);
        info.scrubbed++;
      }
      p += size;
    }
    if (!info.moov) throw new HttpError(400, 'BAD_MEDIA', 'Fichier MP4 incomplet (pas de moov)');
    return info;
  } finally {
    fs.closeSync(fd);
  }
}

// ---------- Service ----------

export function createMediaService({ db, config, logger }) {
  const dir = config.mediaDir;
  const assetsDir = path.join(config.frontDir, 'assets', 'img');
  const ensureDir = () => fs.mkdirSync(dir, { recursive: true });

  const s = {
    all: db.prepare('SELECT * FROM media ORDER BY id DESC'),
    byId: db.prepare('SELECT * FROM media WHERE id = ?'),
    insert: db.prepare(
      'INSERT INTO media (file, kind, width, height, bytes, name) VALUES (@file, @kind, @width, @height, @bytes, @name)',
    ),
    del: db.prepare('DELETE FROM media WHERE id = ?'),
    blocks: db.prepare('SELECT page, key, value FROM content_blocks'),
    artistImages: db.prepare('SELECT image_url FROM artists WHERE image_url IS NOT NULL'),
  };

  const toPublic = (m) => ({
    id: m.id,
    url: `/media/${m.file}`,
    kind: m.kind,
    width: m.width,
    height: m.height,
    bytes: m.bytes,
    name: m.name,
    createdAt: m.created_at,
    deletable: true,
  });

  // Où chaque média est utilisé : { "/media/x.webp": ["Accueil", ...] }
  function usage() {
    const used = new Map();
    const add = (url, where) => {
      if (!url) return;
      if (!used.has(url)) used.set(url, new Set());
      used.get(url).add(where);
    };
    const stored = new Map(s.blocks.all().map((b) => [`${b.page}/${b.key}`, b.value]));
    for (const p of SITE) {
      for (const f of p.sections.flatMap((x) => x.fields)) {
        if (f.type === 'image' || f.type === 'video') {
          add(stored.get(`${p.page}/${f.key}`) || f.default, p.label);
          // La vidéo d'origine existe aussi en WebM (servie en premier aux navigateurs compatibles)
          if (f.type === 'video' && !stored.get(`${p.page}/${f.key}`)) add(f.default.replace(/\.mp4$/, '.webm'), p.label);
        } else if (f.type === 'list' && f.item.src) {
          const raw = stored.get(`${p.page}/${f.key}`);
          const items = raw === undefined ? f.default : decodeValue(f, raw) ?? [];
          for (const it of items) add(it.src, p.label);
        }
      }
    }
    for (const url of s.artistImages.pluck().all()) add(url, 'Programmation');
    return used;
  }

  const metaCache = new Map();
  async function assetMeta(file) {
    const full = path.join(assetsDir, file);
    const st = fs.statSync(full);
    const ck = `${file}:${st.mtimeMs}`;
    if (!metaCache.has(ck)) {
      let width = null;
      let height = null;
      if (!/\.(mp4|webm)$/i.test(file)) {
        try {
          ({ width, height } = await sharp(full).metadata());
        } catch {
          /* image illisible : affichée sans dimensions */
        }
      }
      metaCache.set(ck, { width, height, bytes: st.size, mtime: st.mtime.toISOString() });
    }
    return metaCache.get(ck);
  }

  async function list() {
    const used = usage();
    const uploads = s.all.all().map(toPublic);
    let assets = [];
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir).filter((f) => MEDIA_EXT.test(f) && !f.startsWith('.'));
      assets = await Promise.all(
        files.map(async (f) => {
          const m = await assetMeta(f);
          return {
            id: null,
            url: `/assets/img/${f}`,
            kind: /\.(mp4|webm)$/i.test(f) ? 'video' : 'image',
            width: m.width,
            height: m.height,
            bytes: m.bytes,
            name: f,
            createdAt: m.mtime,
            deletable: false,
          };
        }),
      );
      assets.sort((a, b) => a.name.localeCompare(b.name));
    }
    return [...uploads, ...assets].map((m) => ({ ...m, usedIn: [...(used.get(m.url) ?? [])] }));
  }

  // Reçoit le corps brut de la requête (stream) et l'enregistre.
  async function upload(req) {
    const declared = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const kind = UPLOAD_TYPES[declared];
    if (!kind) {
      throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Formats acceptés : JPEG, PNG, WebP, AVIF, MP4, WebM');
    }
    const max = MAX_BYTES[kind];
    const length = Number(req.get('content-length'));
    if (Number.isFinite(length) && length > max) {
      throw new HttpError(413, 'TOO_LARGE', `Fichier trop lourd (max ${max / 1024 / 1024} Mo)`);
    }

    let name = '';
    try {
      name = decodeURIComponent(req.get('x-file-name') || '');
    } catch {
      /* nom illisible : ignoré */
    }
    name = name.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120) || 'sans-nom';

    ensureDir();
    const id = crypto.randomBytes(12).toString('hex');
    const tmp = path.join(dir, `.tmp-${id}`);
    let bytes = 0;
    const counter = new Transform({
      transform(chunk, _enc, cb) {
        bytes += chunk.length;
        if (bytes > max) cb(new HttpError(413, 'TOO_LARGE', `Fichier trop lourd (max ${max / 1024 / 1024} Mo)`));
        else cb(null, chunk);
      },
    });

    try {
      await pipeline(req, counter, fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }));
      if (bytes === 0) throw new HttpError(400, 'EMPTY', 'Fichier vide');

      const head = Buffer.alloc(16);
      const fd = fs.openSync(tmp, 'r');
      fs.readSync(fd, head, 0, 16, 0);
      fs.closeSync(fd);
      const real = sniff(head);
      if (real === 'heic') {
        throw new HttpError(415, 'HEIC', 'Photo HEIC (iPhone) : exporte-la en JPEG avant de l’envoyer');
      }
      if (!real || (kind === 'image') !== (real === 'image')) {
        throw new HttpError(415, 'BAD_MEDIA', 'Le contenu du fichier ne correspond pas à une photo ou une vidéo acceptée');
      }

      let rec;
      if (real === 'image') {
        const file = `${id}.webp`;
        const info = await sharp(tmp, { limitInputPixels: 120_000_000, failOn: 'error' })
          .rotate() // applique l'orientation EXIF avant de la supprimer
          .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82, effort: 5 })
          .toFile(path.join(dir, file)); // sharp n'écrit aucune métadonnée par défaut
        rec = { file, kind: 'image', width: info.width, height: info.height, bytes: info.size, name };
      } else if (real === 'mp4') {
        const info = sanitizeMp4(tmp);
        const file = `${id}.mp4`;
        fs.renameSync(tmp, path.join(dir, file));
        rec = { file, kind: 'video', width: info.width, height: info.height, bytes, name };
        logger?.info({ file, scrubbed: info.scrubbed }, 'Vidéo importée, métadonnées effacées');
      } else {
        const file = `${id}.webm`;
        fs.renameSync(tmp, path.join(dir, file));
        rec = { file, kind: 'video', width: null, height: null, bytes, name };
      }
      const { lastInsertRowid } = s.insert.run(rec);
      return { ...toPublic(s.byId.get(lastInsertRowid)), usedIn: [] };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (/unsupported image format|Input file|corrupt|VipsJpeg|pngload|webpload/i.test(err.message)) {
        throw new HttpError(415, 'BAD_MEDIA', 'Image illisible ou abîmée');
      }
      throw err;
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  function remove(rawId) {
    const m = s.byId.get(rawId);
    if (!m) throw new HttpError(404, 'NOT_FOUND', 'Média introuvable');
    const url = `/media/${m.file}`;
    const where = usage().get(url);
    if (where?.size) {
      throw new HttpError(409, 'MEDIA_IN_USE', `Ce média est encore utilisé (${[...where].join(', ')}) : remplace-le d'abord`);
    }
    s.del.run(m.id);
    fs.rmSync(path.join(dir, m.file), { force: true });
  }

  return { list, upload, remove, usage };
}
