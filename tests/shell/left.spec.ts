// A half-made game, and the tab is closed in the middle of something, without a question. What is there from Home?
import { type Bench, begin, benchOf, colourAt } from './bench.ts'
import { expect, type Page, test } from './test.ts'

/**
 * Closes the tab in the middle of it, and opens the game again from Home in another. On a busy computer Firefox sometimes
 * closes a page without letting it say its last words, so there only what is older than a second is promised: see
 * docs/decisions/shell.md, "Half-made games".
 */
async function leaveAndReturn(page: Page): Promise<Bench & { page: Page }> {
  if (page.context().browser()?.browserType().name() === 'firefox') await page.waitForTimeout(1500)
  const { context } = { context: page.context() }
  await page.close()
  const next = await context.newPage()
  await next.goto('/')
  await next
    .getByRole('button', { name: /^Open Game from above/ })
    .first()
    .click()
  return Object.assign(await benchOf(next), { page: next })
}
const rules = (page: Page) => page.getByRole('region', { name: 'Rulebook' })

test('a change made right before the tab closes is there', async ({ page }) => {
  const { drag } = await begin(page, 'From above')
  await drag([320, 180], [160, 96])
  const { click, field } = await leaveAndReturn(page)
  await click(160, 96)
  await expect(field('X')).toHaveValue('160')
  await expect(field('Y')).toHaveValue('96')
})

test('a rule that is half written keeps all that was chosen', async ({ page }) => {
  await begin(page, 'From above')
  await rules(page).getByRole('button', { name: '+ Rule', exact: true }).click()
  await page.keyboard.type('crab touches crab')
  await page.keyboard.press('Enter')
  await expect(rules(page).locator('.rb-rule')).toContainText(/Crab.*touches/s)
  await page.keyboard.type('remove cr')
  const { page: next } = await leaveAndReturn(page)
  await expect(rules(next).locator('.rb-rule')).toContainText(/Crab.*touches/s)
})

test('of a drawing every stroke that was finished is there', async ({ page }) => {
  await begin(page, 'From above')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Draw it' }).click()
  const paper = page
    .getByRole('application', { name: /drawing/i })
    .or(page.locator('.look-editor canvas'))
    .first()
  const box = (await paper.boundingBox())!
  const line = async (y: number, isDone: boolean) => {
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * y, { steps: 6 })
    if (isDone) await page.mouse.up()
  }
  await line(0.3, true)
  await line(0.5, true)
  await line(0.7, false)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/left-drawing.png` })
  const { page: next } = await leaveAndReturn(page)
  const thing = next.locator('[data-thing]', { hasText: 'My drawing' }).first()
  await thing.dblclick()
  await next.waitForTimeout(800)
  if (process.env.SHOTS) await next.screenshot({ path: `${process.env.SHOTS}/left-drawing-after.png` })
  const rows = await thing.locator('img').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const canvas = new OffscreenCanvas(100, 100).getContext('2d')!
    canvas.drawImage(img, 0, 0, 100, 100)
    const { data } = canvas.getImageData(0, 0, 100, 100)
    return [...Array(100).keys()].filter((y) =>
      [...Array(100).keys()].some((x) => data[(y * 100 + x) * 4 + 3]! > 100),
    )
  })
  // The third was still being drawn: that one is lost.
  const lines = rows.filter((y, i) => y !== (rows[i - 1] ?? -9) + 1)
  expect(lines, `rows ${rows.join(' ')}`).toHaveLength(2)
})

test('a name that is half typed is there as far as it went', async ({ page }) => {
  const { details, click } = await begin(page, 'From above')
  await click(320, 180)
  await page.locator('[data-thing]').first().click()
  await details.getByRole('textbox', { name: 'Name' }).click()
  await page.keyboard.type('Pip the gre')
  const { page: next } = await leaveAndReturn(page)
  await expect(next.locator('[data-thing]').first()).toContainText('Pip the gre')
})

test('a number that is typed and not finished is there', async ({ page, browserName }) => {
  test.skip(
    browserName === 'firefox',
    'It is only written as the tab closes, which Firefox does not always allow',
  )
  const { field, click } = await begin(page, 'From above')
  await click(320, 180)
  await field('X').click()
  await page.keyboard.type('96')
  const { click: press, field: at } = await leaveAndReturn(page)
  await press(96, 180)
  await expect(at('X')).toHaveValue('96')
})

test('a drag that was not let go is back where it began, and nothing else is lost', async ({ page }) => {
  const { drag, at } = await begin(page, 'From above')
  await drag([320, 180], [160, 96])
  const [from, to] = [await at(160, 96), await at(416, 256)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  const { click, field } = await leaveAndReturn(page)
  await click(160, 96)
  await expect(field('X')).toHaveValue('160')
  await expect(field('Y')).toHaveValue('96')
})

test('of the tiles every stroke that was finished is there', async ({ page, browserName }) => {
  test.skip(
    browserName === 'firefox',
    'It draws nothing in the second window, so there are no colours to compare',
  )
  const { at } = await begin(page, 'From above')
  await page.getByRole('button', { name: 'Paint', exact: true }).click()
  await page.getByRole('button', { name: 'Tile 5, Solid' }).click()
  const line = async (y: number, isDone: boolean) => {
    const [from, to] = [await at(48, y), await at(240, y)]
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    if (isDone) await page.mouse.up()
  }
  await line(48, true)
  await expect(page.getByRole('button', { name: /^Undo: paint \d+ tiles/ })).toBeVisible()
  await line(112, false)
  const next = await leaveAndReturn(page)
  const seen = async (y: number) => colourAt(next.page, await next.at(144, y))
  const apart = (a: number[], b: number[]) => Math.max(...a.map((n, i) => Math.abs(n - (b[i] ?? 0))))
  await expect.poll(async () => apart(await seen(48), await seen(330))).toBeGreaterThan(20)
  // The stroke that was still under way is lost.
  expect(apart(await seen(112), await seen(330))).toBeLessThanOrEqual(2)
})
