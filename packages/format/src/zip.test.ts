import { deflateSync } from 'fflate'
import { describe, expect, test } from 'vitest'
import { crc32 } from './crc.ts'
import { LIMITS } from './limits.ts'
import { type Field, headers, join, lie, lieAtEnd, rename, zipOf } from './testing.ts'
import { Refusal } from './words.ts'
import { readDirectory, unpack, type ZipLimits } from './zip-read.ts'
import { writeZip } from './zip-write.ts'

const SMALL: ZipLimits = { zipBytes: 100_000, totalBytes: 5000, entries: 5 }
const text = 'hello '.repeat(100)
const good = zipOf({ 'a.txt': text, 'b/c.png': 'stored', 'd.txt': text })
const code = (work: () => unknown) => {
  try {
    work()
  } catch (error) {
    if (error instanceof Refusal) return error.code
    throw error
  }
  return 'ok'
}
const read = (zip: Uint8Array, limits = SMALL) => code(() => readDirectory(zip, limits))
/** Reads the directory and unpacks everything. */
const all = (zip: Uint8Array, limits = SMALL) =>
  code(() => {
    for (const entry of readDirectory(zip, limits)) unpack(zip, entry)
  })
const repeated = (n: number, name = (i: number) => `f${i}`) =>
  zipOf(Object.fromEntries(Array.from({ length: n }, (_, i) => [name(i), 'x'])))

describe('a good zip', () => {
  test('comes back as it went in, squeezed where that helps', () => {
    const entries = readDirectory(good, SMALL)
    expect(entries.map(({ name, size, method }) => [name, size, method])).toEqual([
      ['a.txt', 600, 8],
      ['b/c.png', 6, 0],
      ['d.txt', 600, 8],
    ])
    expect(entries.map((entry) => String.fromCharCode(...unpack(good, entry)))).toEqual([
      text,
      'stored',
      text,
    ])
  })
  test('what it unpacks is a copy', () => {
    const zip = good.slice()
    const bytes = unpack(zip, readDirectory(zip, SMALL)[1]!)
    bytes[0] = 0
    expect(all(zip)).toBe('ok')
  })
  test('may list its entries in another order than they lie', () => {
    const twin = zipOf({ 'a.txt': 'x', 'b.txt': 'y' })
    const { central } = headers(twin, 'a.txt')
    const swapped = twin.slice()
    swapped.set(twin.subarray(central + 51, central + 102), central)
    swapped.set(twin.subarray(central, central + 51), central + 51)
    expect(readDirectory(swapped, SMALL).map(({ name }) => name)).toEqual(['b.txt', 'a.txt'])
    expect(all(swapped)).toBe('ok')
  })
  test('may be empty, or hold empty files', () => {
    expect(readDirectory(zipOf({}), SMALL)).toEqual([])
    expect(all(zipOf({ 'a.txt': '', 'b.png': '' }))).toBe('ok')
  })
  test('works on a part of a larger buffer', () => {
    const larger = join('123', good, '456')
    expect(all(larger.subarray(3, larger.length - 3))).toBe('ok')
  })
})

describe('limits are checked before unpacking', () => {
  test('size of the zip', () => {
    expect(read(good, { ...SMALL, zipBytes: good.length })).toBe('ok')
    expect(read(good, { ...SMALL, zipBytes: good.length - 1 })).toBe('too-big')
  })
  test('number of entries', () => {
    expect(read(repeated(5))).toBe('ok')
    expect(read(repeated(6))).toBe('too-big')
    expect(read(repeated(1001), LIMITS)).toBe('too-big')
    // A count that is not the real one.
    expect(read(lieAtEnd(lieAtEnd(good, 'count', 2), 'here', 2))).toBe('damaged')
    expect(read(lieAtEnd(lieAtEnd(good, 'count', 4), 'here', 4))).toBe('damaged')
  })
  test('total size, from what the entries claim', () => {
    expect(read(good, { ...SMALL, totalBytes: 1206 })).toBe('ok')
    expect(read(good, { ...SMALL, totalBytes: 1205 })).toBe('too-big')
    expect(read(lie(good, 'a.txt', 'size', 4000))).toBe('ok') // found out later, when unpacking
    expect(read(lie(good, 'a.txt', 'size', 4395))).toBe('too-big')
  })
})

describe('false sizes and bombs', () => {
  const named = (zip: Uint8Array, name: string) => readDirectory(zip, LIMITS).find((e) => e.name === name)!
  const one = (zip: Uint8Array, name: string) => code(() => unpack(zip, named(zip, name)))
  test('a file larger or smaller than it says', () => {
    expect(one(good, 'a.txt')).toBe('ok')
    for (const size of [0, 1, 599, 601, 100_000])
      expect(one(lie(good, 'a.txt', 'size', size), 'a.txt')).toBe('damaged')
    // Shortened, with a checksum that fits the shorter text.
    const cut = lie(lie(good, 'a.txt', 'size', 300), 'a.txt', 'crc', crc32(join(text.slice(0, 300))))
    expect(one(cut, 'a.txt')).toBe('damaged')
    // Lengthened with zeros, with a checksum to match.
    const long = lie(good, 'a.txt', 'size', 610)
    expect(one(lie(long, 'a.txt', 'crc', crc32(join(text, new Uint8Array(10)))), 'a.txt')).toBe('damaged')
  })
  test('a bomb is stopped at the size it claims', () => {
    const bomb = zipOf({ 'a.txt': new Uint8Array(30_000_000) })
    expect(bomb.length).toBeLessThan(40_000)
    expect(one(bomb, 'a.txt')).toBe('ok')
    expect(one(lie(bomb, 'a.txt', 'size', 1000), 'a.txt')).toBe('damaged')
    expect(read(bomb)).toBe('too-big')
  })
  test('a stored file may not have two sizes', () => {
    expect(read(lie(good, 'b/c.png', 'size', 5))).toBe('damaged')
    expect(read(lie(good, 'b/c.png', 'size', 7))).toBe('damaged')
  })
  test('data that goes on long after its end is not fed to the unpacker for ever', () => {
    const packed = deflateSync(join(text))
    const zip = (tail: number) => {
      const stored = zipOf({ 'a.png': join(packed, new Uint8Array(tail)) })
      const deflated = lie(lie(stored, 'a.png', 'method', 8), 'a.png', 'size', 600)
      return lie(deflated, 'a.png', 'crc', crc32(join(text)))
    }
    expect(one(zip(0), 'a.png')).toBe('ok')
    expect(one(zip(1_000_000), 'a.png')).toBe('damaged')
  })
  test('blocks that were not squeezed at all still unpack', () => {
    const noise = Uint8Array.from({ length: 300_000 }, (_, i) => Math.imul(i, 2654435761) >>> 24)
    const stored = zipOf({ 'a.png': deflateSync(noise, { level: 0 }) })
    const zip = lie(lie(stored, 'a.png', 'method', 8), 'a.png', 'size', noise.length)
    expect(one(lie(zip, 'a.png', 'crc', crc32(noise)), 'a.png')).toBe('ok')
  })
  test('garbled or shortened data', () => {
    const at = headers(good, 'a.txt').local + 35
    for (let i = 0; i < 8; i++) {
      const zip = good.slice()
      zip[at + i]! ^= 0xff
      expect(one(zip, 'a.txt')).toBe('damaged')
    }
    const { start, end } = named(good, 'd.txt')
    expect(one(lie(good, 'd.txt', 'packed', end - start - 1), 'd.txt')).toBe('damaged')
  })
  test('a wrong checksum', () => {
    expect(one(lie(good, 'a.txt', 'crc', 1), 'a.txt')).toBe('damaged')
    expect(one(lie(good, 'b/c.png', 'crc', 1), 'b/c.png')).toBe('damaged')
  })
})

describe('names', () => {
  const named = (name: string) => read(zipOf({ [name]: 'x' }))
  test('must be plain, relative and forward', () => {
    for (const name of ['a', 'a.b', 'a/b/c.d', '_a-b', '.DS_Store', 'a..b', '__MACOSX/._a', 'x'.repeat(240)])
      expect([name, named(name)]).toEqual([name, 'ok'])
    for (const name of [
      '../a',
      'a/../b',
      'a/..',
      '..',
      './a',
      'a/./b',
      '.',
      '/a',
      '//a',
      'a//b',
      'a\\b',
      '..\\a',
      'C:\\a',
      'C:a',
      'a\0.png',
      'a\nb',
      'a b',
      'a%2fb',
      '~',
      '',
      'x'.repeat(241),
    ])
      expect([name, named(name)]).toEqual([name, 'unsafe'])
  })
  test('may not use letters outside ASCII, which can look alike or change direction', () => {
    for (const name of [
      'pr\u043eject.json', // a Cyrillic o
      'a\u202egnp.exe', // right to left
      'a\u200b', // no width
      'cafe\u0301',
      '\uff0e\uff0e/a', // wide dots
      '\ufeffa',
      '\u{1f980}',
    ])
      expect(named(name)).toBe('unsafe')
    const latin = zipOf({ aXb: 'x' })
    expect(read(rename(latin, 'aXb', 'a\xe9b'))).toBe('unsafe')
  })
  test('may not come twice, even in other letters or as a folder', () => {
    expect(read(rename(good, 'd.txt', 'a.txt'))).toBe('unsafe')
    expect(read(rename(good, 'd.txt', 'A.TXT'))).toBe('unsafe')
    expect(read(zipOf({ a: 'x', 'a/': '' }))).toBe('unsafe')
  })
  test('must be the same in both places', () => {
    expect(read(rename(good, 'a.txt', 'e.txt'))).toBe('ok')
    expect(read(rename(good, 'a.txt', 'e.txt', 'local'))).toBe('unsafe')
    expect(read(rename(good, 'a.txt', 'e.txt', 'central'))).toBe('unsafe')
  })
  test('folders are empty', () => {
    expect(read(zipOf({ 'a/': '' }))).toBe('ok')
    expect(read(zipOf({ 'a/': 'x' }))).toBe('unsafe')
  })
})

describe('entries that are not plain files', () => {
  const mode = (bits: number) => read(lie(good, 'a.txt', 'attributes', (bits << 16) >>> 0))
  test('links and devices', () => {
    expect(mode(0o100644)).toBe('ok')
    expect(mode(0o644)).toBe('ok')
    expect(mode(0o040755)).toBe('ok')
    for (const bits of [0o120777, 0o020666, 0o060666, 0o010644, 0o140755]) expect(mode(bits)).toBe('unsafe')
  })
  test('locked with a password', () => {
    for (const flags of [1, 1 | 8, 0x41, 0x40, 0x2000])
      expect(read(lie(good, 'a.txt', 'flags', flags))).toBe('locked')
    expect(read(lie(good, 'a.txt', 'method', 99))).toBe('locked')
  })
  test('other flags and ways of squeezing', () => {
    for (const flags of [0x10, 0x20, 0x80, 0x100, 0x8000])
      expect(read(lie(good, 'a.txt', 'flags', flags))).toBe('damaged')
    for (const flags of [2, 4, 0x800]) expect(read(lie(good, 'a.txt', 'flags', flags))).toBe('ok')
    for (const method of [1, 9, 12, 14, 93, 95])
      expect(read(lie(good, 'a.txt', 'method', method))).toBe('damaged')
  })
})

describe('the two descriptions of an entry', () => {
  test('must agree', () => {
    for (const field of ['crc', 'packed', 'size'] as Field[])
      expect([field, read(lie(good, 'a.txt', field, 5, 'local'))]).toEqual([field, 'unsafe'])
    expect(read(lie(good, 'a.txt', 'crc', 5, 'central'))).toBe('unsafe')
    expect(read(lie(good, 'a.txt', 'flags', 2, 'local'))).toBe('unsafe')
    expect(read(lie(good, 'a.txt', 'method', 0, 'local'))).toBe('unsafe')
  })
  test('may leave the sizes for later, but only if the flag says so', () => {
    let zip = good
    for (const field of ['crc', 'packed', 'size'] as Field[]) zip = lie(zip, 'a.txt', field, 0, 'local')
    expect(read(zip)).toBe('unsafe')
    expect(all(lie(zip, 'a.txt', 'flags', 8))).toBe('ok')
    expect(read(lie(lie(good, 'a.txt', 'flags', 8), 'a.txt', 'size', 7, 'local'))).toBe('unsafe')
  })
})

describe('entries that overlap', () => {
  test('two may not share data', () => {
    // d.txt points at a.txt's data, under a.txt's own name and then its own.
    const twin = zipOf({ 'a.txt': text, 'd.txt': text })
    expect(read(lie(twin, 'd.txt', 'local', 0))).toBe('unsafe')
    const nested = lie(twin, 'a.txt', 'packed', headers(twin, 'd.txt').local)
    expect(read(nested)).toBe('unsafe')
  })
  test('the first entry may cover part of the next', () => {
    const inner = zipOf({ 'b.png': 'inner' })
    const outer = zipOf({ 'a.png': inner.subarray(0, 40), 'b.png': 'inner' })
    expect(read(outer)).toBe('ok')
    // The second entry of the directory points at the copy inside the first.
    expect(read(lie(outer, 'b.png', 'local', 35))).toBe('unsafe')
  })
  test('none may run into the directory', () => {
    const { start, end } = readDirectory(good, SMALL)[2]!
    expect(read(lie(good, 'd.txt', 'packed', end - start + 1))).toBe('damaged')
    expect(read(lie(good, 'd.txt', 'local', good.length - 22))).toBe('damaged')
    expect(read(lie(good, 'd.txt', 'local', good.length - 10))).toBe('damaged')
    expect(read(lie(good, 'd.txt', 'local', 3))).toBe('damaged')
  })
})

describe('the ends of the file', () => {
  test('nothing may come before, after or between the end records', () => {
    expect(read(join(good, '\n'))).toBe('damaged')
    expect(read(join('PK', good))).toBe('damaged')
    // Something in front, with every address moved to fit.
    const front = join('PK<html>', good)
    let moved = lieAtEnd(front, 'directory', new DataView(good.buffer).getUint32(good.length - 6, true) + 8)
    for (const name of ['a.txt', 'b/c.png', 'd.txt'])
      moved = lie(moved, name, 'local', headers(good, name).local + 8, 'central')
    expect(read(moved)).toBe('unsafe')
    expect(read(lieAtEnd(good, 'comment', 1))).toBe('damaged')
    expect(read(join(lieAtEnd(good, 'comment', 3), 'abc'))).toBe('damaged')
  })
  test('several disks and zip64', () => {
    for (const field of ['disk', 'directoryDisk', 'here'] as const)
      expect(read(lieAtEnd(good, field, 1))).toBe('damaged')
    expect(read(lie(good, 'a.txt', 'disk', 1))).toBe('damaged')
    expect(read(lieAtEnd(lieAtEnd(good, 'count', 0xffff), 'here', 0xffff))).toBe('damaged')
    expect(read(lieAtEnd(good, 'directory', 0xffffffff))).toBe('damaged')
    for (const field of ['packed', 'size', 'local'] as Field[])
      expect(read(lie(good, 'a.txt', field, 0xffffffff))).toBe('damaged')
  })
  test('extra fields may not be zip64 or run over', () => {
    // The last 8 letters of the name become an extra field, in the directory only the reader may trust.
    const extra = (bytes: Uint8Array) => {
      const name = `a.txt${'x'.repeat(bytes.length)}`
      const zip = zipOf({ [name]: 'hello' })
      const { central, local } = headers(zip, name)
      const view = new DataView(zip.buffer)
      for (const at of [local + 26, central + 28]) {
        view.setUint16(at, 5, true)
        view.setUint16(at + 2, bytes.length, true)
      }
      zip.set(bytes, local + 35)
      zip.set(bytes, central + 51)
      return all(zip)
    }
    expect(extra(join('\x99\x99\x04\0abcd'))).toBe('ok')
    expect(extra(join('\x01\0\x04\0abcd'))).toBe('damaged')
    expect(extra(join('\x99\x99\0\0\x01\0\0\0'))).toBe('damaged')
    expect(extra(join('\x99\x99\x05\0abcd'))).toBe('damaged')
    expect(extra(join('\x99\x99\x04\0abcdef'))).toBe('damaged')
  })
  test('a directory that is not where the end says', () => {
    const end = new DataView(good.buffer)
    const directory = end.getUint32(good.length - 6, true)
    const length = end.getUint32(good.length - 10, true)
    expect(read(lieAtEnd(good, 'directory', directory + 1))).toBe('damaged')
    expect(read(lieAtEnd(lieAtEnd(good, 'directory', directory - 1), 'length', length + 1))).toBe('damaged')
    for (const field of ['nameLength', 'extraLength', 'commentLength'] as Field[])
      expect(read(lie(good, 'd.txt', field, 5000, 'central'))).toBe('damaged')
  })
  test('no shortened file is ever accepted', () => {
    for (let length = 0; length < good.length; length++)
      expect(read(good.subarray(0, length))).toBe(length < 22 ? 'not-ours' : 'damaged')
  })
  test('other kinds of file are not ours', () => {
    expect(read(join('<!doctype html><title>A page</title>'))).toBe('not-ours')
    expect(read(new Uint8Array(1000))).toBe('not-ours')
  })
})

test('the writer always gives the same bytes, with no dates in them', () => {
  const entries = [{ name: 'a.txt', bytes: join(text) }]
  expect(writeZip(entries)).toEqual(writeZip(entries))
  const view = new DataView(writeZip(entries).buffer)
  expect(view.getUint32(10, true)).toBe(0x00210000)
})
test('crc32 gives the published check value', () => {
  expect(crc32(join('123456789'))).toBe(0xcbf43926)
})
