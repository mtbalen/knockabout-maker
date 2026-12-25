import {
  type CopyPlacement,
  isTraitType,
  type LayerId,
  type Look,
  type LookId,
  type Scene,
  type SettingData,
  type Thing,
  type ThingId,
  TRAITS,
  type TraitAttachment,
  type ValueData,
  valuesOf,
} from '@knockabout/model'
import { checkTraits } from '../traits/check.ts'
import { COPIES_A_STEP, COPIES_ALIVE } from './budget.ts'
import { report } from './change.ts'
import { facingStep, flipsOf, lookOf, nearestFacing, turnFor, wayOf } from './geometry.ts'
import { wrapDegrees } from './kmath.ts'
import { finite, onGrid } from './numbers.ts'
import {
  type CopyState,
  type ReadCopy,
  type ReadWorld,
  sceneOf,
  type TraitState,
  traitOf,
  type World,
} from './world.ts'

/**
 * Makes a Copy. Rules can pick it at once; traits, movement and contacts include it from the next step. Null at the
 * limits, or if the Thing or layer is missing: "create" then does nothing and the rule carries on.
 */
export function createCopy(
  world: ReadWorld,
  thing: ThingId,
  layer: LayerId,
  at: { x: number; y: number; height: number },
  maker?: ReadCopy,
): ReadCopy | null {
  const { budget, copies } = world
  if (budget.created >= COPIES_A_STEP || copies.length - budget.removed >= COPIES_ALIVE) {
    report(world, 'runaway.copies', 'error')
    return null
  }
  const copy = addCopy(world as unknown as World, { thing, layer, ...at })
  if (!copy) return null
  ;(world as unknown as World).budget.created++
  if (maker && traitOf(copy, 'projectile')) copy.madeAt = { maker: maker.serial, x: maker.x, y: maker.y }
  return copy
}

/** Gives a Copy that has just been made its place, as if it had been made there. */
export function settleNew(copy: ReadCopy, x: number, y: number): void {
  const real = copy as CopyState
  Object.assign(real, { x, y })
  Object.assign(real.home, { x, y })
  Object.assign(real.before, { x, y })
  if (real.car) Object.assign(real.car, { lastX: x, lastY: y })
}

type Placed = Omit<CopyPlacement, 'id'> & { id?: string }
export function addCopy(world: World, placed: Placed): CopyState | null {
  const { index } = world.game
  const thing = index.things.get(placed.thing)
  const layer = index.layers.get(placed.layer)
  if (!thing || layer?.scene !== world.scene) return null
  const look = firstLook(thing, sceneOf(world), placed.look)?.id ?? null
  const step = facingStep(lookOf(world, look))
  const facing = nearestFacing(step, placed.facing ?? 0, 0)
  const angle = wrapDegrees(finite(placed.angle ?? 0))
  const [x, y, height] = [onGrid(placed.x), onGrid(placed.y), Math.max(0, onGrid(placed.height ?? 0))]
  const size = placed.size ?? 100
  const opacity = placed.opacity ?? 100
  const fill = placed.fill ?? 100
  const copy: CopyState = {
    serial: world.nextSerial++,
    placement: placed.id ?? null,
    thing: thing.id,
    layer: placed.layer,
    x,
    y,
    height,
    vx: 0,
    vy: 0,
    vh: 0,
    wishX: 0,
    wishY: 0,
    direction: facing,
    facing,
    angle,
    size,
    opacity,
    visible: placed.visible ?? true,
    flipX: placed.flipX ?? false,
    flipY: placed.flipY ?? false,
    z: finite(placed.z ?? 0),
    fill,
    look,
    lookStep: 0,
    lookDone: false,
    lookSpeed: null,
    hitLook: look,
    hitSize: size,
    hitFlipX: false,
    hitFlipY: false,
    text: placed.text ?? null,
    shownText: '',
    values: startingValues(world, thing, placed.values),
    timers: [],
    traits: [],
    movedBy: null,
    steered: null,
    turned: false,
    placed: world.running !== null,
    falling: false,
    support: null,
    heightMove: null,
    squashed: false,
    car: null,
    home: { x, y, height, facing },
    madeAt: null,
    age: 0,
    removed: false,
    leaving: null,
    onScreen: false,
    before: { x, y, height, angle, size, opacity, fill, facing },
    shownFrom: null,
    snap: true,
    touched: [],
    lastRule: world.running,
  }
  copy.traits = startingTraits(world, thing, copy, placed.traits)
  const car = traitOf(copy, 'car')
  if (car) {
    const heading = placed.angle === undefined ? facing : wayOf(world, copy, angle)
    copy.car = { heading, steer: 0, stuck: 0, backing: 0, lastX: x, lastY: y, drive: null, home: heading }
    if (car.on) {
      copy.angle = turnFor(world, copy, heading)
      copy.facing = nearestFacing(step, heading, facing)
      copy.before = { ...copy.before, angle: copy.angle, facing: copy.facing }
    }
  }
  const flips = flipsOf(world, copy)
  copy.hitFlipX = flips.x
  copy.hitFlipY = flips.y
  world.copies.push(copy) // Serials only grow, so the list stays in order.
  return copy
}

/** Its own, else the first made for this view, else the first. */
/** The Look a Copy has at the start: the one asked for, else the first that is made for this kind of scene. */
export function firstLook({ looks }: Thing, { view: { kind } }: Scene, asked?: LookId): Look | undefined {
  const own = looks.find(({ id }) => id === asked)
  return own ?? looks.find(({ madeFor }) => madeFor === kind || madeFor === 'both') ?? looks[0]
}
/** The definition's start, then the Thing's for its Groups' Values, then the placement's. Wrong types are passed over. */
function startingValues(
  world: World,
  thing: Thing,
  own: Record<string, ValueData> = {},
): Record<string, ValueData> {
  const out: Record<string, ValueData> = {}
  for (const { id, start } of valuesOf(world.game.index, thing)) {
    out[id] = [own[id], thing.groupValues?.[id]].find((value) => typeof value === typeof start) ?? start
  }
  return out
}
/** Every setting present: the default, then the Thing's, then the placement's. */
export function fullSettings(
  { type, settings }: TraitAttachment,
  own: Record<string, SettingData> = {},
): Record<string, SettingData> {
  const out: Record<string, SettingData> = {}
  for (const [name, spec] of Object.entries(TRAITS[type].settings)) {
    out[name] = own[name] ?? settings[name] ?? spec.default
  }
  return out
}
function startingTraits(
  world: World,
  thing: Thing,
  copy: CopyState,
  own: CopyPlacement['traits'] = {},
): TraitState[] {
  const { view } = sceneOf(world)
  // A trait this version does not know stays in the document and does nothing.
  const wants = thing.traits
    .filter(({ type }) => isTraitType(type))
    .map((trait) => ({ trait, on: own[trait.type]?.on ?? trait.on }))
  // One mover at most. A placement's own choice wins; then the first that is on. If that one rests in this view,
  // the first that does not takes its place.
  const movers = wants.filter(({ trait }) => TRAITS[trait.type].mover)
  const chosen = movers.find(({ trait, on }) => on && own[trait.type]?.on) ?? movers.find(({ on }) => on)
  const works = ({ trait }: { trait: TraitAttachment }) => TRAITS[trait.type].views.includes(view.kind)
  const active = chosen && (works(chosen) ? chosen : movers.find(works))
  const states: TraitState[] = wants.map((want) => {
    const { type } = want.trait
    const wanted = TRAITS[type].mover ? want === active : want.on
    return {
      type,
      on: wanted && works(want),
      resting: !works(want),
      settings: fullSettings(want.trait, own[type]?.settings),
      requests: [],
      memory: {},
      readings: {},
    }
  })
  // A pair that cannot work together: the later one stays off.
  for (const problem of checkTraits(states, view)) {
    const state = states.find((trait) => trait.type === problem.trait)
    if (!state?.on) continue
    state.on = false
    report(world, 'traitRefused', 'warning', copy)
  }
  return states
}
