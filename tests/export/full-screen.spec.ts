// Firefox with a window waits for a window manager before it says that a page fills the screen, and the bare screens of
// GitHub have none: it never answers there. Without a window it does all by itself.
import { expect, test } from '@playwright/test'
import { fileOf } from './game.ts'

test.use({ headless: true })

test('full screen', async ({ page }, info) => {
  await page.goto(await fileOf(info.outputPath('full.html'), (project) => project))
  const isPossible = await page.evaluate(() => document.fullscreenEnabled)
  test.skip(!isPossible, 'This browser has no full screen here.')
  await page.getByRole('button', { name: 'Full screen' }).click()
  await expect(page.getByRole('button', { name: 'Leave full screen' })).toBeVisible()
  expect(await page.evaluate(() => document.fullscreenElement?.tagName)).toBe('MAIN')
})
