// A finished game on Home: Play first, and Look inside second.
import { faults } from './faults.ts'
import { expect, type Page, test } from './test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const playing = (page: Page) => page.getByRole('region', { name: 'Playing Six Loose Bolts' })
async function play(page: Page) {
  await page.goto('/')
  await button(page, 'Play Six Loose Bolts').click()
  await expect(playing(page)).toBeVisible()
  await playing(page).frameLocator('iframe').locator('canvas').first().waitFor({ timeout: 20_000 })
}

test('it has a place of its own, below the games to take apart', async ({ page }) => {
  await page.goto('/')
  const small = page.locator('section', { has: page.getByRole('heading', { name: 'Take one apart' }) })
  const large = page.locator('section', { has: page.getByRole('heading', { name: 'Finished games' }) })
  await expect(small.getByRole('heading', { level: 3 })).toHaveText(['Moth Supper', 'Small Supper'])
  await expect(large.getByRole('heading', { level: 3 })).toHaveText(['Six Loose Bolts', 'The Ninth Loaf'])
  await expect(large.getByRole('button')).toHaveText(['Play', 'Look inside', 'Play', 'Look inside'])
  await expect(small.getByRole('button', { name: /^Play/ })).toHaveCount(0)
  expect(await faults(page)).toEqual([])
  await large.scrollIntoViewIfNeeded()
  await shot(page, 'finished-home')
})

test('Play plays it at once, makes no game of it, and Home, Back and the keys lead back', async ({
  page,
}) => {
  await play(page)
  await expect(page.locator('iframe')).toBeFocused()
  await expect(button(page, 'Restart')).toBeEnabled()
  await shot(page, 'finished-play')
  expect(await faults(page)).toEqual([])
  const box = await page.locator('iframe').boundingBox()
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(16 / 9, 1)
  await button(page, 'Restart').click()
  await expect(page.locator('iframe')).toBeFocused()
  // Esc leaves the game for the buttons, as on the bench.
  await page.keyboard.press('Escape')
  await expect(button(page, 'Home')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(playing(page)).toHaveCount(0)
  await expect(button(page, 'Play Six Loose Bolts')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Carry on' })).toHaveCount(0)

  await page.keyboard.press('Enter')
  await expect(playing(page)).toBeVisible()
  await page.goBack()
  await expect(playing(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Finished games' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Carry on' })).toHaveCount(0)
})

test('Look inside opens a copy, from the card and from the game', async ({ page }) => {
  await play(page)
  await button(page, 'Look inside').click()
  await expect(page.getByRole('application')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  await page.goBack()
  await expect(button(page, 'Open Six Loose Bolts')).toBeVisible()
  // Not the address of the game that was played: Back from there would seem to do nothing.
  await expect(page).not.toHaveURL(/playing/)
  await button(page, 'Look inside Six Loose Bolts').click()
  await expect(page.getByRole('application')).toBeVisible()
  await page.goBack()
  await expect(button(page, 'Open Six Loose Bolts 2')).toBeVisible()
})

test('one that is on its way can be stopped, and one that cannot be fetched says so', async ({ page }) => {
  await page.goto('/')
  let answer = () => {}
  const waits = new Promise<void>((done) => {
    answer = done
  })
  await page.route('**/six-loose-bolts.knock', async (route) => {
    await waits
    await route.abort()
  })
  await button(page, 'Play Six Loose Bolts').click()
  await button(page, 'Stop fetching Six Loose Bolts').click()
  await expect(button(page, 'Play Six Loose Bolts')).toBeFocused()
  answer()
  await expect(page.getByText('could not be opened')).toHaveCount(0)
  await button(page, 'Play Six Loose Bolts').click()
  await expect(
    page.getByText('Six Loose Bolts could not be opened. Are you offline? Try again.'),
  ).toBeVisible()
  await expect(playing(page)).toHaveCount(0)
})

test('a game that is played again offers to go on where it was left', async ({ page, context }, info) => {
  test.setTimeout(180_000)
  const game = (on: Page) => playing(on).frameLocator('iframe')
  const card = (on: Page) => game(on).getByRole('dialog')
  const kept = (on: Page) =>
    on.evaluate(() => {
      const key = Object.keys(localStorage).find((each) => each.startsWith('knockabout-moment:'))
      return key ? localStorage.getItem(key) : null
    })
  /**
   * Plays, with a press, until something is written, which is after ten seconds of the game. A slow computer writes
   * only as one leaves, and then five seconds of the game must be over.
   */
  const playOn = async (on: Page) => {
    const before = await kept(on)
    await expect(on.locator('iframe')).toBeFocused()
    await on.keyboard.press('ArrowRight', { delay: 100 })
    for (let i = 0; i < 40 && (await kept(on)) === before; i++) await on.waitForTimeout(1000)
  }
  await play(page)
  await expect(card(page)).toHaveCount(0)
  await playOn(page)
  await button(page, 'Home').click()
  await expect(playing(page)).toHaveCount(0)
  expect(await kept(page)).not.toBeNull()

  await play(page)
  await expect(card(page)).toContainText('You stopped here on', { timeout: 20_000 })
  await expect(card(page)).toContainText('Six Loose Bolts')
  await expect(playing(page).getByText('Paused.')).toHaveCount(0)
  await shot(page, `goon-home-card-${info.project.name}`)
  await card(page).getByRole('button', { name: 'Go on' }).click()
  const ready = game(page).getByRole('button', { name: 'Tap or press a key when you are ready' })
  await expect(ready).toBeVisible()
  await page.waitForTimeout(400)
  await shot(page, `goon-home-ready-${info.project.name}`)
  await ready.click()
  await expect(ready).toBeHidden()
  await playOn(page)

  // The tab goes without a word. What was told in the last ten seconds is there.
  await page.close()
  const next = await context.newPage()
  await play(next)
  await expect(card(next)).toContainText('You stopped here on', { timeout: 20_000 })
  await card(next).getByRole('button', { name: 'Start again' }).click()
  await expect(card(next)).toBeHidden()
})

test('the large game at the top starts on one press, by its picture too, and changes with each visit', async ({
  page,
}) => {
  await page.goto('/')
  const big = page.locator('.big-game')
  const more = page.locator('.more li')
  await expect(big.getByRole('heading')).toHaveText('Six Loose Bolts')
  await expect(more).toHaveText(['The Ninth Loaf', 'Small Supper'])
  await button(page, 'Play: Six Loose Bolts').click()
  await expect(playing(page)).toBeVisible()
  await button(page, 'Home').click()
  await expect(button(page, 'Play: Six Loose Bolts')).toBeFocused()
  await big.locator('img').click({ position: { x: 200, y: 100 } })
  await expect(playing(page)).toBeVisible()
  await page.goBack()
  // A small one plays from here too, and nothing has been made.
  await button(page, 'Small Supper: play').click()
  await expect(page.getByRole('region', { name: 'Playing Small Supper' })).toBeVisible()
  await button(page, 'Home').click()
  await expect(button(page, 'Small Supper: play')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Carry on' })).toHaveCount(0)
  await page.reload()
  await expect(big.getByRole('heading')).toHaveText('The Ninth Loaf')
  await expect(more).toHaveText(['Six Loose Bolts', 'Small Supper'])
  await page.reload()
  await expect(big.getByRole('heading')).toHaveText('Six Loose Bolts')
})

test('See all leads to every game of ours, with the keys', async ({ page }) => {
  await page.goto('/')
  await button(page, 'See all').focus()
  await page.keyboard.press('Enter')
  const heading = page.getByRole('heading', { name: 'Take one apart' })
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Open the sample Moth Supper')).toBeFocused()
})
