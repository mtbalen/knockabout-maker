// Paths: spec 04 section 3.3. Drawn by mouse and by keys, seen on the Stage, and walked in the game.
import type { Page } from '@playwright/test'
import { type Bench, begin } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
/** A Gull at a place of the scene, selected. */
async function gull({ page, click, undoes }: Bench, x: number, y: number) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Gull', exact: true })
    .click()
  await click(x, y)
  await undoes('place Gull')
  await page.keyboard.press('Escape')
  await click(x, y)
}
const list = (page: Page) => page.getByRole('listbox', { name: /^Points of the path/ })
const rows = (page: Page) => list(page).getByRole('option')

test('a path is drawn by clicks, changed by dragging, and the Gull walks it in the game', async ({
  page,
}) => {
  const bench = await begin(page, 'Empty')
  const { click, drag, details, undoes } = bench
  await gull(bench, 160, 96)
  await shot(page, 'paths-0')
  await details.getByRole('button', { name: 'Draw a path' }).click()
  await expect(list(page)).toBeFocused()
  await expect(details).toContainText('Add a point, or Gull will stay still.')
  await click(320, 96)
  await click(320, 224)
  await undoes('add a point to the path of Gull')
  await expect(rows(page)).toHaveText(['1 Start', '2 160 right', '3 128 down'])
  await shot(page, 'paths-1')
  await page.keyboard.press('Enter')
  await expect(page.locator('.path-help')).toHaveCount(0)
  // Finished, a click on the floor adds nothing.
  await drag([320, 96], [384, 96])
  await undoes('move point 2 of the path of Gull')
  await expect(rows(page)).toHaveText(['1 Start', '2 224 right', '3 64 left, 128 down'])
  // From the plus in the middle of the last leg.
  await drag([352, 160], [448, 160])
  await expect(rows(page)).toHaveCount(4)
  await shot(page, 'paths-2')
  await page.keyboard.press('Delete')
  await expect(rows(page)).toHaveCount(3)
  await details.getByLabel('At the end').click()
  await page.getByRole('option', { name: 'round again' }).click()
  await undoes('change the end of the path of Gull')
  // The trait says it in the same words.
  await expect(details.getByText(/px\/s, round again/)).toBeVisible()
  // It shows the way while a point is chosen, until it is stopped, and again when it is asked.
  const ghost = page.locator('.path-marks .ghost')
  await expect(ghost).toBeVisible()
  await details.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(ghost).toHaveCount(0)
  await details.getByRole('button', { name: 'Show me' }).click()
  const from = await ghost.boundingBox()
  await expect.poll(async () => ((await ghost.boundingBox())?.x ?? 0) - (from?.x ?? 0)).toBeGreaterThan(20)
  await shot(page, 'paths-3')
  await details.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(ghost).toHaveCount(0)

  await page.getByRole('button', { name: /^Play/ }).click()
  const game = page.locator('.play-pane iframe')
  await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
  const first = await game.screenshot()
  await expect.poll(async () => (await game.screenshot()).equals(first)).toBe(false)
})

test('a path by keys alone', async ({ page }) => {
  const bench = await begin(page, 'Empty')
  const { details, field, undoes } = bench
  await gull(bench, 160, 96)
  await details.getByRole('button', { name: 'Draw a path' }).focus()
  await page.keyboard.press('Enter')
  await expect(list(page)).toBeFocused()
  await page.keyboard.press('n')
  await expect(rows(page)).toHaveText(['1 Start', '2 64 right'])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('ArrowRight')
  await expect(rows(page).nth(1)).toHaveText('2 65 right, 16 down')
  await page.keyboard.press('Escape')
  await expect(rows(page).nth(1)).toHaveText('2 64 right')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Enter')
  await undoes('move point 2 of the path of Gull')
  await page.keyboard.press('n')
  await expect(rows(page)).toHaveCount(3)
  await page.keyboard.press('ArrowUp')
  await expect(rows(page).nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(field('X of point 2')).toHaveValue('224')
  await field('X of point 2').fill('300')
  await field('X of point 2').press('Enter')
  await expect(rows(page).nth(1)).toHaveText('2 140 right, 16 down')
  await list(page).focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Delete')
  await expect(rows(page)).toHaveCount(2)
  // Esc finishes, and the Gull is still selected.
  await page.keyboard.press('Escape')
  await expect(page.locator('.path-help')).toHaveCount(0)
  await expect(details.locator('.who')).toContainText('Gull')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows(page)).toHaveCount(3)
})

test('in an isometric scene points lie on the ground, and Copies may share a path', async ({ page }) => {
  const { floor, details, undoes } = await begin(page, 'Isometric')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Gull', exact: true })
    .click()
  const box = await floor.boundingBox()
  if (!box) throw new Error('There is no Stage')
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const
  // What is said about the Crab, which is there already, does not move the Stage, so the Gull lands where the pointer is,
  // and a click finds it there.
  await expect(page.getByText('Crab walks with the arrow keys, and Gull does not.')).toBeVisible()
  expect(await floor.boundingBox()).toEqual(box)
  await page.mouse.click(...at(0.4, 0.4))
  await undoes('place Gull')
  await page.keyboard.press('Escape')
  await page.mouse.click(...at(0.4, 0.4))
  await details.getByRole('button', { name: 'Draw a path' }).click()
  await page.mouse.click(...at(0.55, 0.45))
  await page.mouse.click(...at(0.45, 0.6))
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).nth(1)).toHaveText(/^2 \d+ (east|west)/)
  await page.keyboard.press('Enter')
  await shot(page, 'paths-iso')
  await page.keyboard.press('Shift+D')
  await undoes('duplicate Gull')
  await expect(details).toContainText('2 Gulls use this path.')
  await details.getByRole('button', { name: 'Give this one its own' }).click()
  await undoes('give Gull 2 its own path')
  await expect(details).not.toContainText('use this path')
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByText('Show all paths').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.walker-name')).toHaveText(['Gull 1'])
  await shot(page, 'paths-iso-all')
})

test.describe('with less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('the ghost waits for "Show me", and goes from point to point', async ({ page }) => {
    const bench = await begin(page, 'Empty')
    await gull(bench, 160, 96)
    await bench.details.getByRole('button', { name: 'Draw a path' }).click()
    await bench.click(320, 96)
    await bench.click(320, 224)
    await page.keyboard.press('Enter')
    await bench.details.getByRole('button', { name: 'Show me' }).click()
    const ghost = page.locator('.path-marks .ghost')
    const [box, first] = [await bench.at(320, 96), await bench.at(160, 96)]
    const start = await ghost.boundingBox()
    await page.waitForTimeout(400)
    expect(await ghost.boundingBox()).toEqual(start)
    await bench.details.getByRole('button', { name: 'Next point' }).click()
    const next = await ghost.boundingBox()
    expect((next?.x ?? 0) - (start?.x ?? 0)).toBeCloseTo(box.x - first.x, 0)
    expect(next?.y).toBeCloseTo(start?.y ?? 0, 0)
  })
})
