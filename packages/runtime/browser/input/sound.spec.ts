import { expect, test } from '@playwright/test'

/**
 * Only Chromium can be told to have no loudspeaker at all. The others would open the computer's own sound device, if
 * only to send it silence, so there it must be asked for: REAL_AUDIO=1.
 */
const mayOpen = (browser: string) => browser === 'chromium' || process.env.REAL_AUDIO === '1'
const WHY = 'Opens the sound device: REAL_AUDIO=1'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.tools.problems())).toEqual({ violations: [], errors: [] })
})
/** The steepest step of a sine of this height and pitch at 48 kHz. */
const slope = (loud: number, hertz: number) => (loud * 2 * Math.PI * hertz) / 48_000

for (const rate of [48_000, 44_100]) {
  test(`a loop has no gap, from a file at ${rate} Hz`, async ({ page }) => {
    const { unlike, steepest, loud } = await page.evaluate((hz) => window.tools.sound.loop(hz), rate)
    // Three times round, always the tone that it should be. (The offset of 0.25 s is a whole number of waves.)
    expect(unlike).toBeLessThan(0.0025)
    expect(steepest).toBeLessThan(slope(0.5, 220) * 1.05)
    expect(loud).toBeCloseTo(0.5, 2)
  })
}
for (const kind of ['marked', 'bare'] as const) {
  test(`a loop from an MP3 has no gap, whether or not the browser trims it: ${kind}`, async ({ page }) => {
    const { seconds, shift, error, joined, where, steepest } = await page.evaluate(
      (which) => window.tools.sound.mp3Loop(which),
      kind,
    )
    console.log(`${kind} MP3: ${seconds.toFixed(4)} s, shifted by ${(shift * 1000).toFixed(2)} ms`)
    expect(seconds).toBeGreaterThan(2.45)
    // Encoding is not exact. The joins must be as near to the tone as the middle is.
    expect(error).toBeLessThan(0.005)
    expect(where).toBeNull()
    expect(joined).toBeLessThan(0.006)
    expect(steepest).toBeLessThan((slope(0.3, 220) + slope(0.2, 331.5)) * 1.05)
  })
}
test('sounds cut short, or stopped together, do not click', async ({ page }) => {
  const { steepest, before, after } = await page.evaluate(() => window.tools.sound.cuts())
  // Four at once at most, each 0.1 high, and one more on its way out.
  expect(steepest).toBeLessThan(slope(0.5, 220) * 1.3)
  expect(before).toBeGreaterThan(0.05)
  expect(after).toBeLessThan(0.0001)
})
test('volume and pitch are as asked', async ({ page }) => {
  const [plain, high, low] = await page.evaluate(() => window.tools.sound.pitchAndVolume())
  expect(plain?.pitch).toBeCloseTo(440, 0)
  expect(plain?.loud).toBeCloseTo(0.5, 2)
  expect(high?.pitch).toBeCloseTo(660, 0)
  expect(high?.loud).toBeCloseTo(0.125, 2)
  expect(low?.pitch).toBeCloseTo(308, 0)
  expect(low?.loud).toBeCloseTo(0.25, 2)
})
test('an engine rises smoothly and stops without a click', async ({ page }) => {
  const { idle, fast, after, steepest } = await page.evaluate(() => window.tools.sound.engine())
  expect(idle.pitch).toBeCloseTo(140, 0)
  expect(idle.loud).toBeCloseTo(0.15, 2)
  expect(fast.pitch).toBeCloseTo(280, 0)
  expect(fast.loud).toBeCloseTo(0.5, 2)
  expect(after).toBeLessThan(0.0001)
  expect(steepest).toBeLessThan(slope(0.5, 280) * 1.05)
})
test('music crosses over at an even loudness, and stops', async ({ page }) => {
  const { levels, steepest, after, pitch } = await page.evaluate(() => window.tools.sound.crossfade())
  for (const level of levels) expect(level).toBeCloseTo(0.4, 1)
  expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(0.05)
  expect(steepest).toBeLessThan((slope(0.4, 300) + slope(0.4, 470)) * 1.05)
  expect(pitch).toBeCloseTo(470, 0)
  expect(after).toBeLessThan(0.0001)
})
test('pausing closes and opens the sound without a click', async ({ page }) => {
  const { steepest, shut, open } = await page.evaluate(() => window.tools.sound.curtain())
  expect(steepest).toBeLessThan(slope(0.5, 220) * 1.1)
  expect(shut).toBeLessThan(0.0001)
  expect(open).toBeCloseTo(0.5, 2)
})

for (const [name, seconds] of [
  ['decoded', 3],
  ['streamed', 95],
] as const) {
  test(`real sound starts at the first click, pauses and goes on: ${name}`, async ({ page, browserName }) => {
    test.skip(!mayOpen(browserName), WHY)
    await page.evaluate((length) => window.tools.startAudio(length), seconds)
    // Some browsers wait for the player and some do not. If this one does, it must say so, and only then.
    await expect
      .poll(async () => {
        const { states, blocked } = await page.evaluate(() => window.tools.audioNow())
        return (blocked.at(-1) ?? false) === (states[0] !== 'running')
      })
      .toBe(true)
    const before = await page.evaluate(() => window.tools.audioNow())
    expect(before.missing).toEqual(['a_gone'])
    await page.locator('canvas').click()
    await expect
      .poll(async () => (await page.evaluate(() => window.tools.audioNow())).states)
      .toEqual(['running'])
    await expect
      .poll(async () => {
        const { blocked, elements } = await page.evaluate(() => window.tools.audioNow())
        return !blocked.at(-1) && elements.every(({ at }) => at > 0)
      })
      .toBe(true)
    const now = await page.evaluate(() => window.tools.audioNow())
    expect(now.blocked.at(-1) ?? false).toBe(false)
    expect(now.elements).toHaveLength(seconds > 90 ? 1 : 0)
    for (const { at, paused } of now.elements) {
      expect(paused).toBe(false)
      expect(at).toBeGreaterThan(0)
    }
    await page.evaluate(() => window.tools.pauseAudio())
    await expect
      .poll(async () => (await page.evaluate(() => window.tools.audioNow())).states)
      .toEqual(['suspended'])
    expect((await page.evaluate(() => window.tools.audioNow())).elements.every(({ paused }) => paused)).toBe(
      true,
    )
    await page.evaluate(() => window.tools.resumeAudio())
    await expect
      .poll(async () => (await page.evaluate(() => window.tools.audioNow())).states)
      .toEqual(['running'])
  })
}
test('sound that is off never opens the sound card', async ({ page }) => {
  await page.evaluate(() => window.tools.startAudio(3, 0))
  await page.locator('canvas').click()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.tools.audioNow())).toMatchObject({
    states: [],
    blocked: [],
    elements: [],
  })
})

test('where the browser makes sound wait for the player, we say so, and a click starts it', async ({
  page,
  browserName,
}) => {
  // Playwright's WebKit and Firefox let sound start by themselves, whatever they are told.
  test.skip(browserName !== 'chromium', 'Needs a real browser')
  const said: string[] = []
  page.on('console', (message) => said.push(message.text()))
  await page.goto('/?sound=3')
  await expect.poll(() => said.at(-1), { timeout: 5000 }).toBe('sound suspended [true]')
  await page.mouse.click(100, 100)
  await expect.poll(() => said.at(-1), { timeout: 5000 }).toBe('sound running [true,false]')
})
