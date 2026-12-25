import { expect, type Page, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.tools.problems())).toEqual({ violations: [], errors: [] })
})
const read = (page: Page) => page.evaluate(() => window.tools.read())
const start = (page: Page) => page.evaluate(() => window.tools.startInput())
/** The canvas is at (20, 10), 640 x 360, and shows the view exactly. */
const ORIGIN = { x: 20, y: 10 }

test('real keys press, hold and let go', async ({ page }) => {
  await start(page)
  await page.keyboard.down('KeyW')
  expect(await read(page)).toMatchObject({ held: ['up'], pressed: ['up'] })
  await page.keyboard.press('Space')
  expect(await read(page)).toMatchObject({ held: ['up'], pressed: ['action1'] })
  await page.keyboard.up('KeyW')
  expect(await read(page)).toMatchObject({ held: [], pressed: [] })
})
test('keys do not scroll the page while the game has them, and Tab still leaves it', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    document.body.style.height = '5000px'
  })
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.locator('#button').focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('button')
})
test('a button or a field of the page keeps its own keys', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    document.querySelector('#button')?.addEventListener('click', () => {
      document.title = 'pressed'
    })
  })
  await page.locator('#button').focus()
  await page.keyboard.press('Space')
  expect(await page.title()).toBe('pressed')
  expect(await read(page)).toMatchObject({ pressed: [] })
  await page.locator('#field').focus()
  await page.keyboard.type('was')
  await expect(page.locator('#field')).toHaveValue('was')
  expect(await read(page)).toMatchObject({ pressed: [], held: [] })
})
test('a real mouse points, presses, and drags out of the canvas', async ({ page }) => {
  await start(page)
  const at = (x: number, y: number) => [ORIGIN.x + x, ORIGIN.y + y] as const
  await page.mouse.move(...at(100, 50))
  expect((await read(page)).pointers).toMatchObject([{ state: 'hover', x: 1600, y: 800 }])
  await page.mouse.click(...at(120, 60))
  expect((await read(page)).pointers).toMatchObject([{ state: 'down', x: 1920, y: 960 }])
  expect((await read(page)).pointers).toMatchObject([{ state: 'up' }])
  await page.mouse.down()
  await read(page)
  await page.mouse.move(...at(900, 60), { steps: 4 })
  expect((await read(page)).pointers).toMatchObject([{ state: 'down', x: 640 * 16, y: 960 }])
  await page.mouse.up()
  expect((await read(page)).pointers).toMatchObject([{ state: 'up' }])
  await page.mouse.move(...at(900, 70))
  await read(page)
  expect((await read(page)).pointers).toEqual([])
})
test('losing focus lets go', async ({ page }) => {
  await start(page)
  await page.keyboard.down('KeyA')
  expect((await read(page)).held).toEqual(['left'])
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  expect((await read(page)).held).toEqual([])
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  // Still down: it repeats, and does not count.
  await page.keyboard.down('KeyA')
  expect((await read(page)).held).toEqual([])
  await page.keyboard.up('KeyA')
  await page.keyboard.down('KeyA')
  expect((await read(page)).held).toEqual(['left'])
})
test('a real tap shows the controls, and the stick and a button work together', async ({ page }) => {
  await start(page)
  await page.keyboard.press('KeyA')
  await read(page)
  expect(await page.evaluate(() => window.tools.drawn())).toEqual([])
  await page.touchscreen.tap(ORIGIN.x + 400, ORIGIN.y + 50)
  expect((await read(page)).pointers).toMatchObject([{ state: 'down', x: 6400, y: 800 }])
  const drawn = await page.evaluate(() => window.tools.drawn())
  expect(drawn.map(({ label }) => label)).toEqual(['', '', 'action1'])
  // Read out by the same name, and the stick not at all.
  await expect(page.getByRole('button', { name: 'action1', exact: true })).toHaveCount(1)
  for (const { x, y, size } of drawn) {
    expect(x - size / 2).toBeGreaterThanOrEqual(0)
    expect(x + size / 2).toBeLessThanOrEqual(640)
    expect(y + size / 2).toBeLessThanOrEqual(360)
  }
  const one = drawn[2] ?? { x: 0, y: 0, size: 0 }
  expect(one.size).toBeGreaterThanOrEqual(56)
  await page.evaluate(() => window.tools.release())
  await page.evaluate(
    ([x, y]) => {
      const { finger } = window.tools
      finger('pointerdown', 11, 100, 250)
      finger('pointermove', 11, 100, 180)
      finger('pointerdown', 12, x, y)
      finger('pointerdown', 13, 400, 40)
    },
    [one.x, one.y] as const,
  )
  expect(await read(page)).toMatchObject({
    held: ['up', 'action1'],
    axes: [0, -127, 0, 0],
    pointers: [{ id: 13, state: 'down' }],
  })
  await page.keyboard.press('KeyA')
  expect(await page.evaluate(() => window.tools.drawn())).toEqual([])
})
test('a stick goes where it points in an isometric scene', async ({ page }) => {
  await start(page)
  await page.touchscreen.tap(ORIGIN.x + 400, ORIGIN.y + 50)
  // Up on the screen is north-west on the ground; up and to the right is north, along the tiles.
  for (const [x, y, degrees] of [
    [0, -60, 225],
    [60, -60, 270],
    [60, 0, 315],
    [0, 60, 45],
    [-60, 60, 90],
  ] as const) {
    const way = await page.evaluate(
      ([dx, dy]) => {
        const { finger, groundWay } = window.tools
        finger('pointerdown', 21, 120, 250)
        finger('pointermove', 21, 120 + dx, 250 + dy)
        const found = groundWay()
        finger('pointerup', 21, 0, 0)
        return found
      },
      [x, y] as const,
    )
    expect(way).toBe(degrees)
  }
})
test('gamepads are asked for in the way each browser gives them', async ({ page }) => {
  await start(page)
  // No gamepad can be plugged in here. This shows that asking is allowed, and that an answer is understood.
  expect((await read(page)).held).toEqual([])
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, (_, i) => ({
      pressed: i === 0,
      touched: false,
      value: Number(i === 0),
    }))
    const pad = { id: 'Pad', index: 0, connected: true, mapping: 'standard', axes: [-1, 0, 0, 0], buttons }
    navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null]
  })
  expect(await read(page)).toMatchObject({ held: ['left', 'action1'], axes: [-127, 0, 0, 0] })
})
// Exact rates are tested with simulated frames. Here: real ones drive it, and never too fast, however busy the computer.
for (const middle of ['nothing', 'busy', 'hidden'] as const) {
  test(`real frames drive the clock, with no burst: ${middle} in the middle`, async ({ page }) => {
    const { steps, allowed, most, hidden } = await page.evaluate((what) => window.tools.clock(what), middle)
    expect(steps).toBeGreaterThanOrEqual(60)
    expect(most).toBeLessThanOrEqual(4)
    // Beyond the time between frames: the first step comes at once, and rounding may be ahead by less than one.
    expect(steps).toBeLessThanOrEqual(allowed + 2)
    expect(hidden).toBe(middle === 'hidden' ? 1 : 0)
  })
}
test('a game played with real keys replays to the same hash', async ({ page }) => {
  await page.evaluate(() => window.tools.record())
  const played = () => page.evaluate(() => window.tools.stepsPlayed())
  const some = async () => {
    const from = await played()
    await expect.poll(played, { timeout: 20_000 }).toBeGreaterThan(from + 3)
  }
  await some()
  await page.keyboard.down('ArrowLeft')
  await some()
  await page.keyboard.up('ArrowLeft')
  await page.keyboard.press('Space')
  await some()
  const { steps, changes, same } = await page.evaluate(() => window.tools.finish())
  expect(steps).toBeGreaterThan(10)
  expect(changes).toBeGreaterThan(1)
  expect(same).toBe(true)
})
