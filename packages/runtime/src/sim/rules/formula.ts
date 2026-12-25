// Formulas become functions once, when the project is first played. Spec 02 section 11. The parser is the model's.
import {
  COPY_FUNCTIONS,
  type Expr,
  type FormulaNode,
  namesCopies,
  type PickedSlots,
  type ProjectIndex,
  parseFormula,
  slotKey,
  type ThingRef,
  type ValueData,
} from '@knockabout/model'
import { fromView, toGround } from '../../view/index.ts'
import {
  angle,
  asText,
  chance,
  clamp,
  cos,
  distance,
  pow,
  type ReadCopy,
  report,
  sceneOf,
  sin,
  zoomNow,
} from '../core/index.ts'
import { BLANK, copyReader } from './reads.ts'
import type { Run } from './run.ts'
import { type Column, distinctOf, findColumn } from './tables.ts'
import { cut, lower, pad, round, slice, textNumber, upper } from './words.ts'

export type Formula = (run: Run) => ValueData
/** What a formula may ask about the rule it stands in. */
export interface Scope {
  index: ProjectIndex
  /** The place of a mention in run.cells. */
  cell(ref: ThingRef): number
  /** What picked() counts here. */
  picked: PickedSlots
}
interface Part {
  run: Formula
  /** Parts always worked out with it. Branches that may be skipped pay for themselves. */
  cost: number
}
type N = (run: Run) => number
type T = (run: Run) => string

/** Anything not finite is 0, with a warning. */
function sure(run: Run, n: number): number {
  if (Number.isFinite(n)) return n + 0
  report(run.world, 'notFinite', 'warning')
  return 0
}

const NUMBERS: Readonly<Record<string, (...n: number[]) => number>> = {
  abs: (n = 0) => Math.abs(n),
  min: (...all) => Math.min(...all),
  max: (...all) => Math.max(...all),
  clamp: (n = 0, a = 0, b = 0) => clamp(n, Math.min(a, b), Math.max(a, b)),
  round: (n = 0, places = 0) => round(n, places),
  floor: (n = 0) => Math.floor(n),
  ceil: (n = 0) => Math.ceil(n),
  mod: (a = 0, b = 0) => {
    const rest = a % b
    return rest !== 0 && rest < 0 !== b < 0 ? rest + b : rest
  },
  sqrt: (n = 0) => Math.sqrt(n),
  pow: (a = 0, b = 0) => pow(a, b),
  sign: (n = 0) => Math.sign(n),
  lerp: (a = 0, b = 0, t = 0) => a + (b - a) * t,
  sin: (d = 0) => sin(d),
  cos: (d = 0) => cos(d),
  angle: (x1 = 0, y1 = 0, x2 = 0, y2 = 0) => angle(x1, y1, x2, y2),
  distance: (x1 = 0, y1 = 0, x2 = 0, y2 = 0) => distance(x1, y1, x2, y2),
}
const CHANCE: Readonly<Record<string, (run: Run, a: number, b: number) => number>> = {
  random: (run, a, b) => {
    const [low, high] = [Math.min(a, b), Math.max(a, b)]
    const n = low + chance(run.world, 'rules') * (high - low)
    return n < high ? n : low // Rounding may reach the top, which is not included.
  },
  randomWhole: (run, a, b) => {
    const [low, high] = [Math.ceil(Math.min(a, b)), Math.floor(Math.max(a, b))]
    const drawn = chance(run.world, 'rules')
    return low > high ? high : Math.min(high, low + Math.floor(drawn * (high - low + 1)))
  },
}
/** Long texts cost more, so that no formula can hide much work in one part. */
const payFor = (run: Run, ...texts: string[]) => {
  for (const text of texts) if (text.length >= 64) run.pay('formulaParts', text.length >> 6)
}

export function pointerOnPlane(run: Run): { x: number; y: number } {
  const { world } = run
  const at = fromView(world.input.pointer, world.camera, world.game.project.viewSize)
  return toGround(sceneOf(world).view, at, 0)
}
const GAME: Readonly<Record<string, Readonly<Record<string, N>>>> = {
  scene: {
    time: ({ world }) => world.sceneStep / 60,
    width: ({ world }) => sceneOf(world).width,
    height: ({ world }) => sceneOf(world).height,
  },
  pointer: { x: (run) => pointerOnPlane(run).x, y: (run) => pointerOnPlane(run).y },
  camera: {
    x: ({ world }) => toGround(sceneOf(world).view, world.camera, 0).x,
    y: ({ world }) => toGround(sceneOf(world).view, world.camera, 0).y,
    zoom: ({ world }) => zoomNow(world),
  },
  speech: { choice: ({ world }) => world.speech.choice },
  loop: { index: (run) => run.loopIndex },
}

const lazy = ({ run: work, cost }: Part): Formula => {
  return (run) => {
    run.pay('formulaParts', cost)
    return work(run)
  }
}

function nameOf(node: Extract<FormulaNode, { kind: 'name' }>, scope: Scope): Part {
  const { id, path } = node
  if (namesCopies(id)) {
    const at = scope.cell(refOf(node))
    const { type, read } = copyReader(scope.index, path)
    return {
      cost: 1,
      run: (run) => {
        const copy = run.cells[at]
        if (copy) return read(run, copy)
        report(run.world, 'noCopy', 'warning')
        return BLANK[type]
      },
    }
  }
  if (id.startsWith('v_')) {
    const known = scope.index.values.get(id)
    if (!known) throw new Error(`${id} is missing.`)
    const blank = BLANK[known.def.type]
    // As valueNow() finds it, with its home looked up beforehand: most of what rules read is a Value of the game.
    if (known.home === 'project') return { cost: 1, run: ({ world }) => world.projectValues[id] ?? blank }
    return { cost: 1, run: ({ world }) => world.sceneValues[id] ?? blank }
  }
  const read = GAME[id]?.[path[0] ?? '']
  if (!read) throw new Error(`There is no ${id}.`)
  return { cost: 1, run: read }
}

/** count, picked, total and so on. Each Copy read costs one part. */
function aboutCopies(fn: string, arg: FormulaNode | undefined, scope: Scope): Part {
  if (arg?.kind !== 'name') throw new Error(`${fn} needs a Thing.`)
  const { id } = arg
  const all = (run: Run): readonly ReadCopy[] => {
    const list = run.living(id)
    run.pay('formulaParts', list.length)
    return list
  }
  if (fn === 'count') return { cost: 1, run: (run) => all(run).length }
  if (fn === 'picked') {
    const slot = scope.picked.get(slotKey({ ref: id, ...(arg.as ? { as: arg.as } : {}) } as ThingRef))
    if (!slot) return { cost: 1, run: (run) => all(run).length }
    return {
      cost: 1,
      run: (run) => {
        const found = findColumn(run.picked, slot.key)
        const copies: Column = found ? distinctOf(found.table, found.col) : []
        run.pay('formulaParts', copies.length)
        return copies.filter((copy) => copy && (!slot.only || copy.thing === slot.only)).length
      },
    }
  }
  const { read } = copyReader(scope.index, arg.path)
  return {
    cost: 1,
    run: (run) => {
      const numbers = all(run).map((copy) => read(run, copy) as number)
      if (numbers.length === 0) return 0
      if (fn === 'highest') return numbers.reduce((a, b) => Math.max(a, b))
      if (fn === 'lowest') return numbers.reduce((a, b) => Math.min(a, b))
      const sum = numbers.reduce((a, b) => a + b, 0)
      return sure(run, fn === 'average' ? sum / numbers.length : sum)
    },
  }
}

/** Of the scene's timer, or of a Copy's own. */
function timeLeft([name, whose]: readonly FormulaNode[], scope: Scope): Part {
  const words = partOf(name as FormulaNode, scope)
  const at = whose?.kind === 'name' ? scope.cell(refOf(whose)) : null
  return {
    cost: words.cost + (at === null ? 1 : 2),
    run: (run) => {
      const wanted = words.run(run) as string
      payFor(run, wanted)
      const holder = at === null ? run.world : run.cells[at]
      if (!holder) report(run.world, 'noCopy', 'warning')
      return (holder?.timers.find((timer) => timer.name === wanted)?.left ?? 0) / 60
    },
  }
}
const refOf = ({ id, as }: Extract<FormulaNode, { kind: 'name' }>) =>
  ({ ref: id, ...(as ? { as } : {}) }) as ThingRef

function callOf(node: Extract<FormulaNode, { kind: 'call' }>, scope: Scope): Part {
  const { fn } = node
  if (COPY_FUNCTIONS.has(fn)) return aboutCopies(fn, node.args[0], scope)
  if (fn === 'timeLeft') return timeLeft(node.args, scope)
  const args = node.args.map((arg) => partOf(arg, scope))
  if (fn === 'if') {
    const [test, yes, no] = args as [Part, Part, Part]
    const [first, second] = [lazy(yes), lazy(no)]
    return { cost: 1 + test.cost, run: (run) => (test.run(run) ? first(run) : second(run)) }
  }
  const cost = args.reduce((sum, arg) => sum + arg.cost, 1)
  const numbers = NUMBERS[fn]
  const parts = args.map((arg) => arg.run)
  const [a, b, c] = parts
  if (numbers && parts.length === 1) return { cost, run: (run) => sure(run, numbers((a as N)(run))) }
  if (numbers && parts.length === 2)
    return { cost, run: (run) => sure(run, numbers((a as N)(run), (b as N)(run))) }
  if (numbers) return { cost, run: (run) => sure(run, numbers(...parts.map((part) => (part as N)(run)))) }
  const drawn = CHANCE[fn]
  if (drawn) return { cost, run: (run) => sure(run, drawn(run, (a as N)(run), (b as N)(run))) }
  const text = (work: (run: Run, text: string) => ValueData): Part => ({
    cost,
    run: (run) => {
      const words = (a as T)(run)
      payFor(run, words)
      return work(run, words)
    },
  })
  switch (fn) {
    case 'length':
      return text((_, words) => Array.from(words).length)
    case 'upper':
      return text((_, words) => upper(words))
    case 'lower':
      return text((_, words) => lower(words))
    case 'number':
      return text((_, words) => textNumber(words))
    case 'slice':
      return text((run, words) => slice(words, (b as N)(run), (c as N)(run)))
    case 'contains':
      return text((run, words) => {
        const wanted = (b as T)(run)
        // At worst, a search compares every letter of one with every letter of the other.
        run.pay('formulaParts', Math.floor((words.length * wanted.length) / 1024))
        return words.includes(wanted)
      })
    case 'pad':
      return { cost, run: (run) => pad((a as N)(run), (b as N)(run)) }
    default:
      throw new Error(`There is no ${fn}.`)
  }
}

function partOf(node: FormulaNode, scope: Scope): Part {
  switch (node.kind) {
    case 'number':
    case 'text':
    case 'yesNo': {
      const { value } = node
      return { cost: 1, run: () => value }
    }
    case 'name':
      return nameOf(node, scope)
    case 'call':
      return callOf(node, scope)
    case 'unary': {
      const of = partOf(node.of, scope)
      const cost = of.cost + 1
      if (node.op === 'not') return { cost, run: (run) => !of.run(run) }
      return { cost, run: (run) => 0 - (of.run(run) as number) }
    }
    case 'binary': {
      const [left, right] = [partOf(node.left, scope), partOf(node.right, scope)]
      const { op } = node
      if (op === 'and' || op === 'or') {
        const rest = lazy(right)
        const enough = op === 'or'
        return { cost: left.cost + 1, run: (run) => (left.run(run) === enough ? enough : rest(run)) }
      }
      const cost = left.cost + right.cost + 1
      if (op === '&') {
        return {
          cost,
          run: (run) => {
            const [a, b] = [asText(left.run(run)), asText(right.run(run))]
            payFor(run, a, b)
            return cut(a + b)
          },
        }
      }
      const [a, b] = [left.run as N, right.run as N]
      const work: Readonly<Record<typeof op, Formula>> = {
        '+': (run) => sure(run, a(run) + b(run)),
        '-': (run) => sure(run, a(run) - b(run)),
        '*': (run) => sure(run, a(run) * b(run)),
        '/': (run) => sure(run, a(run) / b(run)),
        '=': (run) => a(run) === b(run),
        '!=': (run) => a(run) !== b(run),
        '<': (run) => a(run) < b(run),
        '<=': (run) => a(run) <= b(run),
        '>': (run) => a(run) > b(run),
        '>=': (run) => a(run) >= b(run),
      }
      return { cost, run: work[op] }
    }
  }
}

/** A plain value costs nothing. Throws if the formula does not parse, which validate() has already ruled out. */
export function compileExpr(expr: Expr, scope: Scope): Formula {
  if (typeof expr !== 'object') return () => expr
  const parsed = parseFormula(expr.f)
  if (!parsed.ok) throw new Error(parsed.error.message)
  return lazy(partOf(parsed.tree, scope))
}
