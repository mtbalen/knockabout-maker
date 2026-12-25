// Reading index.json and pack.json. Fields we do not know are kept and ignored, unlike in a project: an old
// Knockabout must go on reading a list that a newer one has added to. One faulty entry is left out, and the
// rest stay.
import { type Asset, type FindingCode, FORMAT, type ProjectDoc, validate } from '@knockabout/model'
import * as v from 'valibot'
import { parseObject } from './json.ts'
import { assetName } from './names.ts'
import {
  assetFromShelf,
  type ItemSummary,
  isWebLink,
  licenceAllowed,
  type PackContents,
  type PackListing,
  type RemovedFile,
  SHELF_FORMAT,
  type ShelfIndex,
  type ShelfItem,
  type Source,
} from './shelf.ts'
import { Refusal, type Refused, refused } from './words.ts'

const MAX_LIST_BYTES = 5 * 1024 * 1024
const MAX_ENTRIES = 10_000
export const MAX_PACK_BYTES = 20 * 1024 * 1024

const line = v.pipe(v.string(), v.regex(/\S/, 'is empty'), v.maxLength(500))
const slug = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'is not an id'))
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/, 'is not a SHA-256'))
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(1))
const link = v.pipe(v.string(), v.check(isWebLink, 'is not a web address'))
const view = v.picklist(['side', 'top', 'isometric'])
const KINDS = ['thing', 'tiles', 'backdrop', 'image', 'sound', 'music', 'font', 'particle'] as const

const source: v.GenericSchema<unknown, Source> = v.pipe(
  v.looseObject({
    id: slug,
    title: line,
    author: v.looseObject({ name: line, url: link }),
    sourceUrl: link,
    licence: v.picklist(['CC0-1.0', 'OFL-1.1']),
    licenceText: v.exactOptional(v.string()),
  }),
  v.check((x) => x.licence === 'CC0-1.0' || /\S/.test(x.licenceText ?? ''), 'needs its licence text'),
)
const MAX_WORDS = 50
const MAX_LAYERS = 8
const words = v.pipe(v.array(line), v.maxLength(MAX_WORDS, `has more than ${MAX_WORDS} entries`))
const backdrop = v.looseObject({
  colour: v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/i, 'is not a colour')),
  layers: v.pipe(
    v.array(
      v.looseObject({
        image: v.string(),
        follows: v.pipe(v.number(), v.minValue(0, 'is less than 0'), v.maxValue(1, 'is more than 1')),
      }),
    ),
    v.minLength(1, 'is empty'),
    v.maxLength(MAX_LAYERS, `has more than ${MAX_LAYERS} layers`),
  ),
})
const summary = {
  id: slug,
  kind: v.picklist(KINDS),
  name: line,
  tags: v.array(line),
  view: v.exactOptional(view),
  words: v.exactOptional(words),
  group: v.exactOptional(line),
  mood: v.exactOptional(line),
}
const itemSummary: v.GenericSchema<unknown, ItemSummary> = v.looseObject(summary)
const file = v.looseObject({
  id: v.string(),
  name: v.exactOptional(line),
  file: v.pipe(
    v.string(),
    v.check((x) => assetName(x) !== null, 'is not a file name'),
  ),
  kind: v.picklist(['image', 'sound', 'music', 'font']),
  bytes: count,
})
const item = v.looseObject({
  ...summary,
  revision: count,
  description: line,
  style: line,
  source: slug,
  files: v.pipe(v.array(file), v.minLength(1)),
  changes: v.array(line),
  thing: v.exactOptional(v.looseObject({})),
  tileset: v.exactOptional(v.looseObject({})),
  backdrop: v.exactOptional(backdrop),
  from: v.exactOptional(v.pipe(v.array(slug), v.maxLength(MAX_WORDS, `has more than ${MAX_WORDS} entries`))),
})
const packHead = { id: slug, revision: count, title: line, view, style: line, sources: v.array(source) }
const listing = v.looseObject({
  ...packHead,
  description: line,
  bytes: v.pipe(count, v.maxValue(MAX_PACK_BYTES)),
  sha256: hash,
  preview: v.looseObject({ bytes: count, sha256: hash }),
  items: v.array(v.unknown()),
  withdrawn: v.exactOptional(line),
})
const removedFile: v.GenericSchema<unknown, RemovedFile> = v.looseObject({
  sha256: hash,
  name: line,
  reason: line,
  replacement: v.exactOptional(slug),
})

/** Something left out, for our logs: 'packs[3]: revision is missing'. Makers need not see it. */
export type LeftOut = string

const why = (issues: readonly v.BaseIssue<unknown>[]): string => {
  const [issue] = issues
  return `${issue ? (v.getDotPath(issue) ?? '') : ''} ${issue?.message ?? ''}`.trim()
}
/** Keeps the entries that pass. */
function sift<T>(
  list: readonly unknown[],
  where: string,
  schema: v.GenericSchema<unknown, T>,
  leftOut: LeftOut[],
): T[] {
  if (list.length > MAX_ENTRIES) throw new Refusal('pack-damaged', `${where} is too long`)
  return list.flatMap((entry, i) => {
    const seen = v.safeParse(schema, entry, { abortEarly: true })
    if (seen.success) return [seen.output]
    leftOut.push(`${where}[${i}]: ${why(seen.issues)}`)
    return []
  })
}
function checkFormat(json: Record<string, unknown>, name: string): void {
  if (json.format === SHELF_FORMAT) return
  const newer = typeof json.format === 'number' && json.format > SHELF_FORMAT
  throw new Refusal(newer ? 'pack-newer' : 'pack-damaged', `${name} has format ${json.format}`)
}

export type ReadIndex = { ok: true; index: ShelfIndex; leftOut: LeftOut[] } | Refused

/** Reads index.json. A pack with a faulty listing is left out. */
export function readShelfIndex(bytes: Uint8Array): ReadIndex {
  try {
    if (bytes.length > MAX_LIST_BYTES) throw new Refusal('list-damaged', 'index.json is too large')
    const json = parseObject(bytes, 'index.json')
    checkFormat(json, 'index.json')
    if (!Array.isArray(json.packs) || !Array.isArray(json.removed))
      throw new Refusal('list-damaged', 'packs or removed is not a list')
    const leftOut: LeftOut[] = []
    const seen = new Set<string>()
    const packs = sift(json.packs, 'packs', listing, leftOut).flatMap((pack): PackListing[] => {
      if (seen.has(pack.id)) {
        leftOut.push(`packs: ${pack.id} is listed twice`)
        return []
      }
      seen.add(pack.id)
      return [{ ...pack, items: sift(pack.items, `${pack.id}.items`, itemSummary, leftOut) }]
    })
    const removed = sift(json.removed, 'removed', removedFile, leftOut)
    return { ok: true, index: { ...json, format: SHELF_FORMAT, packs, removed }, leftOut }
  } catch (error) {
    return refused(error, 'list-damaged', ['pack-newer'])
  }
}

/** A project with nothing in it but this item, so that C1's own checks can judge its Thing and its files. */
function projectOf(it: ShelfItem, assets: Asset[]): ProjectDoc {
  const size = { width: 640, height: 360 }
  return {
    format: FORMAT,
    id: 'p_shelf',
    title: '',
    author: '',
    viewSize: size,
    picture: 'smooth',
    barColour: '#000000',
    firstScene: 's_shelf',
    scenes: [
      {
        id: 's_shelf',
        name: '',
        view: { kind: 'flat', tile: { width: 32, height: 32 } },
        ...size,
        background: '#000000',
        layers: [
          {
            id: 'l_shelf',
            name: '',
            fixed: false,
            parallax: { x: 1, y: 1 },
            opacity: 100,
            visible: true,
          },
        ],
        copies: [],
        values: [],
        useSharedRules: false,
        rules: { items: [] },
        cameraStart: { x: 0, y: 0 },
      },
    ],
    things: it.thing ? [it.thing] : [],
    groups: [],
    values: [],
    controls: [],
    paths: [],
    tilesets: it.tileset ? [it.tileset] : [],
    palette: [],
    sharedRules: { items: [] },
    assets,
  }
}
/** Warnings that would leave a hole in the item. */
const UNUSABLE: ReadonlySet<FindingCode> = new Set(['missing-reference', 'bad-file-name', 'over-limit'])

/** Why a project could not use this item as it stands, or null. */
function itemProblem(it: ShelfItem, sources: ReadonlyMap<string, Source>): string | null {
  const from = sources.get(it.source)
  if (!from) return `source ${it.source} is not in the pack`
  for (const one of it.files) {
    if (!licenceAllowed(from.licence, one)) return `${from.licence} is not allowed for ${one.kind}`
  }
  if ((it.kind === 'thing') !== (it.thing !== undefined)) return 'only a Thing has "thing", and it must'
  if ((it.kind === 'tiles') !== (it.tileset !== undefined)) return 'only tiles have "tileset", and they must'
  const model = it.from?.find((id) => !sources.has(id))
  if (model !== undefined) return `source ${model}, whose model it is from, is not in the pack`
  if (it.kind !== 'backdrop' && it.backdrop !== undefined) return 'only a backdrop has "backdrop"'
  const pictures = new Set(it.files.flatMap(({ id, kind }) => (kind === 'image' ? [id] : [])))
  const layer = it.backdrop?.layers.find(({ image }) => !pictures.has(image))
  if (layer) return `the picture ${layer.image} of a layer is not among its files`
  const assets = it.files.map((one) => assetFromShelf(it, one, from, one.id))
  const finding = validate(projectOf(it, assets)).findings.find(
    ({ level, code }) => level !== 'warn' || UNUSABLE.has(code),
  )
  return finding ? `${finding.code} at ${finding.path.join('.')}: ${finding.message}` : null
}

/** Checks parsed pack.json. Items a project could not use are left out. Files are checked in pack.ts. */
export function checkContents(json: Record<string, unknown>): {
  contents: PackContents
  leftOut: LeftOut[]
} {
  checkFormat(json, 'pack.json')
  const head = v.safeParse(
    v.looseObject({ ...packHead, format: v.literal(SHELF_FORMAT), items: v.array(v.unknown()) }),
    json,
    { abortEarly: true },
  )
  if (!head.success) throw new Refusal('pack-damaged', `pack.json: ${why(head.issues)}`)
  const sources = new Map(head.output.sources.map((one) => [one.id, one]))
  if (sources.size !== head.output.sources.length)
    throw new Refusal('pack-damaged', 'pack.json lists a source twice')
  const leftOut: LeftOut[] = []
  const seen = new Set<string>()
  const items = sift(head.output.items, 'items', item, leftOut).flatMap((loose) => {
    // `thing` and `tileset` are C1's to check, just below.
    const it = loose as unknown as ShelfItem
    const problem = seen.has(it.id) ? 'is listed twice' : itemProblem(it, sources)
    seen.add(it.id)
    if (problem === null) return [it]
    leftOut.push(`${it.id}: ${problem}`)
    return []
  })
  return { contents: { ...head.output, items }, leftOut }
}
