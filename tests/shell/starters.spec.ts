import { writeFile } from 'node:fs/promises'
// What each start says on its card is true at the first Play: somebody answers the arrow keys.

import { begin, CARDS } from './bench.ts'
import { expect, test } from './test.ts'

for (const start of ['Side-on', 'From above', 'Isometric'] as const)
  test(`${start}: the crab answers the keys at the first Play`, async ({ page }, about) => {
    const { details } = await begin(page, start)
    await expect(page.getByRole('button', { name: 'Crab', exact: true })).toBeVisible()
    await expect(details).toBeVisible()
    if (process.env.SHOTS) {
      await page.waitForTimeout(600)
      await page.screenshot({ path: `${process.env.SHOTS}/start-${start}-${about.project.name}.png` })
    }
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
    const game = page.locator('.play-pane iframe')
    await page.waitForTimeout(700)
    // Nobody has pressed anything, and nothing moves. A slow computer may draw less sharply
    // after some seconds, once: so two shots in a row must be the same, not the first two.
    let still = await game.screenshot()
    await expect
      .poll(async () => {
        const before = still
        still = await game.screenshot()
        return still.equals(before)
      })
      .toBe(true)
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(500)
    if (start === 'Side-on') await page.keyboard.down('Space')
    await page.waitForTimeout(250)
    const moved = await game.screenshot(
      process.env.SHOTS ? { path: `${process.env.SHOTS}/play-${start}-${about.project.name}.png` } : {},
    )
    expect(moved.equals(still)).toBe(false)
    if (start !== 'Side-on') return
    // As far as it goes: a wall holds it, and it has not fallen off the end.
    await page.keyboard.up('Space')
    await page.waitForTimeout(4500)
    await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(500)
    if (process.env.SHOTS)
      await game.screenshot({ path: `${process.env.SHOTS}/wall-${about.project.name}.png` })
    await page.keyboard.press('ArrowLeft', { delay: 200 })
    await page.waitForTimeout(400)
    const before = await game.screenshot()
    await page.keyboard.press('ArrowLeft', { delay: 200 })
    await page.waitForTimeout(400)
    expect((await game.screenshot()).equals(before)).toBe(false)
  })

// Run once with UPDATE_PICTURES=1 in Chromium after changing a start, and look at what comes out.
for (const [name, file] of [
  ['Empty', 'empty'],
  ['Side-on', 'side-on'],
  ['From above', 'from-above'],
  ['Isometric', 'isometric'],
] as const)
  test(`the picture of ${name} on Home is what the start looks like`, async ({ page }) => {
    await begin(page, name)
    const shown = page.getByRole('listitem').filter({ hasText: 'Changed today' }).locator('img')
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(shown).toBeVisible()
    const path = new URL(`../../packages/editor/src/shell/starts/${file}.png`, import.meta.url)
    if (process.env.UPDATE_PICTURES) {
      const bytes = await shown.evaluate(async (image: HTMLImageElement) => [
        ...new Uint8Array(await (await fetch(image.src)).arrayBuffer()),
      ])
      return writeFile(path, Uint8Array.from(bytes))
    }
    const apart = await page.evaluate(async (label) => {
      const card = [...document.querySelectorAll('.starts li')].find((each) =>
        each.textContent?.includes(label),
      )
      const read = async (image: HTMLImageElement | null | undefined) => {
        if (!image) throw new Error('There is no picture')
        await image.decode()
        if (!image.naturalWidth) throw new Error('The picture on the card is broken')
        // From its file. Drawn from the image on the page, it once came out clear in WebKit on GitHub, though the
        // screen showed it.
        const drawn = await createImageBitmap(await (await fetch(image.src)).blob())
        const canvas = document.createElement('canvas')
        Object.assign(canvas, { width: drawn.width, height: drawn.height })
        const pen = canvas.getContext('2d') as CanvasRenderingContext2D
        pen.drawImage(drawn, 0, 0)
        return pen.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const [a, b] = [
        await read(card?.querySelector('img')),
        await read(document.querySelector<HTMLImageElement>('.mine .card img')),
      ]
      if (a.length !== b.length) return 255
      return a.reduce((sum, part, i) => sum + Math.abs(part - (b[i] ?? 0)), 0) / a.length
    }, CARDS[name])
    // Browsers smooth edges a little differently. A crab that is missing makes about 1.
    expect(apart).toBeLessThan(0.6)
  })
