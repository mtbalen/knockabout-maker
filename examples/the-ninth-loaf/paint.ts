// Works out the light of the game: node examples/the-ninth-loaf/paint.ts
// Dusk, the dark round the lantern, the glow of a window: soft colours, made from sums and nothing else.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'

const art = join(import.meta.dirname, 'art')
mkdirSync(art, { recursive: true })

type Colour = readonly [red: number, green: number, blue: number, alpha: number]
/** The colour at a point, in units from the top left. */
type Paint = (x: number, y: number) => Colour
const CLEAR: Colour = [0, 0, 0, 0]
const hex = (text: string, alpha = 1): Colour => [
  Number.parseInt(text.slice(1, 3), 16),
  Number.parseInt(text.slice(3, 5), 16),
  Number.parseInt(text.slice(5, 7), 16),
  alpha,
]
const mix = (a: Colour, b: Colour, t: number): Colour =>
  [0, 1, 2, 3].map((i) => (a[i] as number) + ((b[i] as number) - (a[i] as number)) * t) as unknown as Colour
/** 0 at `from`, 1 at `to`, and smooth between them. */
const ease = (from: number, to: number, n: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  let c = 0xffffffff
  for (const byte of body) c = (CRC[(c ^ byte) & 255] as number) ^ (c >>> 8)
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4)
  return out
}
/** `noise` hides the steps that a very soft slope would show. */
function png(width: number, height: number, at: (px: number, py: number) => Colour, noise: boolean): Buffer {
  const rows = Buffer.alloc((width * 4 + 1) * height)
  let [i, seed] = [0, 1]
  for (let y = 0; y < height; y++) {
    rows[i++] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = at(x, y)
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
      const off = noise && a > 0 && a < 1 ? (seed / 0x7fffffff - 0.5) * 1.4 : 0
      for (const n of [r, g, b, a * 255 + off]) rows[i++] = Math.max(0, Math.min(255, Math.round(n)))
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    ...[chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', new Uint8Array())],
  ])
}

type Shape = { kind: 'none' } | { kind: 'circle'; r: number } | { kind: 'box'; w: number; h: number }
interface Made {
  size: [number, number]
  /** From the top left. The middle, unless given. */
  anchor?: [number, number]
  density: number
  shape?: Shape
  frames?: number
  facings?: number
  fps?: number
  repeats?: 'loop' | 'once'
  noise?: boolean
  paint: (frame: number, facing: number) => Paint
}
function write(name: string, made: Made) {
  const { size, density, frames = 1, facings = 1, fps = 4, repeats = 'loop', noise = false, paint } = made
  const [w, h] = [Math.round(size[0] * density), Math.round(size[1] * density)]
  const [x, y] = made.anchor ?? [size[0] / 2, size[1] / 2]
  const paints = Array.from({ length: facings }, (_, facing) =>
    Array.from({ length: frames }, (_, frame) => paint(frame, facing)),
  )
  const picture = png(
    w * frames,
    h * facings,
    (px, py) =>
      ((paints[Math.floor(py / h)] as Paint[])[Math.floor(px / w)] as Paint)(
        ((px % w) + 0.5) / density,
        ((py % h) + 0.5) / density,
      ),
    noise,
  )
  const { shape = { kind: 'none' } } = made
  const placed =
    shape.kind === 'circle'
      ? { kind: 'circle', x: 0, y: 0, r: shape.r }
      : shape.kind === 'box'
        ? { kind: 'box', x: -shape.w / 2, y: -shape.h, w: shape.w, h: shape.h }
        : shape
  const record = {
    id: name,
    look: {
      ...{ fps, repeats, density, anchor: { x, y }, shape: placed, solidHeight: 0 },
      facings: Array.from({ length: facings }, (_, facing) => ({
        frames: Array.from({ length: frames }, (_, frame) => ({ x: frame * w, y: facing * h, w, h })),
      })),
    },
    image: {
      ...{ file: `${name}.png`, sha256: createHash('sha256').update(picture).digest('hex') },
      ...{ width: w * frames, height: h * facings },
    },
    source: { author: 'Knockabout contributors', licence: 'CC0-1.0' },
  }
  writeFileSync(join(art, `${name}.png`), picture)
  writeFileSync(join(art, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`)
}

// ---- Light
const VIEW: [number, number] = [640, 360]
/** A thin colour over the whole view: one at the top, one at the bottom, and denser towards the edges. */
const wash = (name: string, top: Colour, bottom: Colour, edge: number) =>
  write(name, {
    ...{ size: VIEW, density: 0.5, noise: true },
    paint: () => (x, y) => {
      const [r, g, b, a] = mix(top, bottom, ease(0, 360, y))
      const out = Math.hypot((x - 320) / 320, (y - 180) / 180) / Math.SQRT2
      return [r, g, b, Math.min(1, a + edge * ease(0.45, 1, out))]
    },
  })
wash('wash-dusk', hex('#160c36', 0.42), hex('#0a0e30', 0.46), 0.2)
wash('wash-night', hex('#080c2c', 0.6), hex('#060a26', 0.64), 0.22)
wash('wash-cold', hex('#5d7f9a', 0.34), hex('#3f5a78', 0.42), 0.14)
wash('wash-gold', hex('#ffb35c', 0.26), hex('#ffd9a0', 0.1), 0.08)
wash('wash-clear', hex('#fff0b8', 0.12), hex('#ffffff', 0.02), 0)

const NIGHT = hex('#0a0d1e')
/** The dark, with a hole for the lantern. It goes where Juno goes, so it is far larger than the view. */
write('dark', {
  ...{ size: [1400, 840], density: 0.25, noise: true },
  paint: () => (x, y) => {
    const far = Math.hypot(x - 700, y - 420)
    const warm = hex('#ff9d3c', 0.13)
    const deep = 0.93 * ease(62, 205, far)
    const [r, g, b] = mix(warm, NIGHT, ease(30, 120, far))
    return [r, g, b, Math.max(deep, warm[3] * (1 - ease(20, 110, far)))]
  },
})
const round = (size: number, colour: Colour, density: number, flat = 1): Omit<Made, 'shape'> => ({
  ...{ size: [size, size * flat], density, noise: true },
  paint: () => (x, y) => {
    const far = Math.hypot(x - size / 2, (y - (size * flat) / 2) / flat) / (size / 2)
    const [r, g, b, a] = mix(hex('#fff6d8', colour[3]), colour, ease(0, 0.6, far))
    return [r, g, b, a * (1 - ease(0.05, 1, far))]
  },
})
write('glow', { ...round(84, hex('#ffb347', 0.95), 2), shape: { kind: 'circle', r: 32 } })
write('window-light', round(60, hex('#ffb648', 0.5), 1))
write('lamp-light', round(190, hex('#ff9d3c', 0.42), 0.5, 0.75))
write('lantern-light', round(150, hex('#ffc27a', 0.62), 1, 0.72))
write('curtain', { size: VIEW, density: 0.25, paint: () => () => hex('#0b0a14') })
write('nothing', { size: [4, 4], density: 1, paint: () => () => CLEAR })

/** All that the dark leaves of a dog. */
write('dog-eyes', {
  ...{ size: [12, 6], density: 4 },
  paint: () => (x, y) => {
    const far = Math.min(Math.hypot(x - 3, y - 3), Math.hypot(x - 9, y - 3))
    const [r, g, b] = mix(hex('#fff3c4'), hex('#ffb43c'), ease(0.3, 1.3, far))
    return [r, g, b, Math.max(1 - ease(1.2, 1.7, far), 0.3 * (1 - ease(1.2, 3, far)))]
  },
})
write('firefly-lit', { ...round(23, hex('#ffd76a', 0.9), 3), frames: 1 })
/** Behind a message: dark in the middle, nothing at the ends. */
write('shade', {
  ...{ size: [400, 34], density: 1, noise: true },
  paint: () => (x, y) => {
    const [r, g, b] = hex('#0b0a14')
    return [r, g, b, 0.72 * (1 - ease(110, 200, Math.abs(x - 200))) * (1 - ease(8, 17, Math.abs(y - 17)))]
  },
})
write('firefly-asleep', round(17, hex('#ffe08a', 0.95), 3))
console.log('The light is painted.')
