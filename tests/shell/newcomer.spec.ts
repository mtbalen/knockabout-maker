// What somebody new does in the first minutes, from every way to start: open, Play, steer, Stop, add a Thing,
// type one rule, and Play again to see it work.

import { begin } from './bench.ts'
import { expect, type Page, test } from './test.ts'

const copies = async (page: Page) =>
  Number(/Copies\s*(\d+)/.exec((await page.locator('.play-pane').textContent()) ?? '')?.[1] ?? -1)
async function play(page: Page) {
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
  // The game itself, and not only the words round it. A slow computer takes a while to draw the first of it.
  await expect(page.locator('.play-pane')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
}
async function stop(page: Page) {
  await page.locator('.play-pane').getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
}
/** The picture changes while a key is down, and the keys reach the game without a click on it. */
async function steer(page: Page, wrong: string[]) {
  const game = page.locator('.play-pane iframe')
  // Playwright adds a style to take a picture, and WebKit reports that our policy refuses it. Not our fault: left out.
  const picture = async () => {
    const before = wrong.length
    const made = await game.screenshot()
    const ours = wrong.splice(before).filter((words) => !words.startsWith('Refused to apply a stylesheet'))
    wrong.push(...ours)
    return made
  }
  const before = await picture()
  await page.keyboard.press('ArrowRight', { delay: 500 })
  expect((await picture()).equals(before)).toBe(false)
}
/** From New Thing to the Stage, a little to the right of its middle. At once: the picture may still be in the making. */
async function add(page: Page, name: string, open: () => Promise<void>) {
  const panel = page.getByRole('dialog', { name: 'New Thing' })
  await open()
  await panel.getByRole('button', { name, exact: true }).click()
  const box = await page.getByRole('application', { name: /^Stage/ }).boundingBox()
  if (!box) throw new Error('There is no Stage')
  await page.mouse.click(box.x + box.width / 2 + 90, box.y + box.height / 2 - 40)
  await expect(page.getByRole('button', { name: `Undo: place ${name}` })).toBeVisible()
}

for (const from of ['Moth Supper', 'Empty', 'Side-on', 'From above', 'Isometric'] as const)
  test(`${from}: open, Play, steer, Stop, add a Thing, type a rule, Play`, async ({ page }) => {
    const wrong: string[] = []
    page.on('pageerror', (fault) => wrong.push(fault.message))
    page.on('console', (line) => {
      // Chromium says this when Play gives the game's frame the keys. They arrive: steer() looks.
      if (line.type() === 'error' && !line.text().includes('focus-without-user-activation'))
        wrong.push(line.text())
    })
    const { details } = await begin(page, from)
    await play(page)
    if (from === 'Empty') {
      await add(page, 'Crab', () => page.getByRole('button', { name: 'Stop, and add a Thing' }).click())
      await details.getByRole('button', { name: 'Walks with the arrow keys' }).click()
      await play(page)
    }
    // Before the moth eats anything.
    const first = await copies(page)
    await steer(page, wrong)
    expect(first).toBeGreaterThan(0)
    await stop(page)

    await add(page, 'Key', () => page.getByRole('button', { name: 'New', exact: true }).click())
    await play(page)
    await expect.poll(() => copies(page)).toBe(first + 1)
    await stop(page)

    const rules = page.getByRole('region', { name: 'Rulebook' })
    await rules.getByRole('button', { name: '+ Rule', exact: true }).click()
    await page.keyboard.type('the scene starts')
    await page.keyboard.press('Enter')
    await page.keyboard.type('remove key')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(rules.locator('.rb-rule').last()).toContainText(/the scene starts.*remove.*Key/i)
    await play(page)
    await expect.poll(() => copies(page)).toBe(first)
    await steer(page, wrong)
    expect(wrong).toEqual([])
  })

/** Each picture takes this long to read, as on a slow computer. */
const holdBack = (page: Page, ms: number) =>
  page.addInitScript((time) => {
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      if (time > 0) await new Promise((done) => setTimeout(done, time))
      return decode.call(this)
    }
  }, ms)
const choose = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}
const undo = (page: Page, words: string) => page.getByRole('button', { name: `Undo: ${words}` })

test('a click is not forgotten in a browser that is never idle: Fisher, a large picture, and the pointer gone', async ({
  page,
}) => {
  // `toBlob` waits for an idle browser. Fisher and Porter have five frames or more, and are our largest pictures.
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toBlob = () => {}
  })
  const { click, floor } = await begin(page, 'From above')
  const away = async () => {
    const box = await floor.boundingBox()
    await page.mouse.move((box?.x ?? 0) + 4, (box?.y ?? 0) - 20)
  }
  await choose(page, 'Fisher')
  await click(400, 80)
  await away()
  await expect(undo(page, 'place Fisher')).toBeVisible()
  // Large, and not a type that is kept as it is.
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 1600, height: 1200 })
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    pen.fillStyle = '#c04020'
    pen.fillRect(0, 0, 1600, 1200)
    return canvas.toDataURL('image/jpeg').split(',')[1] ?? ''
  })
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByLabel('Picture files')
    .setInputFiles({ name: 'Photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') })
  await click(200, 80)
  await away()
  await expect(undo(page, 'place Photo')).toBeVisible()
})

for (const ms of [0, 200, 2000])
  test.describe(`a new Thing whose picture takes ${ms} ms`, () => {
    test('is placed where the click was, once, and Esc does not take that back', async ({ page }) => {
      await holdBack(page, ms)
      const { click, details, field, floor } = await begin(page, 'From above')
      await choose(page, 'Star')
      await click(400, 80)
      if (ms === 2000) await expect(page.getByText('Making Star… A click will place it.')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(undo(page, 'place Star')).toBeVisible()
      // Nothing is in hand, so this click chooses.
      await expect(page.getByText('Click to place Star.')).toBeHidden()
      await expect(floor).toBeFocused()
      await click(400, 80)
      await expect(field('X')).toHaveValue('400')
      await expect(field('Y')).toHaveValue('80')
      await expect(details.getByText('1 Star in 1 scene.')).toBeHidden()
      await undo(page, 'place Star').click()
      await expect(undo(page, 'add Star')).toBeVisible()
    })
    test('stays in hand for those who wait, and Enter places it too', async ({ page }) => {
      await holdBack(page, ms)
      const { floor, click } = await begin(page, 'From above')
      await choose(page, 'Star')
      await floor.focus()
      await page.keyboard.press('Enter')
      await expect(undo(page, 'place Star')).toBeVisible()
      await expect(page.getByText('Click to place Star.')).toBeVisible()
      await click(400, 80)
      await expect(page.getByRole('region', { name: 'Details' }).getByText('both Copies')).toBeVisible()
    })
    test('is placed also while a rule asks for a Thing', async ({ page }) => {
      await holdBack(page, ms)
      const { click } = await begin(page, 'From above')
      await page.getByRole('button', { name: '+ Rule', exact: true }).click()
      await expect(page.locator('.question')).toContainText('Click the Thing you mean')
      await choose(page, 'Star')
      await click(400, 80)
      await expect(undo(page, 'place Star')).toBeVisible()
    })
    test('does not disturb a rule that is written meanwhile', async ({ page }) => {
      await holdBack(page, ms)
      const { click } = await begin(page, 'From above')
      await choose(page, 'Star')
      await click(400, 80)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: '+ Rule', exact: true }).click()
      // As fast as someone types who knows what to write. The Star arrives in the middle of it.
      const slowly = { delay: ms === 2000 ? 90 : 10 }
      await page.keyboard.type('crab is outside the scene', slowly)
      await page.keyboard.press('Enter')
      await page.keyboard.type('remove crab', slowly)
      await expect(page.getByRole('button', { name: /^Star/ }).first()).toBeVisible()
      // The field still has the keys, and all that was typed.
      await expect(page.locator('.rb-field')).toBeFocused()
      await expect(page.locator('.rb-field')).toHaveValue('remove crab')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
      await expect(page.locator('.rb-rule')).toHaveCount(1)
      await expect(page.locator('.rb-rule')).toContainText(/Crab.*outside.*remove.*Crab/s)
      await expect(page.getByText('Click to place Star.')).toBeHidden()
      // The Star is there, and only its own places count: one.
      await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Star' }).click()
      await expect(
        page.getByRole('region', { name: 'Details' }).getByText('1 Star in 1 scene.'),
      ).toBeVisible()
    })
  })
test('a click on the Stage that a later question asks for is its answer, and no Star', async ({ page }) => {
  await holdBack(page, 2000)
  const { click } = await begin(page, 'From above')
  await choose(page, 'Star')
  await page.getByRole('button', { name: '+ Rule', exact: true }).click()
  await expect(page.locator('.question')).toContainText('Click the Thing you mean')
  await click(320, 180)
  await expect(page.locator('.rb-rule')).toContainText('Crab')
  await expect(undo(page, 'add Star')).toBeVisible()
  await expect(undo(page, 'place Star')).toBeHidden()
})
for (const how of ['types', 'presses'])
  test(`who ${how} elsewhere does not get the late Star in hand`, async ({ page }) => {
    await holdBack(page, 2000)
    await begin(page, 'From above')
    await choose(page, 'Star')
    const find = page.getByRole('searchbox', { name: 'Find a rule' })
    if (how === 'presses') await find.click()
    else {
      await find.focus()
      await page.keyboard.type('star')
    }
    await expect(undo(page, 'add Star')).toBeVisible()
    await expect(find).toBeFocused()
    await expect(page.getByText('Click to place Star.')).toBeHidden()
  })
