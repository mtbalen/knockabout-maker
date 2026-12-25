// Goes along a path of the project at an even speed, through everything.
import type { Path } from '@knockabout/model'
import { onGrid, raise, toSteps } from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  lengthOf,
  type Mover,
  num,
  onlyFall,
  RATE,
  type Trait,
  type World,
  wish,
  word,
  yes,
} from './common.ts'

interface Point {
  x: number
  y: number
}
/** A path as lengths. A loop has one leg more, from the last point back to the first. */
interface Route {
  points: readonly Point[]
  /** How far along each point is. */
  at: readonly number[]
  length: number
}

// Memory:
//   along   px from the first point
//   back    1 while it goes backwards
//   wait    steps left at a point
//   ended   1 when it has stopped at the end for good
export const pathFollower: Readonly<Mover> = {
  begin(world, copy, trait, before) {
    // New in the scene, it may start part of the way along. After another mover it walks to the nearest point instead.
    if (copy.age > 1 || before !== null) return
    const route = routeOf(world, trait)
    const start = num(trait, 'startPosition')
    if (!route || start === 0 || copy.x !== copy.home.x || copy.y !== copy.home.y) return
    trait.memory.along = (route.length * start) / 100
    jumpTo(copy, pointAt(route, trait.memory.along))
  },
  aim(world, copy, trait) {
    // Its velocity is what it does in phase 3. A launch is overruled.
    copy.vx = 0
    copy.vy = 0
    wish(copy, 0, 0)
    if (!trait.requests.includes('restart')) return
    trait.memory.along = 0
    trait.memory.back = 0
    trait.memory.wait = 0
    trait.memory.ended = 0
    if (routeOf(world, trait)) jumpTo(copy, { x: 0, y: 0 })
  },
  move(world, copy, trait, dh, loose) {
    const route = routeOf(world, trait)
    const from = { x: copy.x, y: copy.y }
    if (route) {
      const { memory } = trait
      const offset = { x: copy.x - copy.home.x, y: copy.y - copy.home.y }
      const here = pointAt(route, memory.along ?? 0)
      const onPath = onGrid(here.x) === onGrid(offset.x) && onGrid(here.y) === onGrid(offset.y)
      const to =
        onPath && (memory.along ?? 0) <= route.length
          ? travel(world, copy, trait, route)
          : approach(trait, route, offset)
      const next = { x: onGrid(copy.home.x + to.x), y: onGrid(copy.home.y + to.y), height: copy.height }
      place(world, copy, next, loose)
      trait.readings.progress = route.length === 0 ? 0 : (100 * (memory.along ?? 0)) / route.length
    } else trait.readings.progress = 0
    copy.vx = (copy.x - from.x) * RATE
    copy.vy = (copy.y - from.y) * RATE
    wish(copy, copy.vx, copy.vy)
    onlyFall(world, copy, dh, loose)
  },
}

function routeOf(world: World, trait: Trait): Route | null {
  const path: Path | undefined = world.game.index.paths.get(word(trait, 'path'))
  const first = path?.points[0]
  if (!path || !first) return null
  const points = word(trait, 'atEnd') === 'loop' ? [...path.points, first] : path.points
  const at: number[] = []
  let length = 0
  for (const [i, point] of points.entries()) {
    const before = points[i - 1] ?? point
    length += lengthOf(point.x - before.x, point.y - before.y)
    at.push(length)
  }
  return { points, at, length }
}
function pointAt(route: Route, along: number): Point {
  const { points, at } = route
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] as Point, points[i] as Point]
    const [start, end] = [at[i - 1] as number, at[i] as number]
    if (along >= end || end === start) continue
    const part = Math.max(0, along - start) / (end - start)
    return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }
  }
  return points.at(-1) as Point
}
/** The start of the path, or some way along it. Nothing is carried, and the picture is not blended. */
function jumpTo(copy: Copy, offset: Point): void {
  copy.x = onGrid(copy.home.x + offset.x)
  copy.y = onGrid(copy.home.y + offset.y)
  copy.snap = true
}

/** Off its path, after another mover or a move by rule: straight to the nearest point, then on from there. */
function approach(trait: Trait, route: Route, from: Point): Point {
  let best = { along: 0, x: 0, y: 0, far: Number.POSITIVE_INFINITY }
  const { points, at } = route
  for (const [i, b] of points.entries()) {
    const a = points[i - 1] ?? b
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const square = dx * dx + dy * dy
    const part =
      square === 0 ? 0 : Math.max(0, Math.min(1, ((from.x - a.x) * dx + (from.y - a.y) * dy) / square))
    const [x, y] = [a.x + dx * part, a.y + dy * part]
    const far = lengthOf(from.x - x, from.y - y)
    const start = at[i - 1] ?? 0
    if (far < best.far) best = { along: start + ((at[i] as number) - start) * part, x, y, far }
  }
  const step = num(trait, 'speed') / RATE
  trait.memory.wait = 0
  trait.memory.ended = 0
  if (best.far > step) {
    const part = step / best.far
    return { x: from.x + (best.x - from.x) * part, y: from.y + (best.y - from.y) * part }
  }
  trait.memory.along = best.along
  return best
}

/** One step along the path. Returns where that is, from home. */
function travel(world: World, copy: Copy, trait: Trait, route: Route): Point {
  const { memory } = trait
  const mode = word(trait, 'atEnd')
  let along = memory.along ?? 0
  if (mode !== 'stop') memory.ended = 0
  if (mode !== 'backAndForth') memory.back = 0
  if ((memory.wait ?? 0) > 0) {
    memory.wait = (memory.wait as number) - 1
    return pointAt(route, along)
  }
  if (memory.ended === 1 || route.length === 0) return pointAt(route, along)

  let left = Math.min(route.length, stepLength(trait, route, along, mode))
  // Every point can be passed twice in a step at most, because a step is no longer than the path.
  for (let i = 0; i < 2 * route.points.length && left > 0; i++) {
    if (along >= route.length) {
      if (mode === 'loop') along = 0
      else if (mode === 'backAndForth') memory.back = 1
    }
    const back = memory.back === 1
    const next = back
      ? Math.max(0, ...route.at.filter((at) => at < along))
      : Math.min(route.length, ...route.at.filter((at) => at > along))
    const gap = Math.abs(next - along)
    if (gap > left) {
      along += back ? -left : left
      break
    }
    left -= gap
    along = next
    raise(world, 'pathFollower.reachesPoint', copy)
    if (back && along === 0) memory.back = 0
    // On a loop the last leg leads home, so the end of the path is one point earlier.
    const end = mode === 'loop' ? route.at.at(-2) : route.length
    if (along === end) raise(world, 'pathFollower.reachesEnd', copy)
    if (along >= route.length && mode === 'stop') {
      memory.ended = 1
      break
    }
    const wait = toSteps(num(trait, 'wait'))
    if (wait > 0) {
      memory.wait = wait
      break
    }
  }
  memory.along = along
  return pointAt(route, along)
}

/** px in this step. With "ease at ends" it gathers speed for half a second, and loses it in the same way. */
function stepLength(trait: Trait, route: Route, along: number, mode: string): number {
  const speed = num(trait, 'speed')
  const step = speed / RATE
  if (!yes(trait, 'ease') || mode === 'loop' || speed === 0) return step
  const room = Math.min(route.length / 2, speed / 4)
  const rate = (speed * speed) / (2 * room) / RATE / RATE // px per step, gained each step
  const [behind, ahead] =
    trait.memory.back === 1 ? [route.length - along, along] : [along, route.length - along]
  const starting = Math.sqrt(2 * rate * behind) + rate / 2
  const stopping = Math.sqrt(2 * rate * ahead) - rate / 2
  // The last bit is made in one go, or it would never quite arrive.
  return ahead <= rate ? ahead : Math.min(step, starting, Math.max(rate / 2, stopping))
}
