// One entry for each condition of the catalogue: spec 02 sections 9 and 12. Each says whether it is true for the
// Copies in run.cells. Which Copies to ask about is decided in match.ts.
import {
  CONDITION_BY_ID,
  isTraitType,
  type LookId,
  lookFor,
  type TraitType,
  type ValueData,
  type ValueRef,
} from '@knockabout/model'
import {
  areaOf,
  type Body,
  bodyOf,
  chance,
  direction,
  facingStep,
  isHeld,
  isInView,
  isOutside,
  layerOf,
  lookOf,
  nearestFacing,
  type ReadCopy,
  toSteps,
  traitOf,
  turnBetween,
  viewOf,
  wasPressed,
  wasReleased,
} from '../core/index.ts'
import type { Step } from './compile.ts'
import { valueNow } from './reads.ts'
import type { ContactKind, Run } from './run.ts'
import { distinctOf, findColumn } from './tables.ts'

export type Test = (run: Run, step: Step) => boolean
/** A test with its step looked up beforehand, for conditions that are asked of very many Copies. */
export type Ask = (run: Run) => boolean
export type ConditionDef =
  | { kind: 'plain'; test: Test; bind?: (step: Step) => Ask }
  /** True for these Copies and no others: moments, and what the pointer is on. */
  | { kind: 'listed'; list: (run: Run, step: Step) => readonly (ReadCopy | null)[] }
  /** Pairs. Contacts are a list already; for the rest, `reach` is as far apart as two anchors can be. */
  | { kind: 'contact'; contact: ContactKind }
  | {
      kind: 'pair'
      reach: (run: Run, step: Step, all: () => readonly ReadCopy[]) => number
      test: (run: Run, step: Step, reach: number) => boolean
    }
  | { kind: 'nearest' }

// ---- Reading gaps

export function arg(run: Run, step: Step, name: string): ValueData {
  const value = step.args[name]?.(run) ?? 0
  if (run.notes && !Object.hasOwn(run.notes, name)) run.notes[name] = value
  return value
}
export const num = (run: Run, step: Step, name: string): number => arg(run, step, name) as number
export const word = (step: Step, name: string): string => step.raw[name] as string
export const copyAt = (run: Run, step: Step, name: string): ReadCopy =>
  run.cells[step.at[name] as number] as ReadCopy
const note = (run: Run, name: string, value: ValueData) => {
  if (run.notes && !Object.hasOwn(run.notes, name)) run.notes[name] = value
}

// ---- Places

/** For a Look with no shape, the anchor. */
const boxOf = (run: Run, copy: ReadCopy): Body =>
  bodyOf(run.world, copy) ?? {
    ...{ x0: copy.x, y0: copy.y, x1: copy.x, y1: copy.y },
    ...{ z0: copy.height, z1: copy.height, shape: 'box' },
  }
/** Wholly outside the scene, or the view for a layer fixed to the screen. */
export const isOut = (run: Run, copy: ReadCopy, side: Side = 'any'): boolean =>
  isOutside(boxOf(run, copy), areaOf(run.world, copy), side)
type Side = 'any' | 0 | 90 | 180 | 270
const sideOf = (step: Step) => (step.raw.side ?? 'any') as Side

function isAtEdge(run: Run, copy: ReadCopy, side: Side): boolean {
  const [body, area] = [boxOf(run, copy), areaOf(run.world, copy)]
  if (isOutside(body, area)) return false
  const at = {
    0: body.x1 >= area.x1,
    90: body.y1 >= area.y1,
    180: body.x0 <= area.x0,
    270: body.y0 <= area.y0,
  }
  return side === 'any' ? at[0] || at[90] || at[180] || at[270] : at[side]
}
export function squareApart(a: ReadCopy, b: ReadCopy): number {
  const [dx, dy] = [a.x - b.x, a.y - b.y]
  return dx * dx + dy * dy
}
/** How far two footprints are from overlapping. Below 0, they do. */
export function footprintGap(a: Body, b: Body): number {
  const across = Math.max(a.x0 - b.x1, b.x0 - a.x1)
  const down = Math.max(a.y0 - b.y1, b.y0 - a.y1)
  const boxes = across > 0 && down > 0 ? Math.sqrt(across * across + down * down) : Math.max(across, down)
  if (boxes >= 0 || (a.shape === 'box' && b.shape === 'box')) return boxes
  const round = a.shape === 'circle' ? a : b
  const other = round === a ? b : a
  const r = (round.x1 - round.x0) / 2
  const [cx, cy] = [round.x0 + r, round.y0 + r]
  if (other.shape === 'circle') {
    const [dx, dy] = [cx - (other.x0 + other.x1) / 2, cy - (other.y0 + other.y1) / 2]
    return Math.sqrt(dx * dx + dy * dy) - r - (other.x1 - other.x0) / 2
  }
  const dx = cx - Math.max(other.x0, Math.min(other.x1, cx))
  const dy = cy - Math.max(other.y0, Math.min(other.y1, cy))
  return Math.sqrt(dx * dx + dy * dy) - r
}
/** Heights mean something here: an isometric scene, and not a fixed layer or a backdrop. */
export function hasHeight(run: Run, copy: ReadCopy): boolean {
  const layer = layerOf(run.world, copy)
  return layer !== null && viewOf(run.world, layer).kind === 'isometric'
}
/** Is `high` over `low`? */
function isOver(run: Run, high: ReadCopy, low: ReadCopy): boolean {
  if (!hasHeight(run, high) || !run.together(high, low)) return false
  const [a, b] = [bodyOf(run.world, high), bodyOf(run.world, low)]
  return a !== null && b !== null && a.z0 >= b.z1 && footprintGap(a, b) < 0
}
/** Twice the furthest that any of these reaches from its anchor. */
function widest(run: Run, all: readonly ReadCopy[]): number {
  let most = 0
  for (const copy of all) {
    const body = bodyOf(run.world, copy)
    if (!body) continue
    most = Math.max(most, copy.x - body.x0, body.x1 - copy.x, copy.y - body.y0, body.y1 - copy.y)
  }
  return most * 2
}

// ---- Shapes of entries

const plain = (test: Test): ConditionDef => ({ kind: 'plain', test })
const one = (test: (run: Run, copy: ReadCopy, step: Step) => boolean): ConditionDef =>
  plain((run, step) => test(run, copyAt(run, step, 'who'), step))
/** Copies that a moment names. */
const moment = (
  id: string,
  fits: (run: Run, step: Step, moment: { name: string; number: number }) => boolean = () => true,
): ConditionDef => ({
  kind: 'listed',
  list: (run, step) =>
    run.moments(id).flatMap((m) => (m.copy !== null && fits(run, step, m) ? [run.copy(m.copy)] : [])),
})
const happened = (id: string): ConditionDef => plain((run) => run.moments(id).length > 0)
const pointer = (key: 'pressed' | 'held' | 'released'): ConditionDef =>
  plain(({ world }) => world.input.pointer[key] && !world.taken.pointer)
/** Any distance will do. */
const ANYWHERE = Number.POSITIVE_INFINITY

export function lookShown(run: Run, copy: ReadCopy, look: LookId): boolean {
  const own = lookFor(run.index, copy.thing, look)
  return own !== undefined && copy.look === own.id
}

const COMPARE: Readonly<Record<string, (a: ValueData, b: ValueData) => boolean>> = {
  '=': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
}

const OWN: Readonly<Record<string, ConditionDef>> = {
  // Scene and time
  'scene.starts': happened('scene.starts'),
  always: plain(() => true),
  'time.every': plain((run, step) => run.due.has(step.id)),
  'copy.every': one((run, copy, step) => {
    return copy.age > 0 && copy.age % toSteps(num(run, step, 'seconds'), 1) === 0
  }),
  'timer.finishes': plain((run, step) => {
    return run.moments('timer.finishes').some(({ name }) => name === word(step, 'name'))
  }),
  'timer.isRunning': plain((run, step) => {
    return run.world.timers.some(({ name }) => name === word(step, 'name'))
  }),
  'copy.timerFinishes': moment('copy.timerFinishes', (_, step, m) => m.name === word(step, 'name')),
  'copy.timerIsRunning': one((_, copy, step) => copy.timers.some(({ name }) => name === word(step, 'name'))),
  // Player
  'input.pressed': plain((run, step) => wasPressed(run.world, word(step, 'control'))),
  'input.held': plain((run, step) => isHeld(run.world, word(step, 'control'))),
  'input.released': plain((run, step) => wasReleased(run.world, word(step, 'control'))),
  'input.device': plain((run, step) => (run.world.input.device ?? 'keyboard') === word(step, 'device')),
  'pointer.pressed': pointer('pressed'),
  'pointer.held': pointer('held'),
  'pointer.released': pointer('released'),
  'pointer.presses': {
    kind: 'listed',
    list: ({ world, front }) => (world.input.pointer.pressed && !world.taken.pointer ? [front] : []),
  },
  'pointer.isOver': { kind: 'listed', list: ({ front }) => [front] },
  'pointer.isOverNone': plain((run, step) => {
    const mention = step.mentions[0]
    const { front } = run
    if (!mention || !front || !run.is(front, mention.ref.ref)) return true
    const found = mention.slot === null ? null : findColumn(run.picked, mention.slot)
    return found !== null && !distinctOf(found.table, found.col).includes(front)
  }),
  'button.pressed': moment('button.pressed'),
  // Speech
  'speech.answered': plain((run, step) => {
    const answers = run.moments('speech.answered').filter(({ name }) => name === word(step, 'name'))
    if (answers.length === 0) return false
    const choice = num(run, step, 'choice')
    return answers.some(({ number }) => number === choice)
  }),
  'speech.finishes': happened('speech.finishes'),
  'speech.isOpen': plain(({ world: { speech } }) => speech.open !== null && speech.openFor !== CLOSED),
  // Contact and place
  'copy.touches': { kind: 'contact', contact: 'began' },
  'copy.isTouching': { kind: 'contact', contact: 'touching' },
  'copy.stopsTouching': { kind: 'contact', contact: 'ended' },
  'copy.isNear': {
    kind: 'pair',
    // Worked out once, unless it differs from Copy to Copy. Then it cannot narrow the search.
    reach: (run, step) => (step.reads.has('distance') ? ANYWHERE : num(run, step, 'distance')),
    test: (run, step, reach) => {
      const [a, b] = [copyAt(run, step, 'a'), copyAt(run, step, 'b')]
      const far = reach === ANYWHERE ? num(run, step, 'distance') : reach
      return far >= 0 && run.together(a, b) && squareApart(a, b) <= far * far
    },
  },
  'copy.isOutside': one((run, copy, step) => isOut(run, copy, sideOf(step))),
  'copy.isAtEdge': one((run, copy, step) => isAtEdge(run, copy, sideOf(step))),
  'copy.isOnScreen': one((run, copy) => isInView(run.world, copy)),
  'copy.isMoving': one((_, copy) => copy.vx !== 0 || copy.vy !== 0),
  // Direction and height
  'copy.isFacing': one((run, copy, step) => {
    const wanted = num(run, step, 'direction')
    return nearestFacing(facingStep(lookOf(run.world, copy.look)), wanted, copy.facing) === copy.facing
  }),
  'copy.isFacingCopy': {
    kind: 'pair',
    reach: () => ANYWHERE,
    test: (run, step) => {
      const [a, b] = [copyAt(run, step, 'a'), copyAt(run, step, 'b')]
      if (!run.together(a, b)) return false
      const [dx, dy] = [b.x - a.x, b.y - a.y]
      const within = num(run, step, 'degrees')
      return (dx === 0 && dy === 0) || turnBetween(direction(dx, dy), a.facing) <= within
    },
  },
  'copy.isOver': {
    kind: 'pair',
    reach: (run, _, all) => widest(run, all()),
    test: (run, step) => isOver(run, copyAt(run, step, 'a'), copyAt(run, step, 'b')),
  },
  'copy.isBeneath': {
    kind: 'pair',
    reach: (run, _, all) => widest(run, all()),
    test: (run, step) => isOver(run, copyAt(run, step, 'b'), copyAt(run, step, 'a')),
  },
  'copy.isInAir': one((_, copy) => copy.falling),
  'copy.lands': moment('copy.lands'),
  // Values and numbers
  'value.compare': {
    kind: 'plain',
    test: (run, step) => {
      const [left, right] = [arg(run, step, 'left'), arg(run, step, 'right')]
      return COMPARE[word(step, 'op')]?.(left, right) ?? false
    },
    bind: ({ args, raw }) => {
      const { left, right } = args
      const test = COMPARE[raw.op as string]
      if (!left || !right || !test) throw new Error('Something to compare is missing.')
      return (run) => test(left(run), right(run))
    },
  },
  'value.isYes': {
    kind: 'plain',
    test: (run, step) => {
      const { value } = step.raw.value as ValueRef
      const now =
        valueNow(run, value, step.at.value === undefined ? null : copyAt(run, step, 'value')) === true
      note(run, 'value', now)
      return now
    },
    bind: ({ at, raw }) => {
      const { value } = raw.value as ValueRef
      const place = at.value
      if (place === undefined) return (run) => valueNow(run, value, null) === true
      return (run) => valueNow(run, value, run.cells[place] as ReadCopy) === true
    },
  },
  // Every living one counts, picked or not: "left" means left in the scene.
  'copy.noneLeft': plain((run, step) => run.first(step.mentions[0]?.ref.ref ?? '') === null),
  'random.chance': plain((run, step) => {
    const percent = num(run, step, 'percent')
    return chance(run.world, 'rules') * 100 < percent
  }),
  // Choosing
  'pick.nearest': { kind: 'nearest' },
  // Copies and Looks
  'copy.appears': moment('copy.appears'),
  'look.is': one((run, copy, step) => lookShown(run, copy, word(step, 'look'))),
  'look.finishes': {
    kind: 'listed',
    list: (run, step) =>
      run.finished.flatMap(({ copy, look }) => {
        const wanted = lookFor(run.index, copy.thing, word(step, 'look'))
        return wanted && wanted.id === look ? [copy] : []
      }),
  },
  'trait.isOn': one((_, copy, step) => traitOf(copy, word(step, 'trait') as TraitType)?.on === true),
}

/** What `openFor` holds once a box is to close in phase 6: the player moved on, or a rule stopped the talking. */
export const ANSWERED = -1
export const CLOSED = -2

/** Trait conditions follow a pattern: a moment of that name, or a reading that is a plain yes. */
function ofTrait(id: string): ConditionDef {
  const [type = '', name = ''] = id.split('.')
  if (CONDITION_BY_ID.get(id)?.kind !== 'moment') {
    return one((_, copy) => {
      const trait = isTraitType(type) ? traitOf(copy, type) : null
      return trait?.on === true && trait.readings[name] === true
    })
  }
  return moment(id, (_, step, m) => {
    const side = sideOf(step)
    return side === 'any' || m.number === side
  })
}
export const CONDITION_DEFS: Readonly<Record<string, ConditionDef>> = Object.fromEntries(
  [...CONDITION_BY_ID.keys()].flatMap((id) => {
    const def = OWN[id] ?? (isTraitType(id.split('.')[0] ?? '') ? ofTrait(id) : undefined)
    return def ? [[id, def]] : []
  }),
)
