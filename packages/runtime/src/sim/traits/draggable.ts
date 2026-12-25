// Picked up by a pointer or by the highlight, moved, and put down where it may be.

import { fromView, toGround } from '../../view/index.ts'
import { overlapping, sweep } from '../collision/index.ts'
import {
  layerOf,
  living,
  onGrid,
  type ReadCopy,
  raise,
  sceneOf,
  toFront,
  traitOf,
  viewOf,
} from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  holds,
  num,
  presses,
  type Role,
  type Trait,
  type World,
  wish,
  word,
  yes,
} from './common.ts'
import { pressedAt } from './highlight.ts'

// Memory:
//   held       0 no, 1 by a pointer, 2 by the highlight
//   pointer    which pointer
//   dx, dy     from the pointer's place on the ground to its own
//   letGo      1 in the step in which it is let go. It is put down at the end of phase 3
//   last       1 if that step still follows the pointer, to where it was let go
//   fromX, fromY, fromHeight   where it was picked up
//   repeat     steps a direction has been held

const BY_POINTER = 1
const BY_HIGHLIGHT = 2
/** px for one press of a direction, without a grid. */
const NUDGE = 8
/** Holding a direction repeats it: after this many steps, then every so many. */
const REPEAT_AFTER = 18
const REPEAT_EVERY = 4

/** Held, or let go in this very step. Its mover is suspended until the next. */
export function isHeldNow(copy: ReadCopy): boolean {
  const trait = traitOf(copy, 'draggable')
  return trait?.on === true && (trait.memory.held ?? 0) > 0
}

/** Phase 2, before the movers. */
export function handleDrags(world: World): void {
  const copies = living(world)
  for (const copy of copies) {
    const trait = traitOf(copy, 'draggable')
    if (!trait) continue
    // Turned off while held: it simply stays where it is.
    if (!trait.on) trait.memory.held = 0
    else if (isHeldNow(copy)) stillHeld(world, copy, trait)
  }
  if (!world.taken.pointer) {
    for (const pointer of world.input.pointers) {
      if (!pointer.pressed) continue
      const found = pressedAt(world, pointer)
      const copy = found && copies.find(({ serial }) => serial === found.serial)
      const trait = copy && traitOf(copy, 'draggable')
      if (!copy || !trait?.on || isHeldNow(copy)) continue
      pickUp(world, copy, trait, BY_POINTER)
      trait.memory.pointer = pointer.id
      const at = groundUnder(world, copy, pointer)
      trait.memory.dx = copy.x - at.x
      trait.memory.dy = copy.y - at.y
    }
  }
  if (world.highlight !== null && !world.input.unseen && presses(world, 0, 'action1')) {
    const copy = copies.find(({ serial }) => serial === world.highlight)
    const trait = copy && traitOf(copy, 'draggable')
    // The press that has just put it down does not pick it up again.
    if (copy && trait?.on && !isHeldNow(copy)) pickUp(world, copy, trait, BY_HIGHLIGHT)
  }
  for (const copy of copies) {
    if (!isHeldNow(copy)) continue
    copy.vx = 0
    copy.vy = 0
    if (copy.car) copy.car.steer = 0
    if (sceneOf(world).view.kind === 'flat') copy.vh = 0
    wish(copy, 0, 0)
  }
}
function pickUp(world: World, copy: Copy, trait: Trait, by: number): void {
  trait.memory = { held: by, letGo: 0, last: 0, fromX: copy.x, fromY: copy.y, fromHeight: copy.height }
  trait.readings.isHeld = true
  if (yes(trait, 'bringToFront')) toFront(world, copy)
  raise(world, 'draggable.isPickedUp', copy)
}
function stillHeld(world: World, copy: Copy, trait: Trait): void {
  const { memory } = trait
  if (trait.requests.includes('letGo')) memory.letGo = 1
  else if (memory.held === BY_POINTER) {
    const pointer = world.input.pointers.find(({ id }) => id === memory.pointer)
    if (pointer?.state === 'down') return
    memory.letGo = 1
    // It is put down where the pointer let go. If the pointer is lost, where it is.
    memory.last = pointer?.state === 'up' ? 1 : 0
  } else if (world.highlight !== copy.serial || presses(world, 0, 'action1')) memory.letGo = 1
}

/** The point on the ground under a pointer, as seen at the Copy's own height. */
function groundUnder(world: World, copy: Copy, pointer: { x: number; y: number }): { x: number; y: number } {
  const layer = layerOf(world, copy)
  if (!layer) return { x: copy.x, y: copy.y }
  const parallax = layer.fixed ? { x: 0, y: 0 } : layer.parallax
  const at = { x: pointer.x / 16, y: pointer.y / 16 }
  return toGround(
    viewOf(world, layer),
    fromView(at, world.camera, world.game.project.viewSize, parallax),
    copy.height,
  )
}

/** Phase 3, in place of its mover. */
export function drag(world: World, copy: Copy, loose: readonly Copy[]): void {
  const trait = traitOf(copy, 'draggable') as Trait
  const { memory } = trait
  let to = { x: copy.x, y: copy.y }
  if (memory.held === BY_POINTER) {
    const pointer = world.input.pointers.find(({ id }) => id === memory.pointer)
    if (pointer && (memory.letGo !== 1 || memory.last === 1)) {
      const at = groundUnder(world, copy, pointer)
      to = { x: at.x + (memory.dx ?? 0), y: at.y + (memory.dy ?? 0) }
      to = { x: snap(to.x, num(trait, 'grid')), y: snap(to.y, num(trait, 'grid')) }
    }
  } else if (memory.letGo !== 1) to = nudge(world, copy, trait)
  const direction = word(trait, 'direction')
  if (direction === 'leftRight') to.y = copy.y
  if (direction === 'upDown') to.x = copy.x
  const move = { dx: to.x - copy.x, dy: to.y - copy.y, dh: 0 }
  if (move.dx === 0 && move.dy === 0) return
  if (yes(trait, 'blockedBySolids')) {
    place(world, copy, sweep(world, copy, move, { mode: 'axes', ledges: false }), loose)
  } else place(world, copy, { x: onGrid(to.x), y: onGrid(to.y), height: copy.height }, loose)
}
const snap = (n: number, grid: number): number => (grid > 0 ? Math.floor(n / grid + 0.5) * grid : n)

/** By keyboard or gamepad: a square at a time along the tiles, Up being north. */
function nudge(world: World, copy: Copy, trait: Trait): { x: number; y: number } {
  const { memory } = trait
  const roles: Role[] = ['left', 'right', 'up', 'down']
  const held = roles.some((role) => holds(world, 0, role))
  const fresh = roles.some((role) => presses(world, 0, role))
  memory.repeat = held && !fresh ? (memory.repeat ?? 0) + 1 : 0
  const again = memory.repeat - REPEAT_AFTER
  if (!fresh && (again < 0 || again % REPEAT_EVERY !== 0)) return { x: copy.x, y: copy.y }
  const active = (role: Role) => Number(fresh ? presses(world, 0, role) : holds(world, 0, role))
  const grid = num(trait, 'grid')
  const by = grid > 0 ? grid : NUDGE
  const across = active('right') - active('left')
  const down = active('down') - active('up')
  return {
    x: across === 0 ? copy.x : snap(copy.x, grid) + across * by,
    y: down === 0 ? copy.y : snap(copy.y, grid) + down * by,
  }
}

/** The end of phase 3, when everything has moved. */
export function settleDrag(world: World, copy: Copy): void {
  const trait = traitOf(copy, 'draggable')
  if (!trait?.on || !isHeldNow(copy)) return
  const { memory } = trait
  const may = canDrop(world, copy, trait)
  trait.readings.canDrop = may && memory.letGo !== 1
  if (memory.letGo !== 1) return
  trait.readings.isHeld = false
  if (may) raise(world, 'draggable.isDropped', copy)
  else {
    copy.x = memory.fromX ?? copy.x
    copy.y = memory.fromY ?? copy.y
    copy.height = memory.fromHeight ?? copy.height
    copy.snap = true
    raise(world, 'draggable.goesBack', copy)
  }
  trait.memory = { held: 0 }
}
function canDrop(world: World, copy: Copy, trait: Trait): boolean {
  const [notOn, only] = [word(trait, 'notOn'), word(trait, 'returnUnlessOn')]
  if (notOn !== 'off' && overlapping(world, copy, notOn).length > 0) return false
  return only === 'off' || overlapping(world, copy, only).length > 0
}
