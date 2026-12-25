// A change to a Thing reaches all its Copies. Where somebody means one of them, "Only this one" is beside it.
import { type Bench, begin } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const strip = (page: Page) => page.locator('.floating')
const thing = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Things' }).locator('[data-thing]', { hasText: new RegExp(`^${name}$`) })
async function pick(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}
/** The teacher's way: a letter C, then a second Copy of it, which is chosen. */
async function letters(page: Page): Promise<Bench> {
  const bench = await begin(page, 'Empty')
  await pick(page, 'Words')
  await bench.click(150, 100)
  await page.keyboard.press('Escape')
  await bench.click(150, 100)
  await bench.field('It says').fill('C')
  await bench.field('It says').press('Enter')
  await bench.floor.focus()
  await page.keyboard.press('Shift+D')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  return bench
}

test('words in Details: the others get theirs back, and one Undo joins them again', async ({ page }) => {
  const { details, field, click, undoes } = await letters(page)
  await expect(details.getByText('This changes both Copies.')).toBeVisible()
  await field('It says').fill('A')
  await field('It says').press('Enter')
  await shot(page, 'only-words')
  await details.getByRole('button', { name: 'Only this one' }).click()
  await expect(field('It says')).toHaveValue('A')
  await expect(field('It says')).toBeFocused()
  await expect(details.getByText('This changes')).toHaveCount(0)
  await expect(strip(page)).toContainText('Message 2 is a Thing of its own now.')
  await undoes('make Message 2 out of Message')
  await shot(page, 'only-words-after')
  await click(150, 100)
  await expect(field('It says')).toHaveValue('C')
  await strip(page).getByRole('button', { name: 'Undo' }).click()
  await expect(field('It says')).toHaveValue('A')
  await expect(thing(page, 'Message 2')).toHaveCount(0)
})

test('words on the Stage: it is said when they are done, with the same offer', async ({ page }) => {
  const { field, floor, click } = await letters(page)
  await floor.focus()
  await page.keyboard.press('F2')
  await page.keyboard.type('A')
  await page.keyboard.press('Enter')
  await expect(strip(page)).toContainText('Both Copies have changed.')
  await shot(page, 'only-stage')
  await strip(page).getByRole('button', { name: 'Only this one' }).click()
  await expect(strip(page)).toContainText('Message 2 is a Thing of its own now.')
  await expect(field('It says')).toHaveValue('A')
  await click(150, 100)
  await expect(field('It says')).toHaveValue('C')
})

test('what the others get back is what they said when this one was chosen, not long before', async ({
  page,
}) => {
  const { details, field, click } = await letters(page)
  await field('It says').fill('A')
  await field('It says').press('Enter')
  // Meant for both. Then it is let go, and chosen again.
  await click(500, 300)
  await expect(field('It says')).toHaveCount(0)
  await click(160, 160)
  await field('It says').fill('B')
  await field('It says').press('Enter')
  await details.getByRole('button', { name: 'Only this one' }).click()
  await expect(strip(page)).toContainText('Message 2 is a Thing of its own now.')
  await click(150, 100)
  await expect(field('It says')).toHaveValue('A')
})

test('nothing is said where nobody else is reached, or nothing was typed', async ({ page }) => {
  const { details, floor, click } = await letters(page)
  await floor.focus()
  await page.keyboard.press('F2')
  const words = page.getByRole('textbox', { name: 'Words of Message' })
  await expect(words).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(words).toHaveCount(0)
  // A message would come with the same drawing.
  await page.waitForTimeout(300)
  await expect(strip(page)).toBeEmpty()
  await page.keyboard.press('Delete')
  await click(150, 100)
  await expect(details.getByRole('textbox', { name: 'It says' })).toBeVisible()
  await expect(details.getByText('This changes')).toHaveCount(0)
})

test('a picture: whose it is stands on the button, and one can have its own', async ({ page }) => {
  const { details, click, undoes } = await begin(page, 'From above')
  await click(320, 180)
  await expect(details.getByRole('button', { name: 'Change the picture', exact: true })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Only this one' })).toHaveCount(0)
  await page.keyboard.press('Shift+D')
  await expect(details.getByRole('button', { name: 'Change the picture of both' })).toBeVisible()
  await shot(page, 'only-picture')
  await details.getByRole('button', { name: 'Only this one' }).click()
  await undoes('make Crab 2 out of Crab')
  await expect(page.locator('.look-editor').getByRole('textbox', { name: 'Name' })).toHaveValue('Crab 2')
  await shot(page, 'only-picture-drawing')
})
