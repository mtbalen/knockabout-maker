// Sounds and music for the Shelf, from shelf/sounds.json and shelf/music.json: 05 section 7.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseRecipe, READY_SOUNDS, type Recipe, render } from '@knockabout/soundmaker'
import type { LibraryFile, LibraryMusic, LibrarySound } from '../../../packages/editor/src/shelf/library.ts'
import {
  type Audio,
  faded,
  loudestMoment,
  loudnessOf,
  mono,
  mp3Of,
  peakOf,
  RATE,
  readAudio,
  resampled,
  type Seam,
  seamOf,
  shapeOf,
  trimmed,
  unlike,
  wavOf,
} from './audio.ts'
import { OWN } from './recipes.ts'

export const SOUND_GROUPS = [
  ...['Pick-ups', 'Jumps', 'Hits', 'Shots and bangs', 'Swords', 'Magic', 'Winning and losing', 'Buttons'],
  ...['Steps', 'Doors', 'Machines', 'Engines', 'Weather and water', 'Animals', 'Voices and crowd'],
] as const
const MOODS = ['calm', 'village', 'silly', 'chase', 'tense', 'spooky', 'boss', 'title', 'victory']
const READY_GROUPS: Record<string, (typeof SOUND_GROUPS)[number]> = {
  ...{ 'pick-up': 'Pick-ups', jump: 'Jumps', land: 'Jumps', hit: 'Hits', zap: 'Shots and bangs' },
  ...{ door: 'Doors', win: 'Winning and losing', lose: 'Winning and losing', click: 'Buttons' },
  ...{ splash: 'Weather and water', whoosh: 'Swords', pop: 'Pick-ups', boom: 'Shots and bangs' },
}

interface Told {
  id: string
  name: string
  about: string
  words: string
}
export interface ToldSound extends Told {
  group: string
  /** `<source>:<path below its files>` */
  file?: string
  /** `game:<id>`: the first take of a sound of packages/soundmaker/game-sounds. */
  recipe?: string
  /** true: its end is blended into its start. "joined": it goes round as it is. */
  loop?: true | 'joined'
  /** Seconds, from and to. */
  take?: [number, number]
}
export interface ToldMusic extends Told {
  mood: string
  file: string
}
export interface Built<T> {
  item: T
  bytes?: Uint8Array
}
/** Where the raw material lies. It is not in the repository. */
export interface Raw {
  folder: string
  /** The hash that the record of its source gives for each file. */
  hashOf(source: string, path: string): string | undefined
}

/** Closer than this, two sounds are one. The nearest pair that we ship measures a little more. */
export const NEAR = 2.5
const LOUD = { effect: -16, place: -28, music: -20 }
const gainFor = (from: number, to: number, peak: number, most: number) =>
  Math.min(10 ** ((to - from) / 20), 10 ** (most / 20) / Math.max(peak, 1e-6))
const times = (samples: Float32Array, gain: number) => samples.map((x) => x * gain)
const fileOf = (bytes: Uint8Array, ext: LibraryFile['ext']): LibraryFile => ({
  sha: createHash('sha256').update(bytes).digest('hex'),
  ext,
  bytes: bytes.length,
})
const places = (x: number) => Math.round(x * 1000) / 1000

async function load(raw: Raw, file: string): Promise<{ source: string; audio: Audio }> {
  const [source = '', path = ''] = file.split(':')
  const where = join(raw.folder, source, 'files', path)
  if (!existsSync(where)) throw new Error(`${file} is not there`)
  const bytes = new Uint8Array(readFileSync(where))
  if (createHash('sha256').update(bytes).digest('hex') !== raw.hashOf(source, path))
    throw new Error(`${file} is not the file that the record of its source names`)
  const { rate, channels } = await readAudio(bytes, path)
  return { source, audio: { rate: RATE, channels: channels.map((each) => resampled(each, rate)) } }
}
/** The last second runs into the first, at equal power, so that it goes round without a join. */
export function blended(samples: Float32Array, seconds = 1): Float32Array {
  const wide = Math.min(Math.round(seconds * RATE), Math.floor(samples.length / 3))
  const n = samples.length - wide
  return samples.slice(0, n).map((x, i) => {
    if (i >= wide) return x
    const at = ((i / wide) * Math.PI) / 2
    return x * Math.sin(at) + (samples[n + i] as number) * Math.cos(at)
  })
}

/** What a recipe sounds like, for finding near doubles, and how long it is. */
function heard(recipe: Recipe, name: string) {
  const parsed = parseRecipe(JSON.parse(JSON.stringify(recipe)))
  if (!parsed.ok) throw new Error(`${name}: ${parsed.problems.join('; ')}`)
  const { samples, rate } = render(parsed.recipe)
  return { shape: shapeOf(samples), seconds: places(samples.length / rate) }
}

/** shelf/heard.json: ids as "sound:clang" and "music:deep-cave". */
export interface Heard {
  yes: string[]
  no: string[]
  mood: Record<string, string>
  /** Made by us, and likely to sound wrong: left out until somebody has said yes. */
  waiting: string[]
}
export const kept = <T extends { id: string }>(
  kind: 'sound' | 'music',
  list: T[],
  { yes, no, waiting }: Heard,
): T[] =>
  list.filter(({ id }) => {
    const it = `${kind}:${id}`
    return !no.includes(it) && (!waiting.includes(it) || yes.includes(it))
  })

export async function buildSounds(
  ...[list, recipes, raw, no]: [
    ...[list: ToldSound[], recipes: Map<string, Recipe>, raw: Raw],
    no: ReadonlySet<string>,
  ]
) {
  const wrong: string[] = []
  const shapes: { id: string; group: string; shape: number[] }[] = []
  const built: Built<LibrarySound>[] = []
  const add = (item: LibrarySound, shape: number[], bytes?: Uint8Array) => {
    if (!SOUND_GROUPS.includes(item.group as never)) wrong.push(`${item.id}: there is no group ${item.group}`)
    if (built.some((each) => each.item.id === item.id)) wrong.push(`${item.id} is there twice`)
    if (built.some((each) => each.item.name === item.name))
      wrong.push(`${item.id}: another is called ${item.name}`)
    shapes.push({ id: item.id, group: item.group, shape })
    built.push({ item, ...(bytes ? { bytes } : {}) })
  }
  const addRecipe = ({ id, name, about, words, group }: Omit<ToldSound, 'recipe'>, recipe: Recipe) => {
    const { shape, seconds } = heard(recipe, id)
    const item = { id, name, about, words, group, seconds, source: 'knockabout-sounds', recipe }
    add({ ...item, ...(recipe.loop === null ? {} : { loops: true as const }) }, shape)
  }
  // These are in the editor itself, so a no to one of them is for a person to carry out.
  for (const ready of READY_SOUNDS)
    addRecipe({ ...ready, group: READY_GROUPS[ready.id] ?? 'Buttons' }, ready.recipe)
  for (const told of list) {
    const { id, name, about, words, group, file, loop, take } = told
    try {
      if (told.recipe) {
        const recipe = recipes.get(told.recipe.replace('game:', ''))
        if (!recipe) throw new Error(`there is no recipe ${told.recipe}`)
        addRecipe(told, recipe)
        continue
      }
      if (!file) throw new Error('it has no file')
      const { source, audio } = await load(raw, file)
      let samples = mono(audio)
      if (take) samples = samples.slice(Math.round(take[0] * RATE), Math.round(take[1] * RATE))
      if (loop) samples = loop === 'joined' ? faded(samples, 0.003, 0.003) : blended(samples)
      else samples = take ? faded(trimmed(samples), 0.002, 0.4) : trimmed(samples, -50)
      if (samples.length < 200) throw new Error('nothing is left of it')
      const isPlace = loop !== undefined
      const loud = isPlace ? loudnessOf([samples]) : loudestMoment(samples)
      const gain = gainFor(loud, isPlace ? LOUD.place : LOUD.effect, peakOf(samples), -3)
      samples = times(samples, gain)
      const seconds = samples.length / RATE
      const common = { id, name, about, words, group, seconds: places(seconds), source }
      const shape = shapeOf(samples)
      if (loop || seconds > 2.5) {
        const mp3 = await mp3Of([samples], 96, loop !== undefined)
        const { loopStart, loopEnd } = mp3
        add(
          {
            ...common,
            file: fileOf(mp3.bytes, 'mp3'),
            ...(loop ? { loops: true, loopStart: loopStart as number, loopEnd: loopEnd as number } : {}),
          },
          shape,
          mp3.bytes,
        )
      } else {
        const wav = wavOf(samples)
        add({ ...common, file: fileOf(wav, 'wav') }, shape, wav)
      }
    } catch (error) {
      wrong.push(`${id}: ${(error as Error).message}`)
    }
  }
  for (const own of OWN) if (!no.has(`sound:${own.id}`)) addRecipe(own, own.recipe)
  const doubles = shapes.flatMap((one, i) =>
    shapes.slice(i + 1).map((other) => ({ one, other, far: unlike(one.shape, other.shape) })),
  )
  for (const { one, other, far } of doubles)
    if (far < NEAR) wrong.push(`${one.id} and ${other.id} sound almost the same: ${far.toFixed(1)}`)
  return { built, wrong, near: doubles.sort((a, b) => a.far - b.far).slice(0, 40) }
}

/** 0 is a perfect join. Above 3 nobody should hear it. */
const roughness = ({ jump, level, gap, colour }: Seam, clipped: number) =>
  Math.max(0, jump - 1) * 0.3 +
  Math.max(0, Math.abs(level) - 4) / 8 +
  gap * 10 +
  Math.max(0, colour - 1) +
  clipped / 6
/** Samples in a second that stand at the very top, two or more in a row. */
function clippedOf(samples: Float32Array): number {
  const top = peakOf(samples) * 0.999
  let count = 0
  for (let i = 1; i < samples.length; i++)
    if (Math.abs(samples[i] as number) >= top && Math.abs(samples[i - 1] as number) >= top) count++
  return count / (samples.length / RATE)
}
export async function buildMusic(list: ToldMusic[], raw: Raw, heard: Heard) {
  const wrong: string[] = []
  const built: (Built<LibraryMusic> & { rough: number; seam: Seam })[] = []
  for (const { id, name, about, words, file, ...told } of list)
    try {
      const mood = heard.mood[id] ?? told.mood
      if (!MOODS.includes(mood)) throw new Error(`there is no mood ${mood}`)
      const { source, audio } = await load(raw, file)
      const seam = seamOf(audio.channels)
      const rough = roughness(seam, clippedOf(audio.channels[0] as Float32Array))
      if (rough > 3) throw new Error(`its join is too rough: ${rough.toFixed(1)}`)
      const whole = seam.jump > 1 ? audio.channels.map((each) => faded(each, 0.004, 0.004)) : audio.channels
      const peak = Math.max(...whole.map(peakOf))
      const gain = gainFor(loudnessOf(whole), LOUD.music, peak, -3)
      const { bytes, loopStart, loopEnd } = await mp3Of(
        whole.map((each) => times(each, gain)),
        128,
        true,
      )
      const seconds = (whole[0]?.length ?? 0) / RATE
      const length =
        seconds < 60
          ? `${Math.round(seconds)} s`
          : `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`
      built.push({
        item: {
          ...{ id, name, about: `${about}, ${length}`, words, mood, source, seconds: places(seconds) },
          ...{ file: fileOf(bytes, 'mp3'), loopStart: loopStart as number, loopEnd: loopEnd as number },
        },
        ...{ bytes, rough, seam },
      })
    } catch (error) {
      wrong.push(`${id}: ${(error as Error).message}`)
    }
  const place = ({ item }: (typeof built)[number]) => MOODS.indexOf(item.mood)
  const liked = ({ item }: (typeof built)[number]) => Number(!heard.yes.includes(`music:${item.id}`))
  built.sort((a, b) => place(a) - place(b) || liked(a) - liked(b) || a.rough - b.rough)
  return { built, wrong }
}
