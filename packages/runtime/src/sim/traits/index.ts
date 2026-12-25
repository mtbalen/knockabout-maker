// The traits: spec 03 sections 6 and 7. One file for each. sim/core/step.ts calls the functions below, so their names
// and signatures are fixed.
import type { TraitType } from '@knockabout/model'
import { type InputFrame, living, lookSpeedOf, report, setTrait } from '../core/index.ts'
import { bouncer } from './bouncer.ts'
import { car, readCar } from './car.ts'
import {
  checkSupport,
  clearSquashed,
  isCarrier,
  looseCopies,
  place,
  restIfPlaced,
  restMovedByRules,
  restPlacedCopies,
} from './carry.ts'
import { chaser } from './chaser.ts'
import {
  activeMover,
  type Copy,
  fallStep,
  isFlatScene,
  type Mover,
  onlyFall,
  type Trait,
  type World,
  wish,
} from './common.ts'
import { drag, handleDrags, isHeldNow, settleDrag } from './draggable.ts'
import { countTime, fadeIn } from './fades.ts'
import { updateHighlight } from './highlight.ts'
import { finishLook, moveCamera, rememberGround, updateFacing } from './late.ts'
import { pathFollower } from './path-follower.ts'
import { platformWalker } from './platform-walker.ts'
import { projectile } from './projectile.ts'
import { wrapCopy } from './screen-wrap.ts'
import { topDownMover } from './top-down-mover.ts'

export { checkTraits, type TraitProblem } from './check.ts'

const MOVERS: Readonly<Partial<Record<TraitType, Mover>>> = {
  platformWalker,
  topDownMover,
  projectile,
  bouncer,
  pathFollower,
  chaser,
  car,
}
const FAILURES = 3

/** A fault in one trait of one Copy never stops the game. After three steps in a row the trait is switched off. */
function guarded(world: World, copy: Copy, trait: Trait, run: () => void): void {
  try {
    run()
  } catch {
    // `broken`: it takes no further part in this step.
    trait.memory.broken = 1
    trait.memory.failed = (trait.memory.failed ?? 0) + 1
    report(world, 'traitFailed', 'error', copy)
    if (trait.memory.failed >= FAILURES) setTrait(world, copy, trait.type, false)
  }
}

/** Phase 1, in a scene's first step too. Who rests on what from the start. The highlight for keyboard and gamepad. Raises button.pressed, by pointer too. */
export function moveHighlight(world: World, _input: InputFrame): void {
  restPlacedCopies(world)
  updateHighlight(world)
  // Rules may ask about a Car in the first step, before it has moved.
  if (world.sceneStep === 0) for (const copy of living(world)) readCar(copy)
}

/** Phase 2. Each active trait sets its Copy's intended velocity. Fades raises fades.timeUp. */
export function setIntentions(world: World, _input: InputFrame): void {
  handleDrags(world)
  for (const copy of living(world)) {
    for (const trait of copy.traits) {
      if (!trait.on && Object.keys(trait.readings).length > 0) trait.readings = {}
    }
    countTime(world, copy)
    if (isHeldNow(copy)) continue
    const trait = activeMover(copy)
    const mover = trait && MOVERS[trait.type]
    if (!trait || !mover) {
      copy.vx = 0
      copy.vy = 0
      wish(copy, 0, 0)
      copy.movedBy = null
      if (isFlatScene(world)) copy.support = null
      continue
    }
    delete trait.memory.broken
    guarded(world, copy, trait, () => {
      if (copy.movedBy !== trait.type) {
        const { movedBy } = copy
        const { failed } = trait.memory
        trait.memory = failed ? { failed } : {}
        if (isFlatScene(world)) copy.support = null
        copy.movedBy = trait.type
        mover.begin?.(world, copy, trait, movedBy)
      }
      mover.aim(world, copy, trait)
    })
  }
}

/** Phase 3. Heights over time, then moving Solids with what they carry, then all other movers. */
export function moveCopies(world: World, _input: InputFrame): void {
  const copies = living(world)
  const loose = looseCopies(copies)
  const arriving = copies.filter(({ heightMove }) => heightMove && heightMove.k + 1 >= heightMove.n)
  for (const copy of copies) {
    copy.lookStep += lookSpeedOf(copy) / 100
    raiseOverTime(world, copy, loose)
  }
  for (const copy of copies) if (isCarrier(copy)) moveOne(world, copy, loose)
  for (const copy of copies) if (!isCarrier(copy)) moveOne(world, copy, loose)
  for (const copy of arriving) restIfPlaced(world, copy)
  const flat = isFlatScene(world)
  for (const copy of copies) {
    if (!flat) checkSupport(world, copy)
    clearSquashed(world, copy)
    copy.madeAt = null
    const walker = activeMover(copy)
    if (walker?.type !== 'platformWalker') continue
    walker.readings.isOnGround = copy.support !== null
    walker.readings.isRising = copy.vy < 0
    walker.readings.isFalling = copy.support === null && copy.vy > 0
  }
}
function raiseOverTime(world: World, copy: Copy, loose: readonly Copy[]): void {
  const move = copy.heightMove
  if (!move) return
  const k = move.k + 1
  const height = k >= move.n ? move.to : move.from + ((move.to - move.from) * k) / move.n
  copy.heightMove = k >= move.n ? null : { ...move, k }
  place(world, copy, { x: copy.x, y: copy.y, height: Math.round(height * 1024) / 1024 }, loose)
}
function moveOne(world: World, copy: Copy, loose: readonly Copy[]): void {
  const dh = fallStep(copy)
  if (isHeldNow(copy)) {
    drag(world, copy, loose)
    onlyFall(world, copy, dh, loose)
    return
  }
  const trait = activeMover(copy)
  const mover = trait && MOVERS[trait.type]
  if (trait && mover && trait.memory.broken !== 1) {
    guarded(world, copy, trait, () => {
      mover.move(world, copy, trait, dh, loose)
      delete trait.memory.failed
    })
  } else onlyFall(world, copy, dh, loose)
}

/** Phase 3, once Cars have been parted. Screen Wrap, whether each Draggable held or let go can be put down, Cars' readings. */
export function settleCopies(world: World, _input: InputFrame): void {
  const copies = living(world)
  for (const copy of copies) wrapCopy(world, copy)
  for (const copy of copies) {
    settleDrag(world, copy)
    readCar(copy)
  }
}

/** Phase 7. Facing, fades, Look animation (raises look.finishes), camera. */
export function finishMoving(world: World, _input: InputFrame): void {
  restMovedByRules(world)
  for (const copy of living(world)) {
    updateFacing(world, copy)
    fadeIn(copy)
    finishLook(world, copy)
    rememberGround(copy)
  }
  moveCamera(world)
}
