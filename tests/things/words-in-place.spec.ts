// Words are typed where they stand: double-click them on the Stage. In Details they come first.
import type { Page } from '@playwright/test'
import { begin } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

const box = (page: Page) => page.getByRole('textbox', { name: 'Words of Message' })
const at = { x: 320, y: 338 }
async function start(page: Page) {
  const bench = await begin(page, 'Moth Supper')
  const open = async () => {
    const { x, y } = await bench.at(at.x, at.y)
    await page.mouse.dblclick(x, y)
  }
  return { ...bench, open, says: bench.details.getByRole('textbox', { name: 'It says' }) }
}

test('double-click, type, and it is there: one step', async ({ page }) => {
  const { open, says, undoes, floor } = await start(page)
  await open()
  await expect(box(page)).toBeFocused()
  await expect(box(page)).toHaveValue('Eat every jumper')
  // All of it is chosen, so typing replaces it. Space is a letter here, and Delete deletes letters.
  await page.keyboard.type('Eat them  all')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Delete')
  await expect(says).toHaveValue('Eat them  al')
  await page.keyboard.press('Enter')
  await expect(box(page)).toHaveCount(0)
  await expect(floor).toBeFocused()
  await undoes('change the words of Message')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(says).toHaveValue('Eat every jumper')
  await expect(page.getByRole('button', { name: 'Nothing to undo' })).toBeVisible()
})

for (const [way, leave] of [
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
  ['a click elsewhere', async (page: Page) => page.getByRole('heading', { name: 'Details' }).click()],
  ['Play', async (page: Page) => page.getByRole('button', { name: /^Play/ }).click()],
] as const)
  test(`${way} keeps what was typed`, async ({ page }) => {
    const { open, undoes } = await start(page)
    await open()
    await page.keyboard.type('Munch')
    await leave(page)
    await expect(box(page)).toHaveCount(0)
    await undoes('change the words of Message')
    if (way === 'Play') await page.getByRole('button', { name: /^Stop/ }).first().click()
    await open()
    await expect(box(page)).toHaveValue('Munch')
  })

test('a Value in the words is shown by its name, and stays one', async ({ page }) => {
  const { open, says, details } = await start(page)
  await open()
  await page.keyboard.type('Eaten: [Score]')
  await page.keyboard.press('Enter')
  await expect(says).toHaveValue('Eaten: [Score]')
  await expect(details.getByText('is worked out while the game runs')).toBeVisible()
  await open()
  await expect(box(page)).toHaveValue('Eaten: [Score]')
})

test('a Copy with words of its own changes only those', async ({ page }) => {
  const { open, click, details, undoes } = await start(page)
  await click(at.x, at.y)
  await details.getByRole('button', { name: 'More about what is selected' }).click()
  const own = details.getByRole('textbox', { name: 'Its own words' })
  await own.fill('Mine')
  await own.press('Enter')
  await open()
  await expect(box(page)).toHaveValue('Mine')
  await page.keyboard.type('Only mine')
  await page.keyboard.press('Enter')
  await undoes('change the words of Message')
  await expect(own).toHaveValue('Only mine')
  await expect(details.getByRole('textbox', { name: 'The others say' })).toHaveValue('Eat every jumper')
})

test('F2 opens it too, and what has no words opens nothing', async ({ page }) => {
  const { click, at: where, details } = await start(page)
  await click(at.x, at.y)
  await page.keyboard.press('F2')
  await expect(box(page)).toBeFocused()
  await page.keyboard.press('Escape')
  const { x, y } = await where(320, 180)
  await page.mouse.dblclick(x, y)
  await expect(details.getByRole('heading', { name: 'This Crumb' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^Words of/ })).toHaveCount(0)
})

test('in Details the words are the first field', async ({ page }) => {
  const { click, details } = await start(page)
  await click(at.x, at.y)
  await expect(details.getByRole('textbox').first()).toHaveAccessibleName('It says')
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Message' }).click()
  await expect(details.getByRole('textbox').first()).toHaveAccessibleName('It says')
})
