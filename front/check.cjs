// Lancer après node preview.mjs (ou le back sur le port 3000), avec Playwright disponible.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

async function check() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    await page.goto('http://127.0.0.1:3000/home')
    await page.click('header button')
    await page.keyboard.press('Escape')
    assert(!await page.isVisible('nav'))
    await page.click('header .ticket')
    await page.waitForURL('**/reservation')
    await page.locator('iframe#haWidget').waitFor({ state: 'attached' })
    // Données piégées : rien ne doit être interprété comme du HTML, aucune iframe hors HelloAsso
    await page.route('**/api/featured', route => route.fulfill({
      json: { event: { title: '<b>Test</b>', status: 'upcoming', bookingOpen: true, helloasso: { widgetUrl: 'javascript:void(0)' } } }
    }))
    await page.reload()
    await page.getByText('<b>Test</b>').first().waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
  } finally {
    await browser.close()
  }
}

check().then(() => console.log('check ok'), error => { console.error(error); process.exitCode = 1 })
