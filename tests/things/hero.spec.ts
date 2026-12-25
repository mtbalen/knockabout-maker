// The starter's Crab walks with the arrow keys. Whoever brings a Knight means the Knight.
import { begin } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const offer = (page: Page) => page.getByRole('button', { name: 'Use Knight instead of Crab', exact: true })
const add = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}
const things = (page: Page) => page.locator('[data-thing]')

test('a Knight from our pictures may take the place of the Crab, also once it is placed, in one step', async ({
  page,
}) => {
  const { click, field, undoes } = await begin(page, 'From above')
  await add(page, 'Knight')
  await expect(page.getByText('Crab walks with the arrow keys, and Knight does not.')).toBeVisible()
  // Only one sentence at a time.
  await expect(page.getByText('Two rules show when Knight walks.')).toHaveCount(0)
  await click(160, 240)
  await undoes('place Knight')
  await expect(offer(page)).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hero.png` })
  await offer(page).click()
  await undoes('use Knight instead of Crab')
  await expect(offer(page)).toHaveCount(0)
  await expect(things(page)).toHaveCount(1)
  await expect(things(page)).toContainText('Knight')
  await page.keyboard.press('Escape')
  // Where it was put, and nobody where the Crab was.
  await click(320, 180)
  await expect(field('X')).toHaveCount(0)
  await click(160, 240)
  await expect(field('X')).toHaveValue('160')
  await expect(page.getByRole('region', { name: 'Details' }).getByText('Top-down Mover')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(things(page)).toHaveCount(2)
  await expect(offer(page)).toHaveCount(0)
})

test('nothing is offered for a Tree, nor for a second figure once the first has taken over', async ({
  page,
}) => {
  const { click } = await begin(page, 'From above')
  await add(page, 'Tree')
  await click(160, 240)
  await expect(page.getByRole('button', { name: /^Use .+ instead of/ })).toHaveCount(0)
  await add(page, 'Knight')
  await offer(page).click()
  await add(page, 'Dragon')
  await expect(page.getByText('Two rules show when Dragon walks.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Use .+ instead of/ })).toHaveCount(0)
})

test('a Chaser that is added by hand notices from anywhere, and one with a limit says so', async ({
  page,
}) => {
  const { click, details } = await begin(page, 'From above')
  await add(page, 'Dragon')
  await click(600, 40)
  await details.getByRole('button', { name: 'Trait', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Add a trait' })
    .getByRole('button', { name: /^Chaser/ })
    .click()
  await expect(details.getByText('Towards Crab, 90 px/s', { exact: true })).toBeVisible()
  await details.getByRole('button', { name: 'Settings' }).click()
  const near = page.getByRole('textbox', { name: /^Notices within/ })
  await expect(near).toHaveValue('0')
  await near.fill('200')
  await near.press('Enter')
  await expect(details.getByText('Towards Crab, 90 px/s, once within 200 px')).toBeVisible()
})
