// What the browser tests of the bench share. They look at the screen, and never into the program.
import { expect, type Locator, type Page } from '@playwright/test'

export interface Bench {
  page: Page
  floor: Locator
  /** Where a point of the scene is on the page. For flat scenes shown with Fit. */
  at(x: number, y: number): Promise<{ x: number; y: number }>
  click(x: number, y: number, options?: Parameters<Page['mouse']['click']>[2]): Promise<void>
  /** Drags in several steps, as a hand does. */
  drag(from: [number, number], to: [number, number], hold?: string): Promise<void>
  field(name: string): Locator
  details: Locator
  undoes(words: string): Promise<void>
}
/** The names on the cards of Home. Elsewhere the kinds of scene are called what they are. */
export const CARDS = {
  Empty: 'Nothing yet',
  'Side-on': 'Run and jump',
  'From above': 'Seen from above',
  Isometric: 'Seen from a corner',
} as const
/** A new game from one of the cards on Home. */
export async function begin(
  page: Page,
  start: 'Moth Supper' | 'Empty' | 'Side-on' | 'From above' | 'Isometric',
): Promise<Bench> {
  await page.goto('/')
  if (start === 'Moth Supper') await page.getByRole('button', { name: 'Open the sample Moth Supper' }).click()
  else await page.getByRole('button', { name: CARDS[start] }).click()
  return benchOf(page)
}
/**
 * Waits for a game to open, for as long as Home says that it is at work: other programs may keep a computer busy.
 * If Home has nothing to do and there is no Stage, the click or the key was lost, and waiting would hide that.
 */
export async function opened(page: Page): Promise<void> {
  const from = Date.now()
  const stage = page.getByRole('application', { name: /^Stage/ })
  for (;;) {
    if (await stage.waitFor({ timeout: 5000 }).then(...ANSWERS)) return
    const state = await page.evaluate(() => ({
      home: document.querySelector('main')?.getAttribute('aria-busy') ?? 'gone',
      focus: document.activeElement?.textContent?.slice(0, 40),
      says: [...document.querySelectorAll('[role="status"]')].map((each) => each.textContent),
      address: location.hash,
    }))
    if (state.home === 'false')
      throw new Error(`No Stage ${Date.now() - from} ms after the press: ${JSON.stringify(state)}`)
  }
}
const ANSWERS = [() => true, () => false] as const
/**
 * Two keys in a row, such as G then R, pressed one straight after the other as a person does. To wait until the page has
 * answered the first one would be another thing: a slow computer may take longer over it than the two keys may be apart.
 * In Firefox the second key is not even made before the first is answered, so this begins when the page is not busy.
 */
export async function inARow(page: Page, one: string, two: string): Promise<void> {
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const end = performance.now() + 10_000
    for (let calm = 0; calm < 3 && performance.now() < end; ) {
      const from = performance.now()
      await frame()
      calm = performance.now() - from < 200 ? calm + 1 : 0
    }
  })
  await Promise.all([page.keyboard.press(one), page.keyboard.press(two)])
}
export async function benchOf(page: Page): Promise<Bench> {
  const floor = page.getByRole('application', { name: /^Stage/ })
  await opened(page)
  const details = page.getByRole('region', { name: 'Details' })
  const at = async (x: number, y: number) => {
    const box = await floor.boundingBox()
    if (!box) throw new Error('There is no Stage')
    const zoom = Math.min((box.width - 24) / 640, (box.height - 24) / 360)
    return { x: box.x + box.width / 2 + (x - 320) * zoom, y: box.y + box.height / 2 + (y - 180) * zoom }
  }
  return {
    ...{ page, floor, at, details },
    async click(x, y, options) {
      const p = await at(x, y)
      await page.mouse.click(p.x, p.y, options)
    },
    async drag(from, to, hold) {
      const [a, b] = [await at(...from), await at(...to)]
      await page.mouse.move(a.x, a.y)
      if (hold) await page.keyboard.down(hold)
      await page.mouse.down()
      await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2)
      await page.mouse.move(b.x, b.y, { steps: 3 })
      await page.mouse.up()
      if (hold) await page.keyboard.up(hold)
    },
    field: (name) => details.getByRole('textbox', { name, exact: true }),
    async undoes(words) {
      await expect(page.getByRole('button', { name: `Undo: ${words}` })).toBeVisible()
    },
  }
}
/** What a screen reader was last told. */
export const said = (page: Page) => page.locator('[data-announced]')
/** The colour of one point of the page: red, green, blue. */
export async function colourAt(page: Page, at: { x: number; y: number }) {
  const shot = await page.screenshot({ clip: { x: at.x, y: at.y, width: 1, height: 1 } })
  return page.evaluate(async (bytes) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${bytes}`)).blob())
    const canvas = new OffscreenCanvas(1, 1).getContext('2d')
    canvas?.drawImage(picture, 0, 0)
    return [...(canvas?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3)
  }, shot.toString('base64'))
}
/** A browser may round a colour by a shade or two that nobody can see. */
export const near = (page: Page, at: { x: number; y: number }, wanted: readonly number[]) =>
  expect
    .poll(async () => Math.max(...(await colourAt(page, at)).map((n, i) => Math.abs(n - (wanted[i] ?? 0)))))
    .toBeLessThanOrEqual(2)
