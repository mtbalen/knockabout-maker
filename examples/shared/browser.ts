// What the browser tests of the games share: opening a game, looking at it, and proving that a run repeats.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ProjectDoc } from '@knockabout/model'
import { createRuntime, type Replay, type Runtime, type Snapshot } from '@knockabout/runtime'
import { expect, type Page } from '@playwright/test'

declare global {
  interface Window {
    runtime: Runtime
    seen: {
      stats: { stepMs: number; drawMs: number; framesPerSecond: number }[]
      gaps: { ms: number; at: number; scene: string }[]
      isDone: boolean
    }
  }
}
/** The panel over the game: before the start, and while it is paused. */
export const panel = (page: Page) => page.getByRole('dialog')
/** Muted, with a fixed seed, and begun. Gives back a list that fills with what goes wrong. */
export async function openGame(page: Page, url: string, { isRecorded = false, press = 'Play' } = {}) {
  const faults: string[] = []
  page.on('pageerror', (fault) => faults.push(fault.message))
  // The single file must ask for nothing outside itself.
  page.on('request', (request) => {
    if (url.startsWith('file:') && !/^(file|blob|data):/.test(request.url()))
      faults.push(`asked for ${request.url()}`)
  })
  await page.goto(`${url}?muted&seed=5`)
  await page.waitForFunction(() => 'runtime' in window)
  if (isRecorded) await page.evaluate(() => window.runtime.startRecording())
  if (press === 'Play') await panel(page).getByRole('button', { name: 'Play', exact: true }).click()
  else await page.keyboard.press(press)
  await panel(page).waitFor({ state: 'hidden' })
  return faults
}
export const look = (page: Page): Promise<Snapshot> => page.evaluate(() => window.runtime.inspect())
/** From pixels of the view to pixels of the page. */
export async function pointAt(page: Page, { width, height }: { width: number; height: number }) {
  const box = (await page.locator('#game').boundingBox())!
  const k = Math.min(box.width / width, box.height / height)
  return ({ x, y }: { x: number; y: number }) =>
    [box.x + box.width / 2 + (x - width / 2) * k, box.y + box.height / 2 + (y - height / 2) * k] as const
}
const folder = process.env.PICTURES
/** Only if PICTURES names a folder. */
export async function picture(page: Page, name: string) {
  if (!folder) return
  mkdirSync(folder, { recursive: true })
  await page.screenshot({ path: join(folder, `${name}.png`) })
}
function keep(name: string, replay: Replay) {
  if (!folder) return
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(replay))
}
/** For a run that did not get where it should, so that it can be looked at step by step. Open the game with `isRecorded`. */
export const keepStuck = async (page: Page, name: string) =>
  keep(`${name}-stuck`, await page.evaluate(() => window.runtime.stopRecording()))

/** The same input must give the same end: here, and in Node. Open the game with `isRecorded`. */
export async function repeats(page: Page, project: ProjectDoc, name: string, scene: string) {
  const { replay, again } = await page.evaluate(() => {
    const { runtime } = window
    // Playing it all again at once holds the page for most of a second, which is not a pause in the game.
    if (window.seen) window.seen.isDone = true
    runtime.pause()
    const replay = runtime.stopRecording()
    runtime.start({ replay, paused: true })
    runtime.step(replay.steps)
    return { replay, again: runtime.hash() }
  })
  expect(again).toBe(replay.finalHash)
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  runtime.start({ replay })
  runtime.step(replay.steps)
  expect({ hash: runtime.hash(), scene: runtime.inspect().scene }).toEqual({ hash: replay.finalHash, scene })
  keep(`${name}-replay`, replay)
}

export const watchFrames = (page: Page) =>
  page.evaluate(() => {
    window.seen = { stats: [], gaps: [], isDone: false }
    let scene = 'the start'
    window.runtime.on('stats', (stats) => window.seen.stats.push(stats))
    window.runtime.on('sceneChanged', (now) => {
      scene = now.scene
    })
    const start = performance.now()
    let last = start
    const tick = (now: number) => {
      if (window.seen.isDone) return
      window.seen.gaps.push({ ms: now - last, at: (now - start) / 1000, scene })
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
/** Says how long frames took while it was played, and when the longest came. Pictures taken by the test count too. */
export async function frameTimes(page: Page, name: string) {
  const { stats, gaps } = await page.evaluate(() => window.seen)
  const sorted = gaps.slice(5).sort((a, b) => a.ms - b.ms)
  const share = (part: number) => sorted[Math.floor(sorted.length * part)]?.ms.toFixed(1)
  const longest = sorted
    .slice(-3)
    .reverse()
    .map(({ ms, at, scene }) => `${ms.toFixed(0)} ms at ${at.toFixed(1)} s in ${scene}`)
  const most = (key: 'stepMs' | 'drawMs') => Math.max(...stats.map((each) => each[key])).toFixed(2)
  console.log(
    `${name}: worst second: step ${most('stepMs')} ms, draw ${most('drawMs')} ms.`,
    `Between frames: half ${share(0.5)}, 99 of 100 ${share(0.99)}, longest ${longest.join(', ')}`,
  )
}
