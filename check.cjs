// Lancer après node preview.mjs (ou le back sur le port 3000), avec Playwright disponible.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

async function check() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    await page.goto('http://127.0.0.1:3000/home')
    await page.locator('img.scene').evaluate(img => img.decode())
    for (const ext of ['mp4', 'webm']) {
      const response = await page.request.head('http://127.0.0.1:3000/assets/img/hero-concert.' + ext)
      assert(response.ok())
      assert(response.headers()['content-type'].startsWith('video/' + ext))
    }
    assert.equal(await page.locator('video').count(), 0)
    for (const [width, height] of [[320, 568], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      const base = await page.locator('.base').boundingBox()
      assert(base.y + base.height <= height, 'Date et lieu hors écran à ' + width)
    }
    await page.route('https://www.helloasso.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>Widget de test</body>' }))
    await page.click('header button')
    await page.keyboard.press('Escape')
    assert(!await page.isVisible('nav'))
    await page.click('.crest')
    await page.waitForURL('**/home#soiree')
    await page.locator('#programme img').evaluate(img => img.decode())
    await page.click('header .ticket')
    await page.waitForURL('**/reservation')
    await page.locator('iframe#haWidget').waitFor({ state: 'attached' })
    const widget = page.frameLocator('#haWidget').locator('body')
    for (const height of [1250, 480]) {
      await widget.evaluate((body, px) => {
        body.style.margin = '0'
        body.style.height = px + 'px'
        parent.postMessage({ height: px }, 'http://127.0.0.1:3000')
      }, height)
      await page.waitForFunction(px => document.querySelector('#haWidget').clientHeight === px, height, { timeout: 3000 })
      assert(await widget.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight))
    }
    // Données piégées : rien ne doit être interprété comme du HTML, aucune iframe hors HelloAsso
    await page.route('**/api/featured', route => route.fulfill({
      json: { event: { title: '<b>Test</b>', status: 'upcoming', bookingOpen: true, helloasso: { widgetUrl: 'javascript:void(0)' } } }
    }))
    await page.reload()
    await page.getByText('<b>Test</b>').first().waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await page.route('**/api/featured', route => route.fulfill({
      json: { event: { bookingOpen: false, status: 'upcoming', startsAt: '2027-02-20T19:00:00+01:00' } }
    }))
    for (const [date, text] of [
      ['2027-02-19T08:00:00Z', "C'est demain !"],
      ['2027-02-19T23:15:00Z', 'C’est aujourd’hui !']
    ]) {
      await page.clock.setFixedTime(new Date(date))
      await page.goto('http://127.0.0.1:3000/home')
      await page.locator('[data-countdown]').waitFor()
      assert.equal(await page.textContent('[data-countdown]'), text)
      assert.equal(await page.textContent('.title .cta'), 'Billetterie fermée')
    }
    await page.click('.title .cta')
    await page.getByText('Billetterie fermée', { exact: true }).waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await page.route('**/api/featured', route => route.fulfill({
      json: { event: { bookingOpen: false, status: 'tba' } }
    }))
    await page.reload()
    await page.getByText('Billetterie à venir', { exact: true }).waitFor()
    assert.equal(await page.textContent('[data-date]'), 'Date à venir')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('http://127.0.0.1:3000/home')
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0, null, { timeout: 5000 })
    await page.evaluate(() => window.scrollTo({ top: innerHeight * 2, behavior: 'instant' }))
    await page.waitForFunction(() => document.querySelector('video').paused, null, { timeout: 2000 })
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.waitForFunction(() => !document.querySelector('video').paused, null, { timeout: 2000 })
    await page.goto('http://127.0.0.1:3000/about')
    const summary = page.locator('.more summary')
    await summary.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 500, behavior: 'instant' }))
    await summary.press('Enter')
    await page.waitForFunction(() => {
      const details = document.querySelector('.more')
      return details.open && details.getBoundingClientRect().top < 25
    }, null, { timeout: 4000 })
    assert(await page.locator('[data-block=story_long] p').count() > 1)
    await summary.press('Space')
    await page.waitForSelector('.more:not([open])', { timeout: 2000 })
  } finally {
    await browser.close()
  }
}

check().then(() => console.log('check ok'), error => { console.error(error); process.exitCode = 1 })
