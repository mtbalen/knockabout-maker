import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const stored = (name: string) =>
  JSON.parse(readFileSync(new URL(`../replays/${name}.json`, import.meta.url), 'utf8')) as unknown

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test('every step of every replay has the stored hash', async ({ page }) => {
  const played = await page.evaluate(() => window.tools.playAll())
  expect(Object.keys(played)).toContain('core')
  for (const [group, scenarios] of Object.entries(played))
    expect(scenarios).toEqual(stored(`golden/${group}`))
})
test('kmath gives the stored bits', async ({ page }) => {
  expect(await page.evaluate(() => window.tools.mathBits())).toEqual(stored('math-bits'))
})
test('the stand-ins draw, the clock runs and a replay survives a file', async ({ page }) => {
  const seen = await page.evaluate(() => window.tools.live())
  expect(seen.step).toBeGreaterThan(5)
  expect(seen.play).toBeGreaterThan(1)
  expect(seen.stage).toBeGreaterThan(1)
  expect(seen.steps).toBe(5)
  expect(seen.stats?.framesPerSecond).toBeGreaterThan(1)
  expect(seen.stats?.stepMs).toBeGreaterThanOrEqual(0)
})
