// Phase 5: spec 02 section 7.
import type { ValueData } from '@knockabout/model'
import { endRule, type InputFrame, nameRule, report, toSteps } from '../core/index.ts'
import { act, missing } from './act.ts'
import {
  type Book,
  booksOf,
  type CompiledRule,
  type Loop,
  type RunnableRule,
  type WhenStep,
} from './compile.ts'
import { explain } from './explain.ts'
import { match } from './match.ts'
import { Run, Stopped, type World } from './run.ts'
import {
  type Cell,
  type Column,
  distinctOf,
  findColumn,
  joinTables,
  keepRows,
  makeTable,
  type Picked,
  rowsOf,
  serialOf,
  type Table,
  without,
} from './tables.ts'
import { Trace } from './trace.ts'

/** After this many steps running in which a rule threw, it is switched off. */
const FAILURES = 3
/** What "every N seconds" keeps in world.pace, under its condition's id: the scene step it last fired on. */
const LAST = 'last'

/** Phase 5. Shared Rulebook, then the scene's. Moments are in world.moments; the core empties them afterwards. */
export function runRules(world: World, _input: InputFrame): void {
  const books = booksOf(world.game, world.scene)
  const run = new Run(world)
  run.begin(books.some((book) => book.usesPointer))
  run.due = wind(run, books)
  const engine = new Engine(run)
  for (const book of books) for (const list of book.lists) engine.top(list)
  endRule(world)
  engine.finish()
}

/**
 * The clocks of "every N seconds" run whether or not the rest of their rules hold. N is read now, before any rule, so a
 * formula takes effect smoothly. A clock never catches up.
 */
function wind(run: Run, books: readonly Book[]): ReadonlySet<string> {
  const { world } = run
  const due = new Set<string>()
  for (const { clocks } of books) {
    for (const { rule, id, seconds } of clocks) {
      run.beginTop(rule)
      try {
        const steps = toSteps(seconds(run) as number, 1)
        if (world.sceneStep - (world.pace[id]?.[LAST] ?? 0) < steps) continue
        world.pace[id] = { [LAST]: world.sceneStep }
        due.add(id)
      } catch (fault) {
        // The rule itself will fail in the same way, or has spent the budget and is reported.
        if (!(fault instanceof Stopped)) report(world, 'ruleFailed', 'error')
      } finally {
        run.settle()
      }
    }
  }
  return due
}

type Chain = 'none' | 'open' | 'done' | 'skipped'

class Engine {
  private readonly run: Run
  private readonly trace: Trace
  /** Rules that threw in this step, and rules that did before but not in this one. */
  private readonly failed = new Set<string>()
  private readonly ran = new Set<string>()
  constructor(run: Run) {
    this.run = run
    this.trace = new Trace(run)
  }

  top(rules: readonly CompiledRule[]): void {
    this.list(rules, [], true)
  }
  /** Rules in one list, with the chains of "otherwise" between them. */
  private list(rules: readonly CompiledRule[], picked: Picked, top: boolean): void {
    let chain: Chain = 'none'
    for (const rule of rules) {
      if (rule.otherwise && chain !== 'open') {
        this.trace.skip(rule, chain === 'done' ? 'otherwise' : 'chain')
        continue
      }
      if (rule.kind === 'skipped') {
        if (rule.why === 'broken') {
          nameRule(this.run.world, rule.id)
          report(this.run.world, 'ruleBroken', 'error')
        }
        this.trace.skip(rule, rule.why)
        if (!rule.otherwise) chain = 'skipped'
        continue
      }
      chain = this.guarded(rule, picked, top) ? 'done' : 'open'
    }
  }
  /** Did its When side match? A rule that fails or runs out of budget counts as matched, so "otherwise" stays quiet. */
  private guarded(rule: RunnableRule, picked: Picked, top: boolean): boolean {
    const { run } = this
    const { world } = run
    const failure = world.failures[rule.id]
    if (failure?.off) {
      this.trace.skip(rule, 'failed')
      return true
    }
    if (top) run.beginTop(rule.id)
    else nameRule(world, rule.id)
    const loopIndex = run.loopIndex
    try {
      // Inside a loop, even a rule that looks at nothing must cost something.
      if (!top) run.pay('tests', 1 + rule.when.length)
      const matched = this.rule(rule, picked)
      if (failure) this.ran.add(rule.id)
      return matched
    } catch (fault) {
      if (fault instanceof Stopped) {
        this.trace.stopped(rule)
        // The budget belongs to the top rule and all in it, so all of it stops.
        if (!top) throw fault
        return true
      }
      nameRule(world, rule.id)
      report(world, 'ruleFailed', 'error')
      this.failed.add(rule.id)
      return true
    } finally {
      run.loopIndex = loopIndex
      run.notes = null
      if (top) run.settle()
    }
  }
  private rule(rule: RunnableRule, before: Picked): boolean {
    const { trace } = this
    if (rule.silent) {
      trace.skip(rule, 'allOff')
      return false
    }
    let picked: Picked | null = before
    for (const step of rule.when) {
      const now: Picked = picked
      picked = this.ask(rule, step, now)
      if (!picked) return false
    }
    if (rule.pace) {
      picked = this.hold(rule, picked)
      if (!picked) {
        trace.skip(rule, 'pace')
        return true
      }
    }
    trace.fired(rule, picked)
    if (!rule.loop) this.body(rule, picked)
    else if (rule.loop.kind === 'each') this.each(rule, rule.loop, picked)
    else this.repeat(rule, rule.loop, picked)
    return true
  }
  private ask(rule: RunnableRule, step: WhenStep, picked: Picked): Picked | null {
    const { run, trace } = this
    if (!trace.wants(rule.id)) return match(run, step, picked)
    const before = run.testsLeft
    run.notes = {}
    const found = match(run, step, picked)
    const { notes } = run
    run.notes = null
    if (!found) {
      const values: Record<string, ValueData> = { ...explain(run, step, picked), ...notes }
      trace.failed(rule, step.id, values, before - run.testsLeft)
    }
    return found
  }

  private body(rule: RunnableRule, before: Picked): void {
    const { run } = this
    let picked = before
    if (!this.trace.wants(rule.id)) for (const step of rule.do) picked = act(run, step, picked)
    else picked = this.watched(rule, picked)
    if (rule.nested.length === 0) return
    run.pay('tests', rule.nested.length)
    this.list(rule.nested, picked, false)
    nameRule(run.world, rule.id)
  }
  /** The same, for a rule whose reasons are asked for. */
  private watched(rule: RunnableRule, before: Picked): Picked {
    const { run, trace } = this
    let picked = before
    for (const step of rule.do) {
      run.reached = false
      const next = act(run, step, picked)
      if (run.reached) trace.found(rule, step.id)
      else trace.nobody(rule, step.id, missing(run, step.mentions, picked))
      picked = next
    }
    return picked
  }
  private each(rule: RunnableRule, { mention, key }: Extract<Loop, { kind: 'each' }>, before: Picked): void {
    const { run } = this
    let picked = before
    if (mention.slot === null) picked = [...before, makeTable([key], [run.living(mention.ref.ref)])]
    const { table, col } = findColumn(picked, key) as { table: Table; col: number }
    let others = without(picked, [table])
    let removed = -1
    let index = 0
    for (const copy of distinctOf(table, col)) {
      if (!copy || (mention.only !== undefined && copy.thing !== mention.only)) continue
      const rows = (rowsOf(table, col).get(copy) ?? []).filter((row) =>
        table.cols.every((c) => !c[row]?.removed),
      )
      if (removed !== run.world.budget.removed) {
        // Matches that hold a removed Copy are left out, in every table.
        removed = run.world.budget.removed
        others = others.map((other) => withoutRemoved(run, other))
      }
      if (rows.length === 0 || others.some((other) => other.size === 0)) continue
      run.pay('loops')
      run.loopIndex = ++index
      this.body(rule, [...others, keepRows(table, rows)])
    }
    if (this.trace.wants(rule.id)) {
      if (index > 0) this.trace.found(rule, rule.id)
      else this.trace.nobody(rule, rule.id, missing(run, [mention], picked))
    }
  }
  private repeat(rule: RunnableRule, loop: Extract<Loop, { kind: 'repeat' }>, picked: Picked): void {
    const { run } = this
    run.picked = picked
    run.cells = loop.from.map(({ ref, slot, only }): Cell => {
      if (slot === null) return run.first(ref.ref)
      const { table, col } = findColumn(picked, slot) as { table: Table; col: number }
      return distinctOf(table, col).find((copy) => !only || copy?.thing === only) ?? null
    })
    const times = Math.floor(loop.times(run) as number)
    for (let i = 1; i <= times; i++) {
      run.pay('loops')
      run.loopIndex = i
      this.body(rule, picked)
    }
  }

  /** Pace: drops the matches that are held back. Null if none is left. A match is one of every picked slot. */
  private hold(rule: RunnableRule, picked: Picked): Picked | null {
    const { run } = this
    const { world } = run
    const joined = joinTables(run, picked)
    const columns = rule.slots.map((slot) => joined.cols[joined.keys.indexOf(slot)] as Column)
    const size = columns.length === 0 ? 1 : joined.size
    run.pay('tests', size)
    const memory = { ...world.pace[rule.id] }
    world.pace[rule.id] = memory
    const now = world.sceneStep
    const wait = rule.pace?.kind === 'atMostEvery' ? toSteps(rule.pace.seconds(run) as number) : null
    const kept: number[] = []
    const seen = new Set<string>()
    for (let row = 0; row < size; row++) {
      const key = columns.map((col) => serialOf(col[row])).join()
      const last = memory[key]
      if (wait === null) {
        // "Only when it starts": it keeps the last step on which this match was there.
        if (last === undefined || last < now - 1 || seen.has(key)) kept.push(row)
        memory[key] = now
      } else if (last === undefined || last <= now || seen.has(key)) {
        // "At most every": it keeps the step from which this match may run again.
        kept.push(row)
        memory[key] = now + wait
      }
      if (kept.at(-1) === row) seen.add(key)
    }
    if (kept.length === 0) return null
    return columns.length === 0 ? picked : [keepRows(joined, kept)]
  }

  /** Counts failures, and forgets matches that no longer hold anything back. */
  finish(): void {
    const { world } = this.run
    for (const id of this.failed) {
      const inARow = (world.failures[id]?.inARow ?? 0) + 1
      world.failures[id] = { inARow, off: inARow >= FAILURES }
      nameRule(world, id)
      if (inARow === FAILURES) report(world, 'ruleSwitchedOff', 'error')
    }
    endRule(world)
    for (const id of this.ran) if (!this.failed.has(id)) delete world.failures[id]
    for (const [id, memory] of Object.entries(world.pace)) {
      if (Object.hasOwn(memory, LAST)) continue
      const live = Object.entries(memory).filter(([, step]) => step >= world.sceneStep)
      if (live.length === 0) delete world.pace[id]
      else if (live.length < Object.keys(memory).length) world.pace[id] = Object.fromEntries(live)
    }
    this.trace.finish()
  }
}
function withoutRemoved(run: Run, table: Table): Table {
  run.pay('tests', table.size)
  const rows: number[] = []
  for (let row = 0; row < table.size; row++) if (table.cols.every((col) => !col[row]?.removed)) rows.push(row)
  return keepRows(table, rows)
}
