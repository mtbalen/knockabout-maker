// Whether something is really on the screen. A test that asks the page for its words does not find out: words that the
// browser has decided not to draw are still there.
import type { Locator, Page } from '@playwright/test'

/** How many pixels in this part of the screen differ from its commonest colour. */
export async function ink(page: Page, part: Locator): Promise<number> {
  const box = await part.boundingBox()
  if (!box) return 0
  const picture = (await page.screenshot({ clip: box })).toString('base64')
  // The bench does not let itself be asked to read pictures, so an empty page does it.
  const reader = await page.context().newPage()
  try {
    return await reader.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = new OffscreenCanvas(image.width, image.height)
      const pen = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(image, 0, 0)
      const { data: bytes } = pen.getImageData(0, 0, image.width, image.height)
      const counts = new Map<number, number>()
      for (let i = 0; i < bytes.length; i += 4) {
        const colour = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
        counts.set(colour, (counts.get(colour) ?? 0) + 1)
      }
      return bytes.length / 4 - Math.max(...counts.values())
    }, picture)
  } finally {
    await reader.close()
  }
}
