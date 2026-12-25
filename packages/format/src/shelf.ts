// C5. The asset record, the Shelf index and the pack format: 05 section 6 and 06 section 6.
//
// A legal record is called a *source* here, because 05 and 06 both say "pack" for two different things: the
// place an artist published something, and the zip a maker downloads. One pack may draw on several sources.
//
//   A source   who made it, where it came from, under which licence
//   A file     one picture, sound or font, named after its SHA-256
//   An item    what the Shelf shows: a crab, a jump sound. It names its source and its files
//   A pack     pack.zip: pack.json and the files. The starter Shelf is a pack too
//   The index  every pack we publish, with the hash of its zip, and the files we have withdrawn
//
// A project never refers to any of these. Using an item copies its files and makes an ordinary `Asset`,
// which is C1's type: see `assetFromShelf`.
import type { Asset, AssetId, Thing, Tileset } from '@knockabout/model'

/** Goes up only when an older Knockabout could not read the new form. New optional fields do not raise it. */
export const SHELF_FORMAT = 1

/** SHA-256, as 64 lower-case hex digits. */
export type Sha256 = string

/** The legal record of one place that art or sound came from. */
export interface Source {
  id: string // 'kenney-pixel-platformer'
  title: string
  author: { name: string; url: string }
  sourceUrl: string // the page that states the licence
  licence: string // SPDX identifier
  licenceText?: string // required for OFL-1.1, whose text and copyright line must travel with the font
}

/** What the repository keeps as well, in `shelf/sources/`. It never leaves the repository. */
export interface SourceRecord extends Source {
  evidence: {
    quote: string
    pageCapture: string
    archiveLicence: string
    archiveSha256: Sha256
    checkedOn: string // '2027-01-10'
    checkedBy: string
  }
  authorship: 'original' | 'commissioned' | 'unclear'
  ai: 'none-declared' | 'disclosed' | 'unknown'
  status: 'active' | 'hold' | 'removed'
}

/** The fields of a project's asset record that the Shelf fills in from elsewhere. */
type FromElsewhere =
  'id' | 'name' | 'author' | 'sourceUrl' | 'licence' | 'licenceText' | 'origin' | 'shelfId' | 'revision'

/**
 * One file of an item: `file`, `kind`, `bytes`, `width`, `loopStart` and whatever else C1 records about a
 * file. `id` is only for the item's own Thing or tileset to point at. The project gives it a new one.
 */
export interface ShelfFile extends Omit<Asset, FromElsewhere> {
  id: AssetId
  /** If absent, the item's name. */
  name?: string
}

export type ShelfView = 'side' | 'top' | 'isometric'
export type ItemKind = 'thing' | 'tiles' | 'backdrop' | 'image' | 'sound' | 'music' | 'font' | 'particle'

/** Enough to search and to show a name. The index holds these for packs that are not installed. */
export interface ItemSummary {
  id: string // 'coin-gold': stable, never reused
  kind: ItemKind
  name: string
  tags: string[]
  view?: ShelfView // absent for sounds, music and fonts
  words?: string[] // what else somebody might type to find it
  group?: string // where it stands in the Shelf: 'Creatures', 'Doors'
  mood?: string // music only: 'calm', 'boss'
}
export interface ShelfItem extends ItemSummary {
  revision: number
  description: string // one line, for screen readers
  style: string
  source: string // the id of a Source in the same pack
  files: ShelfFile[]
  changes: string[] // what we did to the original: 'trimmed'
  thing?: Thing // kind 'thing': Looks, shape and suggested traits. Never rules
  tileset?: Tileset // kind 'tiles'
  backdrop?: Backdrop // kind 'backdrop'. An older pack may have none: then its files are the layers, all still
  from?: string[] // the ids of Sources in the same pack whose models it was rendered from
}
/** Pictures behind a scene, back to front. */
export interface Backdrop {
  colour: string // '#rrggbb', behind them all
  layers: { image: AssetId; follows: number }[] // 0 stays still on the screen, 1 goes by with the ground
}

/** pack.json, inside pack.zip beside `assets/<sha256>.<ext>`. */
export interface PackContents {
  format: typeof SHELF_FORMAT
  id: string // 'rooms-and-dungeons'
  revision: number // 1, 2, 3. A published revision never changes
  title: string
  view: ShelfView
  style: string
  sources: Source[]
  items: ShelfItem[]
}

/** One pack as the index lists it. There is no address: `packPath` works it out, so a list cannot send us elsewhere. */
export interface PackListing {
  id: string
  revision: number
  title: string
  description: string
  view: ShelfView
  style: string
  bytes: number // of pack.zip
  sha256: Sha256 // of pack.zip
  preview: { bytes: number; sha256: Sha256 }
  sources: Source[] // shown before downloading; the same as in pack.json
  items: ItemSummary[]
  /** We took this revision back. The reason, in a sentence for the maker. */
  withdrawn?: string
}

/** A file we no longer offer: 05 section 13. Projects that use it still open, with a notice. */
export interface RemovedFile {
  sha256: Sha256
  name: string
  reason: string // a sentence for the maker
  replacement?: string // the id of an item to use instead
}

/** index.json, at the top of the packs site. */
export interface ShelfIndex {
  format: typeof SHELF_FORMAT
  packs: PackListing[]
  removed: RemovedFile[]
}

export const packPath = (pack: Pick<PackListing, 'id' | 'revision'>): string =>
  `${pack.id}/${pack.revision}/pack.zip`
export const previewPath = (pack: Pick<PackListing, 'id' | 'revision'>): string =>
  `${pack.id}/${pack.revision}/preview.png`

/** Brief, decision 7: everything bundled is CC0, except fonts, which may be OFL. */
export function licenceAllowed(licence: string, file: Pick<Asset, 'kind'>): boolean {
  return licence === 'CC0-1.0' || (file.kind === 'font' && licence === 'OFL-1.1')
}

/**
 * Is it safe to show as a link? An address in a stranger's file may be `javascript:` or worse, and nothing
 * else checks it.
 */
export function isWebLink(address: string): boolean {
  return /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:[/?#][^\s<>"'`\\]*)?$/i.test(address)
}

/** The author of what we make ourselves. AI agents make it, and the credits say so: 05 section 7. */
export const OURS = 'Knockabout (made with AI)'

/** Whom to name: the author, and the makers of the models that it was rendered from. */
export function authorOf(source: Source, models: readonly Source[] = []): string {
  const makers = [...new Set(models.map(({ author }) => author.name))]
  return [source.author.name, ...(makers.length > 0 ? [`from a model by ${makers.join(' and ')}`] : [])].join(
    ', ',
  )
}

/** The record a project keeps when it uses a file from the Shelf. `models`: the Sources in the item's `from`. */
export function assetFromShelf(
  ...[item, file, source, id, models = []]: [
    ...[item: ShelfItem, file: ShelfFile, source: Source, id: AssetId],
    models?: readonly Source[],
  ]
): Asset {
  return {
    ...file,
    id,
    name: file.name ?? item.name,
    author: authorOf(source, models),
    sourceUrl: source.sourceUrl,
    licence: source.licence,
    ...(source.licenceText === undefined ? {} : { licenceText: source.licenceText }),
    origin: 'shelf',
    shelfId: item.id,
    revision: item.revision,
  }
}

/** The project's asset records whose files we have since removed. */
export function removedAssets(
  assets: readonly Asset[],
  removed: readonly RemovedFile[],
): { asset: Asset; removed: RemovedFile }[] {
  const byHash = new Map(removed.map((file) => [file.sha256, file]))
  return assets.flatMap((asset) => {
    const found = byHash.get(asset.file.slice('assets/'.length).split('.')[0] ?? '')
    return found ? [{ asset, removed: found }] : []
  })
}
