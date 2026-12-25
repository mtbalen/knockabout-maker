// Esc while something is held by the mouse: it goes back, and letting go afterwards does nothing. Browsers differ in what
// has the focus after a press, so each kind of drag is tried, with the focus in a field of Details before it.
import type { Page } from '@playwright/test'
import { type Bench, begin } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

/** Presses and drags, then Esc, moves on and lets go. `meanwhile` is looked at while it is held. */
async function givenUp(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  meanwhile: () => Promise<void>,
) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await meanwhile()
  await page.keyboard.press('Escape')
  await page.mouse.move(to.x + 20, to.y + 10)
  await page.mouse.up()
}
const undo = (page: Page) => page.getByRole('button', { name: /^(Undo: |Nothing to undo)/ })
const focusElsewhere = ({ field }: Bench) => field('X').focus()

test('a Copy that is moved, and one that is made larger', async ({ page }) => {
  const bench = await begin(page, 'Moth Supper')
  const { at, click, field } = bench
  await click(96, 96)
  await focusElsewhere(bench)
  await givenUp(page, await at(96, 96), await at(192, 160), () => expect(field('X')).not.toHaveValue('96'))
  await expect(field('X')).toHaveValue('96')
  await expect(field('Y')).toHaveValue('96')
  await expect(undo(page)).toHaveAccessibleName('Nothing to undo')
  await focusElsewhere(bench)
  await givenUp(page, await at(128, 128), await at(160, 160), () =>
    expect(field('Size')).not.toHaveValue('100'),
  )
  await expect(field('Size')).toHaveValue('100')
  await expect(undo(page)).toHaveAccessibleName('Nothing to undo')
})

test('a point of a path', async ({ page }) => {
  const bench = await begin(page, 'Empty')
  const { at, click, details, undoes } = bench
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Gull', exact: true })
    .click()
  await click(160, 96)
  await undoes('place Gull')
  await page.keyboard.press('Escape')
  await click(160, 96)
  await details.getByRole('button', { name: 'Draw a path' }).click()
  await click(320, 96)
  await page.keyboard.press('Enter')
  const rows = page.getByRole('listbox', { name: /^Points of the path/ }).getByRole('option')
  await expect(rows).toHaveText(['1 Start', '2 160 right'])
  const before = await undo(page).getAttribute('aria-label')
  await focusElsewhere(bench)
  await givenUp(page, await at(320, 96), await at(384, 160), () =>
    expect(rows.nth(1)).not.toHaveText('2 160 right'),
  )
  await expect(rows).toHaveText(['1 Start', '2 160 right'])
  expect(await undo(page).getAttribute('aria-label')).toBe(before)
})

test('a Thing from the strip', async ({ page }) => {
  const bench = await begin(page, 'Moth Supper')
  await bench.click(96, 96)
  await focusElsewhere(bench)
  const box = await page.getByRole('button', { name: 'Mothball', exact: true }).boundingBox()
  if (!box) throw new Error('There is no Mothball in the strip')
  const carried = page.locator('.carried')
  await givenUp(page, { x: box.x + box.width / 2, y: box.y + 20 }, await bench.at(320, 200), () =>
    expect(carried).toBeVisible(),
  )
  await expect(carried).toHaveCount(0)
  await expect(undo(page)).toHaveAccessibleName('Nothing to undo')
})
