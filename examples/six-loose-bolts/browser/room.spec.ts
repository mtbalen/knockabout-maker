import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ProjectDoc } from '@knockabout/model'
import type { Snapshot } from '@knockabout/runtime'
import { expect, type Page, test } from '@playwright/test'
import {
  frameTimes,
  keepStuck,
  look,
  openGame,
  panel,
  picture,
  pointAt,
  repeats,
  watchFrames,
} from '../../shared/browser.ts'
import { newPlayer, type Way } from '../player.ts'

const ONE_FILE = pathToFileURL(join(import.meta.dirname, '../dist/Six Loose Bolts.html')).href
const KEYS: Record<Way, string> = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS' }
// As it was exported: only what the game uses, so a recording of it does not belong to the project it was made from.
const project = JSON.parse(
  readFileSync(join(import.meta.dirname, '../dist/site/project.json'), 'utf8'),
) as ProjectDoc

const tansyOf = (now: Snapshot) => now.copies.find(({ thing }) => thing === 't_tansy')!
async function start(page: Page) {
  const at = await pointAt(page, project.viewSize)
  await page.mouse.click(...at({ x: 64, y: 145 }))
  await expect.poll(async () => (await look(page)).scene).toBe('s_yard')
  await expect.poll(async () => tansyOf(await look(page))?.x).toBe(48)
  return at
}

/** Until the game has seen what was just pressed or let go, however slowly it is drawn. */
async function played(page: Page) {
  const { step } = await look(page)
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(step + 3)
}

test('all three rooms, by keys and pointer, and again from its recording', async ({ page }, {
  project: { name },
}) => {
  const faults = await openGame(page, ONE_FILE, { isRecorded: true })
  await watchFrames(page)
  await picture(page, `${name}-1-title`)
  const at = await start(page)

  // East along the bottom of the room is right and down together. The crates begin at 288, and Tansy is 10 round.
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await expect.poll(async () => tansyOf(await look(page)).x).toBe(278)
  await page.waitForTimeout(300)
  const stopped = tansyOf(await look(page))
  expect(stopped.x).toBe(278)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('ArrowDown')
  await picture(page, `${name}-2-crate`)

  // The rest, as a person would: look, then press. What went wrong is asked every time.
  const play = newPlayer(project)
  const held = new Set<string>()
  const happened = { fired: 0, fetched: 0, off: 0, hops: 0 }
  let before = await look(page)
  let shots = 0
  for (const from = Date.now(); Date.now() - from < 240_000; ) {
    const now = await look(page)
    if (now.scene === 's_end') break
    if (now.scene !== before.scene) await picture(page, `${name}-4${now.scene}`)
    const bolts = [before, now].map(({ projectValues }) => Number(projectValues.v_bolts)) as [number, number]
    if (bolts[1] < bolts[0]) happened.fired++
    if (bolts[1] > bolts[0]) happened.fetched++
    const machines = [before, now].map(
      ({ copies }) => copies.filter(({ thing }) => /sweeper|magpie|flinger/.test(thing)).length,
    ) as [number, number]
    happened.off += Math.max(0, machines[0] - machines[1])
    before = now
    const wish = play(now)
    const wanted = new Set(wish.ways.map((way) => KEYS[way]))
    for (const key of held) if (!wanted.has(key)) await page.keyboard.up(key)
    for (const key of wanted) if (!held.has(key)) await page.keyboard.down(key)
    held.clear()
    for (const key of wanted) held.add(key)
    if (wish.hop) {
      await page.keyboard.press('KeyX')
      happened.hops++
    }
    if (wish.click) {
      await page.mouse.click(...at(wish.click))
      if (++shots % 2 === 0) await picture(page, `${name}-3-shot-${shots}`)
    }
  }
  // A run that did not finish is kept, so that it can be looked at step by step.
  if ((await look(page)).scene !== 's_end') await keepStuck(page, name)
  await expect.poll(async () => (await look(page)).scene).toBe('s_end')
  await page.waitForTimeout(300)
  await picture(page, `${name}-5-end`)
  console.log(name, happened, `${(await look(page)).projectValues.v_time} s`)
  // Eight in each of the first two rooms; more if a room was lost and played again.
  expect(happened.off).toBeGreaterThanOrEqual(16)
  expect(happened.fired).toBeGreaterThan(5)
  expect(happened.fetched).toBeGreaterThan(0)

  await repeats(page, project, name, 's_end')
  await frameTimes(page, name)
  expect(faults).toEqual([])
})

test('the served page opens too, and starts by keyboard alone', async ({ page }) => {
  const faults = await openGame(page, '/', { press: 'Space' })
  // Before its first step there is no Start yet.
  await played(page)
  // Once to see the frame around Start, and once to press it.
  await page.keyboard.press('Space')
  await played(page)
  await page.keyboard.press('Space')
  await expect.poll(async () => (await look(page)).scene).toBe('s_yard')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toContainText('Paused')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  expect(faults).toEqual([])
})

test('after the page was closed, Continue leads back to the same room', async ({ page }) => {
  const faults = await openGame(page, '/')
  await start(page)
  // The Yard is the only room that can be reached at once, so the browser is told that it was the Hall.
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(Object.values(localStorage))))
    .toMatch(/v_room[^0-9]*1/)
  await page.evaluate(() => {
    for (const [key, kept] of Object.entries(localStorage))
      localStorage.setItem(
        key,
        kept.replace(/(v_room[^0-9]*)1/, (_: string, before: string) => `${before}2`),
      )
  })
  await page.reload()
  await page.waitForFunction(() => 'runtime' in window)
  await panel(page).getByRole('button', { name: 'Play', exact: true }).click()
  await expect(panel(page)).toBeHidden()
  await played(page)
  await picture(page, `${test.info().project.name}-6-continue`)
  const at = await pointAt(page, project.viewSize)
  await page.mouse.click(...at({ x: 64, y: 130 }))
  await expect.poll(async () => (await look(page)).scene).toBe('s_hall')
  expect(faults).toEqual([])
})

test('a gamepad moves, fires and hops', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      ...{ id: 'Test', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0] },
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    }
    navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null]
    Object.assign(window, { pad })
  })
  await openGame(page, ONE_FILE)
  const set = (button: number, pressed: boolean, axes = [0, 0, 0, 0]) =>
    page.evaluate(
      ([button, pressed, axes]) => {
        const { pad } = window as unknown as { pad: { axes: number[]; buttons: object[] } }
        pad.axes = axes as number[]
        pad.buttons[button as number] = { pressed, touched: pressed, value: pressed ? 1 : 0 }
      },
      [button, pressed, axes] as const,
    )
  // Before its first step there is no Start yet.
  await played(page)
  // The first press says whose it is, and shows the frame around Start. The second presses it.
  await set(0, true)
  await played(page)
  await set(0, false)
  await played(page)
  await set(0, true)
  await expect.poll(async () => tansyOf(await look(page))?.x).toBe(48)
  await set(0, false, [1, 0, 0, 0])
  await expect.poll(async () => tansyOf(await look(page)).x).toBeGreaterThan(80)
  await set(0, false)
  await set(2, true)
  await expect.poll(async () => tansyOf(await look(page)).height).toBeGreaterThan(5)
  await set(2, false)
  await set(0, true)
  await expect.poll(async () => (await look(page)).projectValues.v_bolts).toBe(5)
})
