import { expect, type Page, test } from '@playwright/test'

// A phone held sideways: what a finger lands on, and when the highlight is seen.
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true })
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test.afterEach(async ({ page }) => {
  const { violations, errors } = await page.evaluate(() => window.tools.problems())
  // Playwright puts a style of its own in the page for a picture, which WebKit reports.
  expect([errors, violations.filter((one) => one !== 'style-src-elem inline')]).toEqual([[], []])
})
const SIZE = 390 / 360
/** From the 640 x 360 view to the window. */
const at = (x: number, y: number) => [422 + (x - 320) * SIZE, 195 + (y - 180) * SIZE] as const
const BUTTON = at(100, 260)
const CRAB = at(200, 260)
const SHIELD = at(200, 180)
const finger = (page: Page, name: string, id: number, [x, y]: readonly [number, number]) =>
  page.evaluate(([name, id, x, y]) => window.tools.finger(name, id, x, y), [name, id, x, y] as const)
const score = (page: Page) => page.evaluate(() => window.tools.score())
const pass = async (page: Page, steps = 4) => {
  const from = await page.evaluate(() => window.tools.stepsPlayed())
  await page.waitForFunction((to) => window.tools.stepsPlayed() >= to, from + steps)
}
const tap = async (page: Page, [x, y]: readonly [number, number]) => {
  await page.touchscreen.tap(x, y)
  await pass(page)
}
async function play(page: Page, view: 'flat' | 'isometric' = 'flat') {
  await page.evaluate((view) => window.tools.phone(view), view)
  await pass(page)
  // The first touch only shows the controls.
  await tap(page, at(320, 40))
  expect(await score(page)).toBe(0)
}

for (const view of ['flat', 'isometric'] as const)
  test(`a real tap reaches what is there, though a finger steers there: ${view}`, async ({ page }) => {
    await play(page, view)
    await tap(page, BUTTON)
    expect(await score(page)).toBe(1)
    await tap(page, CRAB)
    expect(await score(page)).toBe(11)
    await tap(page, SHIELD)
    expect(await score(page)).toBe(11)
    // Our own button is drawn on top of the game's.
    const one = (await page.evaluate(() => window.tools.drawn())).at(-1)
    await tap(page, [one?.x ?? 0, one?.y ?? 0])
    expect(await score(page)).toBe(1011)
  })
test('a finger that steers goes on steering over a Button, and another presses it', async ({ page }) => {
  await play(page)
  const stick = async () => {
    const [ring, knob] = await page.evaluate(() => window.tools.drawn())
    return Math.round(Math.hypot((knob?.x ?? 0) - (ring?.x ?? 0), (knob?.y ?? 0) - (ring?.y ?? 0)))
  }
  await finger(page, 'pointerdown', 41, SHIELD)
  await finger(page, 'pointermove', 41, BUTTON)
  await pass(page)
  expect(await stick()).toBeGreaterThan(20)
  expect(await score(page)).toBe(0)
  await finger(page, 'pointerdown', 42, BUTTON)
  await pass(page)
  expect(await score(page)).toBe(1)
  expect(await stick()).toBeGreaterThan(20)
  // Let go outside of it, and of the canvas.
  await finger(page, 'pointermove', 42, [-20, 500])
  await finger(page, 'pointerup', 42, [-20, 500])
  await finger(page, 'pointerup', 41, BUTTON)
  await pass(page)
  expect(await stick()).toBe(0)
  await tap(page, BUTTON)
  expect(await score(page)).toBe(2)
})
test('two real fingers at once, where the browser lets us', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told of two fingers.')
  await play(page)
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: (readonly [number, number])[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  await send('touchStart', SHIELD)
  await send('touchMove', CRAB)
  await pass(page)
  expect(await score(page)).toBe(0)
  await send('touchStart', CRAB, BUTTON)
  await pass(page)
  expect(await score(page)).toBe(1)
  await send('touchEnd')
})
test('the frame is seen from the first direction until a finger lands', async ({ page }) => {
  const [x, y] = BUTTON
  const look = async () => {
    await pass(page)
    return page.screenshot({ clip: { x: x - 14, y: y - 14, width: 28, height: 28 } })
  }
  await page.evaluate(() => window.tools.phone('flat'))
  // The pictures are drawn as missing, which is as good as any.
  await pass(page, 30)
  const plain = await look()
  await page.keyboard.press('Space')
  expect((await look()).equals(plain)).toBe(true)
  expect(await score(page)).toBe(1000)
  await page.keyboard.press('ArrowDown')
  expect((await look()).equals(plain)).toBe(false)
  await page.keyboard.press('Space')
  await pass(page)
  expect(await score(page)).toBe(2001)
  await tap(page, at(320, 40))
  // The controls are shown now, but not over the Button.
  await page.keyboard.press('Space')
  expect((await look()).equals(plain)).toBe(true)
  expect(await score(page)).toBe(3001)
})

for (const [name, viewport] of [
  ['on its side', { width: 844, height: 390 }],
  ['upright', { width: 390, height: 844 }],
] as const)
  test.describe(`a talk on a phone held ${name}`, () => {
    test.use({ viewport })
    const { width, height } = viewport
    const labels = (page: Page) => page.evaluate(() => window.tools.drawn().map(({ label }) => label))
    const isTalking = (page: Page) => page.evaluate(() => window.tools.isTalking())
    /** The middle of the box, by the view: it lies along the bottom of it. */
    const scale = Math.min(width / 640, height / 360)
    const inBox = [width / 2, height / 2 + (180 - 40) * scale] as const
    const start = async (page: Page, freeze: 'sceneWaits' | 'sceneCarriesOn') => {
      await page.evaluate((freeze) => window.tools.talk(freeze), freeze)
      await pass(page, 20)
      expect(await isTalking(page)).toBe(true)
    }

    test('that holds the scene leaves only Action 1, and a tap on the box goes on', async ({ page }) => {
      await start(page, 'sceneWaits')
      // The first touch shows the controls. It lands beside the picture, where nothing is.
      await tap(page, [4, 4])
      expect(await isTalking(page)).toBe(true)
      expect(await labels(page)).toEqual(['1'])
      await page.screenshot({ path: test.info().outputPath('waits.png') })
      await tap(page, inBox)
      expect(await isTalking(page)).toBe(false)
      expect(await labels(page)).toEqual(['', '', '1', '2'])
      expect(await score(page)).toBe(0)
      const [ring] = await page.evaluate(() => window.tools.drawn())
      await finger(page, 'pointerdown', 9, [ring?.x ?? 0, ring?.y ?? 0])
      await finger(page, 'pointermove', 9, [(ring?.x ?? 0) + 50, ring?.y ?? 0])
      await pass(page)
      expect(await score(page)).toBeGreaterThan(0)
    })
    test('that holds the scene goes on with Action 1, which does nothing else', async ({ page }) => {
      await start(page, 'sceneWaits')
      await tap(page, [4, 4])
      const [one] = await page.evaluate(() => window.tools.drawn())
      await tap(page, [one?.x ?? 0, one?.y ?? 0])
      expect(await isTalking(page)).toBe(false)
      expect(await score(page)).toBe(0)
    })
    test('that lets the scene carry on leaves every control, and no word under one', async ({ page }) => {
      await start(page, 'sceneCarriesOn')
      await tap(page, [4, 4])
      expect(await labels(page)).toEqual(['', '', '1', '2'])
      const circles = await page.evaluate(() => window.tools.drawn())
      const file = await page.screenshot({ path: test.info().outputPath('carries-on.png') })
      // The box is of one colour, which nothing else here has.
      const covered = await page.evaluate(
        async ([file, circles]) => {
          const bytes = Uint8Array.from(atob(file), (letter) => letter.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const sheet = Object.assign(document.createElement('canvas'), {
            width: bitmap.width,
            height: bitmap.height,
          })
          const pen = sheet.getContext('2d') as CanvasRenderingContext2D
          pen.drawImage(bitmap, 0, 0)
          const { data, width } = pen.getImageData(0, 0, bitmap.width, bitmap.height)
          let [box, under] = [0, 0]
          for (let i = 0; i < data.length; i += 4) {
            if (Math.max(...[0x14, 0x23, 0x1e].map((n, j) => Math.abs(n - (data[i + j] ?? 0)))) > 3) continue
            box++
            const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)]
            // Just outside each circle, so that what lies beneath it counts too.
            if (circles.some((c) => Math.hypot(x - c.x, y - c.y) < c.size / 2 + 3)) under++
          }
          return { box, under }
        },
        [file.toString('base64'), circles] as const,
      )
      expect(covered.box).toBeGreaterThan(5000)
      expect(covered.under).toBe(0)
      // A tap on it goes on, and steers nothing.
      await tap(page, inBox)
      expect(await isTalking(page)).toBe(false)
      expect(await score(page)).toBe(0)
    })
  })
