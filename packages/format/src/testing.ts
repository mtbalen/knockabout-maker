// Makes good and hostile files for the tests. Not exported from the package.
import type { Asset, ProjectDoc } from '@knockabout/model'
import { zlibSync } from 'fflate'
import { crc32 } from './crc.ts'
import { sha256, toBytes } from './platform.ts'
import { writeZip } from './zip-write.ts'

type Bytes = Uint8Array<ArrayBuffer>

export function join(...parts: (Uint8Array | string)[]): Bytes {
  const all = parts.map((part) =>
    typeof part === 'string' ? Uint8Array.from(part, (letter) => letter.charCodeAt(0)) : part,
  )
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of all) {
    out.set(part, at)
    at += part.length
  }
  return out
}
/** Numbers of 1, 2 or 4 bytes: `num(4, 1, 2)` is 1 and 2 in four bytes each. */
function num(size: number, little: boolean, values: number[]): Bytes {
  const out = new Uint8Array(size * values.length)
  const view = new DataView(out.buffer)
  values.forEach((value, i) => {
    if (size === 1) view.setUint8(i, value)
    else if (size === 2) view.setUint16(i * 2, value, little)
    else view.setUint32(i * 4, value, little)
  })
  return out
}
const u8 = (...values: number[]) => num(1, true, values)
const le16 = (...values: number[]) => num(2, true, values)
const le32 = (...values: number[]) => num(4, true, values)
const be16 = (...values: number[]) => num(2, false, values)
const be32 = (...values: number[]) => num(4, false, values)

export function pngChunk(name: string, data: Uint8Array): Bytes {
  const body = join(name, data)
  return join(be32(data.length), body, be32(crc32(body)))
}
export const PNG_START = '\x89PNG\r\n\x1a\n'
export const ihdr = (width: number, height: number, ...rest: number[]) =>
  pngChunk('IHDR', join(be32(width, height), u8(...(rest.length ? rest : [8, 6, 0, 0, 0]))))
export const PNG_END = pngChunk('IEND', new Uint8Array(0))
/** A real picture, in one colour. `extra` goes before the data, `claims` replaces the size it states. */
export function png(
  width: number,
  height: number,
  shade = 0,
  extra: Uint8Array = u8(),
  claims = [width, height],
) {
  const rows = new Uint8Array((width * 4 + 1) * height)
  rows.fill(shade)
  for (let y = 0; y < height; y++) rows[y * (width * 4 + 1)] = 0
  const [w = 0, h = 0] = claims
  return join(PNG_START, ihdr(w, h), extra, pngChunk('IDAT', zlibSync(rows)), PNG_END)
}

export interface WavShape {
  tag?: number
  channels?: number
  rate?: number
  depth?: number
  block?: number
  bytesPerSecond?: number
}
export function wav(samples: number, shape: WavShape = {}): Bytes {
  const { tag = 1, channels = 1, rate = 8000, depth = 8 } = shape
  const block = shape.block ?? (channels * depth) / 8
  const data = new Uint8Array(samples * ((channels * depth) / 8)).fill(128)
  const fmt = join(
    le16(tag, channels),
    le32(rate, shape.bytesPerSecond ?? rate * block),
    le16(block, depth),
    tag === 0xfffe ? join(le16(22, depth), le32(3), le16(1), new Uint8Array(14)) : u8(),
  )
  return riff('WAVE', ['fmt ', fmt], ['data', data])
}
export function riff(form: string, ...chunks: [string, Uint8Array][]): Bytes {
  const body = chunks.map(([name, data]) =>
    join(name, le32(data.length), data, new Uint8Array(data.length % 2)),
  )
  const all = join(form, ...body)
  return join('RIFF', le32(all.length), all)
}
/** Silent MPEG 1 frames of 417 bytes, 1152 samples at 44,100 a second. */
export function mp3(frames: number): Bytes {
  const out = new Uint8Array(frames * 417)
  for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x90, 0x00], i * 417)
  return out
}
export function vp8l(width: number, height: number, more = 0): Bytes {
  const bits = ((width - 1) | ((height - 1) << 14) | (more << 28)) >>> 0
  return riff('WEBP', ['VP8L', join(u8(0x2f), le32(bits), new Uint8Array(5))])
}
export function font(start = '\0\x01\0\0', tables = ['cmap', 'head']): Bytes {
  const at = 12 + tables.length * 16
  const directory = tables.map((name, i) => join(name, be32(0, at + i * 4, 4)))
  return join(start, be16(tables.length, 0, 0, 0), ...directory, new Uint8Array(tables.length * 4))
}
export function woff(start: 'wOFF' | 'wOF2', unpacked = 100): Bytes {
  const length = 60
  return join(start, be32(0x00010000, length), be16(2, 0), be32(unpacked), new Uint8Array(length - 20))
}

/** The record and the name that fit these bytes. */
export async function assetFor(id: string, bytes: Uint8Array, extension: string, more: Partial<Asset> = {}) {
  const kind = /png|webp/.test(extension) ? 'image' : /wav|mp3/.test(extension) ? 'sound' : 'font'
  return {
    id,
    name: id.slice(2),
    kind,
    file: `assets/${await sha256(bytes)}.${extension}`,
    bytes: bytes.length,
    author: 'Me',
    sourceUrl: '',
    licence: 'CC0-1.0',
    origin: 'drawn',
    ...more,
  } satisfies Asset
}

export type Raw = Record<string, Uint8Array | string>
/** A zip of whatever is given, in that order. */
export const zipOf = (entries: Raw) =>
  writeZip(
    Object.entries(entries).map(([name, content]) => ({
      name,
      bytes: typeof content === 'string' ? toBytes(content) : content,
    })),
  )

/** Offsets in the two headers of an entry. A pair is [local, central]; null means that header has none. */
const FIELDS = {
  flags: [6, 8, 2],
  method: [8, 10, 2],
  crc: [14, 16, 4],
  packed: [18, 20, 4],
  size: [22, 24, 4],
  nameLength: [26, 28, 2],
  extraLength: [28, 30, 2],
  commentLength: [null, 32, 2],
  disk: [null, 34, 2],
  attributes: [null, 38, 4],
  local: [null, 42, 4],
} as const
export type Field = keyof typeof FIELDS
const END_FIELDS = { disk: 4, directoryDisk: 6, here: 8, count: 10, length: 12, directory: 16, comment: 20 }

/** Finds the headers of an entry in a zip we wrote ourselves. */
export function headers(zip: Uint8Array, name: string): { local: number; central: number } {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.length)
  let at = view.getUint32(zip.length - 6, true)
  for (;;) {
    const length = view.getUint16(at + 28, true)
    if (String.fromCharCode(...zip.subarray(at + 46, at + 46 + length)) === name)
      return { local: view.getUint32(at + 42, true), central: at }
    at += 46 + length
  }
}
/** A copy with one field changed: in both headers, or only one. */
export function lie(
  zip: Uint8Array,
  name: string,
  field: Field,
  value: number,
  where: 'both' | 'local' | 'central' = 'both',
): Bytes {
  const out = zip.slice() as Bytes
  const view = new DataView(out.buffer)
  const at = headers(zip, name)
  const [local, central, size] = FIELDS[field]
  const set = (offset: number) =>
    size === 2 ? view.setUint16(offset, value, true) : view.setUint32(offset, value, true)
  if (local !== null && where !== 'central') set(at.local + local)
  if (where !== 'local') set(at.central + central)
  return out
}
export function lieAtEnd(zip: Uint8Array, field: keyof typeof END_FIELDS, value: number): Bytes {
  const out = zip.slice() as Bytes
  const view = new DataView(out.buffer)
  const at = zip.length - 22 + END_FIELDS[field]
  if (field === 'length' || field === 'directory') view.setUint32(at, value, true)
  else view.setUint16(at, value, true)
  return out
}
/** Renames an entry to another name of the same length. */
export function rename(
  zip: Uint8Array,
  name: string,
  to: string,
  where: 'both' | 'local' | 'central' = 'both',
) {
  if (to.length !== name.length) throw new Error('not the same length')
  const out = zip.slice() as Bytes
  const at = headers(zip, name)
  if (where !== 'central') out.set(join(to), at.local + 30)
  if (where !== 'local') out.set(join(to), at.central + 46)
  return out
}

/** A small project that lists these files. */
export function projectWith(assets: Asset[], more: Partial<ProjectDoc> = {}): ProjectDoc {
  return {
    format: 1,
    id: 'p_test',
    title: 'Test',
    author: 'Me',
    viewSize: { width: 640, height: 360 },
    picture: 'pixel',
    barColour: '#000000',
    firstScene: 's_one',
    scenes: [
      {
        id: 's_one',
        name: 'One',
        view: { kind: 'flat', tile: { width: 32, height: 32 } },
        width: 640,
        height: 360,
        background: '#1c1a24',
        layers: [
          { id: 'l_one', name: 'Main', fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
        ],
        copies: [],
        values: [],
        useSharedRules: true,
        rules: { items: [] },
        cameraStart: { x: 320, y: 180 },
      },
    ],
    things: [],
    groups: [],
    values: [],
    controls: [],
    paths: [],
    tilesets: [],
    palette: [],
    sharedRules: { items: [] },
    assets,
    ...more,
  }
}
