// Drawing and changing a path: by pointer on the Stage, and by keys there or in the list of its points in Details.
// Spec 04 section 3.3. No React here.
import { type CopyPlacement, newId, type Scene, type Thing } from '@knockabout/model'
import { type GroundPoint, type ScreenPoint, toScreen } from '@knockabout/runtime/view'
import { createLocal, type Local } from '../shell/ui/local.ts'
import type { Bench, Drag } from '../state/index.ts'
import { freeName } from '../things/make.ts'
import { sceneIn } from './commands.ts'
import { type Placed, placed } from './geometry.ts'
import { fromWords, otherMovers, roundOf, type Way, wayOf } from './path.ts'
import { changePath, drawPath } from './path-commands.ts'
import { toGrid } from './snap.ts'
import type { Tools } from './tools.ts'
import { type Way as Arrow, copyNames, placeWords } from './words.ts'

export interface Pathing {
  /** The Copy whose path is being drawn: each click adds a point. */
  drawing: string | null
  /** The point that Delete and the arrows act on, counted from 0. */
  point: number | null
  /** Picked up with Enter, and moved by the arrows. */
  lifted: boolean
  /** Where a click would put the next point, on the plane. */
  next: GroundPoint | null
  /** "Show me" and "Stop". Null: the ghost goes while the path is being changed. */
  shown: boolean | null
  /** The paths of all Copies, and not only of the one selected. */
  all: boolean
}
const FIRST: Pathing = {
  ...{ drawing: null, point: null, lifted: false, next: null, shown: null, all: false },
}
export const pathing = createLocal<Pathing>(FIRST)
/** Does the ghost show the way? With less motion set, only when asked. */
export const isShown = ({ shown, drawing, point }: Pathing, still: boolean) =>
  still ? shown === true : (shown ?? (drawing !== null || point !== null))
export const resetPathing = () => pathing.set(FIRST)

/** The one selected Copy and its path. */
export interface Walker {
  scene: Scene
  copy: CopyPlacement
  thing: Thing
  name: string
  it: Placed
  way: Way | null
  /** From where the Copy starts. The first is always (0, 0), and is there before any path is. */
  points: readonly GroundPoint[]
}
const START: readonly GroundPoint[] = [{ x: 0, y: 0 }]

export interface PathOptions {
  bench: Bench
  tools: Local<Tools>
  random(): number
  announce(words: string): void
  tell(words: string): void
}
export type Paths = ReturnType<typeof createPaths>
export function createPaths({ bench, tools, random, announce, tell }: PathOptions) {
  const doc = () => bench.project.get().project

  function walker(): Walker | null {
    const { selection, scene: at } = bench.view.get()
    if (selection.kind !== 'copies' || selection.scene !== at || selection.ids.length !== 1) return null
    const project = doc()
    const scene = sceneIn(project, at)
    const copy = scene?.copies.find(({ id }) => id === selection.ids[0])
    const thing = project.things.find(({ id }) => id === copy?.thing)
    if (!scene || !copy || !thing) return null
    const way = wayOf(project, thing, copy)
    return {
      ...{ scene, copy, thing, way, it: placed(project, scene, copy, thing) },
      ...{ name: copyNames(project, scene).get(copy.id) ?? thing.name },
      points: way?.path?.points ?? START,
    }
  }
  const isDrawing = (now = walker()) => now !== null && pathing.get().drawing === now.copy.id
  /** Its path can be seen, and its points held. */
  const open = (): Walker | null => {
    const now = walker()
    if (!now || tools.get().tool !== 'select') return null
    return isDrawing(now) || (now.way?.on && now.way.path) ? now : null
  }
  const pointAt = (now: Walker, i: number) => now.points[i] ?? { x: 0, y: 0 }
  /** On the picture of the scene. */
  const seen = ({ it, copy }: Pick<Walker, 'it' | 'copy'>, p: GroundPoint, height = 0): ScreenPoint => {
    const at = toScreen(it.view, { x: copy.x + p.x, y: copy.y + p.y }, height)
    return { x: at.x + it.shift.x, y: at.y + it.shift.y }
  }

  /**
   * Straight above or beside a neighbour first, because a Copy need not stand on the grid and a leg should not lean.
   * Else as Copies snap. `at` and the result are offsets from the Copy.
   */
  function snapped(now: Walker, at: GroundPoint, near: readonly GroundPoint[], reach: number): GroundPoint {
    const { snap, parts } = tools.get()
    const { copy, it } = now
    if (!snap) return { x: Math.round(at.x) || 0, y: Math.round(at.y) || 0 }
    const { width, height } = it.view.tile
    const [across, down] = [width / parts, (it.view.kind === 'flat' ? height : width) / parts]
    const to = (key: 'x' | 'y', step: number) => {
      const line = near
        .map((each) => each[key])
        .sort((a, b) => Math.abs(a - at[key]) - Math.abs(b - at[key]))[0]
      if (line !== undefined && Math.abs(line - at[key]) <= reach) return line
      return toGrid(copy[key] + at[key], step) - copy[key] || 0
    }
    return { x: to('x', across), y: to('y', down) }
  }

  /** What is said of a point: its place, and how it lies from the one before. */
  function pointWords(now: Walker, i: number): string {
    const { scene, copy, points } = now
    const p = pointAt(now, i)
    const place = placeWords(
      { ...scene, view: { ...scene.view, kind: 'flat' } },
      { x: copy.x + p.x, y: copy.y + p.y },
    )
    const from = i > 0 ? `, ${fromWords(scene, pointAt(now, i - 1), p)} of point ${i}` : ', the start'
    return `Point ${i + 1} of ${points.length}, ${place}${from}`
  }
  const say = (i: number) => {
    const now = walker()
    if (now) announce(pointWords(now, i))
  }

  // ---- Edits. A path that is not there yet is made by its second point.
  const ids = (now: Walker) => ({ scene: now.scene.id, copy: now.copy.id })
  let fresh: { copy: string; id: string; name: string } | null = null
  const newPath = (now: Walker, points: readonly GroundPoint[]) => {
    // The same while one point is dragged about: by then the path is in the project that is shown.
    if (fresh?.copy !== now.copy.id)
      fresh = {
        copy: now.copy.id,
        id: newId('path', random),
        name: freeName(doc().paths, `Path of ${now.name}`),
      }
    return { id: fresh.id, name: fresh.name, points: [...points] }
  }
  type Change = { now: Walker; points: readonly GroundPoint[]; what: string }
  function put({ now, points, what }: Change, merge?: string) {
    const path = now.way?.on ? now.way.path : null
    if (path)
      bench.project.run(changePath, { ...ids(now), path: path.id, points, what }, merge ? { merge } : {})
    else {
      const moved = otherMovers(now.thing, now.copy)
      bench.project.run(drawPath, { ...ids(now), path: newPath(now, points) })
      fresh = null
      if (moved.length > 0) follows(now)
    }
  }
  const follows = (now: Walker) =>
    tell(`${now.name} now follows its path, and nothing else moves it. Undo brings back how it moved before.`)

  /** Shows a point while it is dragged, and makes it one step. */
  function dragging(
    now: Walker,
    points: (at: GroundPoint) => readonly GroundPoint[],
    what: string,
    i: number,
  ) {
    const path = now.way?.on ? now.way.path : null
    const moved = path ? [] : otherMovers(now.thing, now.copy)
    const drag: Drag<never> = path
      ? (bench.project.drag(changePath) as Drag<never>)
      : (bench.project.drag(drawPath) as Drag<never>)
    return {
      show(at: GroundPoint) {
        if (!drag.active) return
        const next = points(at)
        const args = path ? { path: path.id, points: next, what } : { path: newPath(now, next) }
        drag.preview({ ...ids(now), ...args } as never)
      },
      end() {
        const result = drag.active ? drag.commit() : 'unchanged'
        fresh = null
        if (result !== 'changed') return
        pathing.set({ point: i })
        say(i)
        if (moved.length > 0) follows(now)
      },
      cancel: () => drag.cancel(),
    }
  }

  let held: { drag: ReturnType<typeof dragging>; at: GroundPoint; i: number } | null = null
  const it = {
    ...{ walker, open, isDrawing, seen, snapped, pointWords },
    /** Every leg, with the one that closes a loop. */
    round: (now: Walker) => roundOf(now.points, now.way?.atEnd ?? 'backAndForth'),
    start(): boolean {
      const now = walker()
      if (!now) return false
      tools.set({ tool: 'select' })
      pathing.set({ drawing: now.copy.id, point: now.points.length - 1, next: null })
      announce(
        `Click where ${now.name} goes. Or, in the list of points, N adds one, Enter picks one up and the arrows move it. Esc finishes.`,
      )
      return true
    },
    finish(): boolean {
      if (!isDrawing()) return false
      const count = walker()?.points.length ?? 0
      pathing.set({ drawing: null, next: null, point: null, shown: null })
      announce(count > 1 ? `The path has ${count} points` : 'No path drawn')
      return true
    },
    choose(i: number) {
      const now = walker()
      if (!now) return
      const point = Math.min(now.points.length - 1, Math.max(0, i))
      pathing.set({ point })
      say(point)
    },
    /** Adds one after `i`: in the middle of the leg, or two tiles further on from the last. */
    add(i: number) {
      const now = walker()
      if (!now) return
      const { points, it: at } = now
      const [from, to] = [pointAt(now, i), points[i + 1]]
      const far = 2 * at.view.tile.width
      const p = to
        ? { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) }
        : { x: from.x + far, y: from.y }
      const next = [...points.slice(0, i + 1), p, ...points.slice(i + 1)]
      put({ now, points: next, what: 'add a point' })
      pathing.set({ point: i + 1 })
      say(i + 1)
    },
    remove(i: number): boolean {
      const now = walker()
      if (!now || i >= now.points.length) return false
      if (i === 0) {
        announce('The first point is where it starts. Move the Copy instead.')
        return true
      }
      put({ now, points: now.points.filter((_, n) => n !== i), what: `delete point ${i + 1}` })
      pathing.set({ point: Math.min(i, now.points.length - 2) })
      announce(`Point ${i + 1} deleted`)
      return true
    },
    /** To a place of the scene, typed. */
    set(i: number, to: Partial<GroundPoint>) {
      const now = walker()
      if (!now || i === 0) return
      const points = now.points.map((p, n) =>
        n === i
          ? { x: (to.x ?? now.copy.x + p.x) - now.copy.x, y: (to.y ?? now.copy.y + p.y) - now.copy.y }
          : p,
      )
      put({ now, points, what: `move point ${i + 1}` })
    },
    nudge(way: Arrow, large: boolean) {
      const now = walker()
      const { point } = pathing.get()
      if (!now || point === null) return
      if (point === 0) return announce('The first point is where it starts. Move the Copy instead.')
      const { tile, kind } = now.it.view
      const { parts } = tools.get()
      const [across, down] = large
        ? [tile.width / parts, (kind === 'flat' ? tile.height : tile.width) / parts]
        : [1, 1]
      const by = {
        x: way === 'left' ? -across : way === 'right' ? across : 0,
        y: way === 'up' ? -down : way === 'down' ? down : 0,
      }
      if (held) {
        held.at = { x: held.at.x + by.x, y: held.at.y + by.y }
        held.drag.show(held.at)
        return say(point)
      }
      const points = now.points.map((p, n) => (n === point ? { x: p.x + by.x, y: p.y + by.y } : p))
      put({ now, points, what: `move point ${point + 1}` }, `nudge point ${point} of ${now.copy.id}`)
      say(point)
    },
    /** Enter in the list: picks the point up, or puts it down. */
    lift() {
      if (held) {
        held.drag.end()
        held = null
        return pathing.set({ lifted: false })
      }
      const now = walker()
      const { point } = pathing.get()
      if (!now || point === null) return
      if (point === 0) return announce('The first point is where it starts. Move the Copy instead.')
      held = { drag: it.moving(now, point), at: pointAt(now, point), i: point }
      pathing.set({ lifted: true })
      announce(
        'Picked up. The arrows move it, with Shift by a step of the grid. Enter puts it down, Esc puts it back.',
      )
    },
    /** Esc in the list. False: nothing was picked up. */
    letGo(): boolean {
      if (!held) return false
      held.drag.cancel()
      held = null
      pathing.set({ lifted: false })
      announce('Put back')
      return true
    },
    moving: (now: Walker, i: number) =>
      dragging(now, (at) => now.points.map((p, n) => (n === i ? at : p)), `move point ${i + 1}`, i),
    /** A new point after `i` that follows the pointer. */
    adding: (now: Walker, i: number) =>
      dragging(
        now,
        (at) => [...now.points.slice(0, i + 1), at, ...now.points.slice(i + 1)],
        'add a point',
        i + 1,
      ),
  }
  return it
}
