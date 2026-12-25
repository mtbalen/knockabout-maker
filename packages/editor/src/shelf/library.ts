// What the library holds, as tools/shelf writes it to shelf/built/. The list comes with the editor.
// A file of the library comes from the same site when somebody first uses it, and is kept from then on.
import type { ItemSummary, Sha256, ShelfItem, ShelfView, Source } from '@knockabout/format'
import type { Recipe } from '@knockabout/soundmaker'

export const LIBRARY_FORMAT = 1

/** In shelf/files/, or in shelf/now/files/ if it comes with a first visit. Its name is its hash. */
export interface LibraryFile {
  sha: Sha256
  ext: 'webp' | 'png' | 'wav' | 'mp3'
  bytes: number
  now?: true
}
interface Heard {
  id: string
  name: string
  /** What it is like, for someone who has not heard it yet. */
  about: string
  words: string
  seconds: number
  /** The id of a source. */
  source: string
}
export type LibrarySound = Heard & {
  group: string
  /** Goes round and round. */
  loops?: true
} & ({ recipe: Recipe } | { file: LibraryFile; loopStart?: number; loopEnd?: number })
export interface LibraryMusic extends Heard {
  mood: string
  file: LibraryFile
  loopStart: number
  loopEnd: number
}
export interface LibrarySet {
  id: string
  title: string
  about: string
  view: ShelfView
  style: string
  source: string
  /** Small pictures of all items in one, in rows. `columns` × `cell` pixels wide. */
  small: LibraryFile & { cell: number; columns: number }
  /** What keeping all of it takes. */
  bytes: number
  /** In the order of the small pictures. */
  items: ItemSummary[]
}
/** What belongs together, over several sets: a theme that somebody has in mind for a game. */
export interface LibraryTheme {
  id: string
  name: string
  /** The piece that stands for it, in each view that has it. */
  faces: Partial<Record<ShelfView, string>>
  sets: string[]
  /** Pieces of other sets that go well with these: mostly grounds and backdrops. */
  also: string[]
  music: string[]
}
export interface Library {
  format: typeof LIBRARY_FORMAT
  sources: Source[]
  sets: LibrarySet[]
  /** Some that go well together, from several sets: what is seen first in each kind of scene. */
  first: Record<ShelfView, string[]>
  themes: LibraryTheme[]
  /** Tiles that begin with one to walk on, so that they can be the ground of a scene. */
  grounds: string[]
  sounds: LibrarySound[]
  /** Within a mood, the best join comes first. */
  music: LibraryMusic[]
}
/** shelf/sets/<set>.json, fetched when somebody first uses an item of the set: all that is needed to use an item, but its files. */
export interface SetContents {
  /** `first`: of tiles, the one to begin painting with, from 1. */
  items: (ShelfItem & { stored: LibraryFile[]; first?: number })[]
}

export const MOODS = [
  ['calm', 'Calm'],
  ['village', 'Village'],
  ['silly', 'Silly'],
  ['chase', 'Chase'],
  ['tense', 'Tense'],
  ['spooky', 'Spooky'],
  ['boss', 'Boss'],
  ['title', 'Title'],
  ['victory', 'Victory'],
] as const

export const LIST = 'shelf/now/library.json'
export const pathOf = ({ sha, ext, now }: LibraryFile): string =>
  `shelf/${now ? 'now/' : ''}files/${sha}.${ext}`
export const contentsPath = (set: string): string => `shelf/sets/${set}.json`
