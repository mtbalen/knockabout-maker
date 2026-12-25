// An open panel covers what is under it, and changes nothing beside it. Chromium once left a hole in the Stage's canvas.
import { writeFile } from 'node:fs/promises'
import { begin } from './bench.ts'
import { expect, type Page, test } from './test.ts'

/** How many points of the Stage outside the panel differ between two pictures of the page. */
const changed = (page: Page, pictures: string[], panel: Box, stage: Box) =>
  page.evaluate(
    async ([shots, out, area]) => {
      const [before, after] = await Promise.all(
        shots.map(async (each) => {
          const bytes = Uint8Array.from(atob(each), (letter) => letter.charCodeAt(0))
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')
          pen?.drawImage(image, 0, 0)
          return pen?.getImageData(0, 0, image.width, image.height)
        }),
      )
      if (!before || !after) throw new Error('No pictures')
      let count = 0
      for (let y = Math.ceil(area.y) + 4; y < area.y + area.height - 4; y += 2)
        for (let x = Math.ceil(area.x) + 4; x < area.x + area.width - 4; x += 2) {
          if (x > out.x - 4 && x < out.x + out.width + 4 && y > out.y - 4 && y < out.y + out.height + 4)
            continue
          const at = (y * before.width + x) * 4
          for (let i = 0; i < 3; i++)
            if (Math.abs((before.data[at + i] ?? 0) - (after.data[at + i] ?? 0)) > 24) {
              count++
              break
            }
        }
      return count
    },
    [pictures, panel, stage] as const,
  )
interface Box {
  x: number
  y: number
  width: number
  height: number
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
])
  test(`panels leave the rest of the Stage alone at ${viewport.width} x ${viewport.height}`, async ({
    page,
  }, about) => {
    await page.setViewportSize(viewport)
    const { floor } = await begin(page, 'From above')
    await page.waitForTimeout(700)
    const stage = (await floor.boundingBox()) as Box
    for (const name of ['New', /^Layer:/, 'View', 'Where this game is', 'Settings', 'Trait']) {
      if (name === 'Trait') await page.getByRole('button', { name: 'Crab', exact: true }).click()
      await page.waitForTimeout(200)
      const before = (await page.screenshot({ scale: 'css' })).toString('base64')
      await page.getByRole('button', { name, exact: typeof name === 'string' }).click()
      const panel = page.locator('.popover')
      await expect(panel).toBeVisible()
      await page.waitForTimeout(300)
      const after = (await page.screenshot({ scale: 'css' })).toString('base64')
      const box = (await panel.boundingBox()) as Box
      const count = await changed(page, [before, after], box, stage)
      if (count > 0)
        for (const [when, picture] of [
          ['before', before],
          ['after', after],
        ] as const)
          await writeFile(about.outputPath(`${when}.png`), Buffer.from(picture, 'base64'))
      expect(count, String(name)).toBe(0)
      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()
    }
  })
