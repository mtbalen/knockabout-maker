// A timer that nobody sees: words on the screen that show how much of it is left. Offered under the rule that starts it.
import {
  type CopyPlacement,
  type Id,
  type Layer,
  newId,
  type ProjectDoc,
  type Rule,
  type Scene,
} from '@knockabout/model'
import { readerOf } from '../looks/bring.ts'
import type { Pictures } from '../shell/ui/index.ts'
import { overlaps, placed } from '../stage/geometry.ts'
import { groundOf } from '../stage/ground.ts'
import { insideScreen, screenLayer, withLayer } from '../stage/on-screen.ts'
import { inkOn, inkOver } from '../things/ink.ts'
import { wordsThing } from './phrases.ts'
import { everyRule } from './rule-edits.ts'
import type { Book } from './sentence.ts'

/** Shorter than this it is a pause between two things, and no clock. */
const LEAST = 5
/** The timer that this rule is the first to start, if it is worth showing and nothing shows it. */
export function unseenTimer(project: ProjectDoc, rule: Rule): string | null {
  if (rule.off) return null
  for (const { act, off, with: params } of [...everyRule([rule])].flatMap((each) =>
    each.off ? [] : each.do,
  )) {
    if (act !== 'timer.start' || off || typeof params.name !== 'string' || params.name.trim() === '') continue
    if (typeof params.seconds !== 'number' || params.seconds < LEAST) continue
    if (!isShown(project, params.name) && isFirst(project, rule, params.name)) return params.name
  }
  return null
}
const quoted = (name: string) => JSON.stringify(name)
/** Does any formula of the game read how much is left? */
function isShown(project: ProjectDoc, name: string): boolean {
  const reads = (value: unknown): boolean => {
    if (typeof value !== 'object' || value === null) return false
    if ('f' in value && typeof value.f === 'string')
      return value.f
        .replace(/\s/g, '')
        .toLowerCase()
        .includes(`timeleft(${quoted(name)}`.replace(/\s/g, '').toLowerCase())
    return Object.values(value).some(reads)
  }
  return reads([project.things, project.scenes, project.sharedRules])
}
function isFirst({ scenes, sharedRules }: ProjectDoc, rule: Rule, name: string): boolean {
  const first = [sharedRules, ...scenes.map(({ rules }) => rules)]
    .flatMap(({ items }) => [...everyRule(items)])
    .find(
      (each) =>
        !each.off &&
        each.do.some(({ act, off, with: { name: own } }) => act === 'timer.start' && !off && own === name),
    )
  return first !== undefined && [...everyRule([rule])].includes(first)
}

/** A colour that can be read there: over the tiles of the ground, or else over the scene's colour. */
export async function inkIn(project: ProjectDoc, scene: Scene | undefined, pictures: Pick<Pictures, 'blob'>) {
  const plain = inkOn(scene?.background ?? '#ffffff')
  const ground = scene && groundOf(project, scene)
  const layer = ground && scene?.layers.find(({ id }) => id === ground.layer)
  const set = layer?.tiles && project.tilesets.find(({ id }) => id === layer.tiles?.tileset)
  const image = set && project.assets.find(({ id }) => id === set.image)
  const [tile] = ground?.tiles ?? []
  if (!set || !tile || !image || !('width' in image) || !image.width) return plain
  const [w, h, gap] = [set.tileWidth, set.tileHeight, set.spacing]
  const across = Math.max(1, Math.floor((image.width - 2 * set.margin + gap) / (w + gap)))
  const at = {
    x: set.margin + ((tile - 1) % across) * (w + gap),
    y: set.margin + Math.floor((tile - 1) / across) * (h + gap),
  }
  const seen = await readerOf(pictures)(image, { image: image.id, ...at, w, h }).catch(() => null)
  return (seen && inkOver(seen.data)) ?? plain
}

export interface Clock {
  thing: ReturnType<typeof wordsThing>
  at: { scene: Id; copy: CopyPlacement; layer: Layer }[]
}
/** The words, and one of them at the top of the screen where nothing else is: in this scene, or in all that have the rule. */
export function clockFor(
  project: ProjectDoc,
  book: Book,
  name: string,
  ink: string,
  random: () => number,
): Clock {
  const names = new Set(project.things.map((each) => each.name.toLowerCase()))
  let own = `${name} counter`
  for (let n = 2; names.has(own.toLowerCase()); n++) own = `${name} counter ${n}`
  const plain = wordsThing(newId('thing', random), own, ink)
  const content = { f: `"Time " & ceil(timeLeft(${quoted(name)}))` }
  const thing = {
    ...plain,
    text: { ...(plain.text as NonNullable<typeof plain.text>), content, size: 20, width: 140, height: 32 },
  }
  const { width, height } = project.viewSize
  const scenes = project.scenes.filter((each) => (book === 'shared' ? each.useSharedRules : each.id === book))
  return {
    thing,
    at: scenes.map((scene) => {
      const layer = screenLayer(scene, random)
      const there = withLayer(scene, layer)
      const things = new Map(project.things.map((each) => [each.id, each]))
      const taken = there.copies
        .filter(
          (copy) => there.layers.find(({ id }) => id === copy.layer)?.fixed || things.get(copy.thing)?.text,
        )
        .map((copy) => placed(project, there, copy, things.get(copy.thing)).frame)
      const copy = { id: newId('placement', random), thing: thing.id, layer: layer.id, x: 0, y: 0 }
      const spots = [28, 68, 108, height - 28].flatMap((y) =>
        [width / 2, width - 84, 84].map((x) => ({ ...copy, ...insideScreen(project, thing, { x, y }) })),
      )
      const free = spots.find((spot) => {
        const { frame } = placed(project, there, spot, thing)
        return !taken.some((other) => overlaps(frame, other))
      })
      return { scene: scene.id, layer, copy: free ?? (spots[0] as CopyPlacement) }
    }),
  }
}
