// Everything that is shown but is not part of the game: bursts, shakes, juice, and scenery that fades. It counts the steps
// it is told about, so it stands still when the game does. No PixiJS.
import type { Juice, SceneView } from '@knockabout/model'
import { drawItemOf, layerOf, viewOf } from '../../sim/core/geometry.ts'
import { findCopy, type ReadCopy, type ReadWorld, sceneOf } from '../../sim/core/world.ts'
import { type Faded, fadedScenery, type ScreenPoint, toScreen } from '../../view/index.ts'
import {
  createLimits,
  type Flash,
  flashAt,
  type Landing,
  type Limits,
  type Squash,
  squashAt,
} from './juice.ts'
import { createParticles, type Particles } from './particles.ts'
import type { Entry, Remnant } from './plan.ts'

/** Scenery that hides something is this visible, and takes this many steps to get there. */
const FADED = 0.35
const FADE_STEPS = 9
/** How long the picture of a removed Copy may stay for its juice, in steps. */
const STAY = 9
const NONE = { x: 1, y: 1 }

export interface Effects {
  readonly particles: Particles
  /** One step played live. Call it once for each. */
  play(world: ReadWorld, reduced: boolean): void
  /** A sixtieth of a second after the last step of a game that has ended. */
  rest(): void
  /** Bursts and shakes are the same share of any view. */
  setView(height: number): void
  /** After play() and once the order of this step is known. `atOnce` leaves out the time it takes. */
  fade(view: SceneView, drawn: readonly Entry[], atOnce?: boolean): void
  /** The world is not the one last played: a restore, or another run. Nothing carries over. */
  jump(world: ReadWorld): boolean
  remnants(world: ReadWorld): Remnant[]
  /** From 0 to 1. */
  sceneryLeft(order: number): number
  /** `t` is how far this step has been drawn, from 0 to 1. */
  squash(serial: number, t: number): ScreenPoint
  flash(serial: number, t: number): { colour: number; much: number } | null
  /** In units. */
  shake(t: number): ScreenPoint
  /** For the Stage, where no game runs: one landing, then tick() for each step of time. */
  preview(world: ReadWorld, copy: ReadCopy | null, juice: Juice, reduced: boolean): void
  tick(): void
  /** Is there anything that still moves? */
  readonly busy: boolean
  clear(): void
}

export function createEffects(): Effects {
  let viewHeight = 360
  let particles = createParticles(viewHeight)
  let limits: Limits = createLimits()
  let now = 0
  let played: { world: ReadWorld; step: number } | null = null
  let copies: readonly ReadCopy[] = []
  let squashes = new Map<number, Squash>()
  let flashes = new Map<number, Flash>()
  let staying: { copy: ReadCopy; from: number }[] = []
  let faded: Faded = new Map()
  let levels = new Map<number, number>()
  let previews = 0
  /** Steps of rest. Fading pictures would hang in the air, as the world no longer counts them down. */
  let rested = 0

  const clear = () => {
    particles = createParticles(viewHeight)
    limits = createLimits()
    squashes = new Map()
    flashes = new Map()
    staying = []
    faded = new Map()
    levels = new Map()
    copies = []
    rested = 0
  }
  const tick = () => {
    now++
    particles.step()
    for (const [serial, { from, steps }] of squashes) if (now - from >= steps) squashes.delete(serial)
    for (const [serial, { from, steps }] of flashes) if (now - from >= steps) flashes.delete(serial)
    staying = staying.filter(({ from }) => now - from < STAY)
  }
  /** The middle of a Copy's picture, or its feet for dust, and half its size. */
  const placeOf = (world: ReadWorld, copy: ReadCopy, preset: string): ScreenPoint & { around: number } => {
    const { x0, y0, x1, y1 } = drawItemOf(world, copy).picture
    const around = Math.min(x1 - x0, y1 - y0) / 2
    if (preset !== 'dust') return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, around }
    const layer = layerOf(world, copy)
    // A flat scene has no ground to stand on, so the feet are where the picture ends.
    if (layer && viewOf(world, layer).kind === 'flat') return { x: (x0 + x1) / 2, y: y1, around }
    const { x, y } = layer ? toScreen(viewOf(world, layer), copy, copy.height) : copy
    return { x, y, around }
  }
  const land = (
    world: ReadWorld,
    landing: Landing,
    copy: ReadCopy | null,
    gone: boolean,
    reduced: boolean,
  ) => {
    const { squash, flash, burst } = limits.land(landing, now, reduced)
    if (copy && squash) squashes.set(copy.serial, squash)
    if (copy && flash) flashes.set(copy.serial, flash)
    if (copy && gone && (squash || flash) && !staying.some((s) => s.copy === copy))
      staying.push({ copy, from: now })
    if (!burst) return
    const { preset, colour, count } = burst
    if (copy) {
      const at = placeOf(world, copy, preset)
      particles.burst(preset, { ...at, layer: copy.layer }, { colour, count, juice: true })
    } else {
      const layer = sceneOf(world).layers.findLast(
        (l) => !l.fixed && l.parallax.x === 1 && l.parallax.y === 1,
      )
      const { x, y } = world.camera
      if (layer) particles.burst(preset, { x, y, layer: layer.id }, { colour, count, juice: true })
    }
  }

  const effects: Effects = {
    get particles() {
      return particles
    },
    play(world, reduced) {
      const follows = played?.world === world && played.step === world.step - 1
      const before = copies
      if (!follows || (world.sceneStep === 0 && !world.frozen)) clear()
      tick()
      for (const cue of world.cues) {
        if (cue.kind === 'shake' && !reduced) limits.shake(cue.strength, cue.seconds, now)
        if (cue.kind === 'burst') {
          const copy = findCopy(world, cue.copy) ?? before.find(({ serial }) => serial === cue.copy)
          const at = copy
            ? {
                ...placeOf(world, { ...copy, x: cue.x, y: cue.y, height: cue.height }, cue.preset),
                layer: copy.layer,
              }
            : null
          if (at) particles.burst(cue.preset, at, reduced ? { share: 1 / 3 } : {})
        }
      }
      for (const cue of world.juiceCues) {
        const alive = cue.copy === null ? null : findCopy(world, cue.copy)
        const copy = alive ?? (cue.copy === null ? null : (before.find((c) => c.serial === cue.copy) ?? null))
        // Off screen it plays nothing. One made and removed in the same step was never seen.
        if (cue.copy !== null && !(copy?.onScreen && copy.visible)) continue
        const faded = world.ghosts.some((ghost) => ghost.copy === copy)
        land(world, cue, copy, !alive && !faded, reduced)
      }
      copies = world.copies
      played = { world, step: world.step }
    },
    rest() {
      rested++
      tick()
    },
    setView(height) {
      if (height === viewHeight) return
      viewHeight = height
      clear()
    },
    fade(view, drawn, atOnce = false) {
      faded = fadedScenery(view, drawn, atOnce ? new Map() : faded)
      if (atOnce) {
        levels = new Map([...faded.keys()].map((order) => [order, FADED]))
        return
      }
      const change = (1 - FADED) / FADE_STEPS
      for (const order of faded.keys()) levels.set(order, Math.max(FADED, (levels.get(order) ?? 1) - change))
      for (const [order, level] of levels) {
        if (faded.has(order)) continue
        if (level + change >= 1 - 1e-9) levels.delete(order)
        else levels.set(order, level + change)
      }
    },
    jump(world) {
      if (played?.world === world && played.step === world.step) return false
      clear()
      copies = world.copies
      played = { world, step: world.step }
      return true
    },
    remnants(world) {
      return [
        ...world.ghosts.flatMap(({ copy, left, total }) =>
          left > rested ? [{ copy, share: (left - rested) / total }] : [],
        ),
        ...staying.map(({ copy, from }) => ({ copy, share: 1 - ((now - from) / STAY) ** 2 })),
      ]
    },
    sceneryLeft: (order) => levels.get(order) ?? 1,
    squash(serial, t) {
      const mine = squashes.get(serial)
      return mine ? squashAt(mine, now - 1 + t) : NONE
    },
    flash(serial, t) {
      const mine = flashes.get(serial)
      const much = mine ? flashAt(mine, now - 1 + t) : 0
      return mine && much > 0 ? { colour: Number.parseInt(mine.colour.slice(1), 16), much } : null
    },
    shake(t) {
      // One line, down and to the right.
      const far = limits.shakeNow(now - 1 + t, viewHeight)
      return { x: far * 0.8, y: far * 0.6 }
    },
    preview(world, copy, juice, reduced) {
      const step = now
      // Each preview is an action of its own, so that pressing twice plays twice. The editor never shakes.
      const calm: Juice = { ...juice, parts: { ...juice.parts, shake: null } }
      const landing = {
        step,
        rule: 'preview',
        action: String(previews++),
        copy: copy?.serial ?? null,
        juice: calm,
      }
      land(world, landing, copy, false, reduced)
    },
    tick,
    get busy() {
      return particles.alive.length > 0 || squashes.size > 0 || flashes.size > 0
    },
    clear() {
      clear()
      played = null
    },
  }
  return effects
}
