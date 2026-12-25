// Side-on running and jumping. Flat scenes only: elsewhere sim/core never lets it be on.
import { type SweepOptions, sweep } from '../collision/index.ts'
import { GRID, type Obstacle, raise, sceneOf, toSteps } from '../core/index.ts'
import { place } from './carry.ts'
import {
  type Copy,
  countPress,
  holds,
  isOn,
  type Mover,
  num,
  playerOf,
  presses,
  pushOf,
  RATE,
  sameSpace,
  spaceTaken,
  stopAt,
  type Trait,
  toward,
  type World,
  wish,
  word,
  yes,
} from './common.ts'

// Memory:
//   air       steps that have ended in the air since it last stood on something
//   press     counts down after a press of Jump
//   rising    1 while letting go of Jump can still cut the jump short
//   extra     jumps made in the air
//   way       1 or -1: where a patrol is going. `stands` is 1 where there is no room for it
//   dropping  1 while it falls through a ledge, whose top is at `through`. `ledge` is its serial, or 0 for tiles

const JUMPED = 1_000_000
const PROBE = 2

export const platformWalker: Readonly<Mover> = {
  begin(world, copy, trait) {
    // Placed on a floor: it stands there from the start, so it can jump at once and does not "land".
    const { hits } = sweep(world, copy, { dx: 0, dy: 1 / GRID, dh: 0 }, { mode: 'axes', probe: true })
    copy.support = hits.find((hit) => hit.side === 90)?.what ?? null
    trait.memory.air = copy.support ? 0 : JUMPED
    trait.memory.way = copy.direction > 90 && copy.direction < 270 ? -1 : 1
    lookAhead(world, copy, trait)
  },

  aim(world, copy, trait) {
    const { memory } = trait
    const player = playerOf(trait)
    const asked = trait.requests.includes('jump')
    countPress(trait, player !== 0 && presses(world, player, 'action1'), toSteps(num(trait, 'jumpBuffer')))
    if (copy.steered) {
      // In full for one step. What was a jump is one no longer.
      memory.rising = 0
      if (copy.vy < 0) leaveGround(copy, trait)
      wish(copy, copy.vx, 0)
      if (asked) jump(world, copy, trait, false)
      return
    }
    run(world, copy, trait)
    const pressed = (memory.press ?? 0) > 0
    if (memory.rising === 1 && copy.vy < 0 && !(player !== 0 && holds(world, player, 'action1'))) {
      if (yes(trait, 'shortHop')) copy.vy *= 0.45
      memory.rising = 0
    }
    if (asked) return jump(world, copy, trait, false)
    if (!pressed || player === 0) return
    const canJump = copy.support !== null || (memory.air ?? 0) <= toSteps(num(trait, 'coyoteTime'))
    if (canJump) {
      if (holds(world, player, 'down') && dropThrough(world, copy, trait)) return
      jump(world, copy, trait, true)
    } else if ((memory.extra ?? 0) < num(trait, 'extraJumps')) {
      memory.extra = (memory.extra ?? 0) + 1
      jump(world, copy, trait, true)
    }
  },

  move(world, copy, trait, _dh, loose) {
    const { memory } = trait
    const wasInAir = copy.support === null
    const before = copy.vy
    // Launched along the floor, it presses on it by the least there is, so that it still stands there.
    let down = before === 0 && copy.support ? 1 / GRID : before / RATE
    if (!copy.steered) {
      copy.vy = fall(before, num(trait, 'gravity') / RATE, num(trait, 'fallSpeed'))
      down = (before + copy.vy) / 2 / RATE
    }
    const options: SweepOptions = { mode: 'axes' }
    if (memory.dropping === 1) options.ignore = ledgesAt(world, copy, trait)
    const result = sweep(world, copy, { dx: copy.vx / RATE, dy: down, dh: 0 }, options)
    place(world, copy, result, loose)
    copy.support = null
    for (const { side, what } of result.hits) {
      if (side === 90) copy.support = what
      if ((side === 0 && memory.way === 1) || (side === 180 && memory.way === -1)) turnBack(trait)
      stopAt(copy, side)
    }
    if (memory.dropping === 1) {
      const body = spaceTaken(world, copy)
      const top = memory.through ?? 0
      // A ledge that sinks may at first be faster than the fall.
      if (body.y0 >= top || (copy.vy < 0 && body.y1 <= top)) memory.dropping = 0
    }
    if (copy.support) {
      if (wasInAir) raise(world, 'platformWalker.lands', copy)
      memory.air = 0
      memory.extra = 0
      memory.rising = 0
    } else memory.air = Math.min(JUMPED, (memory.air ?? 0) + 1)
    lookAhead(world, copy, trait)
  },
}

/** Speed after one step of gravity. Faster than it may fall, as after a launch, it slows down and is not cut. */
function fall(speed: number, gravity: number, fastest: number): number {
  return speed > fastest ? Math.max(fastest, speed - gravity) : Math.min(fastest, speed + gravity)
}

function run(world: World, copy: Copy, trait: Trait): void {
  const player = playerOf(trait)
  const patrols = word(trait, 'controlledBy') === 'patrol'
  let way = 0
  if (player !== 0) way = pushOf(world, player).x
  else if (patrols) way = patrol(trait)
  const grip = copy.support ? 1 : num(trait, 'airControl')
  const [up, slow] = [num(trait, 'speedUp'), num(trait, 'slowDown')]
  const target = way * num(trait, 'topSpeed')
  let rate = slow
  if (target !== 0) {
    if (target * copy.vx < 0)
      rate = Math.max(up, slow) // Turning round.
    else if (Math.abs(copy.vx) <= Math.abs(target)) rate = up
  }
  copy.vx = toward(copy.vx, target, (rate * grip) / RATE)
  // It faces where it is told to go, at once, even while it still slides the other way.
  wish(copy, target !== 0 ? target : copy.vx, 0)
}

function turnBack(trait: Trait): void {
  trait.memory.way = trait.memory.way === -1 ? 1 : -1
}
/** Forward, or not at all on something too narrow to walk on. */
const patrol = (trait: Trait): number => (trait.memory.stands === 1 ? 0 : trait.memory.way === -1 ? -1 : 1)
/** After each move: is there floor for the next one? It turns before its front foot passes an edge. */
function lookAhead(world: World, copy: Copy, trait: Trait): void {
  const { memory } = trait
  memory.stands = 0
  if (word(trait, 'controlledBy') !== 'patrol' || !copy.support || !yes(trait, 'turnAtEdges')) return
  const way = memory.way === -1 ? -1 : 1
  if (groundAhead(world, copy, trait, way)) return
  copy.vx = 0
  if (groundAhead(world, copy, trait, -way)) memory.way = -way
  else memory.stands = 1
}
function groundAhead(world: World, copy: Copy, trait: Trait, way: number): boolean {
  const { x0, x1 } = spaceTaken(world, copy)
  // Its whole box, moved so that only what lies beyond its front counts. A wall there stops the box: that is ground.
  // The next step is counted in, with the speed it may gain.
  const step = (Math.abs(copy.vx) + num(trait, 'speedUp') / RATE) / RATE
  const move = { dx: way * (x1 - x0 + step), dy: PROBE, dh: 0 }
  return sweep(world, copy, move, { mode: 'axes', probe: true }).hits.some((hit) => hit.side === 90)
}

function leaveGround(copy: Copy, trait: Trait): void {
  copy.support = null
  trait.memory.air = JUMPED // No late jump after a jump.
  trait.memory.press = 0
}
/** `cut`: may letting go of Jump shorten it? */
function jump(world: World, copy: Copy, trait: Trait, cut: boolean): void {
  copy.vy = -Math.sqrt(2 * num(trait, 'gravity') * num(trait, 'jumpHeight'))
  leaveGround(copy, trait)
  trait.memory.rising = cut ? 1 : 0
  trait.memory.dropping = 0
  raise(world, 'platformWalker.jumps', copy)
}

// ---- Dropping through a ledge

function ledgeCopy(world: World, serial: number): Copy | null {
  const copy = world.copies.find((other) => other.serial === serial)
  return copy && !copy.removed && isOn(copy, 'oneWayLedge') ? copy : null
}
/** Down and Jump on a ledge. False if it stands on anything else, or the ledge does not allow it. */
function dropThrough(world: World, copy: Copy, trait: Trait): boolean {
  const { support } = copy
  if (support?.kind === 'copy') {
    const ledge = ledgeCopy(world, support.serial)
    if (!ledge?.traits.some((other) => other.type === 'oneWayLedge' && yes(other, 'dropThrough')))
      return false
  } else if (support?.kind !== 'tile' || !isLedgeTile(world, copy)) return false
  trait.memory.ledge = support.kind === 'copy' ? support.serial : 0
  trait.memory.through = spaceTaken(world, copy).y1
  trait.memory.dropping = 1
  leaveGround(copy, trait)
  copy.vy = 0
  return true
}
/** A tile it can fall through does not stop it when ledges are left out. */
function isLedgeTile(world: World, copy: Copy): boolean {
  const down = { dx: 0, dy: 1 / GRID, dh: 0 }
  const { hits } = sweep(world, copy, down, { mode: 'axes', probe: true, ledges: false })
  return !hits.some((hit) => hit.side === 90)
}
/** Every ledge that is level with the one it drops through, near enough to matter. Others still stop it. */
function ledgesAt(world: World, copy: Copy, trait: Trait): Obstacle[] {
  const moving = ledgeCopy(world, trait.memory.ledge ?? 0)
  if (moving) trait.memory.through = spaceTaken(world, moving).y0
  const top = trait.memory.through ?? 0
  const body = spaceTaken(world, copy)
  const reach = Math.abs(copy.vx) / RATE
  const out: Obstacle[] = []
  for (const other of world.copies) {
    if (other.removed || !isOn(other, 'oneWayLedge') || !sameSpace(world, copy, other)) continue
    if (spaceTaken(world, other).y0 === top) out.push({ kind: 'copy', serial: other.serial })
  }
  const { view, layers } = sceneOf(world)
  const row = top / view.tile.height
  if (!Number.isInteger(row)) return out
  const first = Math.floor((body.x0 - reach) / view.tile.width)
  const last = Math.floor((body.x1 + reach) / view.tile.width)
  for (const { id, tiles } of layers) {
    for (let column = Math.max(0, first); tiles && column <= Math.min(last, tiles.columns - 1); column++) {
      out.push({ kind: 'tile', layer: id, column, row, at: 0 })
      for (const [c, r, at] of tiles.blocks ?? []) {
        if (c === column && r === row && at !== 0) out.push({ kind: 'tile', layer: id, column, row, at })
      }
    }
  }
  return out
}
