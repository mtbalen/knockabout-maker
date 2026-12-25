// Turns the Rulebooks of a project into something quick to run. Done once for each document, and kept beside it.
import {
  type Action,
  type AnyOf,
  type CatalogueEntry,
  type Condition,
  type Expr,
  isAnyOf,
  type Juice,
  type Mention,
  type Param,
  type ProjectIndex,
  planRule,
  type Rule,
  type Rulebook,
  type RuleId,
  type RulePlan,
  type SceneId,
  type SlotKey,
  type StepPlan,
  slotKey,
  type ThingRef,
  type ValueRef,
} from '@knockabout/model'
import type { Game } from '../core/index.ts'
import { ACTION_DEFS, type ActionDef } from './actions.ts'
import { type Ask, CONDITION_DEFS, type ConditionDef } from './conditions.ts'
import { compileExpr, type Formula, type Scope } from './formula.ts'

/** What conditions and actions have in common. */
export interface Step {
  id: string
  entry: CatalogueEntry
  mentions: readonly Mention[]
  /** The Copies of each gap: a place in `mentions`. For a Value of a Copy, whose it is. */
  at: Readonly<Record<string, number>>
  /** Gaps holding a number, text, yes/no or direction. */
  args: Readonly<Record<string, Formula>>
  /** Those of them that read from a Copy. */
  reads: ReadonlySet<string>
  /** The other gaps, as in the document: ids, options and names. Defaults are filled in. */
  raw: Readonly<Record<string, Param>>
}
export interface TestStep extends Step {
  kind: 'test'
  def: ConditionDef
  /** Quicker than def.test, but it leaves no notes for the trace. */
  ask: Ask | null
  not: boolean
}
export interface AnyStep {
  kind: 'any'
  id: string
  branches: readonly (readonly TestStep[])[]
  /** Slots that stay narrowed after it. */
  keeps: readonly SlotKey[]
}
export type WhenStep = TestStep | AnyStep
export interface ActStep extends Step {
  def: ActionDef
  /** Places in `mentions` that multiply its runs. */
  per: readonly number[]
  /** Where the Copy of each mention is found: a place in `per`, or -1. Targets are looked for instead. */
  from: readonly number[]
  /** The place of the subject in `mentions`, or -1. */
  subject: number
  makes: SlotKey | null
  juice: { juice: Juice; on: Mention | 'new' | 'subject' | 'screen' } | null
}
export type Loop =
  | { kind: 'each'; mention: Mention; key: SlotKey }
  /** `from` lists the Copies that `times` reads. */
  | { kind: 'repeat'; times: Formula; from: readonly Mention[] }
export interface RunnableRule {
  kind: 'rule'
  id: RuleId
  otherwise: boolean
  /** It had conditions, but all are off. Then it never runs, or it would run all the time. */
  silent: boolean
  when: readonly WhenStep[]
  pace: { kind: 'once' } | { kind: 'atMostEvery'; seconds: Formula } | null
  loop: Loop | null
  do: readonly ActStep[]
  nested: readonly CompiledRule[]
  /** Every slot narrowed once the When side has matched, in order. */
  slots: readonly SlotKey[]
}
export interface SkippedRule {
  kind: 'skipped'
  id: RuleId
  otherwise: boolean
  /** 'broken' is a fault of ours: validate() let through what could not be compiled. */
  why: 'off' | 'unfinished' | 'broken'
}
export type CompiledRule = RunnableRule | SkippedRule
export interface Clock {
  rule: RuleId
  /** The condition. */
  id: string
  seconds: Formula
}
export interface Book {
  /** Each list is a stretch of rules with no section's edge in it. */
  lists: readonly (readonly CompiledRule[])[]
  clocks: readonly Clock[]
  /** Some rule asks what is under the pointer. */
  usesPointer: boolean
}

const isExpr = (param: Param): param is Expr => typeof param !== 'object' || (param !== null && 'f' in param)
const isRef = (param: Param): param is ThingRef =>
  typeof param === 'object' && param !== null && 'ref' in param
const isValue = (param: Param): param is ValueRef =>
  typeof param === 'object' && param !== null && 'value' in param
const FORMULAS: ReadonlySet<string> = new Set(['number', 'text', 'yesNo', 'any', 'direction'])

function compileStep(index: ProjectIndex, plan: StepPlan, given: Readonly<Record<string, Param>>): Step {
  const { entry, mentions } = plan
  const at: Record<string, number> = {}
  const args: Record<string, Formula> = {}
  const raw: Record<string, Param> = {}
  const reads = new Set<string>()
  const place = (ref: ThingRef, target = false) => {
    const found = mentions.findIndex(
      (m) => slotKey(m.ref) === slotKey(ref) && (m.use === 'target') === target,
    )
    if (found < 0) throw new Error(`${plan.id} does not mention ${slotKey(ref)}.`)
    return found
  }
  for (const [name, spec] of Object.entries(entry.params)) {
    const param = given[name] === undefined ? spec.default : given[name]
    if (param === undefined || param === null) continue
    if (isRef(param)) at[name] = place(param, spec.role === 'target')
    else if (isValue(param)) {
      if (param.of) at[name] = place(param.of)
      raw[name] = param
    } else if (isExpr(param) && FORMULAS.has(spec.kind)) {
      const cell = (ref: ThingRef) => {
        reads.add(name)
        return place(ref)
      }
      args[name] = compileExpr(param, { index, cell, picked: plan.picked })
    } else raw[name] = param
  }
  return { id: plan.id, entry, mentions, at, args, reads, raw }
}
function compileTest(index: ProjectIndex, condition: Condition, plan: RulePlan): TestStep {
  const planned = plan.steps.get(condition.id)
  const def = planned && CONDITION_DEFS[planned.entry.id]
  if (!def) throw new Error(`Nothing tests ${condition.test}.`)
  const step = compileStep(index, planned, condition.with)
  return {
    ...step,
    kind: 'test',
    def,
    ask: (def.kind === 'plain' && def.bind?.(step)) || null,
    not: condition.not === true,
  }
}
function compileAny(index: ProjectIndex, step: AnyOf, plan: RulePlan): AnyStep | null {
  const branches = step.any.flatMap((conditions) => {
    const tests = conditions
      .filter((condition) => !condition.off)
      .map((condition) => compileTest(index, condition, plan))
    // With nothing switched on, a branch is not there. It must not make the whole block true.
    return tests.length > 0 ? [tests] : []
  })
  if (branches.length === 0) return null
  return { kind: 'any', id: step.id, branches, keeps: plan.keeps.get(step.id) ?? [] }
}
function compileAction(index: ProjectIndex, action: Action, plan: RulePlan): ActStep {
  const planned = plan.steps.get(action.id)
  const def = planned && ACTION_DEFS[planned.entry.id]
  if (!def) throw new Error(`Nothing does ${action.act}.`)
  const on = planned.juiceOn
  const { juice } = action
  const landing = typeof on === 'object' && on.use === 'subject' ? 'subject' : on
  const { mentions } = planned
  const per = planned.runsPer.map((mention) => mentions.indexOf(mention))
  return {
    ...compileStep(index, planned, action.with),
    def,
    per,
    from: mentions.map(({ slot }, i) =>
      per.findIndex((at) => at === i || (slot !== null && mentions[at]?.slot === slot)),
    ),
    subject: mentions.findIndex((mention) => mention.use === 'subject'),
    makes: planned.makes ?? null,
    juice: juice && landing ? { juice, on: landing } : null,
  }
}

function compileRule(game: Game, rule: Rule, plan: RulePlan, clocks: Clock[]): CompiledRule {
  const { index, unfinished } = game
  const otherwise = rule.otherwise === true
  const skipped = (why: SkippedRule['why']): SkippedRule => ({ kind: 'skipped', id: rule.id, otherwise, why })
  if (rule.off) return skipped('off')
  if (unfinished.has(rule.id)) return skipped('unfinished')
  const mine: Clock[] = []
  try {
    const when: WhenStep[] = []
    const add = (test: TestStep) => {
      const seconds = test.entry.id === 'time.every' ? test.args.seconds : undefined
      if (seconds) mine.push({ rule: rule.id, id: test.id, seconds })
    }
    for (const step of rule.when) {
      if (step.off) continue
      if (isAnyOf(step)) {
        const any = compileAny(index, step, plan)
        if (!any) continue
        for (const branch of any.branches) for (const test of branch) add(test)
        when.push(any)
      } else {
        const test = compileTest(index, step, plan)
        add(test)
        when.push(test)
      }
    }
    const outside: Scope = {
      index,
      cell: () => {
        throw new Error('A pace may not mention a Copy.')
      },
      picked: plan.picked,
    }
    const pace =
      rule.pace?.kind === 'atMostEvery'
        ? { kind: 'atMostEvery' as const, seconds: compileExpr(rule.pace.seconds, outside) }
        : (rule.pace ?? null)
    let loop: Loop | null = null
    if (rule.loop?.kind === 'repeat') {
      const cell = (ref: ThingRef) => plan.times.findIndex((m) => slotKey(m.ref) === slotKey(ref))
      const times = compileExpr(rule.loop.times, { ...outside, cell })
      loop = { kind: 'repeat', times, from: plan.times }
    } else if (plan.loop) {
      loop = { kind: 'each', mention: plan.loop, key: plan.loop.slot ?? slotKey(plan.loop.ref) }
    }
    const acts: ActStep[] = []
    for (const action of rule.do) {
      if (action.off) continue
      acts.push(compileAction(index, action, plan))
    }
    const nested = (rule.rules ?? []).map((inner) => {
      return compileRule(game, inner, plan.nested.get(inner.id) as RulePlan, mine)
    })
    clocks.push(...mine)
    return {
      kind: 'rule',
      id: rule.id,
      otherwise,
      silent: rule.when.length > 0 && when.length === 0,
      when,
      pace,
      loop,
      do: acts,
      nested,
      slots: plan.narrowed,
    }
  } catch {
    // The host is told when the rule's turn comes.
    return skipped('broken')
  }
}

function compileBook(game: Game, book: Rulebook): Book {
  const clocks: Clock[] = []
  const lists: CompiledRule[][] = []
  const addList = (items: Rulebook['items']) => {
    let list: CompiledRule[] = []
    for (const item of items) {
      if (item.kind === 'rule') list.push(compileRule(game, item, planRule(game.index, item), clocks))
      else if (item.kind === 'section') {
        lists.push(list)
        list = []
        if (!item.off) addList(item.items)
      }
    }
    lists.push(list)
  }
  addList(book.items)
  return { lists: lists.filter((list) => list.length > 0), clocks, usesPointer: lists.some(asksPointer) }
}
const POINTER: ReadonlySet<string> = new Set(['pointer.presses', 'pointer.isOver', 'pointer.isOverNone'])
const asksPointer = (rules: readonly CompiledRule[]): boolean =>
  rules.some(
    (rule) =>
      rule.kind === 'rule' &&
      (rule.when
        .flatMap((step) => (step.kind === 'any' ? step.branches.flat() : [step]))
        .some((test) => POINTER.has(test.entry.id)) ||
        asksPointer(rule.nested)),
  )

interface Compiled {
  shared: Book | null
  scenes: Map<SceneId, Book>
}
const known = new WeakMap<Game, Compiled>()
/** The shared Rulebook, if this scene uses it, then the scene's own. */
export function booksOf(game: Game, scene: SceneId): Book[] {
  let compiled = known.get(game)
  if (!compiled) {
    compiled = { shared: null, scenes: new Map() }
    known.set(game, compiled)
  }
  const doc = game.index.scenes.get(scene)
  if (!doc) return []
  let own = compiled.scenes.get(scene)
  if (!own) {
    own = compileBook(game, doc.rules)
    compiled.scenes.set(scene, own)
  }
  if (!doc.useSharedRules) return [own]
  compiled.shared ??= compileBook(game, game.project.sharedRules)
  return [compiled.shared, own]
}
