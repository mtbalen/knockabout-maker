// A rule asks the Stage: which Thing, which place, which way. In the real bench, by mouse and by keys.

import { begin, inARow, said } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const pane = (page: Page) => page.getByRole('region', { name: 'Rulebook' })
const open = (page: Page) => pane(page).locator('.rb-rule.open')
const gap = (page: Page, name: string) => pane(page).getByRole('button', { name, exact: true })
const stage = (page: Page) => page.getByRole('application')
const question = (page: Page) => page.locator('.question')
/** When Mothball touches Jumper, move Crumb to 100, 40. */
async function moveRule(page: Page) {
  await gap(page, '+ Rule').click()
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('move crumb to')
  await page.keyboard.press('Enter')
  await expect(gap(page, '40')).toBeVisible()
}
/** The same, moved to a place on the Stage: so no gap is open, and a next step can be added. */
async function placedRule(page: Page, click: (x: number, y: number) => Promise<void>) {
  await moveRule(page)
  await gap(page, '100').click()
  await click(203, 151)
  await expect(gap(page, '208')).toBeVisible()
}

test('by mouse: a Thing, then a place on the grid', async ({ page }) => {
  const { click, at, details } = await begin(page, 'Moth Supper')
  await gap(page, '+ Rule').click()
  await expect(question(page)).toContainText('Click the Thing you mean')
  // Nothing there: the question stands.
  await click(20, 345)
  await click(96, 224)
  await expect(open(page)).toContainText('Mothball')
  // The click answered the rule. It selected nothing, and the rule still has the keys.
  await expect(details.getByText('Mothball 1', { exact: true })).toBeHidden()
  await page.keyboard.type('touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('move crumb to')
  await page.keyboard.press('Enter')
  await gap(page, '100').click()
  const there = await at(203, 151)
  await page.mouse.move(there.x, there.y)
  await expect(question(page)).toContainText('X 208, Y 144')
  await page.mouse.click(there.x, there.y)
  await expect(gap(page, '208')).toBeVisible()
  await expect(open(page)).toContainText(/Crumb\s*to\s*208\s*,\s*144/)
  await expect(stage(page)).not.toBeFocused()
  await page.getByRole('button', { name: /^Undo:/ }).click()
  await expect(gap(page, '208')).toBeHidden()
})

test('by keys: to the Stage, along the grid, and back to the rule', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await moveRule(page)
  await gap(page, '100').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+/')
  await expect(stage(page)).toBeFocused()
  await expect(said(page)).toHaveText(/^Click the place you mean\. Arrows move/)
  await page.keyboard.press('ArrowRight')
  const first = (await question(page).locator('output').textContent()) ?? ''
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  const [x = 0, y = 0] = [...first.matchAll(/\d+/g)].map(Number)
  await expect(said(page)).toHaveText(`X ${x + 16}, Y ${y + 1}`)
  await page.keyboard.press('Enter')
  await expect(gap(page, `${x + 16}`)).toBeVisible()
  await expect(open(page)).toContainText(new RegExp(`to\\s*${x + 16}\\s*,\\s*${y + 1}`))
  await expect(pane(page).locator(':focus')).toHaveCount(1)
})

test('Esc on the Stage cancels, and the rule that asked has focus with its gap still open', async ({
  page,
}) => {
  await begin(page, 'Moth Supper')
  await moveRule(page)
  await gap(page, '100').click()
  const asked = pane(page).locator('input:focus')
  await expect(asked).toHaveValue('100')
  await page.keyboard.press('ControlOrMeta+/')
  await expect(stage(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(asked).toHaveValue('100')
  await expect(question(page)).toBeHidden()
  // It can be taken up again. Esc in the rule itself ends the question for good.
  await page.keyboard.press('ControlOrMeta+/')
  await expect(question(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(asked).toHaveValue('100')
  await page.keyboard.press('Escape')
  await expect(question(page)).toBeHidden()
  await expect(pane(page).getByRole('button', { name: /move Crumb to 100, 40/ })).toBeVisible()
})

test('Things by keys, each once', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page, '+ Rule').click()
  await page.keyboard.press('ControlOrMeta+/')
  await expect(stage(page)).toBeFocused()
  const heard = new Set<string>()
  for (let n = 0; n < 4; n++) {
    await page.keyboard.press('ArrowRight')
    heard.add((await said(page).textContent()) ?? '')
  }
  expect(heard.size).toBe(4)
  while ((await said(page).textContent()) !== 'Crumb') await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(open(page)).toContainText('Crumb')
  await expect(pane(page).locator('input:focus')).toHaveCount(1)
})

test('a direction, from where the Thing stands', async ({ page }) => {
  const { at, click } = await begin(page, 'Moth Supper')
  await placedRule(page, click)
  await gap(page, '+ then').click()
  await page.keyboard.type('launch crumb in direction')
  await page.keyboard.press('Enter')
  await gap(page, 'down').click()
  await expect(question(page)).toContainText('Click the way it should go')
  const right = await at(600, 190)
  await page.mouse.move(right.x, right.y)
  await expect(question(page)).toContainText('0°')
  await page.mouse.click(right.x, right.y)
  await expect(gap(page, 'right')).toBeVisible()
})

test('juice is shown on the Stage, and talk in its box', async ({ page }) => {
  await page.clock.install()
  const { floor, click } = await begin(page, 'Moth Supper')
  await placedRule(page, click)
  await gap(page, '+ Effect').click()
  await page.mouse.move(5, 5)
  // It lasts a moment, and a picture takes longer on a slow computer. So the clock of the page stands still meanwhile.
  // By its own clock, which goes on while the page is busy.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 20_000)
  await page.clock.runFor(5000)
  const still = await floor.screenshot()
  expect((await floor.screenshot()).equals(still)).toBe(true)
  await page.getByRole('radio', { name: 'Huge' }).click()
  await page.mouse.move(5, 5)
  // One frame, and it comes a second late. The juice is drawn all the same.
  await page.clock.fastForward(1000)
  expect((await floor.screenshot()).equals(still)).toBe(false)
  // And it ends. Nothing of it stays.
  await page.clock.runFor(5000)
  expect((await floor.screenshot()).equals(still)).toBe(true)
  await page.clock.resume()
  await gap(page, 'Done').first().click()
  await gap(page, '+ then').click()
  await page.keyboard.type('mothball says')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Every jumper here is mine.')
  await expect(page.locator('canvas.speech')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas.speech')).toBeHidden()
})

test('the count of rules in Details shows them in the Rulebook, even when it was hidden', async ({
  page,
}) => {
  const { click, details, floor } = await begin(page, 'Moth Supper')
  const rules = pane(page).locator('.rb-rule')
  const all = await rules.count()
  await click(96, 224)
  await inARow(page, 'g', 's')
  await details.getByRole('button', { name: /rules? about Mothball/ }).click()
  await expect(rules).toHaveCount(1)
  expect(all).toBeGreaterThan(1)
  await expect(pane(page).locator(':focus')).toHaveCount(1)
  // The Wardrobe is in no rule, so there is nowhere to go.
  await page.locator('[data-thing]').filter({ hasText: 'Wardrobe' }).click()
  await expect(details.getByText('0 rules')).toBeVisible()
  // It is in hand now: the next click would place it.
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Stage only' }).click()
  await expect(pane(page)).toBeHidden()
  await expect.poll(async () => (await floor.boundingBox())?.width).toBeGreaterThan(900)
  // The scene moves to its new place a frame later than the pane has its width, and its size, 103%, stays the same: so
  // click until the Mothball is hit. A click beside it only lets go of what is selected.
  const count = details.getByRole('button', { name: /rules? about Mothball/ })
  await expect(async () => {
    await click(96, 224)
    await expect(count).toBeVisible({ timeout: 1000 })
  }).toPass()
  await count.click()
  await expect(pane(page)).toBeVisible()
  await expect(rules).toHaveCount(1)
})

test('whoever clicks the Crab that is there gets that one, and a second one on top is said', async ({
  page,
}) => {
  const { click, details, field, floor } = await begin(page, 'From above')
  const strip = page.locator('[data-thing]', { hasText: 'Crab' }).first()
  await strip.click()
  await click(200, 120)
  await expect(details).toContainText('2 Crabs in 1 scene.')
  await click(200, 120)
  // It is selected, and the hand is empty: the next click beside it places nothing.
  await expect(field('X')).toHaveValue('192')
  await click(500, 300)
  await strip.click()
  await expect(details).toContainText('2 Crabs in 1 scene.')
  // With the keys one can still put one on another. Then it is said.
  await floor.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  const words = page.locator('.floating')
  await expect(words).toContainText('Crab 4 lies right on Crab 3, so you see only one.')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/on-top.png` })
  await words.getByRole('button', { name: 'Undo' }).click()
  await expect(details).toContainText('3 Crabs in 1 scene.')
})

test('Delete takes away what is selected, wherever the focus is, but not while one types', async ({
  page,
}) => {
  const { click, undoes } = await begin(page, 'From above')
  await page.locator('[data-thing]', { hasText: 'Crab' }).first().click()
  await click(200, 120)
  await page.keyboard.press('Escape')
  await page.keyboard.press('l')
  const list = page.getByRole('region', { name: 'Placement list' })
  const rows = list.getByRole('checkbox')
  await expect(rows).toHaveCount(2)
  await list.getByText('Crab 2', { exact: true }).click()
  const size = list.getByRole('textbox', { name: /^Size of/ }).last()
  await size.click()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(2)
  await rows.last().focus()
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(1)
  await undoes('delete Crab')
})
