// pack.zip: 06 section 6.
import { checkContents, type LeftOut, MAX_PACK_BYTES, readShelfIndex } from './check-shelf.ts'
import { agrees, checkFile, PixelBudget, tryUnpack } from './files.ts'
import { jsonBytes, parseObject, stringify } from './json.ts'
import { LIMITS } from './limits.ts'
import { checkMedia, type Media } from './media.ts'
import { sha256 } from './platform.ts'
import {
  type ItemSummary,
  type PackContents,
  type PackListing,
  type RemovedFile,
  SHELF_FORMAT,
  type ShelfItem,
} from './shelf.ts'
import { Refusal, type Refused, refused } from './words.ts'
import { readDirectory, unpack } from './zip-read.ts'
import { writeZip } from './zip-write.ts'

const CONTENTS = 'pack.json'
const PACK_LIMITS = { ...LIMITS, zipBytes: MAX_PACK_BYTES }

export interface OpenedPack {
  ok: true
  contents: PackContents
  /** By `file`. Every file of every item in `contents` is here. */
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
  /** Items this version cannot use, or that we have removed. */
  leftOut: LeftOut[]
}
export type ReadPack = OpenedPack | Refused

/** What the maker was shown before downloading. */
const promise = (pack: Pick<PackContents, 'id' | 'revision' | 'title' | 'view' | 'style' | 'sources'>) =>
  stringify([pack.id, pack.revision, pack.title, pack.view, pack.style, pack.sources])

/**
 * Checks a downloaded pack against its listing, first by size and hash, and then as carefully as a stranger's
 * file: the hash shows damage, but not whether somebody took over our site. Never throws. Store the result in
 * one transaction, so that a refused pack leaves nothing behind.
 */
export async function readPack(
  zip: Uint8Array,
  listing: PackListing,
  removed: readonly RemovedFile[] = [],
): Promise<ReadPack> {
  try {
    return await open(zip, listing, removed)
  } catch (error) {
    return refused(error, 'pack-damaged', ['pack-newer', 'pack-withdrawn'])
  }
}

async function open(
  zip: Uint8Array,
  listing: PackListing,
  removed: readonly RemovedFile[],
): Promise<OpenedPack> {
  if (listing.withdrawn !== undefined) throw new Refusal('pack-withdrawn', listing.withdrawn)
  if (zip.length !== listing.bytes) throw new Refusal('pack-damaged', `${zip.length} bytes arrived`)
  if ((await sha256(zip)) !== listing.sha256) throw new Refusal('pack-damaged', 'the hash is wrong')
  const entries = new Map(readDirectory(zip, PACK_LIMITS).map((entry) => [entry.name, entry]))
  const main = entries.get(CONTENTS)
  if (!main || main.size > LIMITS.projectBytes) throw new Refusal('pack-damaged', 'no usable pack.json')
  const { contents, leftOut } = checkContents(parseObject(unpack(zip, main), CONTENTS))
  if (promise(contents) !== promise(listing))
    throw new Refusal('pack-damaged', 'pack.json is not what the index promised')

  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const media = new Map<string, Media>()
  const budget = new PixelBudget()
  const gone = new Set(removed.map((file) => file.sha256))
  /** Null if the file is good, and now in `files`. */
  const load = async (name: string): Promise<string | null> => {
    if (files.has(name)) return null
    if (gone.has(name.slice('assets/'.length).split('.')[0] as string)) return 'removed'
    const entry = entries.get(name)
    if (!entry) return 'missing'
    const unpacked = tryUnpack(zip, entry)
    if (!unpacked.ok) return unpacked.problem
    const seen = await checkFile(name, unpacked.bytes)
    if (!seen.ok) return seen.problem
    budget.add(seen.media)
    files.set(name, unpacked.bytes)
    media.set(name, seen.media)
    return null
  }
  const items: ShelfItem[] = []
  for (const item of contents.items) {
    let problem: string | null = null
    for (const one of item.files) {
      problem ??= await load(one.file)
      const [bytes, is] = [files.get(one.file), media.get(one.file)]
      if (bytes && is && !agrees(one, bytes, is)) problem ??= `${one.file} is not as described`
    }
    if (problem) leftOut.push(`${item.id}: ${problem}`)
    else items.push(item)
  }
  const used = new Set(items.flatMap((item) => item.files.map(({ file }) => file)))
  for (const name of files.keys()) if (!used.has(name)) files.delete(name)
  return { ok: true, contents: { ...contents, items }, files, leftOut }
}

/** Checks a pack's preview.png before it is shown. */
export async function previewIsGood(png: Uint8Array, { preview }: PackListing): Promise<boolean> {
  return png.length === preview.bytes && (await sha256(png)) === preview.sha256 && checkMedia(png, 'png').ok
}

export interface PackToWrite {
  contents: PackContents
  files: ReadonlyMap<string, Uint8Array>
  preview: Uint8Array
  /** For the listing. */
  description: string
}
export type WritePack = { ok: true; zip: Uint8Array<ArrayBuffer>; listing: PackListing } | Refused

const summary = ({ id, kind, name, tags, view, words, group, mood }: ShelfItem): ItemSummary => ({
  ...{ id, kind, name, tags },
  ...(view ? { view } : {}),
  ...(words ? { words } : {}),
  ...(group ? { group } : {}),
  ...(mood ? { mood } : {}),
})

/** For `tools/shelf`. Strict where `readPack` is lenient: one faulty item stops the build. `detail` says which. */
export async function writePack({ contents, files, preview, description }: PackToWrite): Promise<WritePack> {
  try {
    const names = [...new Set(contents.items.flatMap((item) => item.files.map(({ file }) => file)))].sort()
    const zip = writeZip([
      { name: CONTENTS, bytes: jsonBytes(contents) },
      ...names.map((name) => {
        const bytes = files.get(name)
        if (!bytes) throw new Refusal('pack-damaged', `${name} was not supplied`)
        return { name, bytes }
      }),
    ])
    const { id, revision, title, view, style, sources, items } = contents
    const listing: PackListing = {
      id,
      revision,
      title,
      description,
      view,
      style,
      bytes: zip.length,
      sha256: await sha256(zip),
      preview: { bytes: preview.length, sha256: await sha256(preview) },
      sources,
      items: items.map(summary),
    }
    const index = readShelfIndex(jsonBytes({ format: SHELF_FORMAT, packs: [listing], removed: [] }))
    if (!index.ok) return index
    const back = await readPack(zip, listing)
    if (!back.ok) return back
    const [wrong] = [...index.leftOut, ...back.leftOut]
    if (wrong) throw new Refusal('pack-damaged', wrong)
    if (!(await previewIsGood(preview, listing)))
      throw new Refusal('pack-damaged', 'the preview is not a PNG')
    return { ok: true, zip, listing }
  } catch (error) {
    return refused(error, 'pack-damaged')
  }
}
