// A counter stays on the screen when the view moves.
import type { Page } from '@playwright/test'
import { begin } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const newThing = async (page: Page, name: string) => {
  await button(page, 'New').click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}
const layerOf = async (page: Page) => {
  await button(page, 'More about what is selected').click()
  return page
    .getByRole('region', { name: 'Details' })
    .getByRole('button', { name: /Layer$/ })
    .last()
}
/** A wide scene, where the view goes after the Crab. */
async function wide(page: Page) {
  const bench = await begin(page, 'From above')
  const field = bench.details.getByRole('textbox', { name: 'Wide' })
  await field.fill('2000')
  await field.press('Enter')
  await expect(bench.details.getByRole('button', { name: /Follows Crab/ })).toBeVisible()
  return bench
}

test('it goes on the layer that stays, whatever layer is in use', async ({ page }) => {
  const { floor, details, undoes } = await wide(page)
  await expect(button(page, 'Layer: Main')).toBeVisible()
  await newThing(page, 'Score counter')
  await floor.click({ position: { x: 200, y: 120 } })
  await undoes('place Score counter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('.')
  await expect(details.getByRole('heading', { name: 'This Score counter' })).toBeVisible()
  await expect(await layerOf(page)).toContainText('Scores')
  await expect(details.getByRole('button', { name: /on the screen$/ })).toHaveCount(0)
})

test('it is on the screen even if the click was beside the picture', async ({ page }) => {
  const { floor, details, field, undoes } = await wide(page)
  await newThing(page, 'Score counter')
  const box = await floor.boundingBox()
  if (!box) throw new Error('There is no Stage')
  // The far right of the scene, where the view does not start, and above it.
  await floor.click({ position: { x: box.width - 30, y: 20 } })
  await undoes('place Score counter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('.')
  await expect(details.getByRole('heading', { name: 'This Score counter' })).toBeVisible()
  const [x, y] = [Number(await field('X').inputValue()), Number(await field('Y').inputValue())]
  expect(x).toBeGreaterThan(500)
  expect(x).toBeLessThan(640)
  expect(y).toBeGreaterThan(0)
  expect(y).toBeLessThan(40)
})

test('one that is left behind says so, and one press cures it', async ({ page }) => {
  const { floor, details, undoes } = await wide(page)
  await newThing(page, 'Words')
  await floor.click({ position: { x: 200, y: 120 } })
  await undoes('place Message')
  await page.keyboard.press('Escape')
  await floor.click({ position: { x: 200, y: 120 } })
  const cure = details.getByRole('button', { name: 'Keep it on the screen' })
  // Plain words may well belong in the scene.
  await expect(details.getByRole('textbox', { name: 'It says' })).toBeVisible()
  await expect(cure).toHaveCount(0)
  await button(page, 'Show a Value').click()
  await page.getByRole('menuitem', { name: /Score/ }).click()
  await expect(details.getByText('When the view moves, it leaves the screen.')).toBeVisible()
  await expect(cure).toBeInViewport({ ratio: 1 })
  await cure.click()
  await undoes('keep Message on the screen')
  await expect(cure).toHaveCount(0)
  await expect(await layerOf(page)).toContainText('Scores')
})

test('with no such layer, one is made in the same step', async ({ page }) => {
  const { floor, undoes } = await wide(page)
  await button(page, 'Layer: Main').click()
  await button(page, 'Scores').click()
  await button(page, 'More about Scores').click()
  await button(page, /^Delete/).click()
  // The button that had focus is gone, and the keys stay in the panel, on the layer beside it.
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Main', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await newThing(page, 'Score counter')
  await floor.click({ position: { x: 200, y: 120 } })
  await undoes('place Score counter')
  await button(page, /^Layer:/).click()
  await expect(page.getByRole('dialog').getByText('On the screen')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await button(page, /^Undo/).click()
  await button(page, /^Layer:/).click()
  await expect(page.getByRole('dialog').getByText('On the screen')).toHaveCount(0)
})

test('placed with the keys, it is where the cursor is seen', async ({ page }) => {
  const { floor, field, details } = await wide(page)
  // The view starts where the Crab is, at the middle of the scene, and so does the cursor.
  await floor.focus()
  await page.keyboard.press('.')
  await field('X').fill('1000')
  await field('X').press('Enter')
  await newThing(page, 'Score counter')
  await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
  await floor.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('.')
  await expect(details.getByRole('heading', { name: 'This Score counter' })).toBeVisible()
  const x = Number(await field('X').inputValue())
  expect(Math.abs(x - 320)).toBeLessThan(40)
})

test('from the placement list it goes to the middle of the screen', async ({ page }) => {
  const { floor, details, undoes } = await wide(page)
  await newThing(page, 'Score counter')
  await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
  await page.keyboard.press('Escape')
  await floor.focus()
  await page.keyboard.press('l')
  const list = page.getByRole('region', { name: 'Placement list' })
  await list.getByRole('button', { name: 'Add a Copy' }).click()
  await list.getByRole('button', { name: /Thing$/ }).click()
  await page.getByRole('option', { name: 'Score counter' }).click()
  await list.getByRole('button', { name: 'Add', exact: true }).click()
  await undoes('place Score counter')
  await expect(list.getByRole('textbox', { name: /^X\b.*Score counter/ })).toHaveValue('320')
  await expect(list.getByRole('textbox', { name: /^Y\b.*Score counter/ })).toHaveValue('180')
  await expect(list.getByRole('button', { name: /Layer of Score counter/ })).toContainText('Scores')
})

test('only the selected one is moved', async ({ page }) => {
  const { floor, details, undoes } = await wide(page)
  await newThing(page, 'Words')
  const [here, there] = [
    { x: 200, y: 200 },
    { x: 420, y: 200 },
  ]
  await floor.click({ position: here })
  await undoes('place Message')
  await floor.click({ position: there })
  await page.keyboard.press('Escape')
  await floor.click({ position: here })
  await button(page, 'Show a Value').click()
  await page.getByRole('menuitem', { name: /Score/ }).click()
  await details.getByRole('button', { name: 'Keep it on the screen' }).click()
  await undoes('keep Message on the screen')
  await expect(details.getByRole('button', { name: /on the screen$/ })).toHaveCount(0)
  await floor.click({ position: there })
  await expect(details.getByRole('button', { name: 'Keep it on the screen' })).toBeVisible()
})
