// Which rules fired, on which Copies, and why others did not: spec 03 section 11, and the Rulebook in 04. It only
// looks. It spends no budget, draws no random numbers and changes nothing.
import type { Id, RuleId, ValueData } from '@knockabout/model'
import type { Nobody } from '../core/index.ts'
import type { CompiledRule, RunnableRule } from './compile.ts'
import type { Run, World } from './run.ts'
import { distinctOf, findColumn, type Picked } from './tables.ts'

type Entry = World['trace'][number]
/**
 * Why a rule did not run, when it was not a condition. Told as `failed` with the rule's own id as its step, and this
 * under `why`.
 * chain: the rule its "otherwise" follows is off or unfinished. otherwise: that rule matched. allOff: it has
 * conditions, and all are off. pace: it matched, and its pace held every match back. budget: it was stopped part way.
 * failed: it threw three steps running. broken: the engine could not read it.
 */
export type WhyNot =
  'off' | 'unfinished' | 'broken' | 'chain' | 'otherwise' | 'allOff' | 'pace' | 'budget' | 'failed'

export class Trace {
  private readonly run: Run
  private readonly on: boolean
  private readonly detailed: ReadonlySet<RuleId>
  /** One for each rule, however often a loop ran it. */
  private readonly entries = new Map<RuleId, { entry: Entry; slots: Map<string, Set<number>> }>()
  /** Actions that found somebody in one turn of a loop, and need not in the next. */
  private readonly reached = new Set<Id>()
  constructor(run: Run) {
    this.run = run
    const { level, rules } = run.world.tracing
    this.on = level !== 'off'
    this.detailed = new Set(level === 'detail' ? rules : [])
  }
  /** Is the reason asked for? */
  wants(rule: RuleId): boolean {
    return this.detailed.has(rule)
  }
  private at(rule: RuleId) {
    let found = this.entries.get(rule)
    if (!found) {
      found = { entry: { rule, fired: false, picked: [], failed: null }, slots: new Map() }
      this.entries.set(rule, found)
    }
    return found
  }
  /** `picked` is what the When side picked. If a loop runs the rule more than once, it is all of them together. */
  fired(rule: RunnableRule, picked: Picked): void {
    if (!this.on) return
    const { entry, slots } = this.at(rule.id)
    entry.fired = true
    entry.failed = null
    for (const slot of rule.slots) {
      const found = findColumn(picked, slot)
      if (!found) continue
      const all = slots.get(slot) ?? new Set()
      slots.set(slot, all)
      for (const copy of distinctOf(found.table, found.col)) if (copy) all.add(copy.serial)
    }
  }
  failed(rule: RunnableRule, step: Id, values: Record<string, ValueData>, count: number): void {
    if (!this.wants(rule.id)) return
    const { entry } = this.at(rule.id)
    if (!entry.fired && !entry.failed) entry.failed = { step, values, count }
  }
  skip(rule: CompiledRule, why: WhyNot): void {
    if (!this.wants(rule.id)) return
    const { entry } = this.at(rule.id)
    if (!entry.fired && !entry.failed) entry.failed = { step: rule.id, values: { why }, count: 0 }
  }
  /** An action found somebody. Only loops do an action more than once. */
  found(rule: RunnableRule, step: Id): void {
    if (this.run.loopIndex === 0) return
    this.reached.add(step)
    const entry = this.entries.get(rule.id)?.entry
    if (!entry?.nobody) return
    entry.nobody = entry.nobody.filter((each) => each.step !== step)
    if (entry.nobody.length === 0) delete entry.nobody
  }
  nobody(rule: RunnableRule, step: Id, who: Omit<Nobody, 'step'> | null): void {
    if (!who || this.reached.has(step)) return
    const { entry } = this.at(rule.id)
    if (entry.nobody?.some((each) => each.step === step)) return
    entry.nobody = [...(entry.nobody ?? []), { step, ...who }]
  }
  /** Out of budget. It may have fired before that. */
  stopped(rule: RunnableRule): void {
    if (!this.wants(rule.id)) return
    this.at(rule.id).entry.failed = { step: rule.id, values: { why: 'budget' }, count: 0 }
  }
  finish(): void {
    if (!this.on) return
    this.run.world.trace = [...this.entries.values()].map(({ entry, slots }) => {
      entry.picked = [...slots].map(([slot, copies]) => ({ slot, copies: [...copies].sort((a, b) => a - b) }))
      return entry
    })
  }
}
