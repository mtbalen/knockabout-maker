// Goes towards the nearest Copy of something, or away from it. Slides along Solids. Finds no routes.
import { cos, direction, findCopy, sin, turnBetween, wrapDegrees } from '../core/index.ts'
import {
  type Copy,
  isOf,
  lengthOf,
  type Mover,
  num,
  RATE,
  sameSpace,
  slide,
  type Trait,
  type World,
  wish,
  word,
} from './common.ts'

/** Steps between two looks round for a nearer one. */
const LOOK_AGAIN = 10

// Memory: `target` is a serial, or 0 for none. `look` counts down to the next look round. `heading` is in degrees.
export const chaser: Readonly<Mover> = {
  begin(_world, copy, trait) {
    trait.memory.heading = lengthOf(copy.vx, copy.vy) > 0 ? direction(copy.vx, copy.vy) : copy.direction
  },
  aim(world, copy, trait) {
    // A launch is overruled: its own heading counts from the next step.
    const { memory } = trait
    const target = follow(world, copy, trait)
    trait.readings.seesTarget = target !== null
    copy.vx = 0
    copy.vy = 0
    if (target) {
      const away = word(trait, 'mode') === 'away'
      const [dx, dy] = [target.x - copy.x, target.y - copy.y]
      const left = lengthOf(dx, dy) - num(trait, 'stopWithin')
      let speed = num(trait, 'speed')
      // Never past the point where it should stop.
      if (!away) speed = Math.max(0, Math.min(speed, left * RATE))
      if (speed > 0) {
        let heading = copy.direction
        if (dx !== 0 || dy !== 0) heading = away ? direction(-dx, -dy) : direction(dx, dy)
        heading = turned(memory.heading ?? heading, heading, num(trait, 'turningLimit') / RATE)
        memory.heading = heading
        copy.vx = cos(heading) * speed
        copy.vy = sin(heading) * speed
      }
    }
    wish(copy, copy.vx, copy.vy)
  },
  move(world, copy, _trait, dh, loose) {
    slide(world, copy, dh, loose)
  },
}

/** From one heading towards another by at most `limit` degrees. 0 is no limit. */
function turned(from: number, to: number, limit: number): number {
  if (limit === 0 || turnBetween(from, to) <= limit) return to
  return wrapDegrees(from + (wrapDegrees(to - from) <= 180 ? limit : -limit))
}

function follow(world: World, copy: Copy, trait: Trait): Copy | null {
  const { memory } = trait
  const ref = word(trait, 'target')
  const now = memory.target ? findCopy(world, memory.target) : null
  memory.look = (memory.look ?? 0) - 1
  if (now && !now.removed && isOf(world, now, ref) && memory.look > 0) return now
  // Nothing to follow: looking again can wait too, unless something was just lost.
  if (!now && memory.target === 0 && memory.look > 0) return null
  memory.look = LOOK_AGAIN
  const best = nearest(world, copy, ref, num(trait, 'range'))
  memory.target = best?.serial ?? 0
  return best
}
/** By serial, so that the lowest wins a tie. Heights do not count. */
function nearest(world: World, copy: Copy, ref: string, range: number): Copy | null {
  let best: Copy | null = null
  let least = range === 0 ? Number.POSITIVE_INFINITY : range * range
  for (const other of world.copies) {
    if (other === copy || other.removed || !isOf(world, other, ref)) continue
    const [dx, dy] = [other.x - copy.x, other.y - copy.y]
    const far = dx * dx + dy * dy
    // Within includes the exact distance.
    if ((best ? far < least : far <= least) && sameSpace(world, copy, other)) {
      best = other
      least = far
    }
  }
  return best
}
