// For the games in this folder: short ways to write the parts of a project down, and a game's pictures and sounds as
// assets.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  Action,
  Asset,
  Condition,
  Facing,
  Juice,
  Look,
  Note,
  Param,
  Params,
  Rule,
  Section,
  Thing,
  ThingRef,
  TraitAttachment,
} from '@knockabout/model'

interface PictureRecord {
  look?: Pick<Look, 'fps' | 'repeats' | 'density' | 'anchor' | 'shape' | 'solidHeight'> & {
    facings: ({ frames: { x: number; y: number; w: number; h: number }[] } | { mirrorOf: number } | null)[]
  }
  image: { file: string; sha256: string; width: number; height: number }
  source: { author: string; licence: string }
}

interface SoundSource {
  author: { name: string }
  sourceUrl: string
  licence: string
}
interface SoundRecord {
  pack: SoundSource
  items: {
    id: string
    name: string
    files: { sha256: string }[]
    audio: { seconds: number }
    /** The sound maker writes the id of the folder's own pack here. A whole one is for a sound from somewhere else. */
    pack?: string | SoundSource
  }[]
}

/**
 * The pictures, sounds and music of one game, from the folders `art`, `sounds` and `music` in its own folder. Each has
 * a record beside it, with its size, its maker and its licence. Only what is asked for goes into the game.
 */
export function openPack(here: string) {
  const assets: Asset[] = []
  /** The files behind them, by the name they have in the project. */
  const files = new Map<string, Uint8Array<ArrayBuffer>>()

  const record = <T>(path: string): T => JSON.parse(readFileSync(join(here, path), 'utf8')) as T

  function addFile(path: string, sha256: string): Pick<Asset, 'file' | 'bytes'> {
    const bytes = new Uint8Array(readFileSync(join(here, path)))
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw new Error(`${path} is not the file in its record.`)
    const file = `assets/${sha256}${path.slice(path.lastIndexOf('.'))}`
    files.set(file, bytes)
    return { file, bytes: bytes.length }
  }
  const idOf = (name: string) => `a_${name.replaceAll('-', '_')}`
  const has = (id: string) => assets.some((asset) => asset.id === id)

  /** Gives back its id. A picture is added the first time it is asked for. */
  function picture(name: string): string {
    const id = idOf(name)
    if (has(id)) return id
    const { image, source } = record<PictureRecord>(`art/${name}.json`)
    const { width, height } = image
    assets.push({
      ...{ id, name, kind: 'image', ...addFile(`art/${image.file}`, image.sha256), author: source.author },
      ...{ sourceUrl: '', licence: source.licence, origin: 'drawn', width, height },
    })
    return id
  }
  function sound(name: string): string {
    const id = idOf(name)
    if (has(id)) return id
    const { pack, items } = record<SoundRecord>('sounds/record.json')
    const item = items.find((each) => each.id === name)
    if (!item?.files[0]) throw new Error(`There is no record of the sound ${name}.`)
    const source = typeof item.pack === 'object' ? item.pack : pack
    assets.push({
      ...{ id, name: item.name, kind: 'sound', ...addFile(`sounds/${name}.wav`, item.files[0].sha256) },
      ...{
        author: source.author.name,
        sourceUrl: source.sourceUrl,
        licence: source.licence,
        origin: 'import',
      },
      seconds: item.audio.seconds,
    })
    return id
  }
  /** The track that `music/<track>.json` describes. Without a name, `music/record.json`, for a game with only one. */
  function music(track?: string): string {
    const id = track === undefined ? 'a_music' : idOf(`music-${track}`)
    if (has(id)) return id
    const { file, name, sha256, source, seconds, loopStart, loopEnd } = record<{
      file: string
      name: string
      sha256: string
      source: { author: string; url: string; licence: string }
      seconds: number
      loopStart: number
      loopEnd: number
    }>(`music/${track ?? 'record'}.json`)
    assets.push({
      ...{ id, name, kind: 'music', ...addFile(`music/${file}`, sha256), author: source.author },
      ...{ sourceUrl: source.url, licence: source.licence, origin: 'import', seconds, loopStart, loopEnd },
    })
    return id
  }

  function look(name: string, file: string, change: Partial<Look> = {}): Look {
    if (!existsSync(join(here, `art/${file}.json`))) throw new Error(`There is no picture ${file}.`)
    const drawn = record<PictureRecord>(`art/${file}.json`).look
    if (!drawn) throw new Error(`${file} is not a Look.`)
    const image = picture(file)
    const facings = drawn.facings.map(
      (facing): Facing =>
        facing && 'frames' in facing
          ? { frames: facing.frames.map((frame) => ({ image, ...frame })) }
          : facing,
    )
    const { fps, repeats, density, anchor, shape, solidHeight } = drawn
    return {
      ...{ id: `k_${file.replaceAll('-', '_')}`, name, madeFor: 'both', facings, fps, repeats },
      ...(density === undefined ? {} : { density }),
      ...{ anchor, shape, solidHeight, ...change },
    }
  }
  return { assets, files, picture, sound, music, look }
}
export const trait = (
  type: TraitAttachment['type'],
  settings: TraitAttachment['settings'] = {},
  on = true,
): TraitAttachment => ({ type, on, settings })
export const thing = (id: string, name: string, looks: Look[], more: Partial<Thing> = {}): Thing => ({
  ...{ id, name, kind: 'picture', looks, traits: [], values: [], ...more },
})
type Words = NonNullable<Thing['text']>
export const words = (
  id: string,
  name: string,
  content: Words['content'],
  width: number,
  size: number,
  more: Partial<Words> = {},
): Thing => {
  const text: Words = {
    ...{ content, size, colour: '#fff6e0', align: 'centre', width, height: Math.ceil(size * 1.4) },
    ...more,
  }
  return { ...thing(id, name, []), kind: 'text', text }
}

// ---- Rules
let last = 0
const next = () => `x_${++last}`
export const f = (formula: string) => ({ f: formula })
export const any = (ref: string): ThingRef => ({ ref })
/** The Copy that an action before this one has just made. */
export const made = (ref: string): ThingRef => ({ ref, as: 'new' })
export const of = (value: string, ref: string) => ({ value, of: any(ref) })
export const value = (id: string) => ({ value: id })

export const when = (test: string, given: Params = {}): Condition => ({ id: next(), test, with: given })
export const not = (test: string, given: Params = {}): Condition => ({ ...when(test, given), not: true })
export const either = (...branches: Condition[][]) => ({ id: next(), any: branches })
export const is = (left: Param, op: string, right: Param) => when('value.compare', { left, op, right })
export const act = (name: string, given: Params = {}, juice?: Juice): Action => ({
  ...{ id: next(), act: name, with: given },
  ...(juice ? { juice } : {}),
})
type More = Partial<Pick<Rule, 'pace' | 'loop' | 'rules'>>
export const rule = (
  id: string,
  note: string,
  tests: Rule['when'],
  actions: Action[],
  more: More = {},
): Rule => ({
  ...{ kind: 'rule', id: `r_${id}`, note, when: tests, do: actions, ...more },
})
export const each = (ref: string): More => ({ loop: { kind: 'each', of: any(ref) } })
export const once: More = { pace: { kind: 'once' } }
/** A comment, as a row of its own between the rules. */
export const comment = (id: string, text: string): Note => ({ kind: 'note', id: `r_note_${id}`, text })
export const section = (id: string, name: string, items: (Rule | Note)[], collapsed = false): Section => ({
  ...{ kind: 'section', id: `r_${id}`, name, collapsed, items },
})
