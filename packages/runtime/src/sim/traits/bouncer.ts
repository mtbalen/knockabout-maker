// Flies, rolls and rebounds.
import { type SweepOptions, sweep } from '../collision/index.ts'
import { chance, direction, FALL, type ObstacleSide, raise } from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  isOnGroundPlane,
  land,
  lengthOf,
  type Mover,
  num,
  RATE,
  type Trait,
  type World,
  wish,
  yes,
} from './common.ts'
import { changeSpeed, fly, remember, takeOff } from './flight.ts'

const REBOUNDS = 4
const FLAT = 10
/** A rebound that adds speed may not do so for ever. */
const FASTEST = 100_000

// Memory: `speed` is the setting as last seen. `way` is where it last went, in degrees.
export const bouncer: Readonly<Mover> = {
  begin(world, copy, trait) {
    takeOff(copy, trait, () => startAngle(world, trait))
  },
  aim(_world, copy, trait) {
    changeSpeed(copy, trait)
    const slow = num(trait, 'slowDown') / RATE
    if (slow > 0 && !copy.steered) {
      const speed = lengthOf(copy.vx, copy.vy)
      const kept = speed > slow ? (speed - slow) / speed : 0
      copy.vx *= kept
      copy.vy *= kept
    }
  },
  move(world, copy, trait, _dh, loose) {
    const own = num(trait, 'gravity')
    const onGround = isOnGroundPlane(world, copy)
    const pull = { y: onGround ? 0 : own, h: 0 }
    // Its own gravity bounces off the ground. A hop never does: it lands.
    const bounces = onGround && own !== 0
    if (bounces) pull.h = -own
    else if (copy.falling) pull.h = -FALL
    // fallStep() has already counted this step's gravity into vh. Here it is counted along the way.
    if (copy.falling) copy.vh += FALL / RATE
    if (bounces) copy.falling = false
    const options: SweepOptions = { mode: 'path', edges: edgesOf(trait), ledges: pull.y > 0 }
    const edges = new Set<ObstacleSide>()
    let rebounded = false
    let left = 1 / RATE

    for (let i = 0; i < REBOUNDS && left > 0; i++) {
      const from = { x: copy.x, y: copy.y, height: copy.height }
      const move = {
        dx: copy.vx * left,
        dy: (copy.vy + (pull.y * left) / 2) * left,
        dh: (copy.vh + (pull.h * left) / 2) * left,
      }
      if (move.dx === 0 && move.dy === 0 && move.dh === 0) break
      const { hits, ...to } = sweep(world, copy, move, options)
      place(world, copy, to, loose)
      const part = hits.length === 0 ? 1 : partOf(move, from, copy)
      const time = left * part
      copy.vy = speedAfter(copy.vy, pull.y, time, copy.y - from.y, hits.some(isUpright))
      copy.vh = speedAfter(copy.vh, pull.h, time, copy.height - from.height, hits.some(isLevel))
      left -= time
      if (hits.length === 0) break

      let struck = false
      for (const { side, what } of hits) {
        if ((side === 'lower' || side === 'higher') && !bounces) {
          // The end of a hop, or its head against something. Along the ground nothing changes.
          if (side === 'lower') land(world, copy, what)
          else copy.vh = 0
          if (side === 'lower') pull.h = 0
          continue
        }
        if (rests(copy, side, pull)) continue
        struck = true
        reflect(copy, side)
        if (what.kind === 'edge' && typeof side === 'number') edges.add(side)
      }
      if (struck) {
        rebounded = true
        loseEnergy(copy, num(trait, 'energyKept') / 100)
        if (yes(trait, 'avoidFlatAngles') && own === 0 && num(trait, 'slowDown') === 0) avoidFlat(copy)
      }
    }
    if (rebounded) raise(world, 'bouncer.rebounds', copy)
    for (const side of [0, 90, 180, 270] as const) {
      if (edges.has(side)) raise(world, 'bouncer.hitsEdge', copy, '', side)
    }
    remember(copy, trait)
    wish(copy, copy.vx, copy.vy)
  },
}

const isUpright = ({ side }: { side: ObstacleSide }) => side === 90 || side === 270
const isLevel = ({ side }: { side: ObstacleSide }) => side === 'lower' || side === 'higher'

function startAngle(world: World, trait: Trait): number {
  const { startAngle: angle } = trait.settings
  if (typeof angle === 'number') return angle
  const drawn = chance(world, 'traits')
  if (!yes(trait, 'avoidFlatAngles') || num(trait, 'slowDown') > 0) return drawn * 360
  const quarter = Math.floor(drawn * 4)
  return quarter * 90 + FLAT + (drawn * 4 - quarter) * (90 - 2 * FLAT)
}
function edgesOf(trait: Trait): (0 | 90 | 180 | 270)[] {
  const all = { edgeEast: 0, edgeSouth: 90, edgeWest: 180, edgeNorth: 270 } as const
  return (['edgeEast', 'edgeSouth', 'edgeWest', 'edgeNorth'] as const)
    .filter((name) => yes(trait, name))
    .map((name) => all[name])
}
/** How much of a move was made, by its longest part. */
function partOf(
  move: { dx: number; dy: number; dh: number },
  from: { x: number; y: number; height: number },
  to: { x: number; y: number; height: number },
): number {
  const parts: [number, number][] = [
    [move.dx, to.x - from.x],
    [move.dy, to.y - from.y],
    [move.dh, to.height - from.height],
  ]
  const [wanted, made] = parts.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a))
  return Math.max(0, Math.min(1, made / wanted))
}
/**
 * The speed along one axis after gravity has pulled for a time. At a hit it comes from the distance instead, as energy
 * does, so a ball that keeps all of it always comes back to the same height.
 */
function speedAfter(speed: number, pull: number, time: number, distance: number, hit: boolean): number {
  if (pull === 0) return speed
  const after = speed + pull * time
  if (!hit) return after
  const square = speed * speed + 2 * pull * distance
  return square > 0 ? Math.sqrt(square) * (after < 0 ? -1 : 1) : 0
}
/** Pressed on to the floor by gravity, with no more speed than one step of it gives: it lies still, or rolls. */
function rests(copy: Copy, side: ObstacleSide, pull: { y: number; h: number }): boolean {
  if ((side === 90 && pull.y > 0) || (side === 270 && pull.y < 0)) {
    if (Math.abs(copy.vy) > (Math.abs(pull.y) / RATE) * 1.01) return false
    copy.vy = 0
    pull.y = 0
    return true
  }
  if ((side === 'lower' && pull.h < 0) || (side === 'higher' && pull.h > 0)) {
    if (Math.abs(copy.vh) > (Math.abs(pull.h) / RATE) * 1.01) return false
    copy.vh = 0
    pull.h = 0
    return true
  }
  return false
}
function reflect(copy: Copy, side: ObstacleSide): void {
  if (side === 0) copy.vx = -Math.abs(copy.vx)
  else if (side === 180) copy.vx = Math.abs(copy.vx)
  else if (side === 90) copy.vy = -Math.abs(copy.vy)
  else if (side === 270) copy.vy = Math.abs(copy.vy)
  else if (side === 'lower') copy.vh = Math.abs(copy.vh)
  else copy.vh = -Math.abs(copy.vh)
}
function loseEnergy(copy: Copy, kept: number): void {
  copy.vx = Math.max(-FASTEST, Math.min(FASTEST, copy.vx * kept))
  copy.vy = Math.max(-FASTEST, Math.min(FASTEST, copy.vy * kept))
  copy.vh = Math.max(-FASTEST, Math.min(FASTEST, copy.vh * kept))
}
/** At least 10 degrees from both axes, in the quarter it is in. Exactly along an axis, it turns clockwise. */
function avoidFlat(copy: Copy): void {
  const speed = lengthOf(copy.vx, copy.vy)
  if (speed === 0) return
  const angle = direction(copy.vx, copy.vy)
  const quarter = Math.floor(angle / 90) * 90
  const rest = angle - quarter
  if (rest < FLAT) fly(copy, quarter + FLAT, speed)
  else if (rest > 90 - FLAT) fly(copy, quarter + 90 - FLAT, speed)
}
