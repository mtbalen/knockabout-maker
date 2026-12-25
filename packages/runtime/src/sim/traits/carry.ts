// Moving Solids and ledges take along what rests on them and push what is in their way: spec 03 section 5, "Moving
// platforms", and section 7 for heights.
import { sweep } from '../collision/index.ts'
import type { Body, Obstacle } from '../core/index.ts'
import { GRID, traitOf } from '../core/index.ts'
import {
  activeMover,
  type Copy,
  isFlatScene,
  isOf,
  isOn,
  land,
  sameSpace,
  spaceTaken,
  type World,
  word,
} from './common.ts'
import { isHeldNow } from './draggable.ts'

export const isCarrier = (copy: Copy): boolean => isOn(copy, 'solid') || isOn(copy, 'oneWayLedge')
const itself = (copy: Copy): Obstacle => ({ kind: 'copy', serial: copy.serial })
export const isSame = (a: Obstacle | null, copy: Copy): boolean =>
  a?.kind === 'copy' && a.serial === copy.serial

/** Everything a moving Solid may have to carry or push this step. */
export function looseCopies(copies: readonly Copy[]): Copy[] {
  return copies.filter((copy) => {
    if (copy.removed || isHeldNow(copy)) return false
    const mover = activeMover(copy)
    // Path Follower ignores Solids, and its path says where it is.
    return mover ? mover.type !== 'pathFollower' : copy.support?.kind === 'copy'
  })
}

function overlap(a: Body, b: Body, flat: boolean): boolean {
  if (a.x0 >= b.x1 || a.x1 <= b.x0 || a.y0 >= b.y1 || a.y1 <= b.y0) return false
  return flat || (a.z0 < b.z1 && a.z1 > b.z0)
}

/** Puts a Copy where it has got to. If it is Solid or a ledge, others come along: `loose` lists those that can. */
export function place(
  world: World,
  copy: Copy,
  to: { x: number; y: number; height: number },
  loose: readonly Copy[],
  chain: readonly Copy[] = [],
): void {
  const from = { x: copy.x, y: copy.y, height: copy.height }
  const { x, y, height } = to
  if (x === from.x && y === from.y && height === from.height) return
  if (!isCarrier(copy)) {
    copy.x = x
    copy.y = y
    copy.height = height
    return
  }
  const flat = isFlatScene(world)
  const solid = traitOf(copy, 'solid')
  const affects = solid?.on ? word(solid, 'affects') : 'everything'
  const top = spaceTaken(world, copy)
  const near = loose.filter(
    (other) =>
      other !== copy &&
      !other.removed &&
      !chain.includes(other) &&
      isInReach(spaceTaken(world, other), top, x - from.x, y - from.y) &&
      sameSpace(world, copy, other) &&
      (affects === 'everything' || isOf(world, other, affects)),
  )
  const riders = near.filter((other) => ridesOn(world, other, copy, top, flat))
  const others = near.filter((other) => !riders.includes(other))
  const links = [...chain, copy]
  const shift = (axis: 'x' | 'y' | 'height', by: number) => {
    if (by === 0) return
    // Heights mean nothing to anyone in a flat scene.
    if (flat && axis === 'height') {
      copy.height = height
      return
    }
    const before = spaceTaken(world, copy)
    const free = others.filter((other) => !overlap(spaceTaken(world, other), before, flat))
    copy[axis] = to[axis]
    const now = spaceTaken(world, copy)
    for (const rider of riders) carry(world, copy, rider, axis, by, loose, links)
    for (const other of free) {
      if (solid?.on) push(world, copy, other, axis, by, now, flat, loose, links)
    }
  }
  shift('x', x - from.x)
  shift('y', y - from.y)
  shift('height', height - from.height)
}

/** Does it meet or touch where this one is, or where it goes? Most do not, so it saves the rest of the work. */
function isInReach(a: Body, b: Body, dx: number, dy: number): boolean {
  return (
    a.x0 <= b.x1 + Math.max(0, dx) &&
    a.x1 >= b.x0 + Math.min(0, dx) &&
    a.y0 <= b.y1 + Math.max(0, dy) &&
    a.y1 >= b.y0 + Math.min(0, dy)
  )
}
/** Does it stand on this one? */
function ridesOn(world: World, copy: Copy, on: Copy, top: Body, flat: boolean): boolean {
  if (!flat) return !copy.falling && isSame(copy.support, on)
  const walker = traitOf(copy, 'platformWalker')
  if (!walker?.on) return false
  if (isOn(on, 'oneWayLedge') && (walker.memory.dropping ?? 0) > 0) return false
  if (isSame(copy.support, on)) return true
  const feet = spaceTaken(world, copy)
  return copy.vy >= 0 && feet.y1 === top.y0 && feet.x0 < top.x1 && feet.x1 > top.x0
}

const along = (axis: 'x' | 'y' | 'height', by: number) => ({
  dx: axis === 'x' ? by : 0,
  dy: axis === 'y' ? by : 0,
  dh: axis === 'height' ? by : 0,
})
function carry(
  world: World,
  by: Copy,
  rider: Copy,
  axis: 'x' | 'y' | 'height',
  distance: number,
  loose: readonly Copy[],
  links: readonly Copy[],
): void {
  const wanted = rider[axis] + distance
  const ignore = [itself(by), ...pileOn(rider, loose).map(itself)]
  const result = sweep(world, rider, along(axis, distance), { mode: 'axes', ignore })
  place(world, rider, result, loose, links)
  // Something overhead is in the way: the platform passes through.
  const rising = axis === 'height' ? distance > 0 : axis === 'y' && distance < 0 && isFlatScene(world)
  if (rising && rider[axis] !== wanted) rider.squashed = true
}
/** Solids that stand on this one, and on those. They come along, so they are not in its way. */
function pileOn(copy: Copy, loose: readonly Copy[]): Copy[] {
  const pile = [copy]
  if (isOn(copy, 'solid')) {
    for (const below of pile) {
      for (const other of loose) {
        if (isSame(other.support, below) && !pile.includes(other) && isCarrier(other)) pile.push(other)
      }
    }
  }
  return pile.slice(1)
}
/** Out of the way, in the direction of travel. */
function push(
  world: World,
  by: Copy,
  other: Copy,
  axis: 'x' | 'y' | 'height',
  distance: number,
  solid: Body,
  flat: boolean,
  loose: readonly Copy[],
  links: readonly Copy[],
): void {
  const body = spaceTaken(world, other)
  if (!overlap(body, solid, flat)) return
  if (axis === 'height' && distance < 0) {
    other.squashed = true
    return
  }
  const [low, high] = ({ x: ['x0', 'x1'], y: ['y0', 'y1'], height: ['z0', 'z1'] } as const)[axis]
  const out = distance > 0 ? solid[high] - body[low] : solid[low] - body[high]
  const result = sweep(world, other, along(axis, out), { mode: 'axes', ignore: [itself(by)], ledges: false })
  place(world, other, result, loose, links)
  if (overlap(spaceTaken(world, other), solid, flat)) {
    other.squashed = true
    return
  }
  // They only meet now. Lean on it, so that the contact is recorded.
  sweep(world, other, along(axis, -Math.sign(distance) / GRID), { mode: 'axes', ledges: false })
  if (axis === 'height' && !other.falling) other.support = itself(by)
  if (axis === 'height' && other.falling && other.vh <= 0) land(world, other, itself(by))
}
// ---- Resting, in isometric scenes

/** The tops exactly under its feet. It leans on them: that records the contact, and shows later that it rested. */
function under(world: World, copy: Copy, lean: boolean): Obstacle[] {
  const result = sweep(world, copy, along('height', -1 / GRID), { mode: 'axes', probe: !lean })
  // If it has moved, there was a gap.
  if (result.height !== copy.height) return []
  return result.hits.filter((hit) => hit.side === 'lower').map((hit) => hit.what)
}
/** One that was put exactly on top of something rests on it, without "lands". Anywhere else it hovers. */
export function restIfPlaced(world: World, copy: Copy): void {
  if (copy.removed || copy.support || copy.falling || copy.heightMove || copy.height === 0) return
  if (isHeldNow(copy) || isFlatScene(world)) return
  const mover = activeMover(copy)?.type
  // These two keep a height of their own.
  if (mover === 'projectile' || mover === 'pathFollower') return
  copy.support = under(world, copy, true)[0] ?? null
}
/** Phase 1 of a scene's first step: all its Copies exist, and no contact has been worked out. */
export function restPlacedCopies(world: World): void {
  if (world.sceneStep === 0) for (const copy of world.copies) restIfPlaced(world, copy)
}
/** After the rules: those that a rule has made, sent home or given a height in this step. */
export function restMovedByRules(world: World): void {
  for (const copy of world.copies) if (copy.placed) restIfPlaced(world, copy)
}
/** Whoever has walked off, or lost, what it rested on begins to fall. */
export function checkSupport(world: World, copy: Copy): void {
  const { support } = copy
  if (!support || copy.height === 0 || copy.falling || copy.heightMove || isHeldNow(copy)) return
  const found = under(world, copy, true)
  // Standing on two things, it stays with the one it has.
  const same = found.find(
    (what) => support.kind === 'copy' && what.kind === 'copy' && what.serial === support.serial,
  )
  copy.support = same ?? found[0] ?? null
  if (copy.support) return
  copy.falling = true
  copy.vh = 0
}
/** A mark for tests and Inspect. It stays while the Copy is still inside something. */
export function clearSquashed(world: World, copy: Copy): void {
  if (!copy.squashed) return
  const { inside } = sweep(world, copy, { dx: 0, dy: 0, dh: 0 }, { mode: 'axes', probe: true })
  if (inside.length === 0) copy.squashed = false
}
