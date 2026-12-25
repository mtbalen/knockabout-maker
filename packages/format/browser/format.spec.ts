import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test('every unit test of this package passes here too', async ({ page }) => {
  const sources = globSync(fileURLToPath(new URL('../src/*.test.ts', import.meta.url)))
  const count = sources.flatMap((file) => readFileSync(file, 'utf8').match(/^ *test\(/gm) ?? []).length
  expect(count).toBeGreaterThan(100)
  const { passed, failed, rows } = await page.evaluate(() => window.tools.run())
  expect(failed).toEqual([])
  // The rows of a `test.each` cannot be counted in the source.
  expect(passed - rows).toBe(count)
})
test('the stand-in for Vitest can fail', async ({ page }) => {
  expect(await page.evaluate(() => window.tools.catches())).toBe(8)
})
test('the pictures and sounds made for the tests are real', async ({ page }) => {
  const { size, seconds, tune } = await page.evaluate(() => window.tools.decodes())
  expect(size).toEqual([7, 3])
  expect(seconds).toBeCloseTo(0.5, 2)
  expect(tune).toBeCloseTo((100 * 1152) / 44_100, 0)
})
