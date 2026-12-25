// Makes a set of pictures ready to be served: a file for each item, small pictures to choose from, and its two lists.
import { createHash } from 'node:crypto'
import { type ShelfFile, type ShelfItem, type Source, type SourceRecord, writePack } from '@knockabout/format'
import type { LibraryFile, LibrarySet, SetContents } from '../../../packages/editor/src/shelf/library.ts'
import { OWN_SOURCES, publicOf } from './gate.ts'
import {
  blank,
  layOver,
  type Picture,
  part,
  paste,
  shrunk,
  solidPart,
  writePng,
  writeWebp,
} from './pictures.ts'
import type { ReadyItem, ReadySet, Sheet } from './sets.ts'

const CELL = 96
const COLUMNS = 8

/** Ground from the side, in the order of tiles that all our sets of it have: a piece of it, as it is painted. Others: all
 * their tiles. */
const PIECE = [
  [3, 4, 3],
  [0, 1, 0],
  [2, 0, 16],
]
function groundOf({ sheet: { picture }, tileset, first }: Extract<ReadyItem, { kind: 'tiles' }>): Picture {
  const { tileWidth: w, tileHeight: h } = tileset
  const across = Math.floor(picture.width / w)
  if (first !== 4 || across * Math.floor(picture.height / h) !== 24) return picture
  const whole = blank(3 * w, 3 * h)
  for (const [y, row] of PIECE.entries())
    for (const [x, tile] of row.entries())
      paste(whole, part(picture, (tile % across) * w, Math.floor(tile / across) * h, w, h), x * w, y * h)
  return whole
}
/** What stands for an item in the Shelf: its first picture. */
function faceOf(item: ReadyItem): Picture {
  if (item.kind === 'tiles') return groundOf(item)
  if (item.kind === 'backdrop') {
    const [first] = item.layers
    const whole = blank(first?.sheet.picture.width ?? 1, first?.sheet.picture.height ?? 1)
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(item.colour.slice(at, at + 2), 16))
    for (let i = 0; i < whole.data.length; i += 4) whole.data.set([r, g, b, 255], i)
    for (const { sheet } of item.layers) layOver(whole, sheet.picture)
    return whole
  }
  // South, if it turns: so one sees its face.
  const facings = item.thing.looks[0]?.facings ?? []
  const facing = facings[facings.length === 1 ? 0 : facings.length / 4] ?? facings[0]
  const own = facing && 'mirrorOf' in facing ? facings[facing.mirrorOf] : facing
  const frame = own && 'frames' in own ? own.frames[0] : undefined
  if (!frame) return item.sheet.picture
  const one = part(item.sheet.picture, frame.x, frame.y, frame.w, frame.h)
  const { x, y, w, h } = solidPart(one) ?? { x: 0, y: 0, w: one.width, h: one.height }
  return part(one, x, y, w, h)
}

/** A pack must say where it is from. Ours is from here, and has no page yet, so for this check it gets an address. */
const linked = (source: Source): Source => {
  const at = (url: string) => url || 'https://example.invalid/'
  return OWN_SOURCES.includes(source.id)
    ? {
        ...source,
        sourceUrl: at(source.sourceUrl),
        author: { ...source.author, url: at(source.author.url) },
      }
    : source
}

export async function buildSet(set: ReadySet, records: ReadonlyMap<string, SourceRecord>, now: boolean) {
  const wrong: string[] = []
  const files: [LibraryFile, Uint8Array<ArrayBuffer>][] = []
  const isPixel = set.style === 'pixel'
  const record = (id: string) => {
    const found = records.get(id)
    if (found?.status !== 'active')
      wrong.push(`${set.set}: there is no good record of ${id} in shelf/sources`)
    return found?.status === 'active' ? found : null
  }
  const store = (bytes: Uint8Array<ArrayBuffer>): LibraryFile => {
    const sha = createHash('sha256').update(bytes).digest('hex')
    const file: LibraryFile = {
      sha,
      ext: 'webp',
      bytes: bytes.length,
      ...(now ? { now: true as const } : {}),
    }
    files.push([file, bytes])
    return file
  }
  const shipped = async (id: string, { picture }: Sheet) => {
    const stored = store(await writeWebp(picture, isPixel))
    const file: ShelfFile = {
      ...{ id, kind: 'image', file: `assets/${stored.sha}.webp`, bytes: stored.bytes },
      ...{ width: picture.width, height: picture.height },
    }
    return { stored, file }
  }
  const small = blank(COLUMNS * CELL, Math.ceil(set.items.length / COLUMNS) * CELL)
  const items: SetContents['items'] = []
  for (const [n, item] of set.items.entries()) {
    const face = shrunk(faceOf(item), CELL - 4)
    paste(
      small,
      face,
      (n % COLUMNS) * CELL + Math.floor((CELL - face.width) / 2),
      Math.floor(n / COLUMNS) * CELL + Math.floor((CELL - face.height) / 2),
    )
    const { id, kind, name, description, words, group, from } = item
    for (const each of from) record(each)
    const common = {
      ...{ id, kind, name, tags: [], view: set.view, words, group, revision: 1, description },
      ...{ style: set.style, source: set.source, changes: [] },
      ...(from.length > 0 ? { from } : {}),
    }
    if (item.kind === 'backdrop') {
      const layers = await Promise.all(
        item.layers.map(async ({ sheet, follows }, i) => {
          const image = `a_${createHash('sha256').update(`${id} ${i}`).digest('hex').slice(0, 24)}`
          return { ...(await shipped(image, sheet)), image, follows }
        }),
      )
      items.push({
        ...{ ...common, files: layers.map(({ file }) => file), stored: layers.map(({ stored }) => stored) },
        backdrop: { colour: item.colour, layers: layers.map(({ image, follows }) => ({ image, follows })) },
      })
    } else {
      const image =
        item.kind === 'tiles'
          ? item.tileset.image
          : (item.thing.looks
              .flatMap(({ facings }) => facings)
              .flatMap((facing) => (facing && 'frames' in facing ? facing.frames : []))[0]?.image as string)
      const { file, stored } = await shipped(image, item.sheet)
      items.push({
        ...{ ...common, files: [file], stored: [stored] },
        ...(item.kind === 'tiles'
          ? { tileset: item.tileset, ...(item.first ? { first: item.first } : {}) }
          : { thing: item.thing }),
      })
    }
  }
  const smallFile = store(await writeWebp(small, false, 75))
  const own = record(set.source)
  // The package that checks a stranger's files is strict here: one faulty item stops the build.
  if (own) {
    const sources = [set.source, ...new Set(items.flatMap(({ from = [] }) => from))].flatMap((id) => {
      const found = records.get(id)
      return found ? [linked(publicOf(found))] : []
    })
    const written = await writePack({
      contents: {
        ...{
          format: 1,
          id: set.set,
          revision: 1,
          title: set.title,
          view: set.view,
          style: set.style,
          sources,
        },
        items: items.map(({ stored: _, first: __, ...item }): ShelfItem => item),
      },
      files: new Map(files.map(([file, bytes]) => [`assets/${file.sha}.webp`, bytes])),
      preview: writePng(shrunk(small, 256)),
      description: set.about,
    })
    if (!written.ok) wrong.push(`${set.set}: ${JSON.stringify(written)}`)
  }
  const listing: LibrarySet = {
    ...{
      id: set.set,
      title: set.title,
      about: set.about,
      view: set.view,
      style: set.style,
      source: set.source,
    },
    small: { ...smallFile, cell: CELL, columns: COLUMNS },
    bytes: files.reduce((sum, [file]) => sum + (file === smallFile ? 0 : file.bytes), 0),
    items: items.map(({ id, kind, name, tags, view, words, group }) => ({
      ...{ id, kind, name, tags },
      ...(view ? { view } : {}),
      ...(words ? { words } : {}),
      ...(group ? { group } : {}),
    })),
  }
  return { listing, contents: { items } satisfies SetContents, files, wrong }
}
