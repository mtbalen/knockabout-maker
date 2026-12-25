import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { cleanMedia } from './clean.ts'
import { checkMedia } from './media.ts'
import type { Extension } from './names.ts'
import { font, ihdr, join, PNG_END, PNG_START, png, pngChunk, riff, vp8l } from './testing.ts'
import {
  exif,
  labelledMp3,
  labelledPng,
  labelledWav,
  labelledWebp,
  plainMp3,
  plainPng,
  plainWav,
  plainWebp,
  SECRET,
} from './testing-labels.ts'

type Bytes = Uint8Array<ArrayBuffer>
const lettersOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
const clean = (bytes: Bytes, extension: Extension) => {
  const done = cleanMedia(bytes, extension)
  if (!done) throw new Error('It could not be cleaned.')
  return done
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i])

const KINDS: readonly [Extension, labelled: Bytes, plain: Bytes][] = [
  ['png', labelledPng(1), plainPng],
  ['webp', labelledWebp(1), plainWebp],
  ['wav', labelledWav(), plainWav],
  ['mp3', labelledMp3(), plainMp3],
]
test('every label goes, and the rest is the same byte for byte', () => {
  for (const [extension, labelled, plain] of KINDS) {
    expect(lettersOf(labelled)).toMatch(new RegExp(SECRET))
    const { bytes, turned } = clean(labelled, extension)
    expect(same(bytes, plain)).toBe(true)
    expect(turned).toBe(false)
  }
})
test('a clean file is given back as it is', () => {
  for (const [extension, , plain] of KINDS) expect(clean(plain, extension).bytes).toBe(plain)
})
test('a damaged file never crashes it, and one that is good stays good', async () => {
  for (const [extension, labelled, plain] of KINDS) {
    const change = fc.record({ at: fc.nat(labelled.length - 1), to: fc.nat(255) })
    await fc.assert(
      fc.property(fc.array(change, { maxLength: 4 }), fc.nat(labelled.length), (changes, cut) => {
        for (const from of [labelled, plain]) {
          const bytes = from.slice(0, Math.max(0, from.length - cut))
          for (const { at, to } of changes) if (at < bytes.length) bytes[at] = to
          const done = cleanMedia(bytes, extension)
          const before = checkMedia(bytes, extension)
          if (!before.ok) continue
          // What we would let into a project can always be cleaned.
          if (!done) throw new Error(`A good ${extension} was refused.`)
          expect(checkMedia(done.bytes, extension)).toEqual(before)
          expect(clean(done.bytes, extension).bytes).toBe(done.bytes)
        }
      }),
      // Most files are cut short, so the first runs are the ones that are whole.
      { numRuns: 200, examples: [[[], 0]] },
    )
  }
})

test('a turned picture stays turned, and says nothing else', () => {
  for (const [extension, labelled] of [
    ['png', labelledPng],
    ['webp', labelledWebp],
  ] as const) {
    for (let way = 2; way <= 8; way++) {
      const { bytes, turned } = clean(labelled(way), extension)
      expect(turned).toBe(true)
      expect(lettersOf(bytes)).not.toMatch(/SECRET/)
      expect(checkMedia(bytes, extension).ok).toBe(true)
      const at = lettersOf(bytes).indexOf('II*\0')
      expect(bytes[at + 18]).toBe(way)
      // The whole label: no camera, no place.
      expect(lettersOf(bytes.slice(at - 4, at))).toBe(extension === 'png' ? 'eXIf' : '\x1a\0\0\0')
      expect(clean(bytes, extension).bytes).toBe(bytes)
    }
  }
  expect(clean(labelledWebp(6, ''), 'webp').turned).toBe(true)
})
test('a label that is damaged or odd turns nothing', () => {
  const far = exif(6)
  far.set([0xff, 0xff], 4)
  const long = exif(6).slice(0, 20)
  for (const label of [
    far,
    long,
    exif(0),
    exif(9),
    new Uint8Array(0),
    join('MM\0*'),
    join('XX*\0', new Uint8Array(40)),
  ]) {
    const file = join(
      PNG_START,
      ihdr(1, 1),
      pngChunk('eXIf', label),
      pngChunk('IDAT', new Uint8Array(3)),
      PNG_END,
    )
    const { bytes, turned } = clean(file, 'png')
    expect(turned).toBe(false)
    expect(lettersOf(bytes)).not.toMatch(/eXIf/)
  }
})
test('PNG: colour, transparency and movement stay', () => {
  const kept = [
    'gAMA',
    'cHRM',
    'sRGB',
    'iCCP',
    'cICP',
    'mDCV',
    'cLLI',
    'PLTE',
    'tRNS',
    'acTL',
    'fcTL',
    'IDAT',
    'fdAT',
  ]
  const file = join(PNG_START, ihdr(1, 1), ...kept.map((name) => pngChunk(name, join(name))), PNG_END)
  expect(clean(file, 'png').bytes).toBe(file)
})
test('PNG: a chunk that is needed and that we do not know is not left out quietly', () => {
  expect(cleanMedia(png(1, 1, 0, pngChunk('NEWS', new Uint8Array(1))), 'png')).toBe(null)
})
test('WebP: transparency and movement stay, and only the two flags change', () => {
  const head = Uint8Array.of(0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0)
  const chunks: [string, Uint8Array][] = [
    ['ICCP', join('abc')],
    ['ANIM', join('abcdef')],
    ['ANMF', join('abcde')],
    ['ALPH', join('a')],
    ['VP8 ', join('abcd')],
  ]
  const { bytes } = clean(riff('WEBP', ['VP8X', head], ...chunks, ['XMP ', join(SECRET)]), 'webp')
  const quiet = head.slice()
  quiet[0] = 0xff & ~0x0c
  expect(same(bytes, riff('WEBP', ['VP8X', quiet], ...chunks))).toBe(true)
  const small = vp8l(5, 5)
  expect(clean(small, 'webp').bytes).toBe(small)
})
test('PNG: a second label after a turned one goes', () => {
  const file = join(
    PNG_START,
    ihdr(1, 1),
    pngChunk('eXIf', exif(6)),
    pngChunk('eXIf', exif(2)),
    pngChunk('IDAT', new Uint8Array(3)),
    PNG_END,
  )
  const { bytes, turned } = clean(file, 'png')
  expect(turned).toBe(true)
  expect(lettersOf(bytes).split('eXIf').length - 1).toBe(1)
  expect(bytes[lettersOf(bytes).indexOf('II*\0') + 18]).toBe(6)
})
test('WebP: a flag with no label behind it is cleared', () => {
  const image = vp8l(2, 2).subarray(20, 30)
  const head = Uint8Array.of(0x04, 0, 0, 0, 1, 0, 0, 1, 0, 0)
  const { bytes, turned } = clean(riff('WEBP', ['VP8X', head], ['VP8L', image]), 'webp')
  expect(turned).toBe(false)
  expect(bytes[20]).toBe(0)
})
test('WebP: a turned picture still says that it has a label', () => {
  // The flags lie after RIFF, its size, WEBP, VP8X and its size.
  expect((clean(labelledWebp(6), 'webp').bytes[20] ?? 0) & 0x0c).toBe(0x08)
  expect((clean(labelledWebp(1), 'webp').bytes[20] ?? 0) & 0x0c).toBe(0)
})
test('WAV: the count of samples stays', () => {
  const file = riff(
    'WAVE',
    ['fmt ', new Uint8Array(16)],
    ['fact', new Uint8Array(4)],
    ['data', new Uint8Array(2)],
  )
  expect(clean(file, 'wav').bytes).toBe(file)
})
test('fonts keep their names, which their licences ask for', () => {
  const file = font()
  expect(clean(file, 'ttf').bytes).toBe(file)
  expect(clean(file, 'ttf').turned).toBe(false)
})
test('a file under a wrong name is refused', () => {
  for (const [extension, labelled] of KINDS)
    for (const [other] of KINDS) if (other !== extension) expect(cleanMedia(labelled, other)).toBe(null)
})
