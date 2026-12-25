// Films a recorded run in the real engine, one picture every second step, so 30 a second. No sound. Then, for a phone:
//   ffmpeg -framerate 30 -i <folder>/%04d.png -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart clip.mp4
// Use: node examples/shared/film.ts <game.html> <recording.json> <folder> [first step] [pictures] [width] [height]
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Replay } from '@knockabout/runtime'
import { chromium } from '@playwright/test'

const [game, recording, folder, first = '0', count, width = '1280', height = '720'] = process.argv.slice(2)
if (!game || !recording || !folder) throw new Error('Say which game, which recording, and which folder.')
const replay = JSON.parse(readFileSync(recording, 'utf8')) as Replay
const pictures = Number(count ?? Math.floor((replay.steps - Number(first)) / 2))
mkdirSync(folder, { recursive: true })

const browser = await chromium.launch({ args: ['--mute-audio'] })
// The game's page allows no styles but its own.
const viewport = { width: Number(width), height: Number(height) }
const page = await browser.newPage({ viewport, bypassCSP: true })
await page.goto(`${pathToFileURL(resolve(game)).href}?muted&seed=1`)
await page.waitForFunction(() => 'runtime' in window)
await page.addStyleTag({ content: '.panel, .corner { display: none !important }' })
await page.evaluate(
  ([replay, first]) => {
    const { runtime } = window
    runtime.pause()
    // An export leaves out the maker's notes, so its document is not quite the one that was recorded.
    runtime.startRecording()
    runtime.start({ paused: true })
    runtime.step()
    const { project } = runtime.stopRecording()
    runtime.start({ replay: { ...replay, project }, paused: true })
    runtime.step(first)
  },
  [replay, Number(first)] as const,
)
await page.waitForTimeout(1500)
for (let i = 0; i < pictures; i++) {
  await page.evaluate(async () => {
    window.runtime.step(2)
    for (let frame = 0; frame < 2; frame++) await new Promise((done) => requestAnimationFrame(done))
  })
  await page.screenshot({ path: join(folder, `${String(i).padStart(4, '0')}.png`) })
}
await browser.close()
