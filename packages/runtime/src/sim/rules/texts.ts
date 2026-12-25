// The words that text and button Things show: phase 7.
import { checkFormula, type Expr, parseFormula, projectScope, type ThingRef } from '@knockabout/model'
import type { Game, InputFrame } from '../core/index.ts'
import { asText, thingOf } from '../core/index.ts'
import { compileExpr, type Formula } from './formula.ts'
import { Run, Stopped, type World } from './run.ts'
import { cut } from './words.ts'

interface Words {
  /** Null if the formula cannot be used. Then nothing shows. */
  formula: Formula | null
  /** The Copies it reads. */
  refs: readonly ThingRef[]
}
const known = new WeakMap<Game, Map<string, Words>>()

function wordsFor(game: Game, expr: Exclude<Expr, number | boolean | string>): Words {
  let all = known.get(game)
  if (!all) {
    all = new Map()
    known.set(game, all)
  }
  let words = all.get(expr.f)
  if (!words) {
    words = compile(game, expr)
    all.set(expr.f, words)
  }
  return words
}
function compile({ index }: Game, expr: { f: string }): Words {
  const parsed = parseFormula(expr.f)
  if (!parsed.ok || !checkFormula(parsed.tree, projectScope(index, 'thing')).ok)
    return { formula: null, refs: [] }
  const refs: ThingRef[] = []
  const formula = compileExpr(expr, { index, cell: (ref) => refs.push(ref) - 1, picked: new Map() })
  return { formula, refs }
}

/** Phase 7. Works out each Copy's shownText. A formula that names the Copy's own Thing means that Copy. */
export function refreshTexts(world: World, _input: InputFrame): void {
  const run = new Run(world)
  for (const copy of world.copies) {
    const text = thingOf(world, copy)?.text
    if (!text) continue
    const expr = copy.text ?? text.content
    if (typeof expr !== 'object') {
      copy.shownText = cut(asText(expr))
      continue
    }
    const { formula, refs } = wordsFor(world.game, expr)
    if (!formula) {
      copy.shownText = ''
      continue
    }
    try {
      run.cells = refs.map(({ ref, as }) => {
        if (as) return null
        return run.is(copy, ref) ? copy : run.first(ref)
      })
      copy.shownText = cut(asText(formula(run)))
    } catch (fault) {
      // Out of budget: the words stay as they were, and the host has been told.
      if (!(fault instanceof Stopped)) throw fault
    }
  }
  run.settle()
}
