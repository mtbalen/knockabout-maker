// Paths: spec 04 section 3.3. What a Copy follows, how it goes along it, and what stands in its way. Pure.
import {
  type CopyPlacement,
  decodeCells,
  type Path,
  type ProjectDoc,
  type Scene,
  type SettingData,
  type Thing,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { cellAt, cellBox, type GroundPoint } from '@knockabout/runtime/view'
import { isGround, type Placed, placed } from './geometry.ts'
import { isOn } from './view-start.ts'
import { copyNames, shortNumber } from './words.ts'

const TYPE = 'pathFollower'
export type AtEnd = 'backAndForth' | 'loop' | 'stop'
export interface Way {
  path: Path | null
  /** The Copy says so itself. If not, its Thing does, for every Copy. */
  own: boolean
  /** It follows its path, and no other trait moves it. */
  on: boolean
  speed: number
  atEnd: AtEnd
  wait: number
  startPosition: number
  ease: boolean
}

/** Null: the Thing does not follow paths. */
export function wayOf(project: ProjectDoc, thing: Thing, copy?: CopyPlacement): Way | null {
  const trait = thing.traits.find(({ type }) => type === TYPE)
  if (!trait) return null
  const own = copy?.traits?.[TYPE]?.settings
  const say = <T extends SettingData>(key: string) =>
    (own?.[key] ?? trait.settings[key] ?? TRAITS[TYPE].settings[key]?.default) as T
  const id = say<string>('path')
  return {
    path: project.paths.find((path) => path.id === id) ?? null,
    own: own?.path !== undefined,
    on: isOn(thing, copy, TYPE),
    ...{ speed: say<number>('speed'), atEnd: say<AtEnd>('atEnd'), wait: say<number>('wait') },
    ...{ startPosition: say<number>('startPosition'), ease: say<boolean>('ease') },
  }
}
/** The other traits that move this Copy now: one mover at a time. */
export const otherMovers = (thing: Thing, copy?: CopyPlacement): TraitType[] =>
  thing.traits.flatMap(({ type }) =>
    type !== TYPE && TRAITS[type]?.mover && isOn(thing, copy, type) ? type : [],
  )
/** Copies in the whole game that go along this path. */
export function walkersOf(project: ProjectDoc, path: Path): CopyPlacement[] {
  const things = new Map(project.things.map((thing) => [thing.id, thing]))
  return project.scenes.flatMap(({ copies }) =>
    copies.filter((copy) => {
      const thing = things.get(copy.thing)
      return thing && wayOf(project, thing, copy)?.path?.id === path.id
    }),
  )
}

/** The points it goes through, from the first: a loop comes back to it. */
export const roundOf = (points: readonly GroundPoint[], atEnd: AtEnd): GroundPoint[] =>
  atEnd === 'loop' && points[0] && points.length > 1 ? [...points, points[0]] : [...points]

// ---- The ghost that shows the way. It goes as the engine's Path Follower does, and a test holds the two together.

export interface Walk {
  along: number
  back: boolean
  /** Steps left at a point. */
  wait: number
  ended: boolean
}
export const walkFrom = (points: readonly GroundPoint[], way: Way): Walk => ({
  along: (lengthsOf(roundOf(points, way.atEnd)).at(-1) ?? 0) * (way.startPosition / 100),
  ...{ back: false, wait: 0, ended: false },
})
const RATE = 60
const far = (a: GroundPoint, b: GroundPoint) => Math.hypot(b.x - a.x, b.y - a.y)
/** How far along each point is. */
export function lengthsOf(points: readonly GroundPoint[]): number[] {
  let sum = 0
  return points.map((point, i) => {
    sum += far(points[i - 1] ?? point, point)
    return sum
  })
}
export function placeAlong(points: readonly GroundPoint[], along: number): GroundPoint {
  const at = lengthsOf(points)
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] as GroundPoint, points[i] as GroundPoint]
    const [start, end] = [at[i - 1] as number, at[i] as number]
    if (along >= end || end === start) continue
    const part = Math.max(0, along - start) / (end - start)
    return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }
  }
  return points.at(-1) ?? { x: 0, y: 0 }
}
/** One step of the game. */
export function walkOn(walk: Walk, points: readonly GroundPoint[], way: Way): Walk {
  const at = lengthsOf(roundOf(points, way.atEnd))
  const length = at.at(-1) ?? 0
  if (walk.wait > 0) return { ...walk, wait: walk.wait - 1 }
  if (walk.ended || length === 0) return walk
  let { along, back } = walk
  along = Math.min(along, length)
  let left = Math.min(length, stepOf(along, back, length, way))
  for (let i = 0; i < 2 * at.length && left > 0; i++) {
    if (along >= length) {
      if (way.atEnd === 'loop') along = 0
      else if (way.atEnd === 'backAndForth') back = true
    }
    const next = back
      ? Math.max(0, ...at.filter((each) => each < along))
      : Math.min(length, ...at.filter((each) => each > along))
    const gap = Math.abs(next - along)
    if (gap > left) return { along: along + (back ? -left : left), back, wait: 0, ended: false }
    left -= gap
    along = next
    if (back && along === 0) back = false
    if (along >= length && way.atEnd === 'stop') return { along, back, wait: 0, ended: true }
    const wait = Math.round(way.wait * RATE)
    if (wait > 0) return { along, back, wait, ended: false }
  }
  return { along, back, wait: 0, ended: false }
}
function stepOf(along: number, back: boolean, length: number, { speed, ease, atEnd }: Way): number {
  const step = speed / RATE
  if (!ease || atEnd === 'loop' || speed === 0) return step
  const room = Math.min(length / 2, speed / 4)
  const rate = (speed * speed) / (2 * room) / RATE / RATE
  const [behind, ahead] = back ? [length - along, along] : [along, length - along]
  const starting = Math.sqrt(2 * rate * behind) + rate / 2
  const stopping = Math.sqrt(2 * rate * ahead) - rate / 2
  return ahead <= rate ? ahead : Math.min(step, starting, Math.max(rate / 2, stopping))
}

// ---- Words

/** "64 right and 32 down of point 2", or "64 east" where the scene is isometric. */
export function fromWords(scene: Scene, from: GroundPoint, to: GroundPoint): string {
  const [x, y] = [to.x - from.x, to.y - from.y]
  const flat = scene.view.kind === 'flat'
  const parts = [
    x !== 0 && `${shortNumber(Math.abs(x))} ${x > 0 ? (flat ? 'right' : 'east') : flat ? 'left' : 'west'}`,
    y !== 0 && `${shortNumber(Math.abs(y))} ${y > 0 ? (flat ? 'down' : 'south') : flat ? 'up' : 'north'}`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'the same place'
}

// ---- Walls

export interface Crossing {
  /** From point `leg`, counted from 1, to the next. */
  leg: number
  to: number
  what: string
}
interface Obstacle {
  what: string
  x0: number
  y0: number
  x1: number
  y1: number
  z0: number
  z1: number
}
/** The first solid thing on each leg. Path Followers go through Solids, so this is said, and not forbidden. */
export function crossings(
  project: ProjectDoc,
  scene: Scene,
  it: Placed,
  points: readonly GroundPoint[],
  atEnd: AtEnd,
): Crossing[] {
  if (!isGround(it.layer) && !it.layer.fixed) return []
  const flat = it.view.kind === 'flat'
  const names = copyNames(project, scene)
  const things = new Map(project.things.map((thing) => [thing.id, thing]))
  const solids: Obstacle[] = scene.copies.flatMap((copy) => {
    const thing = things.get(copy.thing)
    if (copy.id === it.copy.id || !thing || !isOn(thing, copy, 'solid')) return []
    const other = placed(project, scene, copy, thing)
    const same = it.layer.fixed ? other.layer.id === it.layer.id : isGround(other.layer)
    return same ? [{ what: names.get(copy.id) ?? thing.name, ...other.box }] : []
  })
  const maps = it.layer.fixed
    ? []
    : scene.layers.flatMap((layer) => {
        const set = project.tilesets.find(({ id }) => id === layer.tiles?.tileset)
        return isGround(layer) && layer.tiles && set
          ? [{ tiles: layer.tiles, set, cells: decodeCells(layer.tiles.cells) }]
          : []
      })
  for (const { tiles, set } of maps)
    for (const [column, row, at, tile] of tiles.blocks ?? []) {
      const { shape, height } = set.tiles[tile - 1] ?? { shape: 'open', height: 0 }
      if (shape !== 'full') continue
      solids.push({ what: 'blocks', ...cellBox(it.view, column, row, at, Math.max(1, height)) })
    }
  const meets = (a: Omit<Obstacle, 'what'>, b: Omit<Obstacle, 'what'>) =>
    a.x0 < b.x1 - NEAR &&
    b.x0 < a.x1 - NEAR &&
    a.y0 < b.y1 - NEAR &&
    b.y0 < a.y1 - NEAR &&
    (flat || (a.z0 < b.z1 - NEAR && b.z0 < a.z1 - NEAR))
  const atPlace = (by: GroundPoint): string | null => {
    const { box } = it
    const here = {
      ...{ x0: box.x0 + by.x, y0: box.y0 + by.y, x1: box.x1 + by.x, y1: box.y1 + by.y },
      ...{ z0: box.z0, z1: Math.max(box.z1, box.z0 + 1) },
    }
    const met = solids.find((solid) => meets(here, solid))
    if (met) return met.what
    const [a, b] = [
      cellAt(it.view, { x: here.x0, y: here.y0 }),
      cellAt(it.view, { x: here.x1 - NEAR, y: here.y1 - NEAR }),
    ]
    for (const { tiles, set, cells } of maps)
      for (let row = Math.max(0, a.row); row <= Math.min(tiles.rows - 1, b.row); row++)
        for (let column = Math.max(0, a.column); column <= Math.min(tiles.columns - 1, b.column); column++) {
          const tile = set.tiles[(cells?.[row * tiles.columns + column] ?? 0) - 1]
          if (tile?.shape !== 'full') continue
          if (meets(here, cellBox(it.view, column, row, 0, Math.max(1, tile.height)))) return 'solid tiles'
        }
    return null
  }
  const round = roundOf(points, atEnd)
  return round.slice(1).flatMap((to, i) => {
    const from = round[i] as GroundPoint
    const steps = Math.min(400, Math.max(1, Math.ceil(far(from, to) / 4)))
    for (let n = 0; n <= steps; n++) {
      const what = atPlace({
        x: from.x + ((to.x - from.x) * n) / steps,
        y: from.y + ((to.y - from.y) * n) / steps,
      })
      if (what) return [{ leg: i + 1, to: i + 2 > points.length ? 1 : i + 2, what }]
    }
    return []
  })
}
const NEAR = 0.001
