// Drawing, joining and writing pictures. All of it is WebAssembly of a fixed version or our own code, so the same
// input gives the same bytes on every computer.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import createEncoder from '@jsquash/webp/codec/enc/webp_enc.js'
import { defaultOptions } from '@jsquash/webp/meta.js'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { PNG } from 'pngjs'

export interface Picture {
  width: number
  height: number
  /** RGBA, not premultiplied. */
  data: Uint8Array
}
const { resolve } = createRequire(import.meta.url)
let ready: Promise<void> | undefined
const drawer = () => {
  ready ??= readFile(resolve('@resvg/resvg-wasm/index_bg.wasm')).then((wasm) => initWasm(wasm))
  return ready
}

/** What a drawing may not hold: it would look different elsewhere, or bring in something of somebody's. */
const REFUSED: [RegExp, string][] = [
  [/<\s*(?:text|tspan|textPath)\b/i, 'text. Draw letters as paths, or better, none at all'],
  [/<\s*image\b/i, 'a picture inside it'],
  [/<\s*(?:script|foreignObject)\b/i, 'a script or a page inside it'],
  [/<\s*style\b/i, '<style>. Put fill and stroke on the shapes'],
  [/<\s*filter\b/i, 'a filter'],
  [/(?:href|src)\s*=\s*["'](?!#)/i, 'a link to another file'],
  [/url\(\s*["']?(?!#)[^)]/i, 'a link to another file'],
  [/<\s*(?:animate|set)\b/i, 'an animation. Draw each frame as its own file'],
  [/<!DOCTYPE|<!ENTITY/i, 'a DOCTYPE'],
]
export function svgProblem(svg: string): string | null {
  const found = REFUSED.find(([sign]) => sign.test(svg))
  if (found) return `has ${found[1]}`
  return svgSize(svg) ? null : 'needs a viewBox="0 0 width height"'
}
export function svgSize(svg: string): { width: number; height: number } | null {
  const box = /<svg\b[^>]*?\bviewBox\s*=\s*["']\s*([^"']+?)\s*["']/i.exec(svg)?.[1]
  const [, , width = 0, height = 0] = (box ?? '').split(/[\s,]+/).map(Number)
  return width > 0 && height > 0 ? { width, height } : null
}
/** `width` in picture pixels. */
export async function drawSvg(svg: string, width: number): Promise<Picture> {
  await drawer()
  const drawn = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } })
  const image = drawn.render()
  const { pixels, width: w, height } = image
  const data = new Uint8Array(pixels.length)
  // It gives colours that are multiplied by their alpha already.
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3] as number
    data[i + 3] = a
    if (a > 0)
      for (let c = 0; c < 3; c++)
        data[i + c] = Math.min(255, Math.round(((pixels[i + c] as number) * 255) / a))
  }
  image.free()
  drawn.free()
  return { width: w, height, data }
}
export function readPng(bytes: Uint8Array): Picture {
  const { width, height, data } = PNG.sync.read(Buffer.from(bytes))
  return { width, height, data: new Uint8Array(data) }
}
export const writePng = ({ width, height, data }: Picture): Uint8Array<ArrayBuffer> => {
  const png = new PNG({ width, height })
  png.data = Buffer.from(data)
  return new Uint8Array(PNG.sync.write(png, { deflateLevel: 9 }))
}

export function part(from: Picture, x: number, y: number, width: number, height: number): Picture {
  const data = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) {
    const at = ((y + row) * from.width + x) * 4
    data.set(from.data.subarray(at, at + width * 4), row * width * 4)
  }
  return { width, height, data }
}
export function paste(on: Picture, what: Picture, x: number, y: number): void {
  for (let row = 0; row < what.height; row++)
    on.data.set(
      what.data.subarray(row * what.width * 4, (row + 1) * what.width * 4),
      ((y + row) * on.width + x) * 4,
    )
}
/** Lays one picture over another of the same size, as they are seen. */
export function layOver(on: Picture, what: Picture): void {
  for (let i = 0; i < on.data.length; i += 4) {
    const above = (what.data[i + 3] ?? 0) / 255
    if (above === 0) continue
    const below = ((on.data[i + 3] ?? 0) / 255) * (1 - above)
    const all = above + below
    for (let c = i; c < i + 3; c++)
      on.data[c] = Math.round(((what.data[c] ?? 0) * above + (on.data[c] ?? 0) * below) / all)
    on.data[i + 3] = Math.round(all * 255)
  }
}
export const blank = (width: number, height: number): Picture => ({
  width,
  height,
  data: new Uint8Array(width * height * 4),
})
export function mirrored(from: Picture): Picture {
  const to = blank(from.width, from.height)
  for (let y = 0; y < from.height; y++)
    for (let x = 0; x < from.width; x++) {
      const at = (y * from.width + x) * 4
      to.data.set(from.data.subarray(at, at + 4), (y * from.width + from.width - 1 - x) * 4)
    }
  return to
}
/** A smaller copy, each pixel the mean of what it covers. For previews. */
export function shrunk(from: Picture, most: number): Picture {
  const by = Math.max(from.width, from.height) / most
  if (by <= 1) return from
  const to = blank(Math.max(1, Math.round(from.width / by)), Math.max(1, Math.round(from.height / by)))
  for (let y = 0; y < to.height; y++)
    for (let x = 0; x < to.width; x++) {
      const [x0, y0] = [Math.floor(x * by), Math.floor(y * by)]
      const x1 = Math.min(from.width, Math.max(x0 + 1, Math.floor((x + 1) * by)))
      const y1 = Math.min(from.height, Math.max(y0 + 1, Math.floor((y + 1) * by)))
      const sum = [0, 0, 0, 0]
      for (let v = y0; v < y1; v++)
        for (let u = x0; u < x1; u++) {
          const at = (v * from.width + u) * 4
          const a = from.data[at + 3] as number
          for (let c = 0; c < 3; c++) (sum[c] as number) += (from.data[at + c] as number) * a
          ;(sum[3] as number) += a
        }
      const a = sum[3] as number
      const at = (y * to.width + x) * 4
      if (a > 0) for (let c = 0; c < 3; c++) to.data[at + c] = Math.round((sum[c] as number) / a)
      to.data[at + 3] = Math.round(a / ((x1 - x0) * (y1 - y0)))
    }
  return to
}

/** The smallest rectangle that holds what is drawn, as the editor finds it. Null: nothing is. */
export function solidPart({ width, height, data }: Picture) {
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] as number) < 32) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

type Encoder = Awaited<ReturnType<typeof createEncoder>>
let encoder: Promise<Encoder> | undefined
async function encode({ data, width, height }: Picture, options: object): Promise<Uint8Array<ArrayBuffer>> {
  encoder ??= readFile(resolve('@jsquash/webp/codec/enc/webp_enc.wasm')).then(async (bytes) => {
    const wasm = await WebAssembly.compile(bytes)
    return createEncoder({
      noInitialRun: true,
      instantiateWasm(imports: WebAssembly.Imports, done: (made: WebAssembly.Instance) => void) {
        const made = new WebAssembly.Instance(wasm, imports)
        done(made)
        return made.exports
      },
    })
  })
  const made = (await encoder).encode(new Uint8ClampedArray(data), width, height, {
    ...defaultOptions,
    ...options,
  })
  if (!made) throw new Error('This picture could not be written as WebP.')
  return new Uint8Array(made)
}
/** Lossless takes long, and wins only for small pictures and for flat colours in few pixels. */
const SMALL = 256 * 256
/** `exact`: every pixel as it is. Otherwise as small as it gets with no difference that an eye can see. */
export async function writeWebp(
  picture: Picture,
  exact: boolean,
  quality = 90,
): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height, data } = picture
  const key = createHash('sha256')
    .update(`webp 1 ${quality === 90 ? '' : quality}${width} ${height} ${exact} `)
    .update(data)
    .digest('hex')
  return remembered(key, async () => {
    const lossless = { lossless: 1, quality: 75, method: 6 } as const
    if (exact) return encode(picture, lossless)
    const seen = await encode(picture, { quality, method: 6, alpha_quality: 100, use_sharp_yuv: 1 })
    if (width * height > SMALL || quality < 90) return seen
    const all = [
      seen,
      await encode(picture, lossless),
      await encode(picture, { ...lossless, near_lossless: 60 }),
    ]
    return all.reduce((least, each) => (each.length < least.length ? each : least))
  })
}

const CACHE = fileURLToPath(new URL('../../../node_modules/.cache/knockabout-shelf/', import.meta.url))
/** What was encoded before is taken from node_modules/.cache. To begin again, delete that folder: the bytes are the same. */
async function remembered(key: string, make: () => Promise<Uint8Array<ArrayBuffer>>) {
  const path = `${CACHE}${key}`
  if (existsSync(path)) return new Uint8Array(readFileSync(path))
  const bytes = await make()
  mkdirSync(CACHE, { recursive: true })
  // Never half a file, also if somebody stops the build.
  writeFileSync(`${path}.part`, bytes)
  renameSync(`${path}.part`, path)
  return bytes
}
