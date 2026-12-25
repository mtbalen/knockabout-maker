// Walking in any direction on the plane.
import { cos, direction, hop, sin, toSteps, traitOf, wasPressed } from '../core/index.ts'
import {
  type Copy,
  countPress,
  isOnGroundPlane,
  lengthOf,
  type Mover,
  num,
  playerOf,
  presses,
  pushOf,
  RATE,
  slide,
  type Trait,
  type World,
  wish,
  word,
  yes,
} from './common.ts'

/** Spec 03 section 7: the walker's jump buffer. */
const HOP_BUFFER = 0.1
const ROOT_HALF = Math.sqrt(0.5)
/** The eight directions, as steps across and down. */
const EIGHT = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const

// Memory: `upDown` is 1 if the last key pressed was Up or Down. `press` counts down after a press to hop.
export const topDownMover: Readonly<Mover> = {
  aim(world, copy, trait) {
    const control = word(trait, 'hopControl')
    countPress(trait, control !== 'off' && wasPressed(world, control), toSteps(HOP_BUFFER))
    if ((trait.memory.press ?? 0) > 0 && !copy.falling && isOnGroundPlane(world, copy)) {
      hop(world, copy, num(trait, 'hopHeight'))
      trait.memory.press = 0
    }
    const way = wayOf(world, copy, trait)
    if (copy.steered) return wish(copy, copy.vx, copy.vy)
    const top = num(trait, 'topSpeed')
    const [toX, toY] = [way.x * top, way.y * top]
    const [speed, target] = [lengthOf(copy.vx, copy.vy), lengthOf(toX, toY)]
    const [up, slow] = [num(trait, 'speedUp'), num(trait, 'slowDown')]
    let rate = slow
    if (target > 0) {
      if (copy.vx * toX + copy.vy * toY < 0)
        rate = Math.max(up, slow) // Turning round.
      else if (speed <= target + 0.001) rate = up
    }
    const [dx, dy] = [toX - copy.vx, toY - copy.vy]
    const [far, by] = [lengthOf(dx, dy), rate / RATE]
    if (far <= by) {
      copy.vx = toX
      copy.vy = toY
    } else {
      copy.vx += (dx / far) * by
      copy.vy += (dy / far) * by
    }
    // It faces where it is told to go, at once.
    if (target > 0) wish(copy, toX, toY)
    else wish(copy, copy.vx, copy.vy)
  },
  move(world, copy, trait, dh, loose) {
    slide(world, copy, dh, loose, { edges: yes(trait, 'keepInside') ? edgesFor(copy) : [] })
  },
}

/** The scene's edges that hold it. Screen Wrap opens those it wraps, or the Copy could never leave. */
function edgesFor(copy: Copy): (0 | 90 | 180 | 270)[] {
  const wrap = traitOf(copy, 'screenWrap')
  const wraps = wrap?.on ? word(wrap, 'direction') : 'none'
  const edges: (0 | 90 | 180 | 270)[] = []
  if (wraps !== 'both' && wraps !== 'leftRight') edges.push(0, 180)
  if (wraps !== 'both' && wraps !== 'upDown') edges.push(90, 270)
  return edges
}

/** Where it is told to go, on the plane, at most 1 long. */
function wayOf(world: World, copy: Copy, trait: Trait): { x: number; y: number } {
  const player = playerOf(trait)
  if (player === 0) return { x: 0, y: 0 }
  const { memory } = trait
  if (presses(world, player, 'left') || presses(world, player, 'right')) memory.upDown = 0
  if (presses(world, player, 'up') || presses(world, player, 'down')) memory.upDown = 1
  const push = pushOf(world, player)
  const directions = word(trait, 'directions')
  let { x, y } = push
  if (directions === 'leftRight') y = 0
  if (directions === 'upDown') x = 0
  if (directions === 'four' && x !== 0 && y !== 0) {
    // Keys: the latest wins. A stick: the way it leans most.
    const [across, down] = [Math.abs(x), Math.abs(y)]
    const vertical = push.stick && across !== down ? down > across : memory.upDown === 1
    if (vertical) x = 0
    else y = 0
  }
  let strength = Math.min(1, lengthOf(x, y))
  if (strength === 0) return { x: 0, y: 0 }
  if (push.stick && directions === 'eight') {
    const [across, down] = EIGHT[Math.floor(direction(x, y) / 45 + 0.5) % 8] as (typeof EIGHT)[number]
    x = across
    y = down
  }
  if (!push.stick) strength = 1
  if (word(trait, 'arrowsFollow') === 'screen' && isOnGroundPlane(world, copy)) {
    // Up goes up the screen: 45 degrees anticlockwise on the ground.
    const [across, down] = [x, y]
    x = across + down
    y = down - across
  }
  return unit(x, y, strength)
}
/** Straight and diagonal ways come out exact, or the same in every direction. */
function unit(x: number, y: number, strength: number): { x: number; y: number } {
  if (x === 0 || y === 0) return { x: Math.sign(x) * strength, y: Math.sign(y) * strength }
  if (Math.abs(x) === Math.abs(y)) {
    return { x: Math.sign(x) * ROOT_HALF * strength, y: Math.sign(y) * ROOT_HALF * strength }
  }
  const angle = direction(x, y)
  return { x: cos(angle) * strength, y: sin(angle) * strength }
}
