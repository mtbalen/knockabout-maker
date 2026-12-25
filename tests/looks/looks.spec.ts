// Drawing one's own pictures, with mouse, fingers and keys, seen on the screen and in the game.
import { begin } from '../shell/bench.ts'
import { faults } from '../shell/faults.ts'
import { expect, type Page, test } from '../shell/test.ts'

const SHOTS = process.env.LOOKS_SHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}
/** The paper: 64 units of the game, with 0, 0 at its top left. */
async function paperOf(page: Page) {
  const paper = page.getByRole('application', { name: /^Paper/ })
  await expect(paper).toBeVisible()
  const place = async (x: number, y: number) => {
    const box = (await paper.boundingBox())!
    const zoom = Math.min((box.width - 40) / 256, (box.height - 40) / 256) * 4
    return { x: box.x + box.width / 2 + (x - 32) * zoom, y: box.y + box.height / 2 + (y - 32) * zoom }
  }
  return {
    paper,
    place,
    async drag(...points: [number, number][]) {
      const [first, ...rest] = points
      const from = await place(...first!)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      for (const point of rest) {
        const to = await place(...point)
        await page.mouse.move(to.x, to.y, { steps: 6 })
      }
      await page.mouse.up()
    },
    async click(x: number, y: number) {
      const at = await place(x, y)
      await page.mouse.click(at.x, at.y)
    },
  }
}
const tool = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Tools' }).getByRole('button', { name, exact: true }).click()
const colour = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Our colours' }).getByRole('button', { name, exact: true }).click()
/** A full red box over the middle of the paper. */
async function redBox(page: Page, { drag }: Pick<Awaited<ReturnType<typeof paperOf>>, 'drag'>) {
  await tool(page, 'Box')
  await page.getByRole('radio', { name: 'Full', exact: true }).click()
  await colour(page, 'Red')
  await drag([14, 14], [50, 50])
}
async function drawIt(page: Page, bothSides = false) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Draw it' }).click()
  // On at first. Most tests here look at single strokes.
  const both = page.getByRole('button', { name: 'Both sides' })
  await expect(both).toHaveAttribute('aria-pressed', 'true')
  if (!bothSides) await both.click()
  return paperOf(page)
}

/** What is seen on the paper, as red, green, blue: from a picture of the page itself. */
async function seen(page: Page, at: { x: number; y: number }): Promise<number[]> {
  const png = await page.screenshot({
    clip: { x: Math.round(at.x) - 1, y: Math.round(at.y) - 1, width: 3, height: 3 },
  })
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const pen = new OffscreenCanvas(3, 3).getContext('2d')!
    pen.drawImage(image, 0, 0)
    return [...pen.getImageData(1, 1, 1, 1).data.slice(0, 3)]
  }, png.toString('base64'))
}
const looksLike = (page: Page, at: { x: number; y: number }, colour: readonly number[]) =>
  expect
    .poll(
      async () => {
        const found = await seen(page, at)
        return Math.max(...found.map((part, i) => Math.abs(part - colour[i]!)))
      },
      { message: `${colour} at ${at.x}, ${at.y}` },
    )
    .toBeLessThan(12)
const INK = [28, 22, 38]
const RED = [212, 96, 70]
const YELLOW = [249, 203, 75]
const GREEN = [69, 169, 131]
const WHITE = [255, 255, 255]
const isPaper = (page: Page, at: { x: number; y: number }) =>
  expect.poll(async () => Math.min(...(await seen(page, at)))).toBeGreaterThan(190)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')

test('a character of one’s own, drawn with the mouse, walks in the game', async ({ page }) => {
  await begin(page, 'From above')
  const { drag, click } = await drawIt(page)
  await shot(page, 'empty')
  await page.getByRole('textbox', { name: 'Name' }).fill('Pip')
  // Head, ears, body, arms and legs, as a child would.
  await tool(page, 'Circle')
  await drag([17, 8], [47, 34])
  await tool(page, 'Brush')
  await drag([20, 14], [16, 3], [27, 9])
  await drag([44, 14], [48, 3], [37, 9])
  await drag([24, 33], [21, 50], [43, 50], [40, 33])
  await drag([23, 36], [10, 42], [12, 51], [22, 48])
  await drag([41, 36], [54, 42], [52, 51], [42, 48])
  await drag([25, 50], [25, 59], [31, 59], [31, 50])
  await drag([33, 50], [33, 59], [39, 59], [39, 50])
  await tool(page, 'Fill')
  await colour(page, 'Yellow')
  await click(32, 28)
  await click(20, 8)
  await click(44, 8)
  await colour(page, 'Red')
  await click(32, 42)
  await click(16, 45)
  await click(48, 45)
  await colour(page, 'Blue')
  await click(28, 56)
  await click(36, 56)
  await tool(page, 'Brush')
  await colour(page, 'Ink, dark')
  await click(27, 20)
  await click(37, 20)
  await drag([28, 27], [32, 30], [36, 27])
  await shot(page, 'drawn')
  await page.getByRole('button', { name: 'Make it walk' }).click()
  await expect(page.getByRole('button', { name: 'Frame 2 of 2' })).toHaveAttribute('aria-pressed', 'true')
  await shot(page, 'walk')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Use Pip instead of Crab' }).click()
  await expect(page.getByRole('button', { name: /^Crab/ })).toHaveCount(0)
  await page.waitForTimeout(300)
  await shot(page, 'instead')
  await page.getByRole('button', { name: /^Play/ }).click()
  const game = page.frameLocator('iframe').locator('canvas').first()
  await expect(game).toBeVisible()
  const box = (await game.boundingBox())!
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  /** Is there anything yellow, as Pip's head is and the grass is not, in this half of the game? */
  const pipIn = async (from: number, to: number) => {
    const clip = { x: box.x + box.width * from, y: box.y, width: box.width * (to - from), height: box.height }
    const png = (await page.screenshot({ clip })).toString('base64')
    return page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      pen.drawImage(image, 0, 0)
      const { data } = pen.getImageData(0, 0, image.width, image.height)
      let n = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i]! > 235 && data[i + 1]! > 180 && data[i + 2]! < 110) n++
      return n
    }, png)
  }
  await expect.poll(() => pipIn(0.4, 0.6)).toBeGreaterThan(100)
  await page.mouse.click(middle.x, middle.y)
  await page.keyboard.down('ArrowRight')
  await expect.poll(() => pipIn(0.7, 1)).toBeGreaterThan(100)
  await shot(page, 'game')
  await page.keyboard.up('ArrowRight')
  expect(await pipIn(0, 0.5)).toBe(0)
})

test('strokes are seen, undone one by one, and there after leaving and coming back', async ({ page }) => {
  await begin(page, 'Empty')
  let { drag, place, click } = await drawIt(page)
  await drag([10, 20], [54, 20])
  await looksLike(page, await place(32, 20), INK)
  await colour(page, 'Red')
  // It is seen under the hand, before the button is let go.
  const [from, to] = [await place(10, 40), await place(54, 40)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await looksLike(page, await place(32, 40), RED)
  await page.mouse.up()
  await looksLike(page, await place(32, 40), RED)
  await undo(page)
  await isPaper(page, await place(32, 40))
  await looksLike(page, await place(32, 20), INK)
  await page.getByRole('button', { name: /^Redo/ }).click()
  await looksLike(page, await place(32, 40), RED)
  await tool(page, 'Rubber')
  await drag([32, 10], [32, 60])
  await isPaper(page, await place(32, 20))
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
  await page.reload()
  await page
    .getByRole('button', { name: /^My drawing/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Change the picture' }).click()
  ;({ drag, place, click } = await paperOf(page))
  await looksLike(page, await place(20, 20), INK)
  await looksLike(page, await place(20, 40), RED)
  await isPaper(page, await place(32, 40))
  await tool(page, 'Pick')
  await click(20, 40)
  await drag([10, 55], [54, 55])
  await looksLike(page, await place(32, 55), RED)
})

test('a drawing in which nothing was drawn leaves nothing behind', async ({ page }) => {
  await begin(page, 'Empty')
  await drawIt(page)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^My drawing/ })).toHaveCount(0)
})

test('ten strokes make a character: full shapes, dark lines, both sides', async ({ page }) => {
  await begin(page, 'From above')
  const { drag, click, place } = await drawIt(page, true)
  await expect(page.getByText('One eye makes two')).toBeVisible()
  await page.getByRole('textbox', { name: 'Name' }).fill('Pip')
  const radio = (name: string) => page.getByRole('radio', { name, exact: true })
  await tool(page, 'Circle')
  await expect(radio('Full, with a dark line')).toBeChecked()
  await colour(page, 'Green')
  // Begun and ended beside the middle: it is one body all the same, as wide on both sides.
  await drag([12, 14], [47, 57])
  await looksLike(page, await place(32, 36), GREEN)
  await looksLike(page, await place(12, 35.5), INK)
  await looksLike(page, await place(52, 35.5), INK)
  // No second line, where the other side of a crooked one would be.
  await looksLike(page, await place(17, 35.5), GREEN)
  await colour(page, 'White, light')
  await drag([19, 20], [30, 34])
  await looksLike(page, await place(40, 24), WHITE)
  await tool(page, 'Brush')
  await colour(page, 'Ink, dark')
  await page.getByRole('radio', { name: 'Thick' }).click()
  await click(26, 28)
  await page.getByRole('radio', { name: 'Middle' }).click()
  await colour(page, 'White, light')
  // Begun on the dark line, it lies over it.
  await click(24.7, 26.5)
  await looksLike(page, await place(24.7, 26.5), WHITE)
  await colour(page, 'Ink, dark')
  await drag([25, 41], [28, 44], [32, 45])
  await page.getByRole('radio', { name: 'Thick' }).click()
  await colour(page, 'Pink')
  await click(18, 38)
  await colour(page, 'Green, light')
  await drag([26, 49], [32, 51])
  await tool(page, 'Circle')
  await page.getByRole('radio', { name: 'Middle' }).click()
  await colour(page, 'Orange')
  await drag([18, 53], [30, 62])
  await tool(page, 'Line')
  await colour(page, 'Ink, dark')
  await drag([26, 15], [21, 7])
  await tool(page, 'Circle')
  await colour(page, 'Yellow')
  await drag([16, 2], [25, 10])
  await page.mouse.move(5, 5)
  await shot(page, 'ten-strokes')
  await page.getByRole('button', { name: 'Make it walk' }).click()
  await expect(page.getByRole('button', { name: 'Frame 2 of 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Use Pip instead of Crab' }).click()
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.frameLocator('iframe').locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(800)
  await shot(page, 'ten-strokes-game')
})

test('colour goes under a dark line, but over it if begun on it', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  await drag([6, 32], [58, 32])
  await colour(page, 'Red')
  await page.getByRole('radio', { name: 'Thick' }).click()
  await drag([20, 16], [20, 48])
  await looksLike(page, await place(20, 24), RED)
  await looksLike(page, await place(20, 40), RED)
  await looksLike(page, await place(20, 32), INK)
  await drag([44, 32], [44, 48])
  await looksLike(page, await place(44, 32), RED)
})

test('what the edge of the paper cut off is there again on larger paper', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  const offer = page.getByRole('button', { name: 'Make the paper larger' })
  await tool(page, 'Circle')
  await drag([12, 20], [52, 60])
  await expect(offer).toHaveCount(0)
  await undo(page)
  await drag([12, 24], [52, 74])
  await expect(page.getByText('The edge of the paper cut that off.')).toBeVisible()
  await shot(page, 'cut-off')
  // The next stroke, or Undo, is about something else.
  await undo(page)
  await expect(offer).toHaveCount(0)
  await drag([12, 24], [52, 74])
  await expect(offer).toBeVisible()
  await drag([26, 34], [38, 46])
  await expect(offer).toHaveCount(0)
  await undo(page)
  await undo(page)
  await drag([12, 24], [52, 74])
  await offer.click()
  await expect(page.getByText('64 × 96 in the game')).toBeVisible()
  await expect(offer).toHaveCount(0)
  await page.mouse.move(5, 5)
  // The paper is fitted anew: 96 units are as high as 64 were, and the middle is where it was.
  const box = (await page.getByRole('application', { name: /^Paper/ }).boundingBox())!
  const zoom = Math.min((box.width - 40) / 64, (box.height - 40) / 96)
  const middle = await place(32, 32)
  await looksLike(page, { x: middle.x, y: middle.y + (74 - 32) * zoom }, INK)
  await looksLike(page, { x: middle.x, y: middle.y + (60 - 32) * zoom }, YELLOW)
  await shot(page, 'larger')
  // One step in Undo: back to the smaller paper, with the stroke as it was cut.
  await undo(page)
  await expect(page.getByText('64 × 64 in the game')).toBeVisible()
  await looksLike(page, await place(32, 60), YELLOW)
  // The brush, too.
  await tool(page, 'Brush')
  await colour(page, 'Red')
  await drag([50, 10], [70, 10])
  await offer.click()
  await expect(page.getByText('96 × 64 in the game')).toBeVisible()
  await page.mouse.move(5, 5)
  const wide = (box.width - 40) / 96
  await looksLike(page, { x: middle.x + (66 - 32) * wide, y: middle.y + (10 - 32) * wide }, RED)
  await isPaper(page, { x: middle.x + (44 - 32) * wide, y: middle.y + (10 - 32) * wide })
})

test('Both sides is on in a new drawing, and off for a picture that is there', async ({ page }) => {
  const { details } = await begin(page, 'Empty')
  const both = page.getByRole('button', { name: 'Both sides' })
  const paper = await drawIt(page, true)
  await paper.click(10, 10)
  await looksLike(page, await paper.place(54, 10), INK)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'My drawing', exact: true }).click()
  await details.getByRole('button', { name: 'Change the picture' }).click()
  await expect(both).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Done' }).click()
  // Whoever turns it off in one drawing has it off in the next.
  await drawIt(page)
  await paper.click(10, 10)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Draw it' }).click()
  await expect(both).toHaveAttribute('aria-pressed', 'false')
})

for (const colorScheme of ['light', 'dark'] as const)
  test(`white and dark can both be seen in the small pictures, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await begin(page, 'Empty')
    const paper = await drawIt(page)
    await tool(page, 'Box')
    await page.getByRole('radio', { name: 'Full', exact: true }).click()
    await colour(page, 'White, light')
    await paper.drag([4, 4], [24, 60])
    await colour(page, 'Ink, dark')
    await paper.drag([40, 4], [60, 60])
    await page.getByRole('button', { name: 'Add a frame' }).click()
    const light = ([r, g, b]: number[]) => {
      const [x, y, z] = [r!, g!, b!].map((n) =>
        n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4,
      )
      return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!
    }
    const ratio = (a: number[], b: number[]) => {
      const [x, y] = [light(a), light(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    const things = page.locator('.portrait img')
    const small = page.getByRole('button', { name: 'Frame 1 of 2' })
    await expect(things.first()).toBeVisible()
    for (const picture of [things.first(), small]) {
      const { x, y, width, height } = (await picture.boundingBox())!
      await expect
        .poll(async () => (await seen(page, { x: x + width * 0.3, y: y + height / 2 }))[2])
        .toBeGreaterThan(240)
      const behind = await seen(page, { x: x + width / 2, y: y + height / 2 })
      expect(ratio(behind, WHITE)).toBeGreaterThan(1.4)
      expect(ratio(behind, INK)).toBeGreaterThan(3)
    }
    await shot(page, `small-${colorScheme}`)
  })

test('Both sides draws a mirror picture', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place, click } = await drawIt(page)
  await page.getByRole('button', { name: 'Both sides' }).click()
  await drag([32, 8], [12, 12], [10, 50], [32, 56])
  await looksLike(page, await place(10.9, 34), INK)
  await looksLike(page, await place(53.1, 34), INK)
  await tool(page, 'Fill')
  await colour(page, 'Yellow')
  await click(24, 34)
  await looksLike(page, await place(40, 34), YELLOW)
  await isPaper(page, await place(3, 60))
  await shot(page, 'both')
})

for (const colorScheme of ['light', 'dark'] as const)
  test(`every control has a name, a size and contrast, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await begin(page, 'Empty')
    const { drag } = await drawIt(page)
    expect(await faults(page), 'empty').toEqual([])
    await tool(page, 'Box')
    await drag([20, 10], [40, 50])
    await page.getByRole('button', { name: 'Make it walk' }).click()
    await expect(page.getByRole('button', { name: 'Frame 2 of 2' })).toBeVisible()
    expect(await faults(page), 'two frames').toEqual([])
    await page.getByRole('radio', { name: 'Shape' }).click()
    expect(await faults(page), 'the shape').toEqual([])
    await page.getByRole('button', { name: 'Speed' }).click()
    await expect(page.getByRole('textbox', { name: 'Pictures a second' })).toBeVisible()
    expect(await faults(page), 'how it moves').toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '64 × 64 in the game' }).click()
    await expect(page.getByRole('textbox', { name: 'Wide' })).toBeVisible()
    expect(await faults(page), 'the size of the paper').toEqual([])
    await page.keyboard.press('Escape')
    await shot(page, `access-${colorScheme}`)
    await page.setViewportSize({ width: 800, height: 720 })
    await shot(page, `narrow-${colorScheme}`)
    // Nothing is cut off at the right in a narrow window.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      0,
    )
    await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })
  })

test('pixels are whole squares', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  await page.getByRole('radio', { name: 'Pixels' }).click()
  await expect(page.getByText('32 × 32 in the game')).toBeVisible()
  await page.getByRole('radio', { name: 'Thin' }).click()
  // The paper is as large as before, with half as many units.
  await drag([20.8, 20.8], [40.8, 20.8])
  await page.mouse.move(5, 5)
  await looksLike(page, await place(30.8, 20.8), INK)
  await isPaper(page, await place(30.8, 23.4))
  // One click is one square with sharp corners.
  const dot = await place(21, 41)
  await page.mouse.click(dot.x, dot.y)
  await page.mouse.move(5, 5)
  for (const [x, y] of [
    [20.4, 40.4],
    [21.6, 40.4],
    [20.4, 41.6],
    [21.6, 41.6],
  ] as const)
    await looksLike(page, await place(x, y), INK)
  await isPaper(page, await place(19.5, 41))
  await isPaper(page, await place(22.5, 41))
  await expect(page.getByRole('radio', { name: 'Pixels' })).toHaveCount(0)
  await shot(page, 'pixels')
})

test('with keys alone: a box, filled, moved and undone', async ({ page }) => {
  await begin(page, 'Empty')
  const { paper, place } = await drawIt(page, true)
  await expect(paper).toBeFocused()
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key)
  }
  await press('m')
  await expect(page.getByRole('button', { name: 'Both sides' })).toHaveAttribute('aria-pressed', 'false')
  await press('r')
  await page.getByRole('radio', { name: 'Only a line' }).press(' ')
  await paper.focus()
  await press('Shift+ArrowLeft', 2)
  await press('Shift+ArrowUp', 2)
  await press(' ')
  await press('Shift+ArrowRight', 3)
  await press('Shift+ArrowDown', 3)
  await press(' ')
  await press('f')
  await press('Shift+ArrowLeft')
  await press('Shift+ArrowUp')
  await press('Enter')
  await looksLike(page, await place(16, 24), INK)
  await looksLike(page, await place(24, 24), YELLOW)
  await press('ControlOrMeta+a')
  await press('Shift+ArrowRight')
  await isPaper(page, await place(17, 24))
  await looksLike(page, await place(44, 24), YELLOW)
  await press('ControlOrMeta+z')
  await looksLike(page, await place(17, 24), INK)
})

test('the picture of a ready-made Thing is changed, and its Copies with it', async ({ page }) => {
  const { click, at, details, floor } = await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Crab', exact: true }).click()
  await click(320, 180)
  // Beside a line of the grid.
  const middle = await at(328, 184)
  await page.getByRole('button', { name: 'Crab', exact: true }).click()
  await details.getByRole('button', { name: 'Change the picture' }).click()
  const paper = await paperOf(page)
  await redBox(page, paper)
  await looksLike(page, await paper.place(32, 32), RED)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(floor).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo: draw on Crab' })).toBeVisible()
  await page.mouse.move(5, 5)
  await looksLike(page, middle, RED)
})

test('a picture from the computer can be drawn on afterwards', async ({ page }) => {
  const { details } = await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const spot = { name: 'spot.png', mimeType: 'image/png', buffer: Buffer.from(await scan(page)) }
  await page.getByLabel('Picture files').setInputFiles([spot])
  await page.getByRole('button', { name: 'spot', exact: true }).click()
  await details.getByRole('button', { name: 'Change the picture' }).click()
  const paper = (await page.getByRole('application', { name: /^Paper/ }).boundingBox())!
  const middle = { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }
  await looksLike(page, middle, RED)
  await page.mouse.move(middle.x - 20, middle.y)
  await page.mouse.down()
  await page.mouse.move(middle.x + 20, middle.y, { steps: 5 })
  await page.mouse.up()
  await page.mouse.move(5, 5)
  await looksLike(page, middle, INK)
  await expect(page.getByRole('button', { name: 'Undo: draw on spot' })).toBeVisible()
})

test('in an isometric scene a drawing stands on the ground', async ({ page }) => {
  const { floor } = await begin(page, 'Isometric')
  const paper = await drawIt(page)
  await redBox(page, paper)
  await page.getByRole('radio', { name: 'Shape' }).click()
  await expect(page.getByText('the shape lies on the ground')).toBeVisible()
  await shot(page, 'isometric')
  await page.getByRole('button', { name: 'Done' }).click()
  // In front of the crab. The strip over the Stage goes with the click, so the place is asked for again.
  await expect(page.getByRole('button', { name: 'Use My drawing instead of Crab' })).toBeVisible()
  const inFront = async () => {
    const box = (await floor.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 + 70 }
  }
  const clicked = await inFront()
  await page.mouse.click(clicked.x, clicked.y)
  await expect(page.getByRole('button', { name: 'Use My drawing instead of Crab' })).toHaveCount(0)
  const foot = await inFront()
  await page.mouse.move(5, 5)
  await shot(page, 'isometric-placed')
  // It stands above the place that was clicked, and does not lie round it.
  await looksLike(page, { x: foot.x + 5, y: foot.y - 12 }, RED)
  await expect.poll(async () => (await seen(page, { x: foot.x + 5, y: foot.y + 8 }))[1]).toBeGreaterThan(130)
})

async function wall(page: Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(3000, 1500)
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#d46046'
    pen.fillRect(0, 0, 3000, 1500)
    return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()))
  })
  return { name: 'wall.png', mimeType: 'image/png', buffer: Buffer.from(bytes) }
}
test('on a slow computer nothing that is said goes away with the stroke that comes after it', async ({
  page,
}) => {
  await begin(page, 'From above')
  const paper = await drawIt(page)
  // Every drawing takes a while to be stored: first its name is worked out from its bytes.
  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    crypto.subtle.digest = async (...all) => {
      await new Promise((done) => setTimeout(done, 700))
      return digest(...all)
    }
  })
  await page.getByLabel('Picture to draw on').setInputFiles(await wall(page))
  await expect(page.getByText('512 × 256 in the game')).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByText(/^wall.png was very large/)).toBeVisible()
  await undo(page)
  await expect(page.getByText('64 × 64 in the game')).toBeVisible()
  await redBox(page, paper)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('button', { name: /^Use .+ instead of Crab$/ })).toBeVisible()
})

test('a very large picture is made to fit, and the maker is told', async ({ page }) => {
  await begin(page, 'Empty')
  await drawIt(page)
  await page.getByLabel('Picture to draw on').setInputFiles(await wall(page))
  await expect(page.getByText('512 × 256 in the game')).toBeVisible()
  await expect(page.getByText(/^wall.png was very large, so it is now 512 on its longer side/)).toBeVisible()
})

test('frames: a copy, its own strokes, order and the small picture', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  await drag([10, 20], [54, 20])
  await page.getByRole('button', { name: 'Add a frame' }).click()
  await colour(page, 'Red')
  await drag([10, 44], [54, 44])
  await looksLike(page, await place(32, 44), RED)
  await page.getByRole('button', { name: 'Frame 1 of 2' }).click()
  await isPaper(page, await place(32, 44))
  await looksLike(page, await place(32, 20), INK)
  // The small picture runs: both of its frames come by.
  const small = page.locator('.look-preview canvas')
  for (const n of ['1', '2', '1']) await expect(small).toHaveAttribute('data-frame', n)
  await page.getByRole('button', { name: 'Frame 1', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Move later' }).click()
  await page.getByRole('button', { name: 'Frame 1 of 2' }).click()
  await looksLike(page, await place(32, 44), RED)
  await page.getByRole('button', { name: 'Frame 1', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete this frame' }).click()
  await expect(page.getByRole('button', { name: 'Make it walk' })).toBeVisible()
  await isPaper(page, await place(32, 44))
})

test('only while it moves: two rules, one Undo, and the game', async ({ page }) => {
  test.setTimeout(120_000)
  await begin(page, 'From above')
  const paper = await drawIt(page)
  await page.getByRole('textbox', { name: 'Name' }).fill('Pip')
  await redBox(page, paper)
  await page.getByRole('button', { name: 'Add a frame' }).click()
  await colour(page, 'Yellow')
  await paper.drag([14, 14], [50, 50])
  await looksLike(page, await paper.place(32, 32), YELLOW)
  const only = page.getByRole('checkbox', { name: 'Only while it moves' })
  const section = page.getByRole('button', { name: /^Pip walks/ })
  await expect(only).not.toBeChecked()
  await expect(page.getByText('Adds two rules')).toBeVisible()
  // The box itself is not drawn by the browser, so its words are pressed.
  await page.getByText('Only while it moves', { exact: true }).click()
  await expect(only).toBeChecked()
  await expect(section).toBeVisible()
  // It comes folded, and says inside why it is there.
  await expect(section).toHaveAttribute('aria-expanded', 'false')
  await section.click()
  await expect(page.getByText(/came with the walk of Pip: its walking pictures show/)).toBeVisible()
  await shot(page, 'only-moving')
  await undo(page)
  await expect(only).not.toBeChecked()
  await expect(section).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Frame 2 of 2' })).toBeVisible()
  await page.getByText('Only while it moves', { exact: true }).click()
  await expect(only).toBeChecked()
  await page.getByText('Only while it moves', { exact: true }).click()
  await expect(only).not.toBeChecked()
  await expect(section).toHaveCount(0)
  await page.getByText('Only while it moves', { exact: true }).click()
  await expect(section).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Use Pip instead of Crab' }).click()
  await page.getByRole('button', { name: /^Play/ }).click()
  const game = page.frameLocator('iframe').locator('canvas').first()
  await expect(game).toBeVisible()
  /** Which of the two colours the whole game shows, in some pictures of it one after another. */
  const shown = async (times: number) => {
    const found = new Set<string>()
    for (let n = 0; n < times; n++) {
      const png = (await game.screenshot()).toString('base64')
      const [red, yellow] = await page.evaluate(
        async ({ base64, colours }) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
          pen.drawImage(image, 0, 0)
          const { data } = pen.getImageData(0, 0, image.width, image.height)
          return colours.map((colour) => {
            let count = 0
            for (let i = 0; i < data.length; i += 4)
              if (colour.every((part, k) => Math.abs(data[i + k]! - part) < 8)) count++
            return count
          })
        },
        { base64: png, colours: [RED, YELLOW] },
      )
      if (red! > 200) found.add('red')
      if (yellow! > 200) found.add('yellow')
    }
    return [...found].sort()
  }
  // Several pictures of the game in a row take seconds on a slow computer.
  const SLOWLY = { timeout: 30_000 }
  await expect.poll(() => shown(1), SLOWLY).toEqual(['red'])
  expect(await shown(12)).toEqual(['red'])
  const box = (await game.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  // On a slow computer it is at the wall, and stands, before the first picture is taken: so it turns round.
  let way = 'ArrowLeft'
  const turned = async () => {
    await page.keyboard.up(way)
    way = way === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(way)
    return shown(2)
  }
  await expect.poll(turned, SLOWLY).toContain('yellow')
  await page.keyboard.up(way)
  await expect.poll(() => shown(6), SLOWLY).toEqual(['red'])
})

test('the shape follows the drawing, and can be dragged', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  await tool(page, 'Box')
  await drag([20, 10], [40, 50])
  await page.getByRole('radio', { name: 'Shape' }).click()
  const whole = page.getByRole('button', { name: 'The shape it touches with' })
  const boxOf = async () => (await whole.boundingBox())!
  const [a, b] = [await place(18.75, 8.75), await place(41.25, 51.25)]
  const near = async (left: number, right: number, top: number, bottom: number) => {
    const unit = (b.x - a.x) / 22.5
    await expect
      .poll(async () => {
        const { x, y, width, height } = await boxOf()
        return (
          Math.max(
            Math.abs(x - left),
            Math.abs(x + width - right),
            Math.abs(y - top),
            Math.abs(y + height - bottom),
          ) / unit
        )
      })
      .toBeLessThan(1.5)
  }
  await near(a.x, b.x, a.y, b.y)
  await shot(page, 'shape')
  const corner = (await page.getByRole('button', { name: 'Bottom right corner of the shape' }).boundingBox())!
  await page.mouse.move(corner.x + 8, corner.y + 8)
  await page.mouse.down()
  const to = await place(56, 60)
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
  await near(a.x, to.x, a.y, to.y)
  await page.getByRole('button', { name: 'Fit to drawing' }).click()
  await near(a.x, b.x, a.y, b.y)
})

/** A scan: a red spot with a dark line on white paper. */
const scan = (page: Page) =>
  page.evaluate(async () => {
    const canvas = new OffscreenCanvas(200, 200)
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#ffffff'
    pen.fillRect(0, 0, 200, 200)
    pen.fillStyle = '#d46046'
    pen.strokeStyle = '#1c1626'
    pen.lineWidth = 12
    pen.beginPath()
    pen.arc(100, 100, 60, 0, 7)
    pen.fill()
    pen.stroke()
    const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
    return Array.from(bytes)
  })
test('a picture from a file: its white background goes, and it is drawn on', async ({ page }) => {
  await begin(page, 'Empty')
  await drawIt(page)
  const bytes = Buffer.from(await scan(page))
  await page
    .getByLabel('Picture to draw on')
    .setInputFiles({ name: 'red_spot.png', mimeType: 'image/png', buffer: bytes })
  await expect(page.getByText('50 × 50 in the game')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('red spot')
  await page.getByRole('button', { name: 'Make the background see-through' }).click()
  await expect(page.getByRole('button', { name: 'Make the background see-through' })).toHaveCount(0)
  const paper = (await page.getByRole('application', { name: /^Paper/ }).boundingBox())!
  const middle = { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }
  await looksLike(page, middle, RED)
  // The squares of the see-through paper show in the corner: two shades of them.
  const zoom = Math.min(paper.width, paper.height) - 40
  const corner = { x: middle.x - zoom / 2 + 6, y: middle.y - zoom / 2 + 6 }
  const [one, two] = [await seen(page, corner), await seen(page, { x: corner.x + 12, y: corner.y })]
  expect(one).not.toEqual(two)
  await page.mouse.move(middle.x - 20, middle.y)
  await page.mouse.down()
  await page.mouse.move(middle.x + 20, middle.y, { steps: 5 })
  await page.mouse.up()
  await looksLike(page, middle, INK)
  await shot(page, 'brought')
})
test('what belongs together is one step in Undo, and the drawing stays open', async ({ page }) => {
  await begin(page, 'From above')
  const paper = await drawIt(page)
  const name = page.getByRole('textbox', { name: 'Name' })
  const size = (words: string) => expect(page.getByText(`${words} in the game`)).toBeVisible()
  const open = page.getByRole('region', { name: /^Drawing of/ })
  // A picture and the name that the Thing gets from it.
  const spot = { name: 'red_spot.png', mimeType: 'image/png', buffer: Buffer.from(await scan(page)) }
  await page.getByLabel('Picture to draw on').setInputFiles(spot)
  await expect(name).toHaveValue('red spot')
  await size('50 × 50')
  await page.getByRole('button', { name: 'Undo: bring a picture into My drawing' }).click()
  await expect(name).toHaveValue('My drawing')
  await size('64 × 64')
  await expect(open).toBeVisible()
  await page.getByRole('button', { name: 'Redo: bring a picture into My drawing' }).click()
  await expect(name).toHaveValue('red spot')
  await size('50 × 50')
  await page.getByRole('button', { name: /^Undo/ }).first().click()
  // A name that is typed over the drawing.
  await name.fill('Pip')
  await name.press('Enter')
  await page.getByRole('button', { name: 'Undo: rename My drawing to Pip' }).click()
  await expect(name).toHaveValue('My drawing')
  await expect(open).toBeVisible()
  // The walk.
  await redBox(page, paper)
  await page.getByRole('button', { name: 'Make it walk' }).click()
  await expect(page.getByRole('button', { name: 'Frame 2 of 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo: make My drawing walk' }).click()
  await expect(page.getByRole('button', { name: 'Make it walk' })).toBeVisible()
  await expect(open).toBeVisible()
  // The new character in place of the old: both are there again.
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Use My drawing instead of Crab' }).click()
  await expect(page.getByRole('button', { name: 'Crab', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo: use My drawing instead of Crab' }).click()
  await expect(page.getByRole('button', { name: 'Crab', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'My drawing', exact: true })).toBeVisible()
})

test('a picture dropped or pasted on a drawing lies on it, to be moved', async ({ page }) => {
  await begin(page, 'Empty')
  const { paper, drag, place } = await drawIt(page)
  await drag([4, 4], [60, 4])
  const bytes = await scan(page)
  for (const kind of ['drop', 'paste'] as const) {
    await paper.evaluate(
      (element, given) => {
        const data = new DataTransfer()
        data.items.add(new File([new Uint8Array(given.bytes)], 'spot.png', { type: 'image/png' }))
        const event = new Event(given.kind, { bubbles: true, cancelable: true })
        // Firefox lets no page make a clipboard of its own, so it is put on the event.
        Object.defineProperty(event, given.kind === 'drop' ? 'dataTransfer' : 'clipboardData', {
          value: data,
        })
        element.dispatchEvent(event)
      },
      { bytes, kind },
    )
    await looksLike(page, await place(32, 32), RED)
    await looksLike(page, await place(32, 4), INK)
    await expect(page.getByRole('button', { name: /^spot/ })).toHaveCount(0)
    await undo(page)
    await isPaper(page, await place(32, 32))
  }
})
test('copy and paste a part of the drawing', async ({ page }) => {
  await begin(page, 'Empty')
  const { drag, place } = await drawIt(page)
  await drag([8, 10], [20, 10])
  await tool(page, 'Move')
  await drag([4, 4], [26, 16])
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await looksLike(page, await place(31, 32), INK)
  await looksLike(page, await place(14, 10), INK)
  await page.keyboard.press('Delete')
  await isPaper(page, await place(31, 32))
})

test.describe('fingers and pen', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'Only Chromium lets a test press with fingers and pen',
  )

  test('one finger draws, and two move and enlarge the paper without a mark', async ({ page }) => {
    await begin(page, 'Empty')
    const { place } = await drawIt(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: [number, number][]) => {
      const points = await Promise.all(at.map(async ([x, y], id) => ({ ...(await place(x, y)), id })))
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    }
    await touch('touchStart', [10, 20])
    for (const x of [20, 30, 40, 54]) await touch('touchMove', [x, 20])
    await touch('touchEnd')
    await looksLike(page, await place(32, 20), INK)
    await touch('touchStart', [10, 40])
    await touch('touchMove', [20, 40])
    await touch('touchStart', [10, 40], [30, 40])
    await touch('touchMove', [5, 40], [45, 40])
    await touch('touchEnd')
    await expect(page.getByRole('button', { name: 'Show the whole drawing' })).not.toHaveText('600%')
    await page.getByRole('button', { name: 'Show the whole drawing' }).click()
    await isPaper(page, await place(14, 40))
    await looksLike(page, await place(32, 20), INK)
    await undo(page)
    await isPaper(page, await place(32, 20))
  })
  test('a pen draws thicker when pressed harder', async ({ page }) => {
    await begin(page, 'Empty')
    const { place } = await drawIt(page)
    const cdp = await page.context().newCDPSession(page)
    const line = async (y: number, force: number) => {
      const send = async (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number) =>
        cdp.send('Input.dispatchMouseEvent', {
          ...{ type, ...(await place(x, y)), button: 'left', buttons: 1, clickCount: 1 },
          ...{ pointerType: 'pen', force },
        })
      await send('mousePressed', 10)
      for (const x of [20, 30, 40, 54]) await send('mouseMoved', x)
      await send('mouseReleased', 54)
    }
    await line(20, 0.1)
    await line(40, 1)
    await looksLike(page, await place(32, 20), INK)
    await looksLike(page, await place(32, 41.6), INK)
    await isPaper(page, await place(32, 21.6))
  })
})
