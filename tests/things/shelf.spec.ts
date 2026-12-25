// The Shelf: finding, hearing and using what we give away. Nobody can hear here: what is checked is that the right file is
// played, kept, and named by the game.
import type { Page } from '@playwright/test'
import { begin, inARow } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

/** Notes each sound that starts in the editor's own page: its length, and between which points it goes round. */
async function ears(page: Page) {
  await page.addInitScript(() => {
    const heard: { loops: boolean; from: number; to: number; seconds: number }[] = []
    Object.assign(window, { heard })
    const { start } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (...when) {
      heard.push({
        ...{ loops: this.loop, from: this.loopStart, to: this.loopEnd },
        seconds: this.buffer?.duration ?? 0,
      })
      return start.apply(this, when)
    }
  })
  return () =>
    page.evaluate(
      () =>
        (window as unknown as { heard: { loops: boolean; from: number; to: number; seconds: number }[] })
          .heard,
    )
}
const sheet = (page: Page) => page.getByRole('dialog', { name: /^Shelf/ })
const music = (page: Page) => page.getByRole('button', { name: /^Music:/ })
const undoes = (page: Page, words: string | RegExp) =>
  expect(page.getByRole('button', { name: words })).toBeVisible()
/** Holds back what is asked for at `path`, until the answer is called. */
async function holdBack(page: Page, path: string) {
  let come = () => {}
  const held = new Promise<void>((done) => {
    come = done
  })
  await page.route(path, async (route) => {
    await held
    await route.continue()
  })
  return () => come()
}
/** Where everything is that can be clicked in the sheet, by its words. */
const places = (page: Page) =>
  sheet(page).evaluate((it) =>
    [...it.querySelectorAll('button, input, [role="radio"]')].map((each) => {
      const { x, y, width, height } = each.getBoundingClientRect()
      return `${each.getAttribute('aria-label') ?? each.textContent}: ${[x, y, width, height].map(Math.round)}`
    }),
  )
async function openShelf(page: Page) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'All pictures on the Shelf' }).click()
  await expect(sheet(page)).toBeVisible()
}

test('music for a scene: hear one, use it, play the game, and then none', async ({ page }) => {
  const heard = await ears(page)
  await begin(page, 'Side-on')
  await expect(music(page)).toHaveText(/none/)
  await music(page).click()
  await sheet(page).getByRole('radio', { name: 'Spooky' }).click()
  const [first] = await sheet(page).locator('.sh-track').all()
  const name = (await first!.getAttribute('data-picture')) as string
  await first!.click()
  await expect.poll(async () => (await heard()).length).toBe(1)
  const [one] = await heard()
  // It goes round between its points, and not from end to end: outside them is only what makes the join smooth.
  expect(one).toMatchObject({ loops: true, from: 0.25 })
  expect(one!.to).toBeLessThan(one!.seconds)
  expect(one!.to).toBeGreaterThan(one!.seconds - 0.6)
  // A second click stops it.
  await first!.click()
  await expect(sheet(page).getByRole('button', { name: 'Hear it', exact: true })).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Use in Scene 1' }).click()
  await expect(sheet(page)).toContainText(`Scene 1 plays ${name} now.`)
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(music(page)).toHaveText(new RegExp(name))
  await undoes(page, `Undo: play ${name} in Scene 1`)
  // It is in the game, also after the page is loaded again.
  await page.reload()
  await expect(music(page)).toHaveText(new RegExp(name))
  await music(page).click()
  await sheet(page).getByRole('button', { name: 'No music' }).click()
  await expect(sheet(page)).toContainText('Scene 1 has no music yet.')
  await page.keyboard.press('Escape')
  await expect(music(page)).toHaveText(/none/)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(music(page)).toHaveText(new RegExp(name))
})

test('a sound is found in spite of a slip, heard once, and is in the game', async ({ page }) => {
  const heard = await ears(page)
  await begin(page, 'Empty')
  await openShelf(page)
  await sheet(page)
    .getByRole('radio', { name: 'Sounds' })
    .or(sheet(page).getByRole('button', { name: 'Sounds', exact: true }))
    .click()
  await sheet(page).getByRole('searchbox', { name: 'Find a sound' }).fill('thundre')
  const track = sheet(page).locator('.sh-track').first()
  await expect(track).toHaveAttribute('data-picture', /thunder/i)
  // Not by pointing at it.
  await track.hover()
  expect(await heard()).toEqual([])
  await track.click()
  await expect.poll(async () => (await heard()).length).toBe(1)
  expect((await heard())[0]).toMatchObject({ loops: false })
  await sheet(page)
    .getByRole('button', { name: /^Add .* to the game$/ })
    .click()
  await expect(sheet(page)).toContainText('is in the game now. A rule can play it')
})

test('a rule plays a sound from the Shelf, chosen in its gap', async ({ page }) => {
  await ears(page)
  await begin(page, 'Moth Supper')
  await page.getByRole('application').focus()
  await inARow(page, 'g', 'r')
  await expect(page.locator('[data-pane="rulebook"] [data-first-focus]').first()).toBeFocused()
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  const field = page.getByRole('combobox', { name: 'which sound?' })
  await expect(field).toBeFocused()
  await page.keyboard.type('stone gate')
  await expect(page.getByRole('option', { name: /^Stone gate\./ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?Stone gate/)
})

test('who types faster than the list of the Shelf comes still gets the first that fits', async ({ page }) => {
  const come = await holdBack(page, '**/shelf/now/library.json')
  await begin(page, 'Moth Supper')
  await page.getByRole('application').focus()
  await inARow(page, 'g', 'r')
  await expect(page.locator('[data-pane="rulebook"] [data-first-focus]').first()).toBeFocused()
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'which sound?' })).toBeFocused()
  await page.keyboard.type('stone gate')
  await expect(page.getByRole('option', { name: /^Stone gate\./ })).toHaveCount(0)
  come()
  await expect(page.getByRole('option', { name: /^Stone gate\./ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?Stone gate/)
})
test('by the keys alone: a picture becomes a Thing in hand', async ({ page }) => {
  const bench = await begin(page, 'Side-on')
  await openShelf(page)
  await expect(sheet(page).getByRole('searchbox', { name: 'Find a picture' })).toBeFocused()
  await page.keyboard.type('robot')
  const robot = sheet(page).locator('.sh-picture').first()
  await expect(robot).toHaveText('Robot')
  await page.keyboard.press('ArrowDown')
  await expect(robot).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await undoes(page, /^Undo: .*Robot/)
  await bench.click(320, 200)
  await expect(bench.details).toContainText('1 Robot in 1 scene.')
})

test('what is not there leads on: to all pictures, or to drawing', async ({ page }) => {
  await begin(page, 'Side-on')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Find a picture' }).fill('zzyzx')
  await page.getByRole('button', { name: 'Look for “zzyzx” on the Shelf' }).click()
  await expect(sheet(page)).toContainText('Nothing here is called that.')
  await sheet(page).getByRole('searchbox').fill('robot')
  await sheet(page).getByRole('radio', { name: 'Nature' }).click()
  await expect(sheet(page)).toContainText(/Nothing here, but \d+ among all pictures\./)
  await sheet(page)
    .getByRole('button', { name: /^Show (it|them)$/ })
    .click()
  await expect(sheet(page).locator('.sh-picture').first()).toHaveText('Robot')
  await sheet(page).getByRole('searchbox').fill('zzyzx')
  await sheet(page).getByRole('button', { name: 'Draw it' }).click()
  await expect(sheet(page)).toHaveCount(0)
})

test('without its files the Shelf says so, changes nothing, and tries again', async ({ page }) => {
  await ears(page)
  await page.route('**/shelf/**', (route) => route.abort())
  await begin(page, 'Side-on')
  await music(page).click()
  await expect(sheet(page).getByRole('alert')).toContainText('needs the internet the first time')
  await page.unroute('**/shelf/**')
  await page.route('**/shelf/files/**', (route) => route.abort())
  await sheet(page).getByRole('button', { name: 'Try again' }).click()
  await sheet(page).locator('.sh-track').first().click()
  await expect(sheet(page)).toContainText('could not be fetched')
  await sheet(page).getByRole('button', { name: 'Use in Scene 1' }).click()
  await expect(sheet(page)).toContainText('Nothing has changed.')
  await expect(sheet(page)).toContainText('Scene 1 has no music yet.')
  await page.unroute('**/shelf/files/**')
  await sheet(page).getByRole('button', { name: 'Use in Scene 1' }).click()
  await expect(sheet(page)).toContainText('Press Play to hear it in the game.')
})

test('tiles come into the hand and are painted, and a house from the same set stands on them', async ({
  page,
}) => {
  const bench = await begin(page, 'From above')
  await openShelf(page)
  await sheet(page).getByRole('searchbox').fill('village paths')
  await sheet(page).locator('.sh-picture', { hasText: 'paths' }).first().click()
  await expect(page.getByText(/In your hand: Village paths\./)).toBeVisible()
  // The grass of this start is of another set, and stays.
  await bench.drag([60, 200], [400, 200])
  await page.getByRole('button', { name: 'Paint over them' }).click()
  await bench.drag([60, 200], [400, 200])
  await undoes(page, /^Undo: paint \d+ tiles$/)
  await page.keyboard.press('Escape')
  await openShelf(page)
  await sheet(page).getByRole('searchbox').fill('bakery')
  await sheet(page).locator('.sh-picture').first().click()
  await undoes(page, /^Undo: add Bakery$/)
  await bench.click(300, 120)
  await undoes(page, /^Undo: place Bakery$/)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/village.png` })
})

test('a Thing gets another picture, in one step, and goes on doing what it did', async ({ page }) => {
  const bench = await begin(page, 'From above')
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crab' }).click()
  await bench.details.getByRole('button', { name: 'Picture from the Shelf' }).click()
  await sheet(page).getByRole('searchbox').fill('knight')
  await sheet(page).locator('.sh-picture', { hasText: 'Knight' }).first().click()
  await expect(sheet(page)).toHaveCount(0)
  const undo = page.getByRole('button', { name: /^Undo: .*picture/ })
  await expect(undo).toBeVisible()
  // Its name and what it does are the maker's.
  await expect(bench.details).toContainText('Crab')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
  const game = page.locator('.play-pane iframe')
  await page.waitForTimeout(700)
  const still = await game.screenshot()
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(400)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dressed.png` })
  expect((await game.screenshot()).equals(still)).toBe(false)
  await page.keyboard.up('ArrowRight')
})

test('a graveyard: what is behind the scene, somebody who walks, and spooky music, from the Shelf', async ({
  page,
}) => {
  const bench = await begin(page, 'Side-on')
  const behind = page.getByRole('button', { name: /^Behind it:/ })
  await behind.click()
  // Opened for this, it shows only this.
  await expect(sheet(page).locator('.sh-picture')).not.toHaveCount(0)
  await sheet(page).locator('.sh-picture', { hasText: 'Graveyard' }).first().click()
  await expect(behind).toHaveText(/Graveyard/)
  await openShelf(page)
  await sheet(page).getByRole('searchbox').fill('pyjamas')
  await sheet(page).locator('.sh-picture').first().click()
  await undoes(page, /^Undo: add Child/)
  await bench.click(300, 200)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
  await page.waitForTimeout(1500)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/graveyard.png` })
  await page.getByRole('button', { name: /^Stop \(/ }).click()
  await behind.click()
  await sheet(page).getByRole('button', { name: 'Nothing behind this scene' }).click()
  await expect(behind).toHaveText(/only the colour/)
})

test('every small picture that is on the screen comes, also from the last rows of its set', async ({
  page,
}) => {
  await begin(page, 'Side-on')
  await openShelf(page)
  /** Names of those that are seen and have nothing to show. */
  const empty = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.sh-picture')]
        .filter((each) => {
          const { top, bottom } = each.getBoundingClientRect()
          const image = each.querySelector('img')
          return top >= 0 && bottom <= innerHeight && !(image?.complete && image.naturalWidth > 0)
        })
        .map((each) => each.textContent),
    )
  await expect.poll(empty).toEqual([])
  for (const word of ['dog', 'pirate', 'monster']) {
    await sheet(page).getByRole('searchbox').fill(word)
    await expect(sheet(page).locator('.sh-picture')).not.toHaveCount(0)
    await expect.poll(empty).toEqual([])
  }
})

test('a ground for the scene covers it at once, and the walls stay', async ({ page }) => {
  const { details, undoes: undo } = await begin(page, 'From above')
  await details.getByRole('button', { name: 'Ground: grass' }).click()
  await page.getByRole('menuitem', { name: 'More grounds…' }).click()
  await expect(sheet(page)).toHaveAccessibleName('Shelf: ground for the scene')
  // From above, as this game is seen.
  await expect(sheet(page).getByRole('radio', { name: 'From above' })).toBeChecked()
  const grounds = sheet(page).locator('.sh-picture.tiles')
  await expect(grounds.filter({ hasText: 'Village paths' })).toBeVisible()
  // Of walls there is no ground.
  await expect(grounds.filter({ hasText: 'Brick wall' })).toHaveCount(0)
  await expect(sheet(page).getByLabel('Kinds of pictures')).toHaveCount(0)
  const [ground] = await grounds.all()
  const name = (await ground!.getAttribute('data-picture')) as string
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shelf-grounds.png` })
  await ground!.click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.locator('.floating')).toContainText(`The ground of Scene 1 is ${name} now.`)
  await expect(details.getByRole('button', { name: `Ground: ${name}` })).toBeVisible()
  await undo(`change the ground to ${name}`)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shelf-ground.png` })
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(details.getByRole('button', { name: 'Ground: grass' })).toBeVisible()
})

test('something behind an isometric scene shows all around, so nothing is said to cover it', async ({
  page,
}) => {
  const { details } = await begin(page, 'Isometric')
  await details.getByRole('button', { name: /^Behind it/ }).click()
  await sheet(page).locator('.sh-picture.backdrop').first().click()
  await expect(details.getByRole('button', { name: 'Ground: grass' })).toBeVisible()
  await expect(details.getByText('nobody sees it')).toHaveCount(0)
})

test('tiles from the Shelf are one of the ways in Paint, with tiles and without', async ({ page }) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'Paint', exact: true }).click()
  await page.getByRole('button', { name: 'From the Shelf' }).click()
  await expect(sheet(page)).toHaveAccessibleName('Shelf: tiles to paint with')
  await sheet(page).locator('.sh-picture.tiles').first().click()
  await expect(page.locator('.floating')).toContainText('In your hand:')
  await page.getByRole('button', { name: 'More tiles' }).click()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/more-tiles.png` })
  await page.getByRole('button', { name: 'From the Shelf' }).click()
  await expect(sheet(page)).toBeVisible()
})

test('something from the Shelf behind the scene is said to be covered by the grass', async ({ page }) => {
  const { details } = await begin(page, 'From above')
  await details.getByRole('button', { name: /^Behind it/ }).click()
  await sheet(page).getByRole('radio', { name: 'Both' }).click()
  await sheet(page).locator('.sh-picture.backdrop').first().click()
  await expect(details.getByText('Grass covers it, so nobody sees it.')).toBeVisible()
  await details.getByRole('button', { name: 'Take away the grass' }).click()
  await expect(details.getByText('nobody sees it')).toHaveCount(0)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/backdrop.png` })
})

test('first comes a mix, then the sets by plain names, and who made one is a click away', async ({
  page,
}) => {
  await begin(page, 'Side-on')
  await openShelf(page)
  const mix = sheet(page).getByRole('region', { name: 'To begin with' })
  await expect(mix.locator('.sh-picture')).toHaveCount(18)
  for (const name of ['Knight', 'Goblin', 'Coin', 'Stone block'])
    await expect(mix.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('heading', { name: /side-on/ })).toHaveCount(0)
  const about = sheet(page).getByRole('button', { name: 'About Animals' })
  await expect(sheet(page)).not.toContainText('Free to use')
  await about.click()
  await expect(about).toHaveAttribute('aria-expanded', 'true')
  await expect(sheet(page)).toContainText('By Knockabout (made with AI). Free to use (CC0).')
  // Side-on and from above at once: then the names say which.
  await sheet(page).getByText('Both', { exact: true }).click()
  await expect(sheet(page).getByRole('heading', { name: /^Animals side-on/ })).toBeVisible()
  await mix.getByRole('button', { name: 'Knight', exact: true }).click()
  await undoes(page, /^Undo: add Knight$/)
})

test('nothing in the sheet moves once it can be clicked: not when the list comes, nor the small pictures', async ({
  page,
}) => {
  const list = await holdBack(page, '**/shelf/now/library.json')
  const pictures = await holdBack(page, '**/shelf/files/*')
  await begin(page, 'Side-on')
  await openShelf(page)
  await expect(sheet(page)).toContainText('One moment…')
  const early = await places(page)
  await expect(sheet(page).locator('.sh-picture')).toHaveCount(0)
  list()
  await expect(sheet(page).getByRole('button', { name: 'Knight', exact: true }).first()).toBeVisible()
  const before = await places(page)
  // What was there first is where it was: the ways between kinds, the search, and Close.
  expect(before).toEqual(expect.arrayContaining(early))
  pictures()
  await expect
    .poll(() =>
      sheet(page)
        .locator('.sh-small img')
        .first()
        .evaluate((it: HTMLImageElement) => it.complete && it.naturalWidth > 0),
    )
    .toBe(true)
  expect(await places(page)).toEqual(before)
})

test('the grounds for a scene are all there at once', async ({ page }) => {
  const list = await holdBack(page, '**/shelf/now/library.json')
  // Their contents are not needed to show them.
  await page.route('**/shelf/sets/*', (route) => route.abort())
  const { details } = await begin(page, 'From above')
  await details.getByRole('button', { name: 'Ground: grass' }).click()
  await page.getByRole('menuitem', { name: 'More grounds…' }).click()
  await expect(sheet(page)).toContainText('One moment…')
  list()
  await expect(sheet(page).locator('.sh-picture.tiles', { hasText: 'Village paths' })).toBeVisible()
})

test('a track that comes late, or never, moves none of its buttons, nor the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await ears(page)
  await begin(page, 'Moth Supper')
  await page.getByRole('application').focus()
  await inARow(page, 'g', 'l')
  await expect(sheet(page)).toBeVisible()
  await sheet(page).getByText('Music', { exact: true }).click()
  const come = await holdBack(page, '**/shelf/files/*')
  const track = sheet(page).locator('.sh-track').nth(1)
  await track.click()
  const use = sheet(page).getByRole('button', { name: /^Use in/ })
  const hear = sheet(page).locator('.sh-hear')
  await expect(hear).toHaveText('Getting it…')
  const where = async () => [await use.boundingBox(), await track.boundingBox(), await hear.boundingBox()]
  const before = await where()
  come()
  await expect(hear).toHaveText('Stop')
  expect(await where()).toEqual(before)
  await page.unroute('**/shelf/files/*')
  await page.route('**/shelf/files/*', (route) => route.abort())
  await sheet(page).locator('.sh-track').nth(3).click()
  await expect(sheet(page).getByRole('status').filter({ hasText: 'could not be fetched' })).toBeVisible()
  // The words above may take a second line: the button is where it was.
  const { y } = (await hear.boundingBox()) ?? {}
  expect(y).toBe(before[2]?.y)
})

test('a theme shows what belongs together, by kinds, with its music, and leads back', async ({ page }) => {
  await begin(page, 'Side-on')
  await openShelf(page)
  const themes = sheet(page).getByRole('region', { name: 'Themes' })
  if (process.env.SHOTS) {
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${process.env.SHOTS}/themes.png` })
    await page.setViewportSize({ width: 390, height: 780 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${process.env.SHOTS}/themes-phone.png` })
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await themes.getByRole('button', { name: 'Space', exact: true }).click()
  await expect(sheet(page).getByRole('heading', { name: 'Space', exact: true })).toBeVisible()
  await expect(themes).toHaveCount(0)
  for (const kind of ['People', 'Creatures', 'Vehicles', 'Backdrops'])
    await expect(sheet(page).getByRole('region', { name: kind, exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Astronaut', exact: true })).toBeVisible()
  // Borrowed from another set.
  await expect(sheet(page).getByRole('button', { name: 'Starry sky', exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Moon valley', exact: true })).toBeVisible()
  if (process.env.SHOTS) {
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${process.env.SHOTS}/theme-space.png` })
  }
  await expect(sheet(page).getByRole('button', { name: 'Knight', exact: true })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Music for it' }).click()
  const music = sheet(page).getByRole('region', { name: 'For Space' })
  await expect(music.locator('.sh-track').first()).toContainText('Shooting stars')
  await sheet(page).getByText('Pictures', { exact: true }).click()
  await sheet(page).getByRole('button', { name: 'All themes' }).click()
  await expect(themes).toBeVisible()
  // A search looks through everything, whatever the theme.
  await themes.getByRole('button', { name: 'Space', exact: true }).click()
  await sheet(page).getByRole('searchbox').fill('knight')
  await expect(sheet(page).getByRole('button', { name: 'Knight', exact: true })).toBeVisible()
})

test('several at once: the sheet stays open, each is ticked, and the first is in hand at the end', async ({
  page,
}) => {
  await begin(page, 'Empty')
  await openShelf(page)
  const several = sheet(page).getByRole('button', { name: 'Take several' })
  await several.click()
  await expect(several).toHaveAttribute('aria-pressed', 'true')
  const mix = sheet(page).getByRole('region', { name: 'To begin with' })
  for (const name of ['Goblin', 'Coin', 'Stone block'])
    await mix.getByRole('button', { name, exact: true }).click()
  const said = sheet(page).locator('.sh-taken')
  await expect(said).toHaveText('3 taken: Goblin, Coin, Stone block.')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/several.png` })
  await expect(mix.getByRole('button', { name: 'Coin', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // Once is enough: a Thing is placed as often as one likes.
  await mix.getByRole('button', { name: 'Coin', exact: true }).click()
  await expect(said).toContainText('Coin is in the game already')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(sheet(page)).toHaveCount(0)
  const strip = page.locator('[data-pane="things"]')
  for (const name of ['Goblin', 'Coin', 'Stone block']) await expect(strip).toContainText(name)
  await expect(strip).not.toContainText('Coin 2')
  await undoes(page, /^Undo: add Stone block$/)
})

test('a piece that is pointed at moves and says what it can do; the rest of the list stays where it is', async ({
  page,
}) => {
  await begin(page, 'Side-on')
  await openShelf(page)
  const mix = sheet(page).getByRole('region', { name: 'To begin with' })
  const knight = mix.getByRole('button', { name: 'Knight', exact: true })
  const before = await places(page)
  // Its picture is as large as its place.
  expect(await knight.locator('.sh-small').boundingBox()).toMatchObject({ width: 64, height: 64 })
  await knight.hover()
  await expect(sheet(page).locator('#sh-can')).toHaveText(
    /^Knight: you steer it with the arrow keys, and it jumps\. Pictures: walk/,
  )
  const canvas = knight.locator('canvas')
  await expect(canvas).toHaveAttribute('data-moves', '')
  const seen = () => canvas.evaluate((each: HTMLCanvasElement) => each.toDataURL())
  const first = await seen()
  await expect.poll(seen).not.toBe(first)
  if (process.env.SHOTS) {
    await page.waitForTimeout(1300)
    await page.screenshot({ path: `${process.env.SHOTS}/moving.png` })
  }
  expect(await places(page)).toEqual(before)
  // The keyboard's place does the same, and a screen reader hears it.
  await page.mouse.move(2, 2)
  await expect(canvas).toHaveCount(0)
  await sheet(page).getByRole('searchbox').focus()
  await mix.getByRole('button', { name: 'Coin', exact: true }).focus()
  await expect(mix.getByRole('button', { name: 'Coin', exact: true })).toHaveAccessibleDescription(/^Coin: /)
})
test('whoever wants no motion gets the words alone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page, 'Side-on')
  await openShelf(page)
  const knight = sheet(page)
    .getByRole('region', { name: 'To begin with' })
    .getByRole('button', { name: 'Knight', exact: true })
  await knight.hover()
  await expect(sheet(page).locator('#sh-can')).toHaveText(/^Knight: /)
  await page.waitForTimeout(400)
  await expect(knight.locator('canvas[data-moves]')).toHaveCount(0)
})

test('it opens where it was left, and what was used last is on top', async ({ page }) => {
  await begin(page, 'Side-on')
  await openShelf(page)
  await expect(sheet(page).getByRole('region', { name: 'Used last' })).toHaveCount(0)
  await sheet(page).getByRole('radio', { name: 'Food' }).click()
  await sheet(page).getByRole('button', { name: 'Banana', exact: true }).first().click()
  await expect(sheet(page)).toHaveCount(0)
  await openShelf(page)
  await expect(sheet(page).getByRole('radio', { name: 'Food' })).toHaveAttribute('aria-checked', 'true')
  await sheet(page).getByRole('radio', { name: 'All', exact: true }).click()
  const last = sheet(page).getByRole('region', { name: 'Used last' })
  await expect(last.getByRole('button')).toHaveText(['Banana'])
  const list = sheet(page).getByRole('region', { name: 'Pictures', exact: true })
  await list.evaluate((it) => it.scrollTo(0, 900))
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await openShelf(page)
  await expect.poll(() => list.evaluate((it) => it.scrollTop)).toBe(900)
  // It is still there after the page was closed.
  await page.reload()
  await openShelf(page)
  await expect(last.getByRole('button')).toHaveText(['Banana'])
})

test('a word that finds nothing is remembered here alone, and can be seen and forgotten', async ({
  page,
}) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(`${request.url()} ${request.postData() ?? ''}`))
  await begin(page, 'Empty')
  await openShelf(page)
  const box = sheet(page).getByRole('searchbox')
  for (const word of ['zzyzx', 'qwrtl']) {
    await box.fill(word)
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('knockabout-shelf-missed') ?? ''))
      .toContain(word)
  }
  await box.fill('')
  await sheet(page).getByText('Offline', { exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Words that found nothing: 2' }).click()
  await expect(sheet(page).getByText('qwrtl, zzyzx')).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Forget them' }).click()
  await expect(sheet(page).getByText('Forgotten.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('knockabout-shelf-missed'))).toBeNull()
  expect(asked.filter((each) => /zzyzx|qwrtl/.test(each))).toEqual([])
})

// Every ground from the side with the backdrop that belongs to it, painted and played as a beginner would.
for (const [tiles, behind, who] of [
  ['Grassy ground', 'Sunny meadows', 'Farmer'],
  ['Castle hall walls', 'Great hall', 'Knight'],
  ['Desert ground', 'Hot desert', 'Camel'],
  ['Jungle ground', 'Misty jungle', 'Triceratops'],
  ['Moon ground', 'Moon valley', 'Astronaut'],
] as const)
  test(`${tiles} is painted before ${behind}, and ${who} stands on it`, async ({ page }) => {
    const bench = await begin(page, 'Side-on')
    const take = async (name: string) => {
      await openShelf(page)
      await sheet(page).getByRole('searchbox').fill(name)
      await sheet(page).getByRole('button', { name, exact: true }).first().click()
      await expect(sheet(page)).toHaveCount(0)
    }
    await take(behind)
    await expect(page.getByRole('button', { name: /^Behind it:/ })).toHaveText(new RegExp(behind))
    await take(tiles)
    await expect(page.getByText(new RegExp(`In your hand: ${tiles}\\.`))).toBeVisible()
    await bench.drag([60, 250], [420, 250])
    const over = page.getByRole('button', { name: 'Paint over them' })
    if (await over.isVisible()) {
      await over.click()
      await bench.drag([60, 250], [420, 250])
    }
    await undoes(page, /^Undo: paint \d+ tiles$/)
    await page.keyboard.press('Escape')
    await take(who)
    await bench.click(200, 180)
    await undoes(page, new RegExp(`^Undo: place ${who}$`))
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
    await page.waitForTimeout(1500)
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/scene-${tiles.split(' ')[0]}.png` })
  })

test('a new game from the side begins on grass before the meadows, and on plain tiles without the library', async ({
  page,
}) => {
  await begin(page, 'Side-on')
  const behind = page.getByRole('button', { name: /^Behind it:/ })
  await expect(behind).toHaveText(/Sunny meadows/)
  await page.route('**/shelf/**', (route) => route.abort())
  await begin(page, 'Side-on')
  await expect(behind).toHaveText(/only the colour/)
})
