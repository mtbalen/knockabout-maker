// Home while the browser is slow to answer: nothing that is pressed may be lost.
import { begin, inARow } from './bench.ts'
import { expect, type Page, test } from './test.ts'

/** The database answers only after `answer()`. */
async function slowStorage(page: Page) {
  await page.addInitScript(() => {
    let answer = () => {}
    const waits = new Promise<void>((done) => {
      answer = done
    })
    Object.assign(window, { answer })
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...from) {
      const request = open.apply(this, from)
      const listen = request.addEventListener.bind(request) as (
        kind: string,
        run: (event: Event) => void,
      ) => void
      request.addEventListener = (kind: string, run: unknown) =>
        listen(kind, (event) => void waits.then(() => (run as (event: Event) => void)(event)))
      return request
    }
  })
  return { answer: () => page.evaluate(() => (window as unknown as { answer(): void }).answer()) }
}
const stage = (page: Page) => page.getByRole('application')

test('a card does not move when the list of games comes late, so a slow click counts', async ({ page }) => {
  const { answer } = await slowStorage(page)
  await page.goto('/')
  await expect(page.getByText('Looking for your games…')).toBeVisible()
  const open = page.getByRole('button', { name: 'Open the sample Moth Supper' })
  await expect(open).toBeVisible()
  // It is below: the page scrolls there first.
  await open.hover()
  const before = await open.boundingBox()
  await page.mouse.down()
  await answer()
  await page.waitForTimeout(300)
  // This browser answers that it stores nothing: that is said, and under the cards.
  await expect(page.getByText('not letting Knockabout store anything')).toBeVisible()
  expect(await open.boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect(stage(page)).toBeVisible()
})

test('a key pressed while a game is being looked for is not lost, and the page says it is busy', async ({
  page,
}) => {
  const { answer } = await slowStorage(page)
  await page.goto('/#/p_gone')
  const empty = page.getByRole('button', { name: 'Nothing yet' })
  await expect(empty).toBeVisible()
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true')
  await empty.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Opening…')).toBeVisible()
  await expect(empty).toBeFocused()
  await answer()
  await expect(stage(page)).toBeVisible()
})

test('games you have come first, and coming late they go last', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nothing yet' }).click()
  await expect(stage(page)).toBeVisible()
  const top = async (on: Page, name: string) =>
    (await on.getByRole('heading', { name }).boundingBox())?.y ?? 0
  const quick = await context.newPage()
  await quick.goto('/')
  await expect(quick.getByRole('heading', { name: 'Carry on' })).toBeVisible()
  expect(await top(quick, 'Carry on')).toBeLessThan(await top(quick, 'Start your own'))
  const late = await context.newPage()
  const { answer } = await slowStorage(late)
  await late.goto('/')
  await expect(late.getByRole('heading', { name: 'Start your own' })).toBeVisible()
  const place = await top(late, 'Start your own')
  await answer()
  await expect(late.getByRole('heading', { name: 'Carry on' })).toBeVisible()
  expect(await top(late, 'Start your own')).toBe(place)
})

/** How many colours the picture on the first card has, of 4 x 4 x 4. Null: there is none. */
const coloursOnCard = (page: Page) =>
  page.evaluate(async () => {
    const image = document.querySelector<HTMLImageElement>('.mine .card .picture img')
    if (!image) return null
    await image.decode()
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: image.naturalWidth, height: image.naturalHeight })
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    pen.drawImage(image, 0, 0)
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height)
    const seen = new Set<number>()
    for (let i = 0; i < data.length; i += 4)
      seen.add(((data[i] ?? 0) >> 6) * 16 + ((data[i + 1] ?? 0) >> 6) * 4 + ((data[i + 2] ?? 0) >> 6))
    return seen.size
  })

for (const size of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
])
  test(`Home at ${size.width} x ${size.height}: a game, what this is, the first lesson and the starts, all in sight`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await page.goto('/')
    const words = page.getByText('Make your own games.')
    await expect(words).toBeVisible()
    const inSight = async (each: ReturnType<Page['locator']>) => {
      const box = await each.boundingBox()
      expect(box?.y).toBeGreaterThan(0)
      expect((box?.y ?? 0) + (box?.height ?? size.height)).toBeLessThanOrEqual(size.height)
    }
    await inSight(page.locator('.big-game'))
    await inSight(page.getByRole('button', { name: 'Make your first game' }))
    await inSight(page.locator('.more ul'))
    for (const card of await page.locator('.starts li').all()) await inSight(card)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home-${size.width}.png` })
    // With a game of their own, that comes first, then the starts.
    await page.getByRole('button', { name: 'Nothing yet' }).click()
    await expect(stage(page)).toBeVisible()
    await page.getByRole('button', { name: 'Home' }).click()
    await expect(page.getByRole('heading', { name: 'Carry on' })).toBeVisible()
    await expect(words).toBeHidden()
    const heads = await page.getByRole('heading', { level: 2 }).allTextContents()
    expect(heads.slice(0, 2)).toEqual(['Carry on', 'Start your own'])
    await inSight(page.locator('.starts'))
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home-${size.width}-mine.png` })
  })
test('a game that was closed shows its picture on Home, and keeps it', async ({ page }) => {
  // The kinds of scene are drawn by different code.
  for (const start of ['Isometric', 'From above'] as const) {
    const { floor } = await begin(page, start)
    await expect(floor).toBeVisible()
    await page.getByRole('button', { name: 'Home' }).click()
    await expect(page.getByRole('heading', { name: 'Carry on' })).toBeVisible()
    // Grass, the crab and its outline at least. An empty canvas has one.
    await expect.poll(() => coloursOnCard(page)).toBeGreaterThan(4)
  }
  await page.reload()
  await expect(page.locator('.mine .card .picture img')).toHaveCount(2)
})
test('a tab that is closed without going Home has a picture too', async ({ page }) => {
  await begin(page, 'From above')
  // With nothing changed for some seconds, it is drawn.
  await page.waitForTimeout(5000)
  await page.goto('about:blank')
  await page.goto('/')
  await expect.poll(() => coloursOnCard(page)).toBeGreaterThan(4)
})
test('new words are dark on a pale scene and white on a dark one', async ({ page }) => {
  for (const [start, colour] of [
    ['Empty', '#1d2b2a'],
    ['Isometric', '#ffffff'],
  ] as const) {
    const { details } = await begin(page, start)
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('button', { name: /^Words/ }).click()
    await expect(details.getByRole('textbox', { name: 'Colour, as a code' })).toHaveValue(colour)
  }
})
test('new words take the colour that reads best where they are placed first', async ({ page }) => {
  const DARK = '#1d2b2a'
  const { details, floor, undoes } = await begin(page, 'Isometric')
  const colour = details.getByRole('textbox', { name: 'Colour, as a code' })
  const words = async (name: RegExp) => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('button', { name }).click()
    await expect(colour).toHaveValue('#ffffff')
  }
  const box = await floor.boundingBox()
  if (!box) throw new Error('There is no Stage')
  const grass = [box.x + box.width / 2, box.y + box.height * 0.72] as const
  // By mouse, on the grass. It is one step with the placing.
  await words(/^Words/)
  await page.mouse.click(...grass)
  await undoes('place Message')
  await expect(colour).toHaveValue(DARK)
  await page.keyboard.press('ControlOrMeta+z')
  await page.locator('[data-thing]').filter({ hasText: 'Message' }).click()
  await expect(colour).toHaveValue('#ffffff')
  // Beside the ground it is dark.
  await page.mouse.click(box.x + 90, box.y + box.height - 40)
  await undoes('place Message')
  await expect(colour).toHaveValue('#ffffff')
  // The first place decides, and no later one.
  await page.mouse.click(...grass)
  await expect(details.getByText('both Copies')).toBeVisible()
  await expect(colour).toHaveValue('#ffffff')
  await page.keyboard.press('Escape')
  // By keys.
  await words(/^Button/)
  await floor.focus()
  await page.keyboard.press('Enter')
  await undoes('place Button')
  await expect(colour).toHaveValue(DARK)
  await page.keyboard.press('Escape')
  // What somebody chose stays.
  await words(/^Words/)
  await colour.fill('#ffee00')
  await colour.press('Enter')
  await page.mouse.click(...grass)
  await undoes('place Message 2')
  await expect(colour).toHaveValue('#ffee00')
  await page.keyboard.press('Escape')
  // Dragged from the strip.
  await words(/^Words/)
  await page.keyboard.press('Escape')
  await page
    .locator('[data-thing]')
    .filter({ hasText: 'Message 3' })
    .dragTo(floor, {
      targetPosition: { x: box.width / 2, y: box.height * 0.72 },
    })
  await undoes('place Message 3')
  await page.locator('[data-thing]').filter({ hasText: 'Message 3' }).click()
  await expect(colour).toHaveValue(DARK)
})
test('the Shelf opens from the Finder, and with G and then L', async ({ page }) => {
  await begin(page, 'Empty')
  const shelf = page.getByRole('dialog', { name: /^Shelf/ })
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('shelf')
  await page.getByRole('menuitem', { name: /^Shelf/ }).click()
  await expect(shelf).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Single keys work from a pane.
  await page.getByRole('application', { name: /^Stage/ }).focus()
  await inARow(page, 'g', 'l')
  await expect(shelf).toBeVisible()
})
test('each scene shows its own picture in the sheet of scenes', async ({ page }) => {
  await begin(page, 'From above')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await expect(page.locator('.scenes .picture img')).toHaveCount(1)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /isometric/i })
    .first()
    .click()
  await page.getByRole('button', { name: /^Scene:/ }).click()
  const pictures = page.locator('.scenes .picture img')
  await expect(pictures).toHaveCount(2)
  const [a, b] = await pictures.evaluateAll((all) =>
    Promise.all(
      (all as HTMLImageElement[]).map(async (image) => {
        const bytes = new Uint8Array(await (await fetch(image.src)).arrayBuffer())
        return bytes.length
      }),
    ),
  )
  expect(a).not.toBe(b)
})
test('a tall picture stays inside its small portrait', async ({ page }) => {
  await begin(page, 'From above')
  const tall = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 20, height: 200 })
    canvas.getContext('2d')?.fillRect(0, 0, 20, 200)
    return canvas.toDataURL('image/png')
  })
  await page
    .locator('.portrait img')
    .first()
    .evaluate((image: HTMLImageElement, src) => {
      image.src = src
      return image.decode()
    }, tall)
  const portrait = page.locator('.portrait').first()
  const [outer, inner] = [await portrait.boundingBox(), await portrait.locator('img').boundingBox()]
  expect(inner?.height).toBeCloseTo(outer?.height ?? 0, 0)
  expect(inner?.y).toBeCloseTo(outer?.y ?? 0, 0)
})
