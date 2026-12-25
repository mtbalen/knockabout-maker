import { benchOf } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

test('The Ninth Loaf: opened, read, and played in the maker', async ({ page }, about) => {
  const wrong: string[] = []
  page.on('pageerror', (fault) => wrong.push(fault.message))
  await page.goto('/')
  await page.getByRole('button', { name: 'Look inside The Ninth Loaf' }).click()
  await benchOf(page)
  await page.screenshot({ path: about.outputPath('opened.png') })
  await page.getByRole('button', { name: /^Play \(/ }).click()
  const pane = page.locator('.play-pane')
  await expect(pane.getByRole('heading', { name: 'Playing' })).toBeVisible({ timeout: 30_000 })
  await expect(pane).toContainText(/0:0[1-9]/, { timeout: 30_000 })
  await page.screenshot({ path: about.outputPath('playing.png') })
  expect(wrong).toEqual([])
})
