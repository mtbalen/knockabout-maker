import type { Page } from '@playwright/test'

/**
 * The page's time stands still from now on, until `resume`. After `page.clock.install()`.
 *
 * Playwright wants a moment ahead, and a slow computer may be past it when the page hears of it. It stops the clock
 * before it complains of that, so the second time the present moment is right, however slow the computer is.
 */
export async function standStill(page: Page) {
  const now = () => page.evaluate(() => Date.now())
  try {
    await page.clock.pauseAt((await now()) + 100)
  } catch (error) {
    if (!`${error}`.includes('fast-forward to the past')) throw error
    await page.clock.pauseAt(await now())
  }
}
