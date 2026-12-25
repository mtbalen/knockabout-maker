// The functions through which rules and traits change what they do not own. Every change made by a rule comes this
// way, so rounding, limits, "what changed this" and "leave my edit alone" are handled once.
//
// They take the read-only view of the world. Writing to a removed Copy does nothing.
import {
  type AssetId,
  type CopyWrite,
  ENDING_WORDS,
  type Ending,
  type Juice,
  type LookId,
  lookFor,
  type SceneId,
  type SettingData,
  safeJuice,
  TRAITS,
  type TraitType,
  type ValueData,
  type ValueId,
} from '@knockabout/model'
import { checkTraits } from '../traits/check.ts'
import { type BudgetName, clearRuleBudget, JUICE_A_STEP, leftOf, TEXT_LENGTH, takeBudget } from './budget.ts'
import {
  areaOf,
  bodyOf,
  facingMargin,
  facingStep,
  lookOf,
  nearestFacing,
  turnFor,
  wayOf,
} from './geometry.ts'
import { cos, direction, sin, wrapDegrees } from './kmath.ts'
import { clamp, finite, onGrid, toSteps } from './numbers.ts'
import { nextFraction } from './random.ts'
import {
  type CopyState,
  type Frozen,
  type ReadCopy,
  type ReadWorld,
  sceneOf,
  type TraitState,
  traitOf,
  type World,
  zoomNow,
} from './world.ts'

/** Only sim/core may turn the read-only view into the real thing. */
const open = (world: ReadWorld) => world as unknown as World
/** The Copy to write to, marked with the rule that is changing it. Null if it is gone. */
function change(world: ReadWorld, copy: ReadCopy): CopyState | null {
  if (copy.removed) return null
  const real = copy as unknown as CopyState
  if (world.running !== null) real.lastRule = world.running
  return real
}
const touch = (copy: CopyState, what: string) => {
  if (!copy.touched.includes(what)) copy.touched.push(what)
}

// ---- Rules, budgets, chance, reports

/**
 * A top rule begins, with half of each budget for it and all that is nested in it. `spent` names the budgets that the
 * one before has spent from, if the caller knows.
 */
export function startRule(world: ReadWorld, rule: string, spent?: readonly BudgetName[]): void {
  open(world).running = rule
  clearRuleBudget(open(world).budget, spent)
}
/** A nested rule runs, or the one around it goes on: changes and reports name it. The budget stays the top rule's. */
export function nameRule(world: ReadWorld, rule: string): void {
  open(world).running = rule
}
export function endRule(world: ReadWorld): void {
  open(world).running = null
}
/** False if this passes a limit. A rule must then stop for this step. The host hears about it. */
export function spend(world: ReadWorld, name: BudgetName, count = 1): boolean {
  if (takeBudget(open(world).budget, name, count, world.running !== null)) return true
  report(world, `runaway.${name}`, 'error')
  return false
}
/** How much of a budget may still be spent, by the rule being run if there is one. */
export const budgetLeft = (world: ReadWorld, name: BudgetName): number =>
  leftOf(world.budget, name, world.running !== null)
/** From 0 up to, but not including, 1. Rules use 'rules', traits 'traits'. 'visuals' may never decide anything. */
export function chance(world: ReadWorld, stream: 'rules' | 'traits' | 'visuals'): number {
  const real = open(world)
  const from = { rules: real.randomRules, traits: real.randomTraits, visuals: real.randomVisuals }
  return nextFraction(from[stream])
}
/** Tells the host. The same report twice in a step is one with a count. */
export function report(
  world: ReadWorld,
  code: string,
  severity: 'warning' | 'error',
  copy: ReadCopy | null = null,
): void {
  const { diagnostics, running, step } = open(world)
  const serial = copy?.serial ?? null
  const same = diagnostics.find((d) => d.code === code && d.rule === running && d.copy === serial)
  if (same) same.count++
  else diagnostics.push({ code, severity, rule: running, copy: serial, step, count: 1 })
}
/** A moment for the next rules phase: this step's, if it has not happened yet. 'look.finishes' must name the Look. */
export function raise<I extends string>(
  world: ReadWorld,
  id: I,
  ...[copy = null, name = '', number = 0]: I extends 'look.finishes'
    ? [copy: ReadCopy, look: LookId]
    : [copy?: ReadCopy | null, name?: string, number?: number]
): void {
  open(world).moments.push({ id, copy: copy?.serial ?? null, name, number })
}
/** For numbers worked out by a maker's formula: anything not finite becomes 0, with a warning. */
function safe(world: ReadWorld, n: number, copy: ReadCopy | null = null): number {
  if (!Number.isFinite(n)) report(world, 'notFinite', 'warning', copy)
  return finite(n)
}

// ---- Place

/** A jump: nothing is swept or carried, and height is kept. Moves up to 32 px are still blended. */
export function moveTo(world: ReadWorld, copy: ReadCopy, x: number, y: number): void {
  const real = change(world, copy)
  if (!real) return
  const [toX, toY] = [onGrid(safe(world, x, copy)), onGrid(safe(world, y, copy))]
  const [dx, dy] = [toX - real.x, toY - real.y]
  if (dx * dx + dy * dy > 32 * 32) real.snap = true
  real.x = toX
  real.y = toY
}
/** The shortest way to be wholly inside, losing the part of its velocity that points outward. */
export function keepInside(world: ReadWorld, copy: ReadCopy): void {
  const body = bodyOf(world, copy)
  const real = change(world, copy)
  if (!body || !real) return
  const area = areaOf(world, copy)
  const push = (low: number, high: number, from: number, to: number) => {
    if (high - low > to - from) return (from + to - low - high) / 2
    return low < from ? from - low : high > to ? to - high : 0
  }
  const dx = push(body.x0, body.x1, area.x0, area.x1)
  const dy = push(body.y0, body.y1, area.y0, area.y1)
  if (dx === 0 && dy === 0) return
  moveTo(world, copy, copy.x + dx, copy.y + dy)
  if (dx * real.vx < 0) real.vx = 0
  if (dy * real.vy < 0) real.vy = 0
}
export function sendHome(world: ReadWorld, copy: ReadCopy): void {
  const real = change(world, copy)
  if (!real) return
  const { x, y, height, facing } = real.home
  moveTo(world, copy, x, y)
  setHeight(world, copy, height)
  real.facing = facing
  if (real.shownFrom) Object.assign(real.shownFrom, { facing, toward: facing })
  if (world.running !== null) real.turned = true
  if (real.car && traitIn(real, 'car')?.on) turnTo(world, copy, real.car.home)
  stop(world, copy)
}

// ---- Aim and launch

/** Makes it look this way. Turns the picture and the drawn facing, and points a Car's nose. The direction of movement stays. */
export function turnTo(world: ReadWorld, copy: ReadCopy, degrees: number): void {
  const real = change(world, copy)
  if (!real) return
  const way = wrapDegrees(safe(world, degrees, copy))
  real.angle = turnFor(world, copy, way)
  if (world.running !== null) real.turned = true
  if (real.car) real.car.heading = way
  face(world, real, way, (step, now) => nearestFacing(step, way, now))
}
/** Draws it facing this way: with the Look it shows, and with the one it began the step with, in case that comes back. */
function face(
  world: ReadWorld,
  copy: CopyState,
  toward: number,
  nearest: (step: ReturnType<typeof facingStep>, now: number) => number,
): void {
  const from = copy.shownFrom
  copy.facing = nearest(facingStep(lookOf(world, copy.look)), copy.facing)
  if (!from) return
  from.facing = nearest(facingStep(lookOf(world, from.look)), from.facing)
  from.toward = toward
}
/** Sets the velocity exactly. A Car is only shoved: its nose stays where it was. Null keeps the present direction, for a launch at one's own position. */
export function launch(world: ReadWorld, copy: ReadCopy, degrees: number | null, speed: number): void {
  const real = change(world, copy)
  if (!real) return
  const s = safe(world, speed, copy)
  const d = wrapDegrees(degrees === null ? real.direction : safe(world, degrees, copy))
  real.vx = finite(cos(d) * s)
  real.vy = finite(sin(d) * s)
  real.steered = 'launch'
  if (degrees === null || Math.abs(s) < 5) return
  // A negative speed goes backwards, so the Copy is heading the other way.
  const heading = s < 0 ? wrapDegrees(d + 180) : d
  real.direction = heading
  if (traitIn(real, 'car')?.on) return
  real.angle = turnFor(world, copy, heading)
  face(world, real, heading, (step) => nearestFacing(step, heading, real.before.facing, facingMargin(step)))
}
export function stop(world: ReadWorld, copy: ReadCopy): void {
  const real = change(world, copy)
  if (!real) return
  real.vx = 0
  real.vy = 0
  real.steered = 'stop'
  if (real.car) real.car.steer = 0
}
/**
 * Where a Car should go in the next step, and how hard: 0 to 100. The last one asked for wins. If it is there already,
 * the power is 0.
 */
export function driveTo(world: ReadWorld, copy: ReadCopy, x: number, y: number, power: number): void {
  const real = change(world, copy)
  if (!real?.car) return
  const [dx, dy] = [safe(world, x, copy) - real.x, safe(world, y, copy) - real.y]
  const there = dx === 0 && dy === 0
  const wanted = clamp(safe(world, power, copy), 0, 100)
  real.car.drive = { angle: direction(dx, dy), power: there ? 0 : wanted }
}

// ---- Height

/** px/s². Hops, drops and falls. */
export const FALL = 1200
/** Ends a fall without landing. Over some seconds it moves evenly, starting next step. */
export function setHeight(world: ReadWorld, copy: ReadCopy, height: number, seconds = 0): void {
  const real = change(world, copy)
  if (!real) return
  const to = Math.max(0, onGrid(safe(world, height, copy)))
  const n = toSteps(safe(world, seconds, copy))
  endFall(real)
  if (world.running !== null) real.placed = true
  if (n === 0) real.height = to
  else real.heightMove = { from: real.height, to, k: 0, n }
}
function endFall(copy: CopyState): void {
  copy.falling = false
  copy.vh = 0
  copy.support = null
  copy.heightMove = null
}
/** Up to a peak and down again. Ignored in the air, and in flat scenes. */
export function hop(world: ReadWorld, copy: ReadCopy, peak: number): void {
  const high = safe(world, peak, copy)
  if (sceneOf(world).view.kind === 'flat' || copy.falling || high <= 0) return
  const real = change(world, copy)
  if (!real) return
  endFall(real)
  real.falling = true
  real.vh = Math.sqrt(2 * FALL * high)
}
export function drop(world: ReadWorld, copy: ReadCopy): void {
  if (sceneOf(world).view.kind === 'flat' || copy.falling) return
  const real = change(world, copy)
  if (!real) return
  endFall(real)
  real.falling = true
}

// ---- Looks and properties

/**
 * Shows the Look, or this Thing's own Look of the same name, for rules about a Group. Without one, nothing changes.
 * Showing the Look it already shows does nothing, unless `again`: then it starts from the beginning. Of all that a
 * step's rules show, only the last counts: another Look starts at its beginning, and the one that the step began with
 * goes on as if nothing had been shown.
 */
export function showLook(world: ReadWorld, copy: ReadCopy, look: LookId, again = false): void {
  const own = lookFor(world.game.index, copy.thing, look)
  const shows = own !== undefined && copy.look === own.id
  if (!own || (shows && !again)) return
  const real = change(world, copy)
  if (!real) return
  const { look: now, lookStep, lookDone, lookSpeed, facing } = real
  real.shownFrom ??= { look: now, lookStep, lookDone, lookSpeed, facing, toward: facing }
  const from = real.shownFrom
  const back = own.id === from.look
  if (back && again) Object.assign(from, { lookStep: 0, lookDone: false, lookSpeed: null })
  real.look = own.id
  real.lookStep = back ? from.lookStep : 0
  real.lookDone = back && from.lookDone
  real.lookSpeed = back ? from.lookSpeed : null
  if (!shows) real.facing = back ? from.facing : nearestFacing(facingStep(own), from.toward, from.toward)
  touch(real, 'look')
}
/** In percent. It lasts until a Look starts. */
export function setLookSpeed(world: ReadWorld, copy: ReadCopy, percent: number): void {
  const real = change(world, copy)
  if (!real || real.look === null) return
  const speed = clamp(safe(world, percent, copy), 0, 1000)
  real.lookSpeed = speed === 100 ? null : speed
  if (real.shownFrom) real.shownFrom.lookSpeed = real.lookSpeed
}
export function setVisible(world: ReadWorld, copy: ReadCopy, visible: boolean): void {
  const real = change(world, copy)
  if (real) real.visible = visible
}
export function setText(world: ReadWorld, copy: ReadCopy, text: string): void {
  const real = change(world, copy)
  if (!real) return
  real.text = text.slice(0, TEXT_LENGTH)
  touch(real, 'text')
}
export function setProperty(world: ReadWorld, copy: ReadCopy, property: CopyWrite, to: ValueData): void {
  if (property === 'flipX' || property === 'flipY') {
    const flipped = change(world, copy)
    if (flipped) flipped[property] = to === true
    return
  }
  if (typeof to !== 'number') return
  const real = change(world, copy)
  if (!real) return
  const n = safe(world, to, copy)
  if (property === 'x') moveTo(world, copy, n, copy.y)
  else if (property === 'y') moveTo(world, copy, copy.x, n)
  else if (property === 'angle') turnTo(world, copy, wayOf(world, copy, n))
  else if (property === 'size') real.size = clamp(n, 0, 10_000)
  else if (property === 'opacity') real.opacity = clamp(n, 0, 100)
  else if (property === 'fill') real.fill = clamp(n, 0, 100)
  else if (property === 'z') real.z = n
  else if (property === 'speedX') real.vx = n
  else if (property === 'speedY') real.vy = n
}
/** Before or behind every other Copy of its layer. False if the budget is spent: then the rule must stop for this step. */
export function toFront(world: ReadWorld, copy: ReadCopy, front = true): boolean {
  if (!spend(world, 'tests', world.copies.length)) return false
  const real = change(world, copy)
  if (!real) return true
  for (const other of world.copies) {
    if (other === copy || other.removed || other.layer !== copy.layer) continue
    if (front && other.z >= real.z) real.z = other.z + 1
    if (!front && other.z <= real.z) real.z = other.z - 1
  }
  return true
}

// ---- Values

/** A Project or Scene Value, or a Copy's. The wrong type, or a Copy without it, changes nothing. */
export function setValue(world: ReadWorld, id: ValueId, to: ValueData, copy: ReadCopy | null = null): void {
  const real = open(world)
  const known = world.game.index.values.get(id)
  if (!known) return
  let home: Record<ValueId, ValueData> | null = null
  if (copy) home = change(world, copy)?.values ?? null
  else if (known.home === 'project') home = real.projectValues
  else if (known.home === 'scene') home = real.sceneValues
  if (!home || !Object.hasOwn(home, id) || typeof home[id] !== typeof to) return
  let value = to
  if (typeof value === 'number') value = safe(world, value, copy)
  if (typeof value === 'string') value = value.slice(0, TEXT_LENGTH)
  if (home[id] === value) return
  home[id] = value
  if (copy) touch(copy as unknown as CopyState, id)
  else if (known.def.saved) real.savedChanged = true
}
/** Back to their starting values, and the host is told to store those. */
export function forgetSaved(world: ReadWorld): void {
  const real = open(world)
  for (const def of world.game.project.values) {
    if (!def.saved) continue
    real.projectValues[def.id] = def.start
    real.savedChanged = true
  }
}

// ---- Traits

const traitIn = (copy: CopyState, type: TraitType): TraitState | undefined =>
  copy.traits.find((trait) => trait.type === type)
/** Would this trait break a pair that the editor refuses (03 section 6), as it is or with a new setting? Reported if so. */
function isRefused(
  world: ReadWorld,
  copy: ReadCopy,
  trait: Frozen<TraitState>,
  settings = trait.settings,
): boolean {
  const { mover } = TRAITS[trait.type]
  // Put last, because the later of two stays off. A mover takes the place of any other.
  const others = copy.traits.filter(
    ({ type, on }) => on && type !== trait.type && !(mover && TRAITS[type].mover),
  )
  const next = { type: trait.type, on: true, settings }
  const refused = checkTraits([...others, next], sceneOf(world).view).some(
    ({ trait: type }) => type === next.type,
  )
  if (refused) report(world, 'traitRefused', 'warning', copy)
  return refused
}
/**
 * Switching a mover on switches the others off. A trait it lacks, or that rests here, stays as it is. Nothing changes
 * if checkTraits() refuses it beside the others.
 */
export function setTrait(world: ReadWorld, copy: ReadCopy, type: TraitType, on: boolean): void {
  const now = copy.removed ? undefined : traitOf(copy, type)
  if (!now || now.resting || now.on === on || (on && isRefused(world, copy, now))) return
  const real = change(world, copy)
  const trait = real && traitIn(real, type)
  if (!real || !trait) return
  if (on && TRAITS[type].mover) {
    for (const other of real.traits) {
      if (other.on && TRAITS[other.type].mover) switchTo(real, other, false)
    }
  }
  switchTo(real, trait, on)
  if (on && type === 'car') startDriving(world, real)
  if (!on && real.leaving === type) real.leaving = null
}
/** Another mover has just handed over. The Car keeps its velocity and points along it, or the way it was drawn. */
function startDriving(world: ReadWorld, copy: CopyState): void {
  if (!copy.car) return
  const { vx, vy, x, y, car } = copy
  const heading = vx * vx + vy * vy >= 25 ? direction(vx, vy) : copy.facing
  copy.car = { ...car, heading, steer: 0, stuck: 0, backing: 0, lastX: x, lastY: y, drive: null }
  turnTo(world, copy, heading)
}
function switchTo(copy: CopyState, trait: TraitState, on: boolean): void {
  trait.on = on
  touch(copy, `${trait.type}.on`)
}
/** Giving a setting the value it has does nothing. A value it cannot take is refused; numbers are kept in range. */
export function setSetting(
  world: ReadWorld,
  copy: ReadCopy,
  type: TraitType,
  name: string,
  to: SettingData,
): void {
  const spec = Object.hasOwn(TRAITS[type].settings, name) ? TRAITS[type].settings[name] : undefined
  const real = change(world, copy)
  const trait = real && traitIn(real, type)
  if (!spec || !real || !trait) return
  let value = to
  const word = typeof value === 'string' && spec.options?.includes(value)
  if (typeof value === 'number' && spec.type === 'number') {
    const n = safe(world, value, copy)
    value = clamp(n, spec.min ?? Number.NEGATIVE_INFINITY, spec.max ?? Number.POSITIVE_INFINITY)
  } else if (spec.type === 'yesNo' ? typeof value !== 'boolean' : !word) {
    const id = typeof value === 'string' && ['thing', 'path', 'control'].includes(spec.type)
    if (!id) {
      report(world, 'badSetting', 'warning', copy)
      return
    }
  }
  if (trait.settings[name] === value) return
  // No number can break a pair.
  const matters = trait.on && !trait.resting && typeof value !== 'number'
  if (matters && isRefused(world, copy, trait, { ...trait.settings, [name]: value })) return
  trait.settings[name] = value
  touch(real, `${type}.${name}`)
}
/** Asks a trait to act in the next phase 2: 'jump', 'restart', 'letGo'. */
export function askTrait(world: ReadWorld, copy: ReadCopy, type: TraitType, request: string): void {
  const real = change(world, copy)
  const trait = real && traitIn(real, type)
  if (!real || !trait?.on) return
  if (!trait.requests.includes(request)) trait.requests.push(request)
  if (request === 'restart' && real.leaving === type) real.leaving = null
}

// ---- Remove

/** Gone for rules at once. Its picture may fade from phase 6. */
export function removeCopy(world: ReadWorld, copy: ReadCopy): void {
  const real = change(world, copy)
  if (!real) return
  if (world.tracing.level !== 'off' && world.running && !real.removed) {
    const { thing, serial } = real
    open(world).gone.push({ serial, thing, why: 'rule', rule: world.running })
  }
  real.removed = true
  open(world).budget.removed++
}
/** For traits: gone at the end of this step, once the rules have seen it. A rule may still save it. */
export function removeAtEnd(world: ReadWorld, copy: ReadCopy, by: TraitType): void {
  const real = change(world, copy)
  if (real && real.leaving === null) real.leaving = by
}

// ---- Sound, effects, juice

/** False if the budget is spent: then the rule must stop for this step. */
export function playSound(world: ReadWorld, sound: AssetId, volume: number): boolean {
  if (!spend(world, 'effects')) return false
  open(world).cues.push({ kind: 'sound', sound, volume: clamp(safe(world, volume), 0, 100) })
  return true
}
export function burst(world: ReadWorld, preset: string, at: ReadCopy): boolean {
  if (!spend(world, 'effects')) return false
  const { x, y, height, serial } = at
  open(world).cues.push({ kind: 'burst', preset, copy: serial, x, y, height })
  return true
}
export function stopSounds(world: ReadWorld): void {
  if (world.cues.at(-1)?.kind !== 'stopSounds') open(world).cues.push({ kind: 'stopSounds' })
}
/** The largest shake of a step wins, so there is never more than one. */
export function shake(world: ReadWorld, strength: number, seconds: number): void {
  const { cues } = open(world)
  const next = { strength: Math.max(0, safe(world, strength)), seconds: Math.max(0, safe(world, seconds)) }
  const now = cues.find((cue) => cue.kind === 'shake')
  if (!now) cues.push({ kind: 'shake', ...next })
  else if (next.strength > now.strength) Object.assign(now, next)
}
/** In percent. Closer than this, the camera's usual dead zone fills the view. Further, a tile is a few pixels. */
export const ZOOM = { least: 25, most: 400 } as const
/**
 * The camera moves at the end of the step. A new zoom starts from where the last one has got to. Asked again for what is
 * already on its way, it carries on, so a rule may ask in every step.
 */
export function zoomCamera(world: ReadWorld, percent: number, seconds: number): void {
  if (!Number.isFinite(percent)) {
    report(world, 'notFinite', 'warning')
    return
  }
  const { camera } = open(world)
  const from = zoomNow(world)
  const to = clamp(onGrid(percent), ZOOM.least, ZOOM.most)
  const steps = toSteps(safe(world, seconds))
  if (steps > 0 && to === camera.glide?.to) return
  if (to === from) delete camera.glide
  else camera.glide = { from, to, step: 0, steps }
}
/** Asking for the track already playing does nothing. */
export function playMusic(world: ReadWorld, track: AssetId | null): void {
  const { music, step } = open(world)
  if (music.track === track) return
  music.track = track
  music.since = Math.max(0, step)
}
export function setMusicVolume(world: ReadWorld, volume: number): void {
  open(world).music.volume = clamp(safe(world, volume), 0, 100)
}
/** One landing. Null means the screen. Beyond 64 a step it is dropped, and never costs the rule anything. */
export function addJuice(world: ReadWorld, action: string, on: ReadCopy | null, juice: Juice): void {
  const { juiceCues, running, step } = open(world)
  if (juice.off || juiceCues.length >= JUICE_A_STEP) return
  const { x, y, height, layer, serial } = on ?? { x: 0, y: 0, height: 0, layer: null, serial: null }
  const at = { copy: serial, layer, x, y, height }
  juiceCues.push({ step, rule: running ?? '', action, ...at, juice: safeJuice(juice) })
}

// ---- Scenes. All wait for the end of the step, and the last one asked for wins.

export function goToScene(world: ReadWorld, scene: SceneId): void {
  if (world.game.index.scenes.has(scene)) open(world).request = { kind: 'go', scene }
}
/** From the last one, the first. */
export function goToNextScene(world: ReadWorld): void {
  const { scenes } = world.game.project
  const next = scenes[(scenes.findIndex((scene) => scene.id === world.scene) + 1) % scenes.length]
  if (next) goToScene(world, next.id)
}
export function restartScene(world: ReadWorld): void {
  open(world).request = { kind: 'restartScene' }
}
export function restartGame(world: ReadWorld): void {
  open(world).request = { kind: 'restartGame' }
}
/**
 * The run is over once this step is finished: the runtime plays no other, so a scene change asked for in the same step
 * never comes. Only the first of a step counts. Gives whether this was it.
 */
export function endGame(world: ReadWorld, result: Ending, words: string): boolean {
  const real = open(world)
  if (real.ended) return false
  real.ended = { result, words: words.trim() === '' ? ENDING_WORDS[result] : words.slice(0, TEXT_LENGTH) }
  return true
}

// ---- Controls

/** Ask with these. They hide presses that the speech box has taken. */
const control = (world: ReadWorld, id: string, mask: number): boolean =>
  ((world.game.controls.get(id) ?? 0) & mask & ~world.taken.controls) !== 0
export const isHeld = (world: ReadWorld, id: string): boolean => control(world, id, world.input.held)
export const wasPressed = (world: ReadWorld, id: string): boolean => control(world, id, world.input.pressed)
export const wasReleased = (world: ReadWorld, id: string): boolean => control(world, id, world.input.released)
