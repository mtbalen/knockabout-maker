// "A car that drives to the right": what most people want first, and what cost a beginner most.
import { begin, benchOf } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const place = async (
  page: Page,
  name: string,
  click: (x: number, y: number) => Promise<void>,
  at: [number, number][],
) => {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
  for (const [x, y] of at) await click(x, y)
}

test('a Car goes straight on with one click, looks that way, and the edge is one choice', async ({
  page,
}) => {
  const { click, details, field, undoes } = await begin(page, 'From above')
  await place(page, 'Car', click, [[96, 96]])
  await details.getByRole('button', { name: 'Moves straight on' }).click()
  const card = details.getByRole('article', { name: 'Straight on' })
  await expect(card).toBeVisible()
  // One card, not the two traits under it.
  await expect(details.getByRole('article')).toHaveCount(1)
  await expect(card.getByRole('radio', { name: 'To the right' })).toBeChecked()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/straight.png` })
  // The Car is drawn with its nose up, and looks to the right now.
  await page.keyboard.press('Escape')
  await click(96, 96)
  await expect(field('Turn')).toHaveValue('90')
  await card.getByRole('radio', { name: 'To the left' }).click()
  await expect(field('Turn')).toHaveValue('270')
  await card.getByRole('button', { name: /At the edge it/ }).click()
  await page.getByRole('option', { name: 'turns round' }).click()
  await expect(card.getByRole('button', { name: /At the edge it/ })).toContainText('turns round')
  await undoes('change how Car goes straight on')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(card.getByRole('button', { name: /At the edge it/ })).toContainText('comes in opposite')
  await page.reload()
  const again = await benchOf(page)
  await again.click(96, 96)
  await expect(again.details.getByRole('article', { name: 'Straight on' })).toBeVisible()
  await expect(again.details.getByRole('article')).toHaveCount(1)
})

test('two lanes go two ways', async ({ page }) => {
  const { click, details, field } = await begin(page, 'From above')
  await place(page, 'Car', click, [
    [96, 96],
    [480, 224],
  ])
  await details.getByRole('button', { name: 'Moves straight on' }).click()
  await page.keyboard.press('Escape')
  await click(480, 224)
  const card = details.getByRole('article', { name: 'Straight on' })
  await card.getByRole('radio', { name: 'This Car' }).click()
  await card.getByRole('radio', { name: 'To the left' }).click()
  await expect(field('Turn')).toHaveValue('270')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/straight-two.png` })
  await click(96, 96)
  await expect(card.getByRole('radio', { name: 'To the right' })).toBeChecked()
  await expect(field('Turn')).toHaveValue('90')
})

test('in Play it is still there after it has left the scene, and on its line', async ({ page }) => {
  const { click, details } = await begin(page, 'From above')
  await place(page, 'Car', click, [[560, 96]])
  await details.getByRole('button', { name: 'Moves straight on' }).click()
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.getByText('Copies 2')).toBeVisible()
  // 100 px/s: it is outside after a second and a half, and in again.
  await page.waitForTimeout(5000)
  await expect(page.getByText('Copies 2')).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/straight-play.png` })
})
