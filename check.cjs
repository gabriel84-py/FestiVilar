// Lancer après node preview.mjs, avec Playwright disponible dans l’environnement de test.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

async function check() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    await page.goto('http://127.0.0.1:3000/home')
    await page.click('button')
    await page.keyboard.press('Escape')
    assert(!await page.isVisible('nav'))
    await page.click('header .ticket')
    await page.waitForURL('**/reservation')
    assert.equal(await page.locator('iframe').count(), 0)
    await page.route('**/api/events', route => route.fulfill({ json: [{ slug: 'concert-teasing' }] }))
    await page.route('**/api/events/concert-teasing', route => route.fulfill({
      json: { title: '<b>Test</b>', helloasso: { widgetUrl: 'javascript:void(0)' } }
    }))
    await page.reload()
    await page.getByText('<b>Test</b>').waitFor()
    assert.equal(await page.locator('iframe, .form a').count(), 0)
  } finally {
    await browser.close()
  }
}

check()