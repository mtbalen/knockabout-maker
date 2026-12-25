// A colour behind the grass is not seen. The scene says so, and its ground can be another one.
import { begin, near } from './bench.ts'
import { expect, type Page, test } from './test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
test('a dark sky behind the grass: it is said, and one click and one Undo do the rest', async ({ page }) => {
  const { details, at, undoes } = await begin(page, 'From above')
  const place = await at(104, 105)
  await near(page, place, [121, 179, 90])
  const colour = details.getByRole('textbox', { name: 'Background, as a code' })
  await expect(details.getByText('nobody sees it')).toHaveCount(0)
  await colour.fill('#101030')
  await colour.press('Enter')
  await expect(details.getByText('Grass covers it, so nobody sees it.')).toBeVisible()
  await shot(page, 'ground-covered')
  await details.getByRole('button', { name: 'Take away the grass' }).click()
  await expect(details.getByText('nobody sees it')).toHaveCount(0)
  await expect(details.getByRole('button', { name: 'Ground: none' })).toBeVisible()
  await near(page, place, [16, 16, 48])
  await undoes('take away the grass')
  await page.getByRole('button', { name: /^Undo/ }).click()
  await near(page, place, [121, 179, 90])
})

test('another ground from the menu, by keys: night, then sand', async ({ page }) => {
  const { details, at, undoes } = await begin(page, 'From above')
  const place = await at(104, 105)
  await details.getByRole('button', { name: 'Ground: grass' }).focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Ground' })
  await expect(menu.getByRole('menuitem')).toContainText([
    'Grass',
    'Sand',
    'Water',
    'Floor',
    'Night sky',
    'None',
  ])
  await shot(page, 'ground-menu')
  await page.keyboard.type('Night')
  await page.keyboard.press('Enter')
  await undoes('change the ground to a night sky')
  await near(page, place, [16, 16, 48])
  await shot(page, 'ground-night')
  await details.getByRole('button', { name: 'Ground: none' }).click()
  await menu.getByRole('menuitem', { name: 'Sand' }).click()
  await undoes('change the ground to sand')
  await expect(details.getByRole('button', { name: 'Ground: sand' })).toBeVisible()
})

test('an enemy that flies as a Projectile does not end by itself, unless somebody says so', async ({
  page,
}) => {
  const { details, click } = await begin(page, 'From above')
  await page.keyboard.press('Escape')
  await click(320, 180)
  await details.getByRole('button', { name: 'Trait', exact: true }).click()
  await page.getByRole('button', { name: /^Projectile/ }).click()
  await page.getByRole('button', { name: 'Use Projectile' }).click()
  await expect(details).toContainText('400 px/s')
  await expect(details).not.toContainText('gone after')
  await details.getByRole('button', { name: 'Settings of Projectile' }).click()
  const lasts = page.getByRole('textbox', { name: 'Lasts' })
  await expect(lasts).toHaveValue('0')
  await shot(page, 'projectile')
  await lasts.fill('10')
  await lasts.press('Enter')
  await page.keyboard.press('Escape')
  await expect(details).toContainText('400 px/s, gone after 10 seconds')
})
