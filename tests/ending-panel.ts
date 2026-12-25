// The panel at the end of a game, for the tests of the exported game, of Play and of the bench.
import type { Frame, Page } from '@playwright/test'

/**
 * Waits until a press on the panel counts: a third of a second after it has surely been on the screen. The page itself
 * counts its frames and the time, so a slow computer takes as long as it needs.
 */
export const readyForPress = (where: Page | Frame) =>
  where.evaluate(async () => {
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) await new Promise((done) => requestAnimationFrame(done))
    }
    await frames(6)
    await new Promise((done) => setTimeout(done, 350))
    // A gamepad is looked at once in each frame, and its button must have been up at a look since then.
    await frames(3)
  })
/** Long enough for the panel to have looked at the gamepad. */
export const looks = (where: Page | Frame) =>
  where.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
  })
