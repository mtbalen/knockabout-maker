// node packages/runtime/browser/render/measure.mjs [chromium|firefox|webkit], with the page served on TEST_PORT.
import { loadavg } from 'node:os'
import { chromium, firefox, webkit } from '@playwright/test'

const [, , name = 'chromium'] = process.argv
// Without these a headless Chromium draws in software, which says nothing about a graphics card.
const args = name === 'chromium' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] : []
const browser = await { chromium, firefox, webkit }[name].launch({ headless: true, args })
const page = await browser.newPage()
await page.goto(`http://127.0.0.1:${process.env.TEST_PORT ?? 4191}/`)
await page.waitForFunction(() => 'tools' in window)
console.log(name, browser.version(), 'load', loadavg()[0].toFixed(1))
for (const what of await page.evaluate(() => window.tools.speeds()))
  console.log(what, JSON.stringify(await page.evaluate((w) => window.tools.speed(w), what)))
console.log('load', loadavg()[0].toFixed(1))
await browser.close()
