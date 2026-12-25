// Pictures and sounds with all that a camera, a phone or a program writes into them. Not exported from the package.

import { zlibSync } from 'fflate'
import { PNG_START, riffChunks } from './media.ts'
import { ihdr, join, mp3, PNG_END, pngChunk, riff, wav } from './testing.ts'

type Bytes = Uint8Array<ArrayBuffer>
/** In every browser and in Node. This package compiles without the DOM library. */
const here = globalThis as unknown as { atob(text: string): string }
/** In every label below, as letters. */
export const SECRET = 'SECRET 12 Elm Road'

/** As cameras write it: how it was held, who made the camera, and a second list with the place on Earth. */
export function exif(orientation: number, { little = false, start = '' } = {}): Bytes {
  const label = new Uint8Array(200)
  const view = new DataView(label.buffer)
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    view.setUint16(at, tag, little)
    view.setUint16(at + 2, type, little)
    view.setUint32(at + 4, count, little)
    if (type === 3) view.setUint16(at + 8, value, little)
    else view.setUint32(at + 8, value, little)
  }
  label.set(join(little ? 'II*\0' : 'MM\0*'))
  view.setUint32(4, 8, little)
  view.setUint16(8, 3, little)
  entry(10, 0x010f, 2, SECRET.length + 1, 100) // the camera's maker
  entry(22, 0x0112, 3, 1, orientation)
  entry(34, 0x8825, 4, 1, 50) // where the list with the place is
  view.setUint16(50, 1, little)
  entry(52, 0x0002, 5, 3, 130) // degrees, minutes, seconds north
  label.set(join(SECRET), 100)
  for (const [i, n] of [51, 1, 30, 1, 12, 1].entries()) view.setUint32(130 + i * 4, n, little)
  return join(start, label)
}
const xmp = (orientation: number) =>
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:tiff="http://ns.adobe.com/tiff/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" tiff:Orientation="${orientation}" exif:GPSLatitude="${SECRET}"/></rdf:RDF></x:xmpmeta>`
const XMP = xmp(1)

/** Red, green, blue and white quarters, so that every way to turn it looks different. */
export const [WIDE, HIGH] = [24, 12]
const COLOURS = [
  [208, 32, 32, 255],
  [32, 160, 64, 255],
  [32, 64, 208, 255],
  [255, 255, 255, 255],
] as const
const rows = join(
  ...Array.from({ length: HIGH }, (_, y) =>
    join(
      new Uint8Array(1),
      ...Array.from({ length: WIDE }, (_, x) =>
        Uint8Array.from(COLOURS[(y < HIGH / 2 ? 0 : 2) + (x < WIDE / 2 ? 0 : 1)] as readonly number[]),
      ),
    ),
  ),
)
const gamma = pngChunk('gAMA', Uint8Array.of(0, 0, 0xb1, 0x8f))
const data = pngChunk('IDAT', zlibSync(rows))
export const plainPng = join(PNG_START, ihdr(WIDE, HIGH), gamma, data, PNG_END)
/** `inXmp`: what the second label says of how it was held. Safari believes that one, and others do not read it. */
export const labelledPng = (orientation: number, inXmp = orientation): Bytes =>
  join(
    ...[PNG_START, ihdr(WIDE, HIGH), gamma, pngChunk('eXIf', exif(orientation))],
    pngChunk('pHYs', Uint8Array.of(0, 0, 11, 19, 0, 0, 11, 19, 1)),
    pngChunk('tEXt', join(`Author\0${SECRET}`)),
    pngChunk('zTXt', join('Comment\0\0', zlibSync(join(SECRET)))),
    pngChunk('iTXt', join(`XML:com.adobe.xmp\0\0\0\0\0${xmp(inXmp)}`)),
    pngChunk('tIME', Uint8Array.of(7, 0xea, 12, 24, 17, 0, 0)),
    ...[data, pngChunk('prVt', join(SECRET)), PNG_END],
    // Phones put films and older versions of a picture here.
    join(SECRET),
  )

/** The same four colours, as Chromium writes them, with its colour profile. */
export const plainWebp: Bytes = Uint8Array.from(
  here.atob(
    [
      'UklGRiICAABXRUJQVlA4WAoAAAAwAAAAFwAACwAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABh',
      'Y3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      'AAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAAB',
      'UAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAA',
      'AAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9Y',
      'WVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAM',
      'ZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDhMNAAAAC8XwAIQHyAQIFPSpEghFkyGkv8VokCA',
      'kCxVgpT5D8Aa/UCYbTTJSU7y3mcQ0f/YVr0qcAI=',
    ].join(''),
  ),
  (letter) => letter.charCodeAt(0),
)
const VP8X_EXIF = 0x08
const VP8X_XMP = 0x04
export function labelledWebp(orientation: number, start = 'Exif\0\0'): Bytes {
  const chunks = (riffChunks(plainWebp) ?? []).map(({ name, at, length }): [string, Uint8Array] => [
    name,
    plainWebp.slice(at, at + length),
  ])
  const [first] = chunks as [[string, Uint8Array]]
  first[1][0] = (first[1][0] as number) | VP8X_EXIF | VP8X_XMP
  return riff(
    'WEBP',
    ...chunks,
    ['EXIF', exif(orientation, { little: true, start })],
    ['XMP ', join(XMP)],
    ['MINE', join(SECRET)],
  )
}

export const plainWav = wav(4000)
export function labelledWav(): Bytes {
  const [format, sound] = (riffChunks(plainWav) ?? []).map(({ name, at, length }): [string, Uint8Array] => [
    name,
    plainWav.slice(at, at + length),
  ]) as [[string, Uint8Array], [string, Uint8Array]]
  return riff(
    'WAVE',
    ['bext', join(SECRET, new Uint8Array(585))],
    format,
    ['LIST', join('INFOIART', Uint8Array.of(SECRET.length, 0, 0, 0), SECRET)],
    sound,
    ['iXML', join(XMP)],
    ['id3 ', join(SECRET)],
  )
}

export const plainMp3 = mp3(50)
/** Labels of all three kinds: one before the sound, two after it. */
export function labelledMp3(): Bytes {
  const frame = join('TPE1', Uint8Array.of(0, 0, 0, SECRET.length + 1, 0, 0, 0), SECRET)
  const front = join('ID3', Uint8Array.of(3, 0, 0, 0, 0, 0, frame.length), frame)
  const ape = join('APETAGEX', new Uint8Array(24), SECRET)
  return join(front, plainMp3, ape, join('TAG', SECRET, new Uint8Array(125 - SECRET.length)))
}
