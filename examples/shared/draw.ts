// Draws the pictures of a game from their sources: node examples/shared/draw.ts examples/<game>
// art/looks.json says which drawings of art/src make a Look, and where its anchor and its hit shape are. This writes
// art/<look>.png, with the frames side by side, and art/<look>.json, which openPack in parts.ts reads.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Look } from '@knockabout/model'
import { chromium } from '@playwright/test'

interface Source extends Pick<Look, 'anchor' | 'shape'> {
  /** Without the ending. Absent: one drawing with the name of the Look. */
  frames?: string[]
  /** For one with pictures per direction: `frames` face right, and are mirrored for left. */
  down?: string[]
  up?: string[]
  /** For the isometric view, where right on the screen is between two sides of a tile. */
  isometric?: boolean
  /** How tall it is, for the isometric view. */
  solidHeight?: number
  fps?: number
  density?: number
  repeats?: Look['repeats']
}
/** Picture pixels per unit. */
/** Pixels for one unit of the game, so that it is sharp on a large screen. A big picture may ask for fewer. */
const DENSITY = 4

const [game] = process.argv.slice(2)
if (!game) throw new Error('Say which game.')
const art = resolve(game, 'art')
const looks = JSON.parse(readFileSync(join(art, 'looks.json'), 'utf8')) as Record<string, Source>
const browser = await chromium.launch()
for (const [
  name,
  {
    frames: first = [name],
    down,
    up,
    fps = 8,
    repeats = 'loop',
    density = DENSITY,
    anchor,
    shape,
    isometric,
    solidHeight = 0,
  },
] of Object.entries(looks)) {
  const frames = [...first, ...(down ?? []), ...(up ?? [])]
  const drawings = frames.map((frame) => readFileSync(join(art, `src/${frame}.svg`), 'utf8'))
  const size = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(drawings[0] as string)
  if (!size) throw new Error(`${name} does not say how large it is.`)
  const [width, height] = [Number(size[1]), Number(size[2])]
  const viewport = { width: width * frames.length, height }
  const page = await browser.newPage({ deviceScaleFactor: density, viewport })
  const placed = drawings.map(
    (svg, i) =>
      `<div style="position:absolute;overflow:hidden;top:0;left:${i * width}px;width:${width}px;height:${height}px">${svg}</div>`,
  )
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>${placed.join('')}`,
  )
  const picture = await page.screenshot({ omitBackground: true })
  await page.close()
  const [w, h] = [width * density, height * density]
  const facing = (some: string[]) => ({
    frames: some.map((frame) => ({ x: frames.indexOf(frame) * w, y: 0, w, h })),
  })
  const directions = () => {
    if (!down || !up) return [facing(first)]
    const [right, left] = [facing(first), { mirrorOf: 0 }]
    if (!isometric) return [right, facing(down), left, facing(up)]
    return [right, facing(down), left, left, left, facing(up), right, right]
  }
  const record = {
    look: {
      ...{ fps, repeats, density, anchor, shape, solidHeight },
      facings: directions(),
    },
    image: {
      ...{ file: `${name}.png`, sha256: createHash('sha256').update(picture).digest('hex') },
      ...{ width: w * frames.length, height: h },
    },
    source: { author: 'Knockabout contributors', licence: 'CC0-1.0' },
  }
  const at = join(art, `${name}.png`)
  if (!existsSync(at) || !readFileSync(at).equals(picture)) writeFileSync(at, picture)
  writeFileSync(join(art, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`)
}
// The card on Home: one telling moment, without lettering, in the middle of 400 x 250.
if (existsSync(join(art, 'card.svg'))) {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 400, height: 250 } })
  await page.setContent(
    `<style>body{margin:0}svg{display:block}</style>${readFileSync(join(art, 'card.svg'), 'utf8')}`,
  )
  await page.screenshot({ path: join(art, 'card.png') })
}
await browser.close()
console.log(`${Object.keys(looks).length} Looks.`)
