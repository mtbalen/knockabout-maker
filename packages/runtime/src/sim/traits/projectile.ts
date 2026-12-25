// Shots, bolts and thrown things.
import { sweep } from '../collision/index.ts'
import { areaOf, FALL, isOutside, onGrid, raise, removeAtEnd, toSteps, wayOf } from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  isOnGroundPlane,
  land,
  type Mover,
  num,
  RATE,
  spaceTaken,
  type Trait,
  type World,
  wish,
  word,
  yes,
} from './common.ts'
import { changeSpeed, fly, remember, takeOff } from './flight.ts'

/** How far outside the scene it is forgotten. */
const LOST = 64

// Memory: `speed` and `way` as in Bouncer. `aimed` is the direction setting as last seen, or -1 for "angle". `life`
// counts its steps. `stuck` is 1 when it has stopped in something Solid.
export const projectile: Readonly<Mover> = {
  begin(world, copy, trait) {
    takeOff(copy, trait, () => angleOf(world, copy, trait))
    trait.memory.aimed = aimOf(trait)
    trait.memory.life = 0
  },
  aim(world, copy, trait) {
    const { memory } = trait
    if (copy.steered) memory.stuck = 0
    if (memory.stuck !== 1) {
      changeSpeed(copy, trait)
      if (memory.aimed !== aimOf(trait) && !copy.steered)
        fly(copy, angleOf(world, copy, trait), num(trait, 'speed'))
    }
    memory.aimed = aimOf(trait)
    const lifetime = num(trait, 'lifetime')
    memory.life = (memory.life ?? 0) + 1
    if (lifetime > 0 && memory.life >= toSteps(lifetime, 1)) removeAtEnd(world, copy, 'projectile')
  },
  move(world, copy, trait, dh, loose) {
    if (trait.memory.stuck === 1 || leaveMaker(world, copy, trait, loose)) return
    const gravity = num(trait, 'gravity')
    const onGround = isOnGroundPlane(world, copy)
    const falls = onGround && gravity !== 0
    const step = { dx: copy.vx / RATE, dy: copy.vy / RATE, dh }
    if (falls) {
      // Its own gravity, in place of a hop's.
      if (copy.falling) copy.vh += FALL / RATE
      copy.falling = false
      step.dh = (copy.vh - gravity / RATE / 2) / RATE
      copy.vh -= gravity / RATE
    } else if (gravity !== 0) {
      step.dy = (copy.vy + gravity / RATE / 2) / RATE
      copy.vy += gravity / RATE
    }
    wish(copy, copy.vx, copy.vy)
    remember(copy, trait)
    if (step.dx !== 0 || step.dy !== 0 || step.dh !== 0) fling(world, copy, trait, step, falls, loose)
    if (yes(trait, 'removeOutside') && isOutside(spaceTaken(world, copy), areaOf(world, copy), 'any', LOST)) {
      removeAtEnd(world, copy, 'projectile')
    }
  },
}

const aimOf = (trait: Trait): number => {
  const { direction } = trait.settings
  return typeof direction === 'number' ? direction : -1
}
function angleOf(world: World, copy: Copy, trait: Trait): number {
  const { direction } = trait.settings
  return typeof direction === 'number' ? direction : wayOf(world, copy, copy.angle)
}

function fling(
  world: World,
  copy: Copy,
  trait: Trait,
  step: { dx: number; dy: number; dh: number },
  falls: boolean,
  loose: readonly Copy[],
): void {
  const passes = word(trait, 'onSolid') === 'passThrough'
  const result = sweep(world, copy, step, {
    mode: 'path',
    ledges: num(trait, 'gravity') > 0 && !falls,
    probe: passes,
  })
  const ground = result.hits.some((hit) => hit.what.kind === 'edge')
  // A hop that ends is a landing, not a hit.
  const under = falls ? undefined : result.hits.find((each) => each.side === 'lower')
  const hit = result.hits.some((each) => each !== under)
  if (passes) {
    // One hit for each thing it enters. While it is inside something, the next tile of the same wall is no news.
    // Nor is the ground, once it slides along it.
    const news = result.inside.length === 0 && (!ground || copy.height > 0)
    if (hit && news) raise(world, 'projectile.hitsSolid', copy)
    const height = Math.max(0, onGrid(copy.height + step.dh))
    place(world, copy, { x: onGrid(copy.x + step.dx), y: onGrid(copy.y + step.dy), height }, loose)
    if (height === 0 && step.dh < 0) {
      if (falls) copy.vh = 0
      else if (under) land(world, copy, under.what)
    }
    return
  }
  place(world, copy, result, loose)
  if (under) land(world, copy, under.what)
  if (hit) end(world, copy, trait)
}
/**
 * Before its first move: is anything Solid between the Copy it was made at and where it was put? Else a muzzle inside a
 * crate, or beyond a thin wall, would shoot through it. The maker never stops it, nor does what is around the maker:
 * a gun in a wall can shoot out. True if it ends there.
 */
function leaveMaker(world: World, copy: Copy, trait: Trait, loose: readonly Copy[]): boolean {
  const { madeAt, home, x, y, height } = copy
  // If a rule has moved it since, it did not come from there.
  if (!madeAt || x !== home.x || y !== home.y) return false
  copy.x = madeAt.x
  copy.y = madeAt.y
  const passes = word(trait, 'onSolid') === 'passThrough'
  const way = { dx: x - madeAt.x, dy: y - madeAt.y, dh: 0 }
  const result = sweep(world, copy, way, {
    mode: 'path',
    ledges: false,
    probe: passes,
    ignore: [{ kind: 'copy', serial: madeAt.maker }],
  })
  const hit = result.hits.length > 0
  const stops = hit && !passes
  place(world, copy, stops ? result : { x, y, height }, loose)
  if (stops) end(world, copy, trait)
  else if (hit) raise(world, 'projectile.hitsSolid', copy)
  return stops
}
/** It has hit something Solid that it does not pass through. */
function end(world: World, copy: Copy, trait: Trait): void {
  raise(world, 'projectile.hitsSolid', copy)
  copy.vx = 0
  copy.vy = 0
  copy.vh = 0
  copy.falling = false
  trait.memory.stuck = 1
  if (word(trait, 'onSolid') === 'remove') removeAtEnd(world, copy, 'projectile')
}
