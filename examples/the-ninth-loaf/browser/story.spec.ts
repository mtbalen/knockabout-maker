import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ProjectDoc } from '@knockabout/model'
import type { Runtime } from '@knockabout/runtime'
import { expect, type Page, test } from '@playwright/test'
import { look, openGame, picture, pointAt, repeats } from '../../shared/browser.ts'

const ONE_FILE = pathToFileURL(join(import.meta.dirname, '../dist/The Ninth Loaf.html')).href
const project = JSON.parse(
  readFileSync(join(import.meta.dirname, '../dist/site/project.json'), 'utf8'),
) as ProjectDoc

const juno = async (page: Page) => (await look(page)).copies.find(({ thing }) => thing === 't_juno')!
const value = async (page: Page, id: string) => (await look(page)).projectValues[`v_${id}`]
const scene = async (page: Page) => (await look(page)).scene
/** Until the game has seen what was just pressed, however slowly it is drawn. */
async function played(page: Page, steps = 4) {
  const { step } = await look(page)
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(step + steps)
}
async function press(page: Page, key: string) {
  await page.keyboard.press(key, { delay: 60 })
  await played(page)
}
/** Holds a key until Juno is where the test wants. */
async function walk(page: Page, key: string, there: (at: { x: number; y: number }) => boolean) {
  await page.keyboard.down(key)
  await expect.poll(async () => there(await juno(page)), { intervals: [15] }).toBe(true)
  await page.keyboard.up(key)
}

/** The glow of a swing is gone after a moment, so that it was there is kept in `window.swung`. */
const watchGlow = (page: Page) =>
  page.evaluate(() => {
    const { runtime } = window as unknown as { runtime: Runtime }
    runtime.on('stepped', () => {
      if (runtime.inspect().copies.some(({ thing }) => thing === 't_glow'))
        Object.assign(window, { swung: true })
    })
  })

test('by keys: the title, a swing, a talk with Bram, and Continue after a reload', async ({
  page,
}, about) => {
  const { name } = about.project
  const faults = await openGame(page, ONE_FILE, { isRecorded: true, press: 'Space' })
  await picture(page, `${name}-1-title`)
  await press(page, 'Space')
  await press(page, 'Space')
  await expect.poll(() => scene(page)).toBe('s_village')
  await played(page, 60)
  await watchGlow(page)
  await press(page, 'x')
  await page.waitForFunction(() => 'swung' in window)
  await picture(page, `${name}-2-village`)
  const { x } = await juno(page)
  await walk(page, 'ArrowLeft', (at) => at.x < x - 30 || at.x < 580)
  for (let i = 0; i < 30 && (await value(page, 'bram')) === 0; i++) {
    const at = await juno(page)
    if (at.x > 575) await walk(page, 'ArrowLeft', ({ x }) => x < 575)
    await press(page, 'Space')
  }
  await picture(page, `${name}-3-after-bram`)
  expect(await value(page, 'bram')).toBe(1)
  for (let i = 0; i < 12; i++) await press(page, 'Space')
  await repeats(page, project, name, 's_village')
  await page.reload()
  await page.waitForFunction(() => 'runtime' in window)
  await page.keyboard.press('Space')
  await expect
    .poll(async () => (await look(page)).copies.find(({ thing }) => thing === 't_continue')?.visible)
    .toBe(true)
  await picture(page, `${name}-4-continue`)
  const at = await pointAt(page, project.viewSize)
  await page.mouse.click(...at((await look(page)).copies.find(({ thing }) => thing === 't_continue')!))
  await expect.poll(() => scene(page)).toBe('s_village')
  expect(await value(page, 'bram')).toBe(1)
  expect(faults).toEqual([])
})

test('by pointer alone: Juno walks to where it is held', async ({ page }) => {
  await openGame(page, ONE_FILE)
  const at = await pointAt(page, project.viewSize)
  await page.mouse.click(...at({ x: 320, y: 250 }))
  await expect.poll(() => scene(page)).toBe('s_village')
  await played(page, 60)
  const { x } = await juno(page)
  await page.mouse.move(...at({ x: 180, y: 180 }))
  await page.mouse.down()
  await expect.poll(async () => (await juno(page)).x).toBeLessThan(x - 30)
  await page.mouse.up()
})

test('a gamepad starts the game, walks and swings', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      ...{ id: 'Test', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0] },
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    }
    navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null]
    Object.assign(window, { pad })
  })
  await openGame(page, ONE_FILE)
  const set = async (button: number, pressed: boolean, axes = [0, 0, 0, 0]) => {
    await page.evaluate(
      ([button, pressed, axes]) => {
        const { pad } = window as unknown as { pad: { axes: number[]; buttons: object[]; timestamp: number } }
        pad.timestamp++
        pad.axes = axes
        pad.buttons[button] = { pressed, touched: pressed, value: pressed ? 1 : 0 }
      },
      [button, pressed, axes] as [number, boolean, number[]],
    )
    await played(page)
  }
  // The bottom button shows the frame round New game, and then presses it.
  await played(page)
  for (let i = 0; i < 6 && (await scene(page)) === 's_title'; i++) {
    await set(0, true)
    await set(0, false)
    await played(page, 30)
  }
  await expect.poll(() => scene(page)).toBe('s_village')
  await played(page, 60)
  const { x } = await juno(page)
  await set(0, false, [-1, 0, 0, 0])
  await expect.poll(async () => (await juno(page)).x).toBeLessThan(x - 20)
  await set(0, false)
  await watchGlow(page)
  await set(2, true)
  await page.waitForFunction(() => 'swung' in window)
})
