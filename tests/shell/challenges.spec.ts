// "Something to try" in a sample that was looked into. Its words are kept in the browser, so the tests put in their own.
import { type Bench, benchOf, opened, said } from './bench.ts'
import { faults } from './faults.ts'
import { expect, type Page, test } from './test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const card = (page: Page) => page.getByRole('region', { name: 'Something to try' })
/** Moth Supper with three things to try, as if its texts were there. */
async function withThree(page: Page): Promise<Bench> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open the sample Moth Supper' }).click()
  await opened(page)
  await expect(card(page)).toHaveCount(0)
  const things = page.locator('[data-thing]', { hasText: 'Crumb' })
  const moth = await things.first().getAttribute('data-thing')
  await page.evaluate((id) => {
    const project = location.hash.match(/p_[a-z0-9]+/)?.[0]
    const list = [
      {
        words: 'Make Crumb twice as quick.',
        check: { look: { setting: 'topSpeed', of: id, trait: 'topDownMover' }, goal: { times: 2 }, was: 160 },
      },
      { words: 'Put in one more Jumper.', check: { look: { count: 'things' }, goal: { more: 1 }, was: 99 } },
      { words: 'Draw a moth of your own, with wings as large as you like.' },
    ]
    localStorage.setItem(
      'knockabout-challenges',
      JSON.stringify([{ project, list, open: true, folded: false }]),
    )
  }, moth)
  await page.reload()
  return benchOf(page)
}

test('three things to try stand under the rules: one is ticked when it is done, and Undo takes that back', async ({
  page,
}) => {
  const { details } = await withThree(page)
  await expect(card(page).getByRole('listitem')).toHaveCount(3)
  await expect(card(page)).not.toContainText('done')
  await shot(page, 'try-begin')
  // Over nothing: under the Rulebook, and beside Details.
  const [mine, rules, below] = [
    await card(page).boundingBox(),
    await page.getByRole('region', { name: 'Rulebook' }).boundingBox(),
    await details.boundingBox(),
  ]
  expect(mine!.y).toBeGreaterThanOrEqual(rules!.y + rules!.height - 1)
  expect(mine!.x).toBeGreaterThanOrEqual(below!.x + below!.width)
  expect(mine!.y + mine!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  await page.locator('[data-thing]', { hasText: 'Crumb' }).first().click()
  await details.getByRole('button', { name: 'Settings of Top-down Mover' }).click()
  const speed = page.getByRole('textbox', { name: /speed/i }).first()
  await speed.fill('400')
  await speed.press('Enter')
  await expect(card(page)).toContainText('1 of 2 done')
  await expect(card(page).getByRole('listitem').first()).toContainText('Done.')
  await expect(said(page)).toContainText('Done: Make Crumb twice as quick.')
  await page.keyboard.press('Escape')
  await shot(page, 'try-one')
  expect(await faults(page)).toEqual([])
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(card(page)).not.toContainText('done')
})

test('it folds and closes, stays so, and the finder brings it back', async ({ page }) => {
  await withThree(page)
  await card(page).getByRole('button', { name: 'Fold what there is to try' }).click()
  await expect(card(page).getByRole('listitem')).toHaveCount(0)
  await page.reload()
  await benchOf(page)
  await card(page).getByRole('button', { name: 'Unfold what there is to try' }).click()
  await expect(card(page).getByRole('listitem')).toHaveCount(3)
  await card(page).getByRole('button', { name: 'Close what there is to try' }).click()
  await expect(card(page)).toHaveCount(0)
  await page.reload()
  await benchOf(page)
  await expect(card(page)).toHaveCount(0)
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('something to try')
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('listitem')).toHaveCount(3)
})

test('with the Stage alone it is away, and with the Rulebook alone it is there', async ({ page }) => {
  await withThree(page)
  const panes = page.getByRole('radiogroup', { name: 'Panes' })
  await panes.getByRole('radio').first().click()
  await expect(card(page)).toBeHidden()
  await panes.getByRole('radio').last().click()
  await expect(card(page)).toBeVisible()
  await shot(page, 'try-rulebook')
})
