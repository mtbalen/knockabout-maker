// Phase 7: facing, Looks and the camera.
import type { Look } from '@knockabout/model'
import { toGround, toScreen } from '../../view/index.ts'
import {
  cameraTargets,
  clamp,
  cos,
  direction,
  facingMargin,
  facingStep,
  insideScene,
  lookOf,
  lookSpeedOf,
  nearestFacing,
  onGrid,
  raise,
  sceneOf,
  sin,
  traitOf,
  turnFor,
  zoomNow,
} from '../core/index.ts'
import { activeMover, type Copy, lengthOf, num, type Trait, type World, yes } from './common.ts'

// ---- Facing

/** Below this, in px/s, the last direction and facing hold. */
const STILL = 5

export function updateFacing(world: World, copy: Copy): void {
  const step = facingStep(lookOf(world, copy.look))
  // If a rule has turned it or launched it since it moved, that holds until it moves again.
  const { before, turned } = copy
  const mover = activeMover(copy)
  const launched = copy.steered === 'launch' && lengthOf(copy.vx, copy.vy) >= STILL
  const moves = lengthOf(copy.wishX, copy.wishY) >= STILL
  if (moves && !launched) copy.direction = direction(copy.wishX, copy.wishY)
  if (mover?.type === 'car' && copy.car) {
    // A Car faces the way its nose points.
    if (!turned) copy.facing = nearestFacing(step, copy.car.heading, before.facing, facingMargin(step))
    return
  }
  if (!moves || launched || turned) return
  copy.facing = nearestFacing(step, copy.direction, before.facing, facingMargin(step))
  if (mover && yes(mover, 'turnToFace')) copy.angle = turnFor(world, copy, copy.direction)
}

// ---- Looks

/** The frames drawn for a facing: its own, those it mirrors, else the nearest drawn ones, clockwise first. */
function framesOf(look: Look, facing: number): { hold?: number }[] {
  const { facings } = look
  const count = facings.length
  const at = Math.round(facing / (360 / Math.max(1, count))) % Math.max(1, count)
  for (let i = 0; i <= count; i++) {
    const turn = i % 2 === 1 ? (i + 1) / 2 : -i / 2
    const entry = facings[(at + turn + count) % count]
    if (!entry) continue
    if ('frames' in entry) return entry.frames
    const mirrored = facings[entry.mirrorOf]
    if (mirrored && 'frames' in mirrored) return mirrored.frames
  }
  return []
}
/** How many steps a Look takes to play once. */
export function stepsOf(look: Look, facing: number): number {
  let beats = 0
  for (const { hold } of framesOf(look, facing)) beats += hold ?? 1
  return look.fps > 0 ? Math.ceil((beats * 60) / look.fps) : Number.POSITIVE_INFINITY
}
/** `lookStep` was counted at the start of phase 3, so a Look shown by this step's rules is drawn from its beginning. */
export function finishLook(world: World, copy: Copy): void {
  const look = lookOf(world, copy.look)
  if (look?.repeats !== 'once' || copy.lookDone) return
  const pace = lookSpeedOf(copy) / 100
  // Sums of tenths fall a hair short.
  if (pace === 0 || copy.lookStep + pace < stepsOf(look, copy.facing) - 1e-6) return
  copy.lookDone = true
  raise(world, 'look.finishes', copy, look.id)
}

// ---- Camera

/** Heights that the camera follows: what a target stands on, not its hop. */
export function rememberGround(copy: Copy): void {
  const trait = traitOf(copy, 'cameraTarget')
  if (!trait) return
  const { memory } = trait
  memory.ground = copy.falling ? Math.min(memory.ground ?? copy.height, copy.height) : copy.height
}
/** Gives whether it changed. It starts fast and ends gently, so that one zoom can follow another without a halt. */
function moveZoom(world: World): boolean {
  const { glide, zoom: _, ...camera } = world.camera
  if (!glide) return false
  const { from, to, steps } = glide
  const step = glide.step + 1
  const left = step < steps ? (1 - step / steps) * (1 - step / steps) : 0
  const zoom = onGrid(to + (from - to) * left)
  world.camera = {
    ...camera,
    ...(zoom === 100 ? {} : { zoom }),
    ...(step < steps ? { glide: { ...glide, step } } : {}),
  }
  return true
}
export function moveCamera(world: World): void {
  const jumps = world.cameraSnap
  if (world.camera.glide?.steps === 0) world.cameraSnap = true
  const zoomed = moveZoom(world)
  const { view, width, height } = sceneOf(world)
  const targets = cameraTargets(world).map((copy) => [copy, traitOf(copy, 'cameraTarget') as Trait] as const)
  // With several, the first one's settings count.
  const settings = targets[0]?.[1]
  if (!settings) return
  let to = { x: 0, y: 0 }
  for (const [copy, trait] of targets) {
    const ahead = num(trait, 'lookAhead')
    const at = {
      x: copy.x + (ahead === 0 ? 0 : cos(copy.direction) * ahead),
      y: copy.y + (ahead === 0 ? 0 : sin(copy.direction) * ahead),
    }
    const seen = toScreen(view, at, trait.memory.ground ?? copy.height)
    to = { x: to.x + seen.x / targets.length, y: to.y + seen.y / targets.length }
  }
  const { camera } = world
  if (!jumps) {
    // Inside the dead zone the camera rests. Outside, it goes until the target is back at its edge.
    const [across, down] = [num(settings, 'deadZoneWidth') / 2, num(settings, 'deadZoneHeight') / 2]
    to = {
      x: clamp(camera.x, to.x - across, to.x + across),
      y: clamp(camera.y, to.y - down, to.y + down),
    }
  }
  const inside = yes(settings, 'keepInside')
  if (inside && view.kind === 'flat') to = insideScene(world, to, zoomNow(world))
  else if (inside) {
    const ground = toGround(view, to, 0)
    to = toScreen(view, { x: clamp(ground.x, 0, width), y: clamp(ground.y, 0, height) }, 0)
  }
  // 0 means no smoothing, not a camera that never moves.
  const smoothing = num(settings, 'smoothing')
  const part = jumps || smoothing === 0 ? 1 : smoothing
  let at = { x: camera.x + (to.x - camera.x) * part, y: camera.y + (to.y - camera.y) * part }
  // Zooming out moves the limits inwards, and the camera cannot lag behind them.
  if (zoomed && inside && view.kind === 'flat') at = insideScene(world, at, zoomNow(world))
  world.camera = { ...camera, x: onGrid(at.x), y: onGrid(at.y) }
}
