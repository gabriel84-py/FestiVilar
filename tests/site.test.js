import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { createTestContext, login } from './helpers.js';

const HOME = `<!doctype html><html><head><title>Titre d'origine</title>
<meta name="description" content="Description d'origine">
<link rel="preload" as="image" href="/assets/img/hero-concert.webp"></head>
<body data-page="home">
<a data-instagram href="https://www.instagram.com/festi.vilar/" aria-label="Instagram @festi.vilar">x</a>
<img class="scene" src="/assets/img/hero-concert.webp" alt="">
<video data-hero-video muted><source data-src="/assets/img/hero-concert-mobile.webm" data-media="(orientation: portrait)" type="video/webm"><source data-src="/assets/img/hero-concert-mobile.mp4" data-media="(orientation: portrait)" type="video/mp4"><source data-src="/assets/img/hero-concert.webm" data-media="(orientation: landscape)" type="video/webm"><source data-src="/assets/img/hero-concert.mp4" data-media="(orientation: landscape)" type="video/mp4"></video>
<h1 data-block="hero_title">MDL's Winter Party</h1>
<p data-block="intro">Texte d'origine</p>
<ul class="gallery" data-list="gallery"><li><img src="/assets/img/a.webp" alt="a"></li></ul>
</body></html>`;

const ABOUT = `<!doctype html><html><head><title>À propos</title></head><body data-page="about">
<ul class="team" data-list="team"><li><h3>Sarah</h3></li></ul></body></html>`;

async function withCtx(fn) {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-media-'));
  const ctx = await createTestContext({ env: { MEDIA_DIR: mediaDir } });
  fs.writeFileSync(path.join(ctx.frontDir, 'home.html'), HOME);
  fs.writeFileSync(path.join(ctx.frontDir, 'about.html'), ABOUT);
  const agent = request.agent(ctx.app);
  try {
    await login(agent);
    await fn(ctx, agent, mediaDir);
  } finally {
    ctx.cleanup();
    fs.rmSync(mediaDir, { recursive: true, force: true });
  }
}

test('GET /admin/api/site : schéma et valeurs par défaut lues dans le HTML', () =>
  withCtx(async (ctx, agent) => {
    const res = await agent.get('/admin/api/site');
    assert.equal(res.status, 200);
    assert.ok(res.body.pages.some((p) => p.page === 'reservation'));
    assert.equal(res.body.defaults.home.intro, "Texte d'origine");
    assert.equal(res.body.defaults.home.seo_title, "Titre d'origine");
    assert.equal(res.body.values.about.team.length, 6);
  }));

test('site : sans session -> 401', () =>
  withCtx(async (ctx) => {
    assert.equal((await request(ctx.app).get('/admin/api/site')).status, 401);
    assert.equal((await request(ctx.app).put('/admin/api/site/home').send({ values: { intro: 'x' } })).status, 401);
  }));

test('les modifications sont rendues côté serveur et échappées', () =>
  withCtx(async (ctx, agent) => {
    const put = await agent.put('/admin/api/site/home').send({
      values: {
        intro: '<script>alert(1)</script> & co',
        seo_title: 'Festival 2027 "live"',
        instagram: '@autre.compte',
        gallery: [{ src: '/assets/img/b.webp', alt: '"><img onerror=x>', size: 'band', w: 10, h: 5 }],
      },
    });
    assert.equal(put.status, 200);
    const html = (await request(ctx.app).get('/home')).text;
    assert.match(html, /data-block="intro">&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; co</);
    assert.match(html, /<title>Festival 2027 &quot;live&quot;<\/title>/);
    assert.match(html, /instagram\.com\/autre\.compte\//);
    assert.doesNotMatch(html, /festi\.vilar/);
    assert.match(html, /<li class="band"><img src="\/assets\/img\/b\.webp" width="10" height="5" loading="lazy" alt="&quot;&gt;&lt;img onerror=x&gt;"><\/li>/);
    assert.doesNotMatch(html, /a\.webp/);
  }));

test('équipe : ajout, renommage, bloc pleine largeur', () =>
  withCtx(async (ctx, agent) => {
    const team = [{ name: 'Zoé', role: 'Com', text: 'Les réseaux' }, { name: 'Les bénévoles', role: '', text: 'Merci', wide: true }];
    assert.equal((await agent.put('/admin/api/site/about').send({ values: { team } })).status, 200);
    const html = (await request(ctx.app).get('/about')).text;
    assert.match(html, /<li><h3>Zoé<\/h3><p class="role">Com<\/p><p>Les réseaux<\/p><\/li>/);
    assert.match(html, /<li class="all"><h3>Les bénévoles<\/h3><p>Merci<\/p><\/li>/);
    assert.doesNotMatch(html, /Sarah/);
  }));

test('valeur null ou égale à l’origine : retour au HTML', () =>
  withCtx(async (ctx, agent) => {
    await agent.put('/admin/api/site/home').send({ values: { intro: 'Nouveau' } });
    await agent.put('/admin/api/site/home').send({ values: { intro: null } });
    assert.match((await request(ctx.app).get('/home')).text, /Texte d'origine/);
    const n = ctx.db.prepare("SELECT COUNT(*) FROM content_blocks WHERE page='home' AND key='intro'").pluck().get();
    assert.equal(n, 0);
  }));

test('validation : champ inconnu, média hors médiathèque, Instagram invalide', () =>
  withCtx(async (ctx, agent) => {
    for (const values of [
      { inconnu: 'x' },
      { hero_video: 'javascript:alert(1)' },
      { hero_image: '/assets/../../etc/passwd.webp' },
      { gallery: [{ src: 'https://evil.example/x.webp', alt: '', size: 'band' }] },
      { instagram: 'pas un compte' },
      { hero_title: 'x'.repeat(500) },
    ]) {
      const res = await agent.put('/admin/api/site/home').send({ values });
      assert.equal(res.status, 400, JSON.stringify(values));
    }
    assert.equal((await agent.put('/admin/api/site/admin').send({ values: {} })).status, 404);
  }));

test('vidéo et photo du hero remplacées partout, bandeau en variable CSS', () =>
  withCtx(async (ctx, agent) => {
    await agent.put('/admin/api/site/home').send({ values: { hero_video: '/media/abc.mp4', hero_image: '/media/def.webp' } });
    const html = (await request(ctx.app).get('/home')).text;
    assert.match(html, /<source data-src="\/media\/abc\.mp4" data-media="\(orientation: landscape\)" type="video\/mp4">/);
    assert.match(html, /<source data-src="\/assets\/img\/hero-concert-mobile\.mp4" data-media="\(orientation: portrait\)"/);
    assert.doesNotMatch(html, /hero-concert\.(webm|mp4|webp)"/);
    assert.equal(html.match(/\/media\/def\.webp/g).length, 2);
    fs.writeFileSync(path.join(ctx.frontDir, 'reservation.html'), '<html><head></head><body data-page="reservation"><h1 data-block="title">Billetterie</h1></body></html>');
    await agent.put('/admin/api/site/reservation').send({ values: { banner_image: '/media/x.webp', title: 'Réserve' } });
    const res = (await request(ctx.app).get('/reservation')).text;
    assert.match(res, /<style>body\[data-page\]\{--banner:url\("\/media\/x\.webp"\)\}<\/style>/);
    assert.match(res, />Réserve</);
  }));

test('média : photo ré-encodée en WebP sans EXIF, servie sous /media', () =>
  withCtx(async (ctx, agent, mediaDir) => {
    const jpeg = await sharp({ create: { width: 3200, height: 1800, channels: 3, background: '#a33' } })
      .withExif({ IFD0: { Make: 'Apple', Model: 'iPhone' } })
      .jpeg()
      .toBuffer();
    assert.ok((await sharp(jpeg).metadata()).exif);
    const res = await agent.post('/admin/api/media').set('content-type', 'image/jpeg').set('x-file-name', encodeURIComponent('scène.jpg')).send(jpeg);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.width, 2560);
    assert.equal(res.body.name, 'scène.jpg');
    assert.match(res.body.url, /^\/media\/[0-9a-f]{24}\.webp$/);
    const file = path.join(mediaDir, path.basename(res.body.url));
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.exif, undefined);
    const served = await request(ctx.app).get(res.body.url);
    assert.equal(served.status, 200);
    assert.match(served.headers['cache-control'], /immutable/);
    const list = await agent.get('/admin/api/media');
    assert.ok(list.body.media.some((m) => m.url === res.body.url && m.deletable));
  }));

test('média : MP4 dont les métadonnées (GPS) sont effacées sans casser le fichier', () =>
  withCtx(async (ctx, agent, mediaDir) => {
    const box = (type, payload) => {
      const b = Buffer.alloc(8 + payload.length);
      b.writeUInt32BE(b.length);
      b.write(type, 4, 'latin1');
      payload.copy(b, 8);
      return b;
    };
    const gps = box('udta', box('©xyz', Buffer.from('+43.9493+004.7976/')));
    const mp4 = Buffer.concat([
      box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1')),
      box('moov', Buffer.concat([box('mvhd', Buffer.alloc(100)), gps])),
      box('mdat', Buffer.from('donnees-video')),
    ]);
    const res = await agent.post('/admin/api/media').set('content-type', 'video/mp4').send(mp4);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const out = fs.readFileSync(path.join(mediaDir, path.basename(res.body.url)));
    assert.equal(out.length, mp4.length);
    assert.equal(out.indexOf('+43.9493'), -1);
    assert.equal(out.indexOf('udta'), -1);
    assert.ok(out.includes('donnees-video'));
  }));

test('média : contenu déguisé, HEIC, SVG et CSRF refusés', () =>
  withCtx(async (ctx, agent) => {
    const html = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal((await agent.post('/admin/api/media').set('content-type', 'image/png').send(html)).status, 415);
    assert.equal((await agent.post('/admin/api/media').set('content-type', 'image/svg+xml').send(html)).status, 415);
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1')]);
    const r = await agent.post('/admin/api/media').set('content-type', 'image/jpeg').send(heic);
    assert.equal(r.status, 415);
    assert.equal(r.body.error.code, 'HEIC');
    const evil = await agent.post('/admin/api/media').set('origin', 'https://evil.example').set('content-type', 'image/jpeg').send(Buffer.from([0xff, 0xd8, 0xff]));
    assert.equal(evil.status, 403);
    // le corps binaire n'est accepté que sur l'envoi de média
    const other = await agent.put('/admin/api/site/home').set('content-type', 'image/png').send(Buffer.from('x'));
    assert.equal(other.status, 415);
  }));

test('média utilisé : suppression refusée tant qu’il est sur le site', () =>
  withCtx(async (ctx, agent) => {
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#000' } }).png().toBuffer();
    const up = await agent.post('/admin/api/media').set('content-type', 'image/png').send(png);
    await agent.put('/admin/api/site/home').send({ values: { hero_image: up.body.url } });
    const del = await agent.delete(`/admin/api/media/${up.body.id}`);
    assert.equal(del.status, 409);
    await agent.put('/admin/api/site/home').send({ values: { hero_image: null } });
    assert.equal((await agent.delete(`/admin/api/media/${up.body.id}`)).status, 204);
    assert.equal((await request(ctx.app).get(up.body.url)).status, 404);
  }));

test('crédits photo : définis sur l’accueil, rendus en liens Instagram sur les autres pages', () =>
  withCtx(async (ctx, agent) => {
    fs.writeFileSync(path.join(ctx.frontDir, 'about.html'), '<html><head></head><body data-page="about"><p>Photos : <span data-list="photo_credits">x</span></p></body></html>');
    const res = await agent.put('/admin/api/site/home').send({ values: { photo_credits: [{ handle: '@a.b' }, { handle: '@c_d' }, { handle: '@e' }] } });
    assert.equal(res.status, 200);
    const html = (await request(ctx.app).get('/about')).text;
    assert.match(html, /instagram\.com\/a\.b\/[^>]*>@a\.b<\/a>, <a[^>]*>@c_d<\/a> et <a[^>]*>@e<\/a>/);
    const bad = await agent.put('/admin/api/site/home').send({ values: { photo_credits: [{ handle: 'javascript:alert(1)' }] } });
    assert.equal(bad.status, 400);
  }));

test('photo remplacée : les variantes srcset de l’origine sont retirées', async () => {
  const { renderPage } = await import('../src/lib/render.js');
  const html = '<head></head><img src="/assets/img/groupe-scene-coucher.webp" srcset="/assets/img/groupe-scene-coucher-960.webp 960w, /assets/img/groupe-scene-coucher.webp 2048w" sizes="50vw" alt="">';
  const out = renderPage(html, 'home', { programme_photo: '/media/x.webp' });
  assert.equal(out, '<head></head><img src="/media/x.webp" sizes="50vw" alt="">');
  assert.equal(renderPage(html, 'home', {}), html);
});
