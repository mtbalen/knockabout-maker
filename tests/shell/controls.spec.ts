import { expect, test } from './test.ts'

test.beforeEach(async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(String(error)))
  await page.goto('/controls.html')
  await expect(page.getByRole('heading', { name: 'Shared controls' })).toBeVisible()
  expect(problems).toEqual([])
})

test('the fonts are ours', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready)
  const loaded = await page.evaluate(() =>
    [...document.fonts]
      .filter(({ status }) => status === 'loaded')
      .map(({ family }) => family.replaceAll('"', '')),
  )
  expect(loaded.sort()).toEqual(['Atkinson Mono', 'Atkinson Next', 'Bricolage'])
})

test('a number: typed, stepped, and kept in range', async ({ page }) => {
  const x = page.getByLabel('X', { exact: true })
  await x.fill('99')
  await x.press('Enter')
  await x.press('ArrowUp')
  await expect(x).toHaveValue('100')
  await x.press('Shift+ArrowUp')
  await expect(x).toHaveValue('110')
  await x.fill('5000')
  await x.press('Tab')
  await expect(x).toHaveValue('1000')
  await expect(page.getByLabel('Speed (px/s)')).toHaveAttribute('placeholder', 'Mixed')
})

test('a menu works by keyboard, and gives focus back', async ({ page }) => {
  const more = page.getByRole('button', { name: 'More', exact: true }).first()
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: /Duplicate/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('output')).toHaveText('deleted')
  await expect(more).toBeFocused()
})

test('a dialog keeps focus, and Esc closes it', async ({ page }) => {
  const ask = page.getByRole('button', { name: 'Ask' })
  await ask.click()
  await expect(page.getByRole('dialog', { name: 'You already have Tide Out here' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Open as a copy' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(ask).toBeFocused()
})

test('a choice', async ({ page }) => {
  await page.getByRole('button', { name: /At the end/ }).click()
  await page.getByRole('option', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: /At the end/ })).toContainText('Stop')
})

test('fifty pictures: in groups, found by other words, and Enter takes the first', async ({ page }) => {
  const open = page.getByRole('button', { name: 'Pictures', exact: true })
  await open.click()
  const panel = page.getByRole('dialog', { name: 'Pictures' })
  await expect(panel.locator('[data-picture]')).toHaveCount(50)
  await expect(panel.getByRole('heading')).toHaveText([
    ...['People', 'Animals', 'Food', 'Things to find', 'Plants'],
  ])
  // It fits a small window: the rest scrolls inside it.
  const box = await panel.boundingBox()
  expect(box?.height).toBeLessThan(420)
  const find = panel.getByRole('searchbox', { name: 'Find a picture' })
  await find.fill('treasure')
  await expect(panel.locator('[data-picture]')).toHaveText(['Star 1', 'Star 2', 'Star 3', 'Star 4', 'Star 5'])
  await expect(panel.getByRole('status')).toHaveText('5 found.')
  await find.fill('gold food')
  await expect(panel.locator('[data-picture]')).toHaveText(['Star 3'])
  await find.fill('zebra')
  await expect(panel.getByText('None of ours is called that. You can draw it.')).toBeVisible()
  await find.press('Enter')
  await expect(panel).toBeVisible()
  await find.fill('crab')
  await find.press('Enter')
  await expect(panel).toBeHidden()
  await expect(page.locator('output')).toHaveText('Crab 1')
})
