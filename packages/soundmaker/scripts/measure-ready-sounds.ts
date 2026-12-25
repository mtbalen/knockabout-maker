// Writes ready/record.json: what each ready sound renders to, and what can be measured of it without ears.
//   node scripts/measure-ready-sounds.ts
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { measure } from '../src/measure.ts'
import { READY_SOUNDS } from '../src/ready-sounds.ts'
import { render } from '../src/render.ts'
import { encodeWav } from '../src/wav.ts'

const folder = fileURLToPath(new URL('../ready/', import.meta.url))
const places = (x: number, n: number) => Number(x.toFixed(n))
const items = READY_SOUNDS.map(({ id, name, recipe }) => {
  const { samples, rate } = render(recipe)
  const wav = encodeWav(samples, rate)
  const m = measure(samples)
  return {
    ...{ id, name, sha256: createHash('sha256').update(wav).digest('hex'), bytes: wav.length },
    ...{ seconds: places(m.seconds, 3), peakDbfs: places(m.peak, 1), loudnessLufs: places(m.loudness, 1) },
    centreHertz: Math.round(m.centre),
  }
})
const about = {
  licence: 'CC0-1.0',
  evidence:
    'Made for Knockabout by packages/soundmaker, from the recipes in src/ready-sounds.ts. No recording or outside preset was used.',
  heard:
    'Door and Splash are game sounds that the owner approved on 24 December 2026. Nobody has listened to the others yet: they were only measured.',
}
mkdirSync(folder, { recursive: true })
writeFileSync(`${folder}record.json`, `${JSON.stringify({ ...about, items }, null, 2)}\n`)
console.table(items.map(({ sha256: _, ...rest }) => rest))
