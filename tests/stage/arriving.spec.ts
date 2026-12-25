// Pictures that come while the Stage is open, with files that take a while: they show, and until then nothing stands in for them.
import { begin, opened } from '../shell/bench.ts'
import { expect, type Locator, type Page, test } from '../shell/test.ts'

/** How long the runtime waits for each new file, in ms. */
const SLOW = 400
test.beforeEach(async ({ page }) => {
  // The runtime looks at the first 12 bytes of each file it has not had before, and nothing else does.
  await page.addInitScript((slow) => {
    const real = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function () {
      if (this.size === 12) await new Promise((done) => setTimeout(done, slow))
      return real.call(this)
    }
  }, SLOW)
})

interface Seen {
  /** Pixels of the checkerboard that stands for a missing file. */
  pink: number
  yellow: number
  red: number
}
/** Counts the pixels in a picture of the page itself. */
const look = async (page: Page, on: Locator): Promise<Seen> => {
  const png = (await on.screenshot()).toString('base64')
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: image.naturalWidth, height: image.naturalHeight })
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    pen.drawImage(image, 0, 0)
    const seen = { pink: 0, yellow: 0, red: 0 }
    const all = pen.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 0; i < all.length; i += 4) {
      const [r, g, b] = [all[i] as number, all[i + 1] as number, all[i + 2] as number]
      if (r > 240 && Math.abs(g - 64) < 24 && Math.abs(b - 192) < 24) seen.pink++
      else if (r > 215 && g > 165 && b < 110) seen.yellow++
      else if (r > 180 && g < 100 && b < 100) seen.red++
    }
    return seen
  }, png)
}
/** Looks until it is as it should be, and a little longer. A checkerboard at any time is wrong. */
const until = async (page: Page, on: Locator, what: string, so: (seen: Seen) => boolean) => {
  let last: Seen | undefined
  for (let [good, end] = [0, Date.now() + 15_000]; good < 4; ) {
    last = await look(page, on)
    expect(last.pink, `pixels of a checkerboard: ${what}`).toBeLessThan(10)
    good = so(last) ? good + 1 : 0
    if (good === 0 && Date.now() > end) throw new Error(`${what}: ${JSON.stringify(last)}`)
    await page.waitForTimeout(60)
  }
  return last as Seen
}
const newStar = async (page: Page) => {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Star', exact: true }).click()
}
const PLACE = [470, 180] as const

test('a new Thing shows its picture on the Stage, and in a game started at once', async ({ page }) => {
  const { click, floor } = await begin(page, 'From above')
  const { yellow } = await until(page, floor, 'before', () => true)
  await newStar(page)
  await click(...PLACE)
  await until(page, floor, 'the Star', (seen) => seen.yellow > yellow + 70)
  // Another, and Play in the same moment.
  await click(PLACE[0], PLACE[1] - 90)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane iframe')).toBeVisible()
  await until(page, page.locator('.play-pane iframe'), 'in the game', (seen) => seen.yellow > yellow + 140)
})

test('Undo and Redo of a new Thing, quickly and slowly', async ({ page }) => {
  const { click, floor } = await begin(page, 'From above')
  const { yellow } = await until(page, floor, 'before', () => true)
  await newStar(page)
  await click(...PLACE)
  await page.keyboard.press('Escape')
  for (const pause of [0, 150, 700]) {
    for (const keys of ['z', 'z', 'Shift+z', 'Shift+z']) {
      await page.keyboard.press(`ControlOrMeta+${keys}`)
      await page.waitForTimeout(pause)
      expect((await look(page, floor)).pink, `one each ${pause} ms`).toBeLessThan(10)
    }
    await until(page, floor, `after one each ${pause} ms`, (seen) => seen.yellow > yellow + 70)
  }
})

test('a new Thing in a second scene, and in a game that is opened again', async ({ page }) => {
  const { click, floor } = await begin(page, 'From above')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await page.getByRole('dialog', { name: 'Scenes' }).getByRole('button', { name: 'From above' }).click()
  await expect(page.getByRole('button', { name: /^Scene: Scene 2/ })).toBeVisible()
  const { yellow } = await until(page, floor, 'before', () => true)
  await newStar(page)
  await click(...PLACE)
  await page.keyboard.press('Escape')
  const isThere = (seen: Seen) => seen.yellow > yellow + 70
  await until(page, floor, 'the Star', isThere)
  await page.goBack()
  await expect(page.getByRole('button', { name: /^Scene: Scene 2/ })).toHaveCount(0)
  await until(page, floor, 'the first scene', () => true)
  await page.goForward()
  await until(page, floor, 'the second scene again', isThere)
  await page.reload()
  await opened(page)
  await until(page, floor, 'opened again', isThere)
})

test('a drawing in place of a ready-made picture, and one that is changed', async ({ page }) => {
  const { click, floor, details } = await begin(page, 'From above')
  const box = async (colour: string) => {
    const paper = page.getByRole('application', { name: /^Paper/ })
    await page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: 'Box', exact: true }).click()
    await page.getByRole('radio', { name: 'Full', exact: true }).click()
    await page
      .getByRole('group', { name: 'Our colours' })
      .getByRole('button', { name: colour, exact: true })
      .click()
    const at = await paper.boundingBox()
    if (!at) throw new Error('There is no paper')
    const [x, y, far] = [at.x + at.width / 2, at.y + at.height / 2, Math.min(at.width, at.height) * 0.3]
    await page.mouse.move(x - far, y - far)
    await page.mouse.down()
    await page.mouse.move(x + far, y + far, { steps: 6 })
    await page.mouse.up()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(floor).toBeVisible()
  }
  const { red } = await until(page, floor, 'before', () => true)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Draw it' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Pip')
  await box('Red')
  await page.getByRole('button', { name: 'Use Pip instead of Crab' }).click()
  await until(page, floor, 'Pip', (seen) => seen.red > red + 150)
  await newStar(page)
  await click(...PLACE)
  await page.keyboard.press('Escape')
  const was = await until(page, floor, 'the Star', (seen) => seen.yellow > 70)
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await details.getByRole('button', { name: 'Change the picture' }).click()
  await box('Red')
  await until(page, floor, 'the Star, drawn on', (seen) => seen.red > was.red + 150)
})
