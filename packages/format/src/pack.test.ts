import { beforeAll, describe, expect, test } from 'vitest'
import packExample from '../fixtures/pack.json' with { type: 'json' }
import { jsonBytes } from './json.ts'
import { type PackToWrite, previewIsGood, readPack, writePack } from './pack.ts'
import { sha256 } from './platform.ts'
import type { PackContents, PackListing, ShelfFile } from './shelf.ts'
import { font, join, lie, mp3, png, type Raw, wav, zipOf } from './testing.ts'

/** The example pack with real files. Its pictures are small, so its frames are made to fit. */
async function example(): Promise<PackToWrite> {
  const contents = structuredClone(packExample) as unknown as PackContents
  const bytes = [png(256, 288, 90), png(256, 128, 70), wav(2000), mp3(1551), font()]
  const files = new Map<string, Uint8Array>()
  for (const [i, item] of contents.items.entries()) {
    const file = item.files[0] as ShelfFile
    const content = bytes[i] as Uint8Array
    file.file = `assets/${await sha256(content)}.${file.file.split('.')[1]}`
    file.bytes = content.length
    files.set(file.file, content)
  }
  return { contents, files, preview: png(20, 10), description: 'Walls and floors' }
}
let pack: PackToWrite
let zip: Uint8Array<ArrayBuffer>
let listing: PackListing
beforeAll(async () => {
  pack = await example()
  const made = await writePack(pack)
  if (!made.ok) throw new Error(made.detail)
  zip = made.zip
  listing = made.listing
})
/** A listing that promises exactly these bytes. */
const listed = async (bytes: Uint8Array, more: Partial<PackListing> = {}): Promise<PackListing> => ({
  ...listing,
  bytes: bytes.length,
  sha256: await sha256(bytes),
  ...more,
})
/** Opens a pack from a host that hashes whatever it sends. */
const answer = async (bytes: Uint8Array, more: Partial<PackListing> = {}) => {
  const seen = await readPack(bytes, await listed(bytes, more))
  if (seen.ok) return seen.leftOut.length === 0 ? 'opens' : seen.leftOut.join('\n')
  expect(seen.detail).not.toMatch(/^unexpected/)
  return seen.code
}
const raw = (contents: unknown, more: Raw = {}) =>
  zipOf({ 'pack.json': jsonBytes(contents), ...Object.fromEntries(pack.files), ...more })

describe('a good pack', () => {
  test('comes back whole, with its licence records', async () => {
    const seen = await readPack(zip, listing)
    if (!seen.ok) throw new Error(seen.detail)
    expect(seen.contents).toEqual(pack.contents)
    expect([...seen.files].sort()).toEqual([...pack.files].sort())
    expect(seen.leftOut).toEqual([])
    expect(listing.sources).toEqual(pack.contents.sources)
    expect(listing.items.map(({ id }) => id)).toEqual(pack.contents.items.map(({ id }) => id))
  })
  test('is always the same bytes', async () => {
    const again = await writePack({ ...pack, files: new Map([...pack.files].reverse()) })
    expect(again.ok && again.zip).toEqual(zip)
    expect(await sha256(zip)).toBe(listing.sha256)
  })
  test('may hold things a newer version added', async () => {
    expect(await answer(raw({ ...pack.contents, season: 'winter' }, { 'later/a': 'x' }))).toBe('opens')
  })
})

describe('against the index', () => {
  const code = async (bytes: Uint8Array, more: Partial<PackListing> = {}) => {
    const seen = await readPack(bytes, { ...listing, ...more })
    return seen.ok ? 'opens' : seen.code
  }
  test('one changed, missing or extra byte is refused', async () => {
    const changed = zip.slice()
    changed[changed.length >> 1]! ^= 1
    expect(await code(changed)).toBe('pack-damaged')
    expect(await code(zip.subarray(0, -1))).toBe('pack-damaged')
    expect(await code(join(zip, '\0'))).toBe('pack-damaged')
    expect(await code(zip, { sha256: '0'.repeat(64) })).toBe('pack-damaged')
    expect(await code(zip, { bytes: zip.length + 1 })).toBe('pack-damaged')
  })
  test('a pack that is not the one promised is refused', async () => {
    const { sources } = listing
    for (const more of [
      { id: 'harbour' },
      { revision: 4 },
      { title: 'Other' },
      { view: 'side' as const },
      { style: 'pixel' },
      { sources: sources.slice(1) },
      {
        sources: [
          { ...sources[0]!, author: { name: 'Somebody', url: 'https://example.org' } },
          ...sources.slice(1),
        ],
      },
      { sources: [{ ...sources[0]!, licence: 'OFL-1.1' }, ...sources.slice(1)] },
    ])
      expect(await code(zip, more)).toBe('pack-damaged')
  })
  test('a withdrawn pack is refused, whatever its hash', async () => {
    expect(await code(zip, { withdrawn: 'The artist asked.' })).toBe('pack-withdrawn')
    expect(
      await code(zip, { withdrawn: 'The artist asked.', sha256: '0'.repeat(64), bytes: zip.length + 1 }),
    ).toBe('pack-withdrawn')
  })
  test('a file on the removed list is left out with its item', async () => {
    const [file] = [...pack.files.keys()]
    const removed = [{ sha256: file!.slice(7, 71), name: 'Crate', reason: 'Not ours' }]
    const seen = await readPack(zip, listing, removed)
    expect(seen.ok && [seen.files.has(file!), seen.files.size, seen.contents.items.length]).toEqual([
      false,
      4,
      4,
    ])
    expect(seen.ok && seen.leftOut).toEqual(['crate-oak: removed'])
  })
})

describe('a host that lies', () => {
  test('gets the same defences as a stranger', async () => {
    expect(await answer(raw(pack.contents, { '../a': 'x' }))).toBe('pack-damaged')
    expect(await answer(lie(zip, 'pack.json', 'flags', 1))).toBe('pack-damaged')
    expect(await answer(lie(zip, 'pack.json', 'crc', 1))).toBe('pack-damaged')
    expect(await answer(lie(zip, 'pack.json', 'size', 20 * 1024 * 1024 + 1))).toBe('pack-damaged')
    expect(await answer(zipOf({ 'other.json': '{}' }))).toBe('pack-damaged')
    expect(await answer(zipOf({ 'pack.json': '{"format":1' }))).toBe('pack-damaged')
    expect(await answer(raw({ ...pack.contents, format: 2 }))).toBe('pack-newer')
    const large = join(new Uint8Array(20 * 1024 * 1024 + 1))
    const seen = await readPack(large, await listed(large))
    expect(!seen.ok && seen.detail).toMatch(/the zip is/)
  })
  test('cannot pass a wrong, missing or misdescribed file', async () => {
    const [crate, floor, knock] = [...pack.files.keys()] as [string, string, string]
    expect(await answer(raw(pack.contents, { [crate]: png(256, 288, 91) }))).toBe('crate-oak: damaged')
    expect(await answer(lie(zip, floor, 'crc', 1))).toBe('floor-flagstone: damaged')
    const few = Object.fromEntries([...pack.files].filter(([name]) => name !== knock))
    expect(await answer(zipOf({ 'pack.json': jsonBytes(pack.contents), ...few }))).toBe(
      'crate-knock: missing',
    )
    const lied = structuredClone(pack.contents)
    lied.items[0]!.files[0]!.width = 255
    expect(await answer(raw(lied))).toMatch(/^crate-oak: .* is not as described$/)
    const svg = join('<svg/>')
    const drawn = structuredClone(pack.contents)
    drawn.items[0]!.files[0]!.file = `assets/${await sha256(svg)}.png`
    expect(await answer(raw(drawn, { [drawn.items[0]!.files[0]!.file]: svg }))).toBe('crate-oak: wrong-type')
  })
  test('leaves out the good files of a faulty item too, and only those', async () => {
    const contents = structuredClone(pack.contents)
    const [knock, tune] = [contents.items[2]!, contents.items[3]!]
    const extra = wav(3000)
    const file = {
      ...knock.files[0]!,
      file: `assets/${await sha256(extra)}.wav`,
      bytes: extra.length,
      seconds: 0.375,
    }
    // The knock gets a second, good file and a third that is missing.
    knock.files.push(
      { ...file, id: 'a_two' },
      { ...file, id: 'a_three', file: `assets/${'0'.repeat(64)}.wav` },
    )
    const bytes = raw(contents, { [file.file]: extra })
    const seen = await readPack(bytes, await listed(bytes))
    expect(seen.ok && seen.leftOut).toEqual(['crate-knock: missing'])
    expect(seen.ok && [seen.files.has(file.file), seen.files.has(tune.files[0]!.file)]).toEqual([false, true])
  })
  test('cannot make pack.json larger than a project may be', async () => {
    const large = lie(zip, 'pack.json', 'size', 20 * 1024 * 1024 + 1)
    const seen = await readPack(large, await listed(large))
    expect(!seen.ok && seen.detail).toBe('no usable pack.json')
  })
  test('cannot fill the memory with pictures', async () => {
    const contents = structuredClone(pack.contents)
    const [, floor] = contents.items
    const more: Raw = {}
    contents.items = []
    for (let i = 0; i < 17; i++) {
      const bytes = png(2, 2, i, undefined, [4096, 4096])
      const file = `assets/${await sha256(bytes)}.png`
      more[file] = bytes
      contents.items.push({
        ...floor!,
        id: `big-${i}`,
        files: [{ ...floor!.files[0]!, file, bytes: bytes.length, width: 4096, height: 4096 }],
      })
    }
    expect(await answer(raw(contents, more))).toBe('pack-damaged')
    contents.items.pop()
    expect(await answer(raw(contents, more))).toBe('opens')
  })
  test('counts a file once, however many items use it', async () => {
    const contents = structuredClone(pack.contents)
    const [, floor] = contents.items
    const bytes = png(2, 2, 0, undefined, [4096, 4096])
    const file = `assets/${await sha256(bytes)}.png`
    contents.items = Array.from({ length: 17 }, (_, i) => ({
      ...floor!,
      id: `big-${i}`,
      files: [{ ...floor!.files[0]!, file, bytes: bytes.length, width: 4096, height: 4096 }],
    }))
    expect(await answer(raw(contents, { [file]: bytes }))).toBe('opens')
  })
  test('a missing first file is not hidden by a good second one', async () => {
    const contents = structuredClone(pack.contents)
    const knock = contents.items[2]!
    const good = knock.files[0]!
    knock.files = [{ ...good, id: 'a_missing', file: `assets/${'0'.repeat(64)}.wav`, bytes: 1 }, good]
    expect(await answer(raw(contents))).toBe('crate-knock: missing')
  })
})

test('a preview is shown only if it is the one promised, and a PNG', async () => {
  expect(await previewIsGood(pack.preview, listing)).toBe(true)
  expect(await previewIsGood(png(20, 10, 1), listing)).toBe(false)
  const page = join('<html>')
  const preview = { bytes: page.length, sha256: await sha256(page) }
  expect(await previewIsGood(page, { ...listing, preview })).toBe(false)
  expect(await previewIsGood(pack.preview, { ...listing, preview: { ...listing.preview, bytes: 1 } })).toBe(
    false,
  )
})
test('building stops at the first fault, and says where', async () => {
  const build = async (change: (pack: PackToWrite & { files: Map<string, Uint8Array> }) => void) => {
    const it = { ...pack, contents: structuredClone(pack.contents), files: new Map(pack.files) }
    change(it)
    const made = await writePack(it)
    return made.ok ? 'built' : made.detail
  }
  expect(await build(() => {})).toBe('built')
  expect(await build((it) => it.files.delete([...it.files.keys()][0]!))).toMatch(/was not supplied/)
  expect(
    await build((it) => {
      it.contents.items[0]!.source = 'example-ofl-font'
    }),
  ).toMatch(/crate-oak: OFL/)
  expect(
    await build((it) => {
      it.contents.items[0]!.tags = ['']
    }),
  ).toMatch(/items\[0\]/)
  expect(
    await build((it) => {
      it.preview = join('<html>')
    }),
  ).toMatch(/preview/)
  expect(
    await build((it) => {
      it.description = ''
    }),
  ).toMatch(/packs\[0\]/)
})
test('building allows two items to use one file', async () => {
  const contents = structuredClone(pack.contents)
  contents.items.push({ ...structuredClone(contents.items[0]!), id: 'crate-oak-2' })
  const made = await writePack({ ...pack, contents })
  expect(made.ok).toBe(true)
})
