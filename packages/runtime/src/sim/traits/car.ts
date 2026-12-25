// Drives, steers, grips and slides: spec 09. Cars push each other apart in sim/collision/cars.ts.
import { toGround } from '../../view/index.ts'
import { sweep } from '../collision/index.ts'
import {
  clamp,
  cos,
  direction,
  isHeld,
  layerOf,
  onGrid,
  raise,
  sin,
  traitOf,
  turnFor,
  viewOf,
  wrapDegrees,
} from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  endAir,
  holds,
  lengthOf,
  type Mover,
  num,
  playerOf,
  pushOf,
  RATE,
  type Trait,
  toward,
  type World,
  wish,
  word,
  yes,
} from './common.ts'

/** Seconds in a step. Sums are done in the order of the prototype's, so that both give the same bits. */
const DT = 1 / RATE
/** Full lock, a second. From straight ahead that is 0.1 s. */
const STEERING = 10
/** Degrees a second that a wall turns the nose. */
const ALONG_WALL = 300
/** A nose this many degrees or more off the wall is not helped: it has met it head on. */
const HEAD_ON = 80
/** On slow ground, at least this part of the brakes holds back a Car that is over its limit. */
const DRAG = 0.7
/** px/s along an axis. */
const HARD = 80
const SLIDING = 40
const REVERSING = -5
/** A computer driver that moves less than this, squared, in a step is getting nowhere. */
const NOWHERE = 0.25 * 0.25
const STUCK = 40
const BACK_AWAY = 36

type CarState = NonNullable<Copy['car']>
type Pushed = { angle: number; power: number }
/** What the driver wants: the wheel from -1 to 1, a speed, and how fast to get to it, in px/s². */
interface Wanted {
  wheel: number
  speed: number
  rate: number
  pointing: boolean
}

/** The turn from one direction to another, from -180 to 180. */
const signed = (from: number, to: number): number => {
  const turn = wrapDegrees(to - from)
  return turn > 180 ? turn - 360 : turn
}
const part = (n: number): number => clamp(n, 0, 1)

export const car: Readonly<Mover> = {
  aim(world, copy, trait) {
    const state = copy.car as CarState
    const [cameX, cameY] = [copy.x - state.lastX, copy.y - state.lastY]
    state.lastX = copy.x
    state.lastY = copy.y
    if (playerOf(trait) !== 0) {
      state.stuck = 0
      state.backing = 0
    }
    if (!copy.steered) {
      let forward = copy.vx * cos(state.heading) + copy.vy * sin(state.heading)
      const wanted = wants(world, copy, trait, forward, cameX * cameX + cameY * cameY < NOWHERE)
      steer(copy, trait, wanted, forward, slides(world, trait))
      if (!copy.falling) {
        const [fx, fy] = [cos(state.heading), sin(state.heading)]
        const grip = (num(trait, 'grip') * num(trait, 'gripHere')) / 100
        const held = slides(world, trait) ? num(trait, 'slideGrip') / 100 : 1
        forward = toward(copy.vx * fx + copy.vy * fy, wanted.speed, wanted.rate * DT)
        const across = toward(copy.vy * fx - copy.vx * fy, 0, grip * held * DT)
        copy.vx = forward * fx - across * fy
        copy.vy = forward * fy + across * fx
      }
    }
    wish(copy, copy.vx, copy.vy)
  },
  move(world, copy, trait, dh, loose) {
    const state = copy.car as CarState
    const { vx, vy, falling } = copy
    const result = sweep(world, copy, { dx: vx * DT, dy: vy * DT, dh }, { mode: 'axes' })
    const across = result.hits.some(({ side }) => side === 0 || side === 180)
    const down = result.hits.some(({ side }) => side === 90 || side === 270)
    const kept = num(trait, 'bounce') / 100
    if (across) copy.vx *= -kept
    if (down) copy.vy *= -kept
    if ((across || down) && !falling) {
      const [fx, fy] = [cos(state.heading), sin(state.heading)]
      // The nose is helped along the wall. In a corner the second axis has the say.
      const wall = down ? (fx < 0 ? 180 : 0) : fy < 0 ? 270 : 90
      const turn = signed(state.heading, wall)
      if (vx * fx + vy * fy > 0 && Math.abs(turn) < HEAD_ON) {
        const most = ALONG_WALL * DT
        state.heading = wrapDegrees(state.heading + clamp(turn, -most, most))
      }
    }
    copy.angle = turnFor(world, copy, state.heading)
    if ((across && Math.abs(vx) >= HARD) || (down && Math.abs(vy) >= HARD)) raise(world, 'car.hitsHard', copy)
    place(world, copy, result, loose)
    endAir(world, copy, result, dh)
  },
}

/** The slide control. `action1` and `action2` are the buttons of whoever controls the Car. Nothing holds `off`. */
function slides(world: World, trait: Trait): boolean {
  const control = word(trait, 'slideControl')
  if (control !== 'action1' && control !== 'action2') return isHeld(world, control)
  const player = playerOf(trait)
  return player !== 0 && holds(world, player, control)
}

// ---- What the driver wants

function wants(world: World, copy: Copy, trait: Trait, forward: number, nowhere: boolean): Wanted {
  const state = copy.car as CarState
  const wanted = state.drive
    ? driven(state, trait, state.drive, forward, nowhere)
    : played(world, copy, trait, forward)
  // Slow ground drags. It does not stop a Car dead.
  if (forward > limitOf(trait)) wanted.rate = Math.max(wanted.rate, num(trait, 'brake') * DRAG)
  return wanted
}
const limitOf = (trait: Trait): number => (num(trait, 'topSpeed') * num(trait, 'speedHere')) / 100

/** By a rule, in place of keys and stick. Only a Car controlled by rules backs out of trouble by itself. */
function driven(state: CarState, trait: Trait, drive: Pushed, forward: number, nowhere: boolean): Wanted {
  const to = { angle: drive.angle, power: drive.power / 100 }
  if (playerOf(trait) !== 0) return pointed(state, trait, to, forward)
  if (state.backing > 0) state.backing--
  else {
    state.stuck = nowhere && to.power > 0 ? state.stuck + 1 : Math.max(0, state.stuck - 1)
    if (state.stuck >= STUCK) {
      state.stuck = 0
      state.backing = BACK_AWAY
    }
  }
  if (state.backing === 0) return pointed(state, trait, to, forward)
  const wheel = signed(state.heading, to.angle) < 0 ? 1 : -1
  return { wheel, speed: -num(trait, 'reverseSpeed'), rate: num(trait, 'speedUp'), pointing: to.power > 0 }
}

function played(world: World, copy: Copy, trait: Trait, forward: number): Wanted {
  const player = playerOf(trait)
  if (player === 0) return wheeled(trait, 0, 0, forward)
  const push = pushOf(world, player)
  const steering = word(trait, 'steering')
  if (steering === 'point' || (steering === 'automatic' && push.stick)) {
    const power = Math.min(1, lengthOf(push.x, push.y))
    if (power > 0) {
      // Along a road as it is drawn, whatever the view.
      const layer = layerOf(world, copy)
      const way = layer ? toGround(viewOf(world, layer), push, 0) : push
      return pointed(copy.car as CarState, trait, { angle: direction(way.x, way.y), power }, forward)
    }
    push.x = 0
    push.y = 0
  }
  const go = push.y === 0 && yes(trait, 'goesByItself') ? 1 : -push.y
  return wheeled(trait, push.x, go, forward)
}

/** From the driver's seat. `go` is from -1, brake and reverse, to 1. */
function wheeled(trait: Trait, wheel: number, go: number, forward: number): Wanted {
  const wanted = { wheel, speed: 0, rate: num(trait, 'slowDown'), pointing: false }
  if (go > 0) {
    wanted.speed = limitOf(trait) * go
    wanted.rate = num(trait, forward < 0 ? 'brake' : 'speedUp')
  } else if (go < 0) {
    if (forward > 0) wanted.rate = num(trait, 'brake')
    else {
      wanted.speed = num(trait, 'reverseSpeed') * go
      wanted.rate = num(trait, 'speedUp')
    }
  }
  return wanted
}

/** Towards a direction. Power is from 0 to 1. */
function pointed(state: CarState, trait: Trait, { angle, power }: Pushed, forward: number): Wanted {
  if (power === 0) return wheeled(trait, 0, 0, forward)
  const turn = signed(state.heading, angle)
  const off = Math.abs(turn)
  // It lifts off for a corner.
  const speed = limitOf(trait) * power * (1 - 0.6 * part((off - 30) / 90))
  const rate = num(trait, forward < speed ? 'speedUp' : off > 30 ? 'brake' : 'slowDown')
  return { wheel: clamp(turn / 30, -1, 1), speed, rate, pointing: true }
}

// ---- What the Car does

/** Turns the wheel, and with it the nose. */
function steer(copy: Copy, trait: Trait, wanted: Wanted, forward: number, sliding: boolean): void {
  const state = copy.car as CarState
  state.steer = toward(state.steer, wanted.wheel, STEERING * DT)
  if (copy.falling) return
  const top = num(trait, 'topSpeed')
  const speed = Math.abs(forward)
  // A Car that stands still does not turn, unless it is told which way to point.
  let bite = top > 0 ? part(speed / (0.3 * top)) : 0
  if (wanted.pointing) bite = Math.max(bite, 0.4)
  let turn = num(trait, 'turnRate') * (1 - 0.35 * (top > 0 ? part(speed / top) : 0)) * (sliding ? 1.35 : 1)
  if (forward >= 0 && lengthOf(copy.vx, copy.vy) >= 20) {
    // Past 30 degrees of slide the nose turns less, so a slide does not become a spin.
    const slip = Math.abs(signed(state.heading, direction(copy.vx, copy.vy)))
    turn *= 1 - 0.8 * part((slip - 30) / 30)
  }
  const back = forward < 0 && (!wanted.pointing || state.backing > 0) ? -1 : 1
  state.heading = wrapDegrees(state.heading + state.steer * turn * bite * back * DT)
}

/** For rules, once every Car has moved and been bumped. */
export function readCar(copy: Copy): void {
  const trait = traitOf(copy, 'car')
  if (!copy.car || !trait?.on) return
  const { heading } = copy.car
  const [fx, fy] = [cos(heading), sin(heading)]
  const forwardSpeed = onGrid(copy.vx * fx + copy.vy * fy)
  const sliding = Math.abs(onGrid(copy.vy * fx - copy.vx * fy))
  trait.readings = {
    heading,
    forwardSpeed,
    sliding,
    isSliding: sliding > SLIDING,
    isReversing: forwardSpeed < REVERSING,
  }
}
