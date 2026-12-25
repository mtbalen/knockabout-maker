// The Values of the game, with their starts, where the scene is described; and from Find.
import { begin } from './bench.ts'
import { expect, type Page, test } from './test.ts'

const find = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type(name)
  await page.getByRole('menuitem', { name }).filter({ hasText: 'Value' }).click()
}

test('the Values of the game are in Details of the scene, and start as they are set there', async ({
  page,
}) => {
  const { details, undoes } = await begin(page, 'Moth Supper')
  await expect(details.getByRole('heading', { name: 'Values of the game' })).toBeVisible()
  const score = details.getByLabel('Score', { exact: true })
  await expect(score).toHaveValue('0')
  await expect(details.getByText('They begin again with the scene.')).toBeVisible()
  await score.fill('30')
  await score.press('Enter')
  await undoes('change the Value Score')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane')).toContainText(/Score\s*30/, { timeout: 20_000 })
})

test('Find leads to the rules of a Value, or to its start if no rule uses it', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crumb' }).click()
  await find(page, 'Score')
  const rules = page.getByRole('region', { name: 'Rulebook' })
  await expect(rules.getByRole('button', { name: /^Score, in/ })).toHaveAttribute('aria-pressed', 'true')

  await begin(page, 'From above')
  await details.getByRole('button', { name: 'Value', exact: true }).first().click()
  await expect(details.getByLabel('Value', { exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crab' }).click()
  await page.getByRole('radio', { name: 'Rulebook only' }).click()
  await find(page, 'Value')
  await expect(details.getByLabel('Value', { exact: true })).toBeFocused()
})

test('from the chip of a Value to its start, also with the keys alone', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  const rules = page.getByRole('region', { name: 'Rulebook' })
  await page.getByRole('radio', { name: 'Rulebook only' }).click()
  await rules.getByRole('button', { name: /^Score, in/ }).focus()
  await page.keyboard.press('Enter')
  await rules.getByRole('button', { name: 'Score starts at 0' }).focus()
  await page.keyboard.press('Enter')
  await expect(details.getByLabel('Score', { exact: true })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(rules.getByRole('button', { name: 'Score starts at 1' })).toBeVisible()
})

test('a rule for what a trait does already leads to the settings of the trait', async ({ page }) => {
  const { details } = await begin(page, 'Side-on')
  await page.getByRole('radio', { name: 'Rulebook only' }).click()
  const rules = page.getByRole('region', { name: 'Rulebook' })
  await rules.getByRole('button', { name: '+ Rule' }).click()
  await page.keyboard.type('the scene starts')
  await page.keyboard.press('Enter')
  await expect(rules.locator('.rb-rule.open')).toContainText('the scene starts')
  const before = await rules.locator('.rb-rule', { hasText: 'the scene starts' }).count()
  await page.keyboard.type('Crab walks right')
  await expect(rules.getByRole('option').first()).toContainText('Crab walks with the arrow keys already')
  await page.keyboard.press('Enter')
  await expect(details.getByRole('button', { name: 'Settings of Platform Walker' })).toBeFocused()
  // The begun rule had nothing to do. Undo brings it back from here.
  const begun = rules.locator('.rb-rule', { hasText: 'the scene starts' })
  const others = before - 1
  await expect(begun).toHaveCount(others)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(begun).toHaveCount(others + 1)
})
