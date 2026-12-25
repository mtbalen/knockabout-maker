import { zlibSync } from 'fflate'
import { describe, expect, test } from 'vitest'
import { checkMedia } from './media.ts'
import type { Extension } from './names.ts'
import {
  font,
  ihdr,
  join,
  mp3,
  PNG_END,
  PNG_START,
  png,
  pngChunk,
  riff,
  vp8l,
  type WavShape,
  wav,
  woff,
} from './testing.ts'

const base64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
/** 6 x 4, made by cwebp: lossless; lossy with transparency; lossy without; and two frames. */
const WEBP = {
  lossless: base64(
    'UklGRjgAAABXRUJQVlA4TCsAAAAvBcAAELmM6H/sIqL/AYNsIxXs/MXu/hkGZbSed0gwSVNtx5CKiobSgu8EAA==',
  ),
  alpha: base64(
    'UklGRnAAAABXRUJQVlA4WAoAAAAQAAAABQAAAwAAQUxQSA4AAAABD/C8/4iI8AqViP6HAlZQOCA8AAAA0AEAnQEqBgAEAALATCWwAnQBDv4DjgAA/uaedl63EbcjsyE15ZscG63N/B1/sBqwlrsjDOKDm9BMwAAA',
  ),
  lossy: base64(
    'UklGRkgAAABXRUJQVlA4IDwAAADQAQCdASoGAAQAAsBMJbACdAEO/gOOAAD+5p52XrcRtyOzITXlmxwbrc38HX+wGrCWuyMM4oOb0EzAAAA=',
  ),
  moving: base64(
    'UklGRrwAAABXRUJQVlA4WAoAAAASAAAABQAAAwAAQU5JTQYAAAD/////AABBTk1GRAAAAAAAAAAAAAUAAAMAAGQAAABWUDhMKwAAAC8FwAAQuYzof+wiov8Bg2wjFez8xe7+GQZltJ53SDBJU23HkIqKhtKC7wQAQU5NRkQAAAAAAAAAAAAFAAADAABkAAAAVlA4TCsAAAAvBcAAELmM6H/sIqL/AYNsIxXs/MXu/hkGZbSed0gwSVNtx5CKiobSgu8EAA==',
  ),
}
const problem = (bytes: Uint8Array, extension: Extension) => {
  const seen = checkMedia(bytes, extension)
  return seen.ok ? 'ok' : seen.problem
}
const size = (width: number, height: number) => ({ ok: true, media: { type: 'image', width, height } })
/** A copy with some bytes changed. */
const poke = (bytes: Uint8Array, at: number, ...values: number[]) => {
  const out = bytes.slice()
  out.set(values, at)
  return out
}

describe('PNG', () => {
  test('gives the size', () => {
    expect(checkMedia(png(7, 3), 'png')).toEqual(size(7, 3))
    expect(checkMedia(png(4096, 1), 'png')).toEqual(size(4096, 1))
    expect(checkMedia(png(1, 4096), 'png')).toEqual(size(1, 4096))
  })
  test('refuses enormous and empty pictures from the header alone', () => {
    for (const claims of [
      [4097, 1],
      [1, 4097],
      [0x7fffffff, 0x7fffffff],
      [0xffffffff, 1],
    ])
      expect(problem(png(1, 1, 0, undefined, claims), 'png')).toBe('too-large')
    expect(problem(png(1, 1, 0, undefined, [0, 1]), 'png')).toBe('broken')
    expect(problem(png(1, 1, 0, undefined, [1, 0]), 'png')).toBe('broken')
  })
  test('refuses every shortened file, and anything after the end', () => {
    const whole = png(5, 5, 9)
    for (let length = 0; length < whole.length; length++)
      expect(problem(whole.subarray(0, length), 'png')).not.toBe('ok')
    expect(problem(join(whole, '\0'), 'png')).toBe('broken')
    expect(problem(join(whole, '<script>'), 'png')).toBe('broken')
  })
  test('refuses any changed byte', () => {
    const whole = png(3, 3, 9)
    for (let at = 0; at < whole.length; at++)
      expect(problem(poke(whole, at, whole[at]! ^ 0x10), 'png')).not.toBe('ok')
  })
  test('refuses animation, and header chunks that are missing, doubled or odd', () => {
    const data = pngChunk('IDAT', zlibSync(new Uint8Array(5)))
    const text = pngChunk('tEXt', join('a\0b'))
    expect(problem(png(1, 1, 0, pngChunk('acTL', new Uint8Array(8))), 'png')).toBe('moving')
    expect(problem(png(1, 1, 0, ihdr(1, 1)), 'png')).toBe('broken')
    expect(problem(png(1, 1, 0, text), 'png')).toBe('ok')
    expect(problem(join(PNG_START, text, ihdr(1, 1), data, PNG_END), 'png')).toBe('broken')
    expect(problem(join(PNG_START, ihdr(1, 1), PNG_END), 'png')).toBe('broken')
    expect(problem(join(PNG_START, ihdr(1, 1), data, pngChunk('IEND', new Uint8Array(1))), 'png')).toBe(
      'broken',
    )
    expect(problem(join(PNG_START, ihdr(1, 1, 8, 6, 0, 0, 0, 0), data, PNG_END), 'png')).toBe('broken')
    for (const rest of [
      [3, 6, 0, 0, 0], // bits
      [8, 1, 0, 0, 0], // colour type
      [8, 6, 1, 0, 0], // compression
      [8, 6, 0, 1, 0], // filter
      [8, 6, 0, 0, 2], // interlacing
    ])
      expect(problem(join(PNG_START, ihdr(1, 1, ...rest), data, PNG_END), 'png')).toBe('broken')
    expect(problem(join(PNG_START, ihdr(1, 1, 8, 6, 0, 0, 1), data, PNG_END), 'png')).toBe('ok')
  })
})

describe('WebP', () => {
  test('gives the size of all three forms', () => {
    expect(checkMedia(WEBP.lossless, 'webp')).toEqual(size(6, 4))
    expect(checkMedia(WEBP.alpha, 'webp')).toEqual(size(6, 4))
    expect(checkMedia(WEBP.lossy, 'webp')).toEqual(size(6, 4))
    expect(checkMedia(vp8l(4096, 4096), 'webp')).toEqual(size(4096, 4096))
  })
  test('refuses what is too large, moving or garbled', () => {
    expect(problem(vp8l(4097, 1), 'webp')).toBe('too-large')
    expect(problem(vp8l(1, 4097), 'webp')).toBe('too-large')
    expect(problem(WEBP.moving, 'webp')).toBe('moving')
    // The flag taken away, and the frames still there.
    expect(problem(poke(WEBP.moving, 20, 0x10), 'webp')).toBe('moving')
    expect(problem(vp8l(1, 1, 2), 'webp')).toBe('broken') // an unknown version
    expect(problem(poke(WEBP.lossless, 20, 0x2e), 'webp')).toBe('broken')
    expect(problem(poke(WEBP.lossy, 23, 0), 'webp')).toBe('broken') // the fixed bytes
    expect(problem(poke(WEBP.lossy, 20, WEBP.lossy[20]! | 1), 'webp')).toBe('broken') // needs another frame
    expect(problem(poke(WEBP.lossy, 26, 0, 0), 'webp')).toBe('broken') // no width
    expect(problem(poke(WEBP.alpha, 24, 9), 'webp')).toBe('broken') // two widths
    expect(problem(poke(WEBP.alpha, 27, 9), 'webp')).toBe('broken') // two heights
    expect(problem(riff('WEBP', ['EXIF', new Uint8Array(4)]), 'webp')).toBe('broken')
    const image = vp8l(2, 2).subarray(20, 30)
    expect(problem(riff('WEBP', ['VP8L', image], ['VP8L', image]), 'webp')).toBe('broken')
    expect(problem(riff('WEBP', ['EXIF', image], ['VP8L', image]), 'webp')).toBe('broken')
    expect(problem(riff('WEBP', ['VP8L', image.subarray(0, 4)]), 'webp')).toBe('broken')
    expect(problem(riff('WEBP', ['VP8X', image.subarray(0, 8)], ['VP8L', image]), 'webp')).toBe('broken')
  })
  test('a VP8X chunk of nine bytes is broken', () => {
    const image = vp8l(2, 2).subarray(20, 30)
    const head9 = Uint8Array.of(0, 0, 0, 0, 1, 0, 0, 1, 0)
    expect(problem(riff('WEBP', ['VP8X', head9], ['VP8L', image]), 'webp')).toBe('broken')
  })
  test('a VP8X flag alone, or an ANMF frame alone, is moving', () => {
    const image = vp8l(2, 2).subarray(20, 30)
    const head = (flag: number) => Uint8Array.of(flag, 0, 0, 0, 1, 0, 0, 1, 0, 0)
    expect(problem(riff('WEBP', ['VP8X', head(0x02)], ['VP8L', image]), 'webp')).toBe('moving')
    expect(
      problem(riff('WEBP', ['VP8X', head(0)], ['ANMF', new Uint8Array(6)], ['VP8L', image]), 'webp'),
    ).toBe('moving')
  })
  test('refuses every shortened or lengthened file', () => {
    for (const whole of [WEBP.lossless, WEBP.alpha, WEBP.lossy]) {
      for (let length = 0; length < whole.length; length++)
        expect(problem(whole.subarray(0, length), 'webp')).not.toBe('ok')
      expect(problem(join(whole, '\0\0'), 'webp')).toBe('broken')
    }
  })
})

describe('WAV', () => {
  const seconds = (bytes: Uint8Array) => {
    const seen = checkMedia(bytes, 'wav')
    return seen.ok && seen.media.type === 'audio' ? seen.media.seconds : seen
  }
  test('works out the length itself, whatever the header says about speed', () => {
    expect(seconds(wav(4000))).toBe(0.5)
    expect(seconds(wav(4000, { bytesPerSecond: 0xffffffff }))).toBe(0.5)
    expect(seconds(wav(4410, { rate: 44_100, channels: 2, depth: 16 }))).toBe(0.1)
    expect(seconds(wav(800, { depth: 24 }))).toBe(0.1)
    expect(seconds(wav(800, { tag: 3, depth: 32 }))).toBe(0.1)
    expect(seconds(wav(800, { tag: 0xfffe, depth: 16 }))).toBe(0.1)
    // An extensible fmt of exactly 26 bytes: just enough to hold the sub-tag.
    const fmt = new Uint8Array(26)
    const view = new DataView(fmt.buffer)
    view.setUint16(0, 0xfffe, true)
    view.setUint16(2, 1, true)
    view.setUint32(4, 8000, true)
    view.setUint32(8, 8000, true)
    view.setUint16(12, 1, true)
    view.setUint16(14, 8, true)
    view.setUint16(24, 1, true)
    expect(seconds(riff('WAVE', ['fmt ', fmt], ['data', new Uint8Array(800).fill(128)]))).toBe(0.1)
  })
  test('stops at ten minutes', () => {
    expect(seconds(wav(600 * 8000))).toBe(600)
    expect(problem(wav(600 * 8000 + 1), 'wav')).toBe('too-long')
  })
  test('refuses forms that browsers may not play', () => {
    const odd: WavShape[] = [
      { tag: 2 },
      { tag: 0x55 },
      { channels: 3 },
      { rate: 7999 },
      { rate: 96_001 },
      { depth: 12 },
      { tag: 3, depth: 16 },
    ]
    for (const shape of odd) expect(problem(wav(10, shape), 'wav')).toBe('odd-kind')
    for (const shape of [{ channels: 2 }, { rate: 96_000 }]) expect(problem(wav(10, shape), 'wav')).toBe('ok')
  })
  test('refuses missing parts and false sizes', () => {
    const fmt = wav(1).subarray(20, 36)
    const data = new Uint8Array(8)
    expect(problem(wav(10, { block: 7 }), 'wav')).toBe('broken')
    expect(problem(wav(0), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['data', data]), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['fmt ', fmt]), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['data', data], ['fmt ', fmt]), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['fmt ', fmt.subarray(0, 14)], ['data', data]), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['fmt ', fmt.subarray(0, 15)], ['data', data]), 'wav')).toBe('broken')
    expect(problem(riff('WAVE', ['fmt ', fmt], ['LIST', data], ['data', data]), 'wav')).toBe('ok')
    expect(problem(poke(wav(10), 22, 0), 'wav')).toBe('odd-kind') // no channels
    const whole = wav(20)
    for (let length = 0; length < whole.length; length++)
      expect(problem(whole.subarray(0, length), 'wav')).not.toBe('ok')
    expect(problem(join(whole, 'x'), 'wav')).toBe('broken')
    expect(problem(poke(whole, 40, 0xff, 0xff, 0xff, 0xff), 'wav')).toBe('broken')
  })
  test('allows a spare byte to be missing at the very end', () => {
    const odd = wav(3).subarray(0, -1)
    expect(problem(poke(odd, 4, odd.length - 8), 'wav')).toBe('ok')
  })
  test('refuses bytes after the RIFF size', () => {
    expect(problem(join(wav(10), new Uint8Array(8)), 'wav')).toBe('broken')
    expect(problem(join(WEBP.lossless, new Uint8Array(8)), 'webp')).toBe('broken')
  })
})

describe('MP3', () => {
  const seconds = (bytes: Uint8Array) => {
    const seen = checkMedia(bytes, 'mp3')
    return seen.ok && seen.media.type === 'audio' ? seen.media.seconds : seen
  }
  const FRAME = 1152 / 44_100
  test('counts the frames', () => {
    expect(Math.abs((seconds(mp3(100)) as number) - 100 * FRAME)).toBeLessThan(1e-9)
    // MPEG 2 at 22,050: 576 samples in 208 bytes at 64 kbit/s, and one more with padding.
    const low = new Uint8Array(208 + 209)
    low.set([0xff, 0xf3, 0x80, 0])
    low.set([0xff, 0xf3, 0x82, 0], 208)
    expect(Math.abs((seconds(low) as number) - (2 * 576) / 22_050)).toBeLessThan(1e-9)
    // MPEG 2.5 at 8,000: 576 samples in 72 bytes at 8 kbit/s.
    const lowest = new Uint8Array(144)
    lowest.set([0xff, 0xe3, 0x18, 0])
    lowest.set([0xff, 0xe3, 0x18, 0], 72)
    expect(seconds(lowest)).toBe(0.144)
  })
  test('stops a little after ten minutes', () => {
    const most = Math.floor(601 / FRAME)
    // The smallest frames of this rate: 32 kbit/s, 104 bytes.
    const long = (frames: number) => {
      const out = new Uint8Array(frames * 104)
      for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x10, 0], i * 104)
      return out
    }
    expect(problem(long(most), 'mp3')).toBe('ok')
    expect(problem(long(most + 1), 'mp3')).toBe('too-long')
  })
  test('allows labels at both ends and a last frame cut short', () => {
    const front = join('ID3\x04\0\0\0\0\x01\x02', new Uint8Array(130))
    const back = join('TAG', new Uint8Array(125))
    for (const good of [
      join(front, mp3(3)),
      join(mp3(3), back),
      join(front, mp3(3), back),
      join(mp3(3), 'APETAGEX', new Uint8Array(50)),
      mp3(3).subarray(0, 1000),
      // An ID3v2 footer: flag 0x10, then ten bytes after the label.
      join('ID3\x04\0\x10\0\0\0\0', new Uint8Array(10), mp3(3)),
    ])
      expect(problem(good, 'mp3')).toBe('ok')
  })
  test('refuses anything else', () => {
    expect(problem(join(mp3(3), 'PK\x03\x04'), 'mp3')).toBe('broken')
    expect(problem(join(mp3(3), 'TAG', new Uint8Array(126)), 'mp3')).toBe('broken')
    expect(problem(join(mp3(3), 'TAG', new Uint8Array(124)), 'mp3')).toBe('broken')
    expect(problem(join(mp3(3), new Uint8Array(400)), 'mp3')).toBe('broken')
    expect(problem(mp3(1).subarray(0, 300), 'mp3')).toBe('broken')
    expect(problem(join('ID3\x04\0\0\0\0\0\x05hello', '<html>'), 'mp3')).toBe('broken')
    expect(problem(new Uint8Array(0), 'mp3')).toBe('wrong-type')
    // Another rate halfway: two files stuck together. A frame at 48,000 has 384 bytes.
    const other = poke(mp3(1), 2, 0x94).subarray(0, 384)
    expect(problem(join(other, other), 'mp3')).toBe('ok')
    expect(problem(join(mp3(2), other, other), 'mp3')).toBe('broken')
    const heads = [
      [0xff, 0xfd, 0x90], // layer II
      [0xff, 0xeb, 0x90], // no such version
      [0xff, 0xfb, 0x00], // any bitrate
      [0xff, 0xfb, 0xf0], // no such bitrate
      [0xff, 0xfb, 0x9c], // no such rate
      [0xfe, 0xfb, 0x90],
    ]
    for (const head of heads) expect(problem(poke(mp3(1), 0, ...head), 'mp3')).toBe('wrong-type')
  })
})

describe('fonts', () => {
  test('are known by their first bytes', () => {
    expect(problem(font(), 'ttf')).toBe('ok')
    expect(problem(font('true'), 'ttf')).toBe('ok')
    expect(problem(font('OTTO'), 'otf')).toBe('ok')
    expect(problem(woff('wOFF'), 'woff')).toBe('ok')
    expect(problem(woff('wOF2'), 'woff2')).toBe('ok')
    expect(problem(font('OTTO'), 'ttf')).toBe('wrong-type')
    expect(problem(font(), 'otf')).toBe('wrong-type')
    expect(problem(woff('wOFF'), 'woff2')).toBe('wrong-type')
    expect(problem(woff('wOF2'), 'woff')).toBe('wrong-type')
  })
  test('must be whole', () => {
    for (const [whole, extension] of [
      [font(), 'ttf'],
      [woff('wOFF'), 'woff'],
      [woff('wOF2'), 'woff2'],
    ] as const) {
      for (let length = 0; length < whole.length; length++)
        expect(problem(whole.subarray(0, length), extension)).not.toBe('ok')
    }
    expect(problem(font(undefined, []), 'ttf')).toBe('broken')
    expect(problem(font(undefined, ['cmap']), 'ttf')).toBe('broken')
    expect(problem(font(undefined, ['head']), 'ttf')).toBe('broken')
    expect(problem(join(woff('wOFF'), 'x'), 'woff')).toBe('broken')
    expect(problem(poke(woff('wOFF'), 12, 0, 0), 'woff')).toBe('broken')
    expect(problem(poke(woff('wOFF'), 12, 9, 0), 'woff')).toBe('broken')
    expect(problem(poke(woff('wOFF'), 12, 1, 0), 'woff')).toBe('ok') // 256 tables
    const many = Array.from({ length: 257 }, (_, i) => ['cmap', 'head', 'test'][Math.min(i, 2)] as string)
    expect(problem(font(undefined, many), 'ttf')).toBe('broken')
    expect(problem(font(undefined, many.slice(1)), 'ttf')).toBe('broken') // 256, but no cmap
    expect(problem(font(undefined, many.slice(0, 256)), 'ttf')).toBe('ok')
  })
  test('may not unpack to more than 50 MB', () => {
    expect(problem(woff('wOF2', 50 * 1024 * 1024), 'woff2')).toBe('ok')
    expect(problem(woff('wOF2', 50 * 1024 * 1024 + 1), 'woff2')).toBe('too-large')
  })
})

test('nothing passes as another type, and SVG and HTML pass as none', () => {
  const files: Record<Extension, Uint8Array> = {
    png: png(2, 2),
    webp: WEBP.lossless,
    wav: wav(10),
    mp3: mp3(2),
    ttf: font(),
    otf: font('OTTO'),
    woff: woff('wOFF'),
    woff2: woff('wOF2'),
  }
  const strangers = [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<?xml version="1.0"?><svg/>',
    '<!doctype html><script>alert(1)</script>',
    'GIF89a\x01\0\x01\0',
    '\xff\xd8\xff\xe0\0\x10JFIF',
    'PK\x03\x04',
    '',
  ].map((text) => join(text))
  for (const extension of Object.keys(files) as Extension[]) {
    for (const [other, bytes] of Object.entries(files))
      expect(problem(bytes, extension)).toBe(other === extension ? 'ok' : 'wrong-type')
    for (const stranger of strangers) expect(problem(stranger, extension)).toBe('wrong-type')
  }
})
test('works on a part of a larger buffer', () => {
  const larger = join('12345', png(7, 3), 'tail')
  expect(checkMedia(larger.subarray(5, larger.length - 4), 'png')).toEqual(size(7, 3))
})
