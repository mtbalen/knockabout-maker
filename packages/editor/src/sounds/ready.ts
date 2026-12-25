// Sounds of our own, ready to use. Each is worked out from its recipe when it is first wanted.
import { OURS, sha256Now } from '@knockabout/format'
import { type Asset, JUICE_PRESETS, type Juice, newId } from '@knockabout/model'
import {
  encodeWav,
  parseRecipe,
  READY_SOUNDS,
  type ReadySound,
  type Recipe,
  render,
} from '@knockabout/soundmaker'
import type { ProjectSession } from '@knockabout/store'
import { type Library, type LibraryMusic, type LibrarySound, MOODS } from '../shelf/library.ts'
import { search } from '../shelf/search.ts'

export type Keep = Pick<ProjectSession, 'addAsset'>
export const chance = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32

interface Made {
  samples: Float32Array
  bytes: Uint8Array<ArrayBuffer>
  seconds: number
  /** The hash of the bytes, once it was asked for. */
  key?: string
}
const made = new WeakMap<Recipe, Made>()
export function soundOf(recipe: Recipe): Made {
  const known = made.get(recipe)
  if (known) return known
  const { samples, rate } = render(recipe)
  const sound = { samples, bytes: encodeWav(samples, rate), seconds: samples.length / rate }
  made.set(recipe, sound)
  return sound
}

/**
 * Keeps the file, and gives its name at once. Nothing here may wait: an answer that comes later finds the rule closed,
 * or something else chosen, or lands between a letter and the field that it was typed in.
 */
function fileOf(sound: Made, keep: Keep): string {
  sound.key ??= sha256Now(sound.bytes)
  void keep.addAsset(sound.bytes, sound.key)
  return `assets/${sound.key}.wav`
}

/** The record of a sound of ours, with its file kept. The project's own record, if it has this file already. */
export function assetOfReady(
  sound: Pick<ReadySound, 'name' | 'recipe'>,
  keep: Keep,
  known: readonly Asset[],
): Asset {
  const made = soundOf(sound.recipe)
  const { bytes, seconds } = made
  const file = fileOf(made, keep)
  return (
    known.find((each) => each.file === file && each.kind === 'sound') ?? {
      ...{ id: newId('asset', chance), name: sound.name, kind: 'sound', file, bytes: bytes.length, seconds },
      ...(sound.recipe.loop === null ? {} : { loopStart: 0, loopEnd: seconds }),
      ...{ author: OURS, sourceUrl: '', licence: 'CC0-1.0', origin: 'made' },
      recipe: JSON.stringify(sound.recipe),
    }
  )
}

/** The record of a sound that the maker made. With `old`, it takes the place of that one: same id, new file. */
export function assetOfOwn(
  ...[name, recipe, keep, author, old]: [
    name: string,
    recipe: Recipe,
    keep: Keep,
    author: string,
    old?: Asset,
  ]
): Asset {
  const made = soundOf(recipe)
  const { bytes, seconds } = made
  return {
    ...{ id: old?.id ?? newId('asset', chance), name, kind: old?.kind ?? 'sound' },
    ...{ file: fileOf(made, keep), bytes: bytes.length, seconds },
    ...(recipe.loop === null ? {} : { loopStart: 0, loopEnd: seconds }),
    ...{ author, sourceUrl: '', licence: 'custom', licenceText: 'Made for this game', origin: 'made' },
    recipe: JSON.stringify(recipe),
  }
}
/** The recipe of a sound, if it has a good one. A project file may hold anything. */
export function recipeOf({ kind, recipe }: Asset): Recipe | null {
  if (recipe === undefined || (kind !== 'sound' && kind !== 'music')) return null
  try {
    const parsed = parseRecipe(JSON.parse(recipe))
    return parsed.ok ? parsed.recipe : null
  } catch {
    return null
  }
}

/** Spec 07 names a sound for each kind of juice. */
const FOR_JUICE = {
  ...{ knock: 'hit', chime: 'pick-up', whoosh: 'whoosh', boom: 'boom', fanfare: 'win' },
} as const satisfies Record<(typeof JUICE_PRESETS)[Juice['preset']]['sound'], string>
export function readyForJuice(preset: Juice['preset']): ReadySound {
  const id = FOR_JUICE[JUICE_PRESETS[preset].sound]
  return READY_SOUNDS.find((each) => each.id === id) as ReadySound
}

export interface Row {
  key: string
  name: string
  about: string
  /** Other words that find it. */
  words: string
  from: Asset | ReadySound | LibrarySound | LibraryMusic
}
export const isAsset = (from: Row['from']): from is Asset => 'kind' in from
export const lengthOf = (seconds: number) =>
  `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} seconds`
/** What there is to choose from: the game's own sounds first, and then ours that it does not have yet. */
export function rowsOf(
  assets: readonly Asset[],
  {
    brought = [],
    kind = 'sound',
    library = null,
  }: { brought?: readonly Asset[]; kind?: 'sound' | 'music'; library?: Library | null } = {},
): { title: string; rows: Row[] }[] {
  const has = new Set(assets.map(({ recipe }) => recipe))
  const rowOf = (asset: Asset): Row[] => {
    if (asset.kind !== 'sound' && asset.kind !== 'music') return []
    const ours = READY_SOUNDS.find(({ recipe }) => JSON.stringify(recipe) === asset.recipe)
    const { id, name, seconds } = asset
    const about = [ours?.about, seconds === undefined ? '' : lengthOf(seconds)].filter(Boolean).join('. ')
    return [{ key: id, name, about, words: ours?.words ?? '', from: asset }]
  }
  const own = assets.flatMap(rowOf)
  const known = new Set(assets.map(({ id }) => id))
  const fresh = brought.filter(({ id }) => !known.has(id)).flatMap(rowOf)
  // One that was changed keeps its name, and two called Jump would puzzle everyone.
  const names = new Set(assets.flatMap(({ name, origin }) => (origin === 'made' ? [name] : [])))
  const ready = READY_SOUNDS.filter(
    ({ name, recipe }) => !names.has(name) && !has.has(JSON.stringify(recipe)),
  ).map((sound): Row => ({ key: sound.id, ...sound, from: sound }))
  const files = new Set(assets.map(({ file }) => file))
  const isNew = (item: LibrarySound | LibraryMusic) =>
    'recipe' in item
      ? !READY_SOUNDS.some(({ id }) => id === item.id) && !has.has(JSON.stringify(item.recipe))
      : !files.has(`assets/${item.file.sha}.${item.file.ext}`)
  const shelf = new Map<string, Row[]>()
  if (library && kind === 'music') for (const [, title] of MOODS) shelf.set(title, [])
  for (const item of (kind === 'music' ? library?.music : library?.sounds) ?? []) {
    if (!isNew(item)) continue
    const title = 'mood' in item ? (MOODS.find(([id]) => id === item.mood)?.[1] ?? item.mood) : item.group
    const row: Row = {
      ...{ key: item.id, name: item.name, about: `${item.about}. ${lengthOf(item.seconds)}`, from: item },
      words: `${title} ${item.words}`,
    }
    shelf.set(title, [...(shelf.get(title) ?? []), row])
  }
  return [
    { title: 'Just brought in', rows: fresh },
    { title: 'In this game', rows: own },
    // Ours are effects, a second long at most.
    { title: own.length > 0 ? 'More of ours' : 'Ours, ready to use', rows: kind === 'sound' ? ready : [] },
    ...[...shelf].map(([title, rows]) => ({ title, rows })),
  ].filter(({ rows }) => rows.length > 0)
}
/** By the start of any word of its name first, then by its other words. */
export function findRows(groups: ReturnType<typeof rowsOf>, typed: string): ReturnType<typeof rowsOf> {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean)
  if (wanted.length === 0) return groups
  const fits = (text: string) => {
    const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    return wanted.every((each) => words.some((word) => word.startsWith(each)))
  }
  const rows = groups.flatMap((group) => group.rows)
  const named = rows.filter(({ name }) => fits(name))
  const others = rows.filter((row) => !named.includes(row) && fits(`${row.name} ${row.about} ${row.words}`))
  if (named.length + others.length > 0) return [{ title: '', rows: [...named, ...others] }]
  // Perhaps another word for it, or a slip of the finger.
  const near = search(rows, typed)
  return near.length > 0 ? [{ title: '', rows: near }] : []
}
