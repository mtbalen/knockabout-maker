// Takes out of a picture or sound what is not needed to show or play it: where and when it was made, with what, by whom,
// and notes. A photo may hold the place of a child's home. What is left is the same, byte for byte. Spec 05 section 11.
import { crc32 } from './crc.ts'
import { letters, mp3Sound, PNG_START, riffChunks, viewOf } from './media.ts'
import type { Extension } from './names.ts'

export interface CleanMedia {
  /** The very array that was given, if there was nothing to take out. */
  bytes: Uint8Array<ArrayBuffer>
  /** It asks to be shown turned or mirrored. That wish is kept, and nothing else of its label. */
  turned: boolean
}
type Bytes = Uint8Array<ArrayBuffer>

function joined(parts: readonly Uint8Array[]): Bytes {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
const bytesOf = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0))

const ORIENTATION = 0x0112
/** How a camera held the picture, from 1 (upright) to 8. An EXIF label is a small TIFF file. */
function orientationIn(label: Uint8Array): number {
  const tiff = letters(label, 0, 6) === 'Exif\0\0' ? label.subarray(6) : label
  const order = letters(tiff, 0)
  const little = order === 'II*\0'
  if ((!little && order !== 'MM\0*') || tiff.length < 8) return 1
  const view = viewOf(tiff)
  const list = view.getUint32(4, little)
  if (list + 2 > tiff.length) return 1
  const count = view.getUint16(list, little)
  for (let i = 0; i < count; i++) {
    const at = list + 2 + i * 12
    if (at + 12 > tiff.length) return 1
    if (view.getUint16(at, little) !== ORIENTATION) continue
    const value = view.getUint16(at + 8, little)
    return value >= 1 && value <= 8 ? value : 1
  }
  return 1
}
/** A label that says how the picture is held, and nothing else. */
function orientationLabel(orientation: number): Bytes {
  const label = new Uint8Array(26)
  label.set(bytesOf('II*\0'))
  const view = viewOf(label)
  view.setUint32(4, 8, true)
  view.setUint16(8, 1, true)
  view.setUint16(10, ORIENTATION, true)
  view.setUint16(12, 3, true) // a whole number of 16 bits
  view.setUint32(14, 1, true)
  view.setUint16(18, orientation, true)
  return label
}

/** Pixels, transparency, colour and movement. A list of what may stay: a chunk nobody has thought of goes. */
const PNG_NEEDS = new Set([
  ...['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'acTL', 'fcTL', 'fdAT'],
  ...['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI'],
])
function png(bytes: Bytes): CleanMedia | null {
  if (letters(bytes, 0, 8) !== PNG_START) return null
  const view = viewOf(bytes)
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]
  let turned = false
  for (let at = 8; at + 12 <= bytes.length; ) {
    const end = at + 12 + view.getUint32(at)
    if (end > bytes.length) return null
    const name = letters(bytes, at + 4)
    if (PNG_NEEDS.has(name)) parts.push(bytes.subarray(at, end))
    // A capital letter means that it cannot be drawn without it. So this is a picture of a kind we do not know.
    else if (/^[A-Z]/.test(name)) return null
    else if (name === 'eXIf' && !turned) {
      const orientation = orientationIn(bytes.subarray(at + 8, end - 4))
      if (orientation > 1) {
        turned = true
        parts.push(pngChunk('eXIf', orientationLabel(orientation)))
      }
    }
    // Whatever lies after the end is no part of the picture.
    if (name === 'IEND') return { bytes: joined(parts), turned }
    at = end
  }
  return null
}
function pngChunk(name: string, data: Uint8Array): Bytes {
  const chunk = joined([new Uint8Array(4), bytesOf(name), data, new Uint8Array(4)])
  const view = viewOf(chunk)
  view.setUint32(0, data.length)
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, -4)))
  return chunk
}

function riff(form: string, chunks: readonly { name: string; data: Uint8Array }[]): Bytes {
  const file = joined([
    ...[bytesOf('RIFF'), new Uint8Array(4), bytesOf(form)],
    ...chunks.flatMap(({ name, data }) => {
      const head = joined([bytesOf(name), new Uint8Array(4)])
      viewOf(head).setUint32(4, data.length, true)
      return [head, data, new Uint8Array(data.length % 2)]
    }),
  ])
  viewOf(file).setUint32(4, file.length - 8, true)
  return file
}
function chunksOf(bytes: Bytes, form: string) {
  if (bytes.length < 12 || letters(bytes, 0) !== 'RIFF' || letters(bytes, 8) !== form) return null
  return riffChunks(bytes)?.map(({ name, at, length }) => ({ name, data: bytes.slice(at, at + length) }))
}

const WEBP_NEEDS = new Set(['VP8X', 'ICCP', 'ANIM', 'ANMF', 'ALPH', 'VP8 ', 'VP8L'])
const [WEBP_EXIF, WEBP_XMP] = [0x08, 0x04]
function webp(bytes: Bytes): CleanMedia | null {
  const chunks = chunksOf(bytes, 'WEBP')
  if (!chunks) return null
  const label = chunks.find(({ name }) => name === 'EXIF')
  const orientation = label ? orientationIn(label.data) : 1
  const turned = orientation > 1
  const kept = chunks.filter(({ name }) => WEBP_NEEDS.has(name))
  const [first] = kept
  if (first?.name === 'VP8X' && first.data.length > 0)
    first.data[0] = ((first.data[0] as number) & ~(WEBP_EXIF | WEBP_XMP)) | (turned ? WEBP_EXIF : 0)
  if (turned) kept.push({ name: 'EXIF', data: orientationLabel(orientation) })
  return { bytes: riff('WEBP', kept), turned }
}

const WAV_NEEDS = new Set(['fmt ', 'fact', 'data'])
function wav(bytes: Bytes): CleanMedia | null {
  const chunks = chunksOf(bytes, 'WAVE')
  if (!chunks) return null
  return {
    bytes: riff(
      'WAVE',
      chunks.filter(({ name }) => WAV_NEEDS.has(name)),
    ),
    turned: false,
  }
}
function mp3(bytes: Bytes): CleanMedia | null {
  const sound = mp3Sound(bytes)
  return sound.ok ? { bytes: bytes.slice(sound.start, sound.end), turned: false } : null
}
/** The names in a font are its credit, and its licence may ask for them. */
const font = (bytes: Bytes): CleanMedia => ({ bytes, turned: false })

const CLEAN: Readonly<Record<Extension, (bytes: Bytes) => CleanMedia | null>> = {
  ...{ png, webp, wav, mp3 },
  ...{ ttf: font, otf: font, woff: font, woff2: font },
}
/**
 * Null if the file is not what its name says, or cannot be followed to its end. Every import must use this and
 * checkMedia(). A file has its name from its bytes, so one that is in a project already is cleaned only on its way
 * into a game.
 */
export function cleanMedia(bytes: Bytes, extension: Extension): CleanMedia | null {
  const clean = CLEAN[extension](bytes)
  if (!clean) return null
  const isSame = clean.bytes.length === bytes.length && clean.bytes.every((byte, i) => byte === bytes[i])
  return isSame ? { ...clean, bytes } : clean
}
