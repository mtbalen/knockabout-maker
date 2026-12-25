// What a picture, sound or font really is, from its bytes and not its name. Nothing is decoded: this reads
// the structure, so that a browser is only ever handed a whole, still picture of a sensible size, a sound of
// a sensible length, or a font. The picture itself can still be wrong inside. Then the browser refuses it.
import { crc32 } from './crc.ts'
import { LIMITS } from './limits.ts'
import type { Extension } from './names.ts'

export type MediaProblem =
  | 'wrong-type' // the bytes are not what the name says
  | 'broken' // the right type, but cut short, garbled or followed by something else
  | 'too-large' // too many picture pixels
  | 'too-long' // too many seconds
  | 'moving' // an animated picture. We play frames, not films
  | 'odd-kind' // a real file of this type, in a form browsers may not play
export type Media =
  { type: 'image'; width: number; height: number } | { type: 'audio'; seconds: number } | { type: 'font' }
export type MediaCheck = { ok: true; media: Media } | { ok: false; problem: MediaProblem }

const bad = (problem: MediaProblem): MediaCheck => ({ ok: false, problem })
export const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
export const letters = (bytes: Uint8Array, at: number, count = 4) =>
  String.fromCharCode(...bytes.subarray(at, at + count))

function picture(width: number, height: number): MediaCheck {
  if (width < 1 || height < 1) return bad('broken')
  if (width > LIMITS.side || height > LIMITS.side) return bad('too-large')
  return { ok: true, media: { type: 'image', width, height } }
}

/** Bits per channel that each PNG colour type may have. */
const PNG_DEPTHS: Readonly<Record<number, readonly number[]>> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
}
export const PNG_START = '\x89PNG\r\n\x1a\n'

function png(bytes: Uint8Array): MediaCheck {
  if (letters(bytes, 0, 8) !== PNG_START) return bad('wrong-type')
  const view = viewOf(bytes)
  let size: MediaCheck | null = null
  let hasData = false
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at)
    const name = letters(bytes, at + 4)
    const end = at + 12 + length
    if (end > bytes.length) return bad('broken')
    if ((name === 'IHDR') !== (size === null)) return bad('broken')
    if (size === null) {
      if (length !== 13) return bad('broken')
      const depths = PNG_DEPTHS[bytes[at + 17] as number]
      if (!depths?.includes(bytes[at + 16] as number)) return bad('broken')
      if (bytes[at + 18] !== 0 || bytes[at + 19] !== 0 || (bytes[at + 20] as number) > 1) return bad('broken')
      size = picture(view.getUint32(at + 8), view.getUint32(at + 12))
      if (!size.ok) return size
    }
    if (name === 'acTL') return bad('moving')
    if (crc32(bytes.subarray(at + 4, end - 4)) !== view.getUint32(end - 4)) return bad('broken')
    if (name === 'IDAT') hasData = true
    if (name === 'IEND') return hasData && length === 0 && end === bytes.length ? size : bad('broken')
    at = end
  }
  return bad('broken')
}

/** The chunks of a RIFF file, or null if they do not fill it exactly. */
export function riffChunks(bytes: Uint8Array): { name: string; at: number; length: number }[] | null {
  const view = viewOf(bytes)
  if (view.getUint32(4, true) + 8 !== bytes.length) return null
  const chunks: { name: string; at: number; length: number }[] = []
  let at = 12
  while (at < bytes.length) {
    if (at + 8 > bytes.length) return null
    const length = view.getUint32(at + 4, true)
    chunks.push({ name: letters(bytes, at), at: at + 8, length })
    at += 8 + length
    if (at > bytes.length) return null
    // An odd chunk is followed by a spare byte. Some programs leave it off at the very end.
    if (length % 2 === 1 && at < bytes.length) at++
  }
  return chunks
}

const isRiff = (bytes: Uint8Array, form: string) =>
  bytes.length >= 12 && letters(bytes, 0) === 'RIFF' && letters(bytes, 8) === form

const WEBP_MOVES = 0x02

function webp(bytes: Uint8Array): MediaCheck {
  if (!isRiff(bytes, 'WEBP')) return bad('wrong-type')
  const chunks = riffChunks(bytes)
  if (!chunks) return bad('broken')
  const view = viewOf(bytes)
  const [first] = chunks
  if (first?.name === 'VP8X' && first.length >= 10 && (bytes[first.at] as number) & WEBP_MOVES)
    return bad('moving')
  if (chunks.some(({ name }) => name === 'ANIM' || name === 'ANMF')) return bad('moving')
  const images = chunks.filter(({ name }) => name === 'VP8 ' || name === 'VP8L')
  const [image] = images
  if (!image || images.length > 1) return bad('broken')
  const { at } = image
  let width: number
  let height: number
  if (image.name === 'VP8L') {
    if (image.length < 5 || bytes[at] !== 0x2f) return bad('broken')
    const bits = view.getUint32(at + 1, true)
    if (bits >>> 29 !== 0) return bad('broken')
    width = (bits & 0x3fff) + 1
    height = ((bits >>> 14) & 0x3fff) + 1
  } else {
    // A whole picture on its own: the first bit is 0, and three fixed bytes follow the tag.
    if (image.length < 10 || (bytes[at] as number) & 1 || letters(bytes, at + 3, 3) !== '\x9d\x01\x2a')
      return bad('broken')
    width = view.getUint16(at + 6, true) & 0x3fff
    height = view.getUint16(at + 8, true) & 0x3fff
  }
  if (first?.name === 'VP8X') {
    if (first.length < 10) return bad('broken')
    const canvasWidth = (view.getUint32(first.at + 4, true) & 0xffffff) + 1
    const canvasHeight = (view.getUint32(first.at + 6, true) >>> 8) + 1
    if (canvasWidth !== width || canvasHeight !== height) return bad('broken')
  } else if (first !== image) return bad('broken')
  return picture(width, height)
}

const PCM = 1
const FLOAT = 3
const EXTENSIBLE = 0xfffe

function wav(bytes: Uint8Array): MediaCheck {
  if (!isRiff(bytes, 'WAVE')) return bad('wrong-type')
  const chunks = riffChunks(bytes)
  const form = chunks?.find(({ name }) => name === 'fmt ')
  const data = chunks?.find(({ name }) => name === 'data')
  if (!form || !data || form.length < 16 || data.at < form.at || data.length === 0) return bad('broken')
  const view = viewOf(bytes)
  const tag = view.getUint16(form.at, true)
  const kind = tag === EXTENSIBLE && form.length >= 26 ? view.getUint16(form.at + 24, true) : tag
  const channels = view.getUint16(form.at + 2, true)
  const rate = view.getUint32(form.at + 4, true)
  const block = view.getUint16(form.at + 12, true)
  const depth = view.getUint16(form.at + 14, true)
  const depths = kind === PCM ? [8, 16, 24, 32] : kind === FLOAT ? [32] : []
  if (!depths.includes(depth) || channels < 1 || channels > 2 || rate < 8000 || rate > 96_000)
    return bad('odd-kind')
  if (block !== (channels * depth) / 8) return bad('broken')
  // The header also states bytes per second, but nothing makes that true.
  return sound(data.length / block / rate)
}
function sound(seconds: number): MediaCheck {
  if (seconds > LIMITS.seconds) return bad('too-long')
  return { ok: true, media: { type: 'audio', seconds } }
}

/** Kilobits a second for layer III, by the header's four bits. MPEG 1, then MPEG 2 and 2.5. */
const MP3_KBITS = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
] as const
const MP3_RATES = [44_100, 48_000, 32_000] as const

/** One MP3 frame, a few hundredths of a second long, or null if there is none here. */
function mp3Frame(bytes: Uint8Array, at: number): { length: number; samples: number; rate: number } | null {
  if (at + 4 > bytes.length || bytes[at] !== 0xff) return null
  const second = bytes[at + 1] as number
  const third = bytes[at + 2] as number
  // Eleven bits of sync, then the version, then layer III.
  if ((second & 0xe6) !== 0xe2) return null
  const version = (second >>> 3) & 3 // 3 is MPEG 1, 2 is MPEG 2, 0 is MPEG 2.5
  const kbits = MP3_KBITS[version === 3 ? 0 : 1][third >>> 4]
  const base = MP3_RATES[(third >>> 2) & 3]
  if (version === 1 || !kbits || !base) return null
  const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4
  const samples = version === 3 ? 1152 : 576
  return { length: Math.floor((samples * 125 * kbits) / rate) + ((third >>> 1) & 1), samples, rate }
}
/** The length of an ID3v2 label at the front, or 0. */
function id3Length(bytes: Uint8Array): number {
  if (letters(bytes, 0, 3) !== 'ID3' || bytes.length < 10) return 0
  const size = bytes.subarray(6, 10).reduce((sum, byte) => sum * 128 + (byte & 0x7f), 0)
  return 10 + size + ((bytes[5] as number) & 0x10 ? 10 : 0)
}
/** Encoders pad both ends, so a tune of exactly ten minutes comes out a little longer. */
const MP3_SPARE = 1

/** Where the sound itself starts and ends, without the labels before and after it. */
export function mp3Sound(
  bytes: Uint8Array,
): { ok: true; start: number; end: number; seconds: number } | (MediaCheck & { ok: false }) {
  const start = id3Length(bytes)
  let at = start
  const first = mp3Frame(bytes, at)
  if (!first) return { ok: false, problem: at > 0 ? 'broken' : 'wrong-type' }
  let seconds = 0
  let frames = 0
  for (;;) {
    const frame = mp3Frame(bytes, at)
    if (!frame || frame.rate !== first.rate) break
    at += frame.length
    if (at > bytes.length) break
    frames++
    seconds += frame.samples / frame.rate
  }
  // The last frame may be cut short. After it there may be a label, and nothing else.
  const done =
    at >= bytes.length ||
    letters(bytes, at, 8) === 'APETAGEX' ||
    (letters(bytes, at, 3) === 'TAG' && bytes.length - at === 128)
  if (!done || frames === 0) return { ok: false, problem: 'broken' }
  return { ok: true, start, end: Math.min(at, bytes.length), seconds }
}
function mp3(bytes: Uint8Array): MediaCheck {
  const found = mp3Sound(bytes)
  if (!found.ok) return found
  const { seconds } = found
  const checked = sound(Math.max(0, seconds - MP3_SPARE))
  return checked.ok ? { ok: true, media: { type: 'audio', seconds } } : checked
}

const MAX_TABLES = 256

function sfnt(bytes: Uint8Array, starts: readonly string[]): MediaCheck {
  if (!starts.includes(letters(bytes, 0))) return bad('wrong-type')
  const view = viewOf(bytes)
  const tables = bytes.length < 12 ? 0 : view.getUint16(4)
  if (tables === 0 || tables > MAX_TABLES || 12 + tables * 16 > bytes.length) return bad('broken')
  const names = new Set<string>()
  for (let i = 0; i < tables; i++) {
    const at = 12 + i * 16
    names.add(letters(bytes, at))
    if (view.getUint32(at + 8) + view.getUint32(at + 12) > bytes.length) return bad('broken')
  }
  return names.has('cmap') && names.has('head') ? { ok: true, media: { type: 'font' } } : bad('broken')
}
function woff(bytes: Uint8Array, start: string, header: number): MediaCheck {
  if (letters(bytes, 0) !== start) return bad('wrong-type')
  if (bytes.length < header) return bad('broken')
  const view = viewOf(bytes)
  const tables = view.getUint16(12)
  if (view.getUint32(8) !== bytes.length || tables === 0 || tables > MAX_TABLES) return bad('broken')
  return view.getUint32(16) > LIMITS.fileBytes ? bad('too-large') : { ok: true, media: { type: 'font' } }
}

const CHECKS: Readonly<Record<Extension, (bytes: Uint8Array) => MediaCheck>> = {
  png,
  webp,
  wav,
  mp3,
  ttf: (bytes) => sfnt(bytes, ['\x00\x01\x00\x00', 'true']),
  otf: (bytes) => sfnt(bytes, ['OTTO']),
  woff: (bytes) => woff(bytes, 'wOFF', 44),
  woff2: (bytes) => woff(bytes, 'wOF2', 48),
}
/** Import must use this too, before a file joins a project. */
export function checkMedia(bytes: Uint8Array, extension: Extension): MediaCheck {
  return CHECKS[extension](bytes)
}
