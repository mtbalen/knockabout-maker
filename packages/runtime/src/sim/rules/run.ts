// What the rules of one step share while they run. It is made afresh for each phase, so nothing here is state.
import {
  isAnyTrait,
  isThingId,
  type LayerId,
  type LookId,
  type ProjectIndex,
  type Serial,
  type ThingId,
  thingsIn,
  traitOfAny,
  type ValueData,
} from '@knockabout/model'
import {
  BUDGET_NAMES,
  BUDGETS,
  type BudgetName,
  budgetLeft,
  copiesUnder,
  findCopy,
  type ReadCopy,
  report,
  spaceOf,
  spend,
  startRule,
  traitOf,
  type WorldFor,
} from '../core/index.ts'
import type { Cell, Picked } from './tables.ts'

export type World = WorldFor<'rules'>
type ReadMoment = World['moments'][number]
export type ContactKind = 'began' | 'touching' | 'ended'

/** Thrown when a budget is spent. The rule is abandoned for this step; what it has done stands. */
export class Stopped extends Error {}

const NOBODY: readonly ReadCopy[] = Object.freeze([])

export class Run {
  readonly world: World
  readonly index: ProjectIndex
  /** The Copies that the mentions of the present step stand for, in the order of its plan. */
  cells: readonly Cell[] = []
  /** What the rule has picked, for picked(). */
  picked: Picked = []
  loopIndex = 0
  /** "Every N seconds" conditions that fire in this step. */
  due: ReadonlySet<string> = new Set()
  /** The front visible Copy under the pointer when the rules began. It counts as input, so it is fixed for the step. */
  front: ReadCopy | null = null
  /** 'detail' tracing: live values met by the present condition. */
  notes: Record<string, ValueData> | null = null

  /** Has the present action found anybody? For tracing. */
  reached = false

  /** Looks that finished before the rules began, and whose they were. */
  finished: readonly { copy: ReadCopy; look: LookId | null }[] = []

  /** How many Copies all searches for a free place may still look at in this step. After that, any place will do. */
  looksLeft = 1_000_000

  /** Juice that has landed in this step: action and Copy. */
  readonly landed = new Set<string>()

  /** What the present top rule may still spend, and how much of that sim/core knows of. */
  private readonly left: Record<BudgetName, number> = { ...BUDGETS }
  private readonly told: Record<BudgetName, number> = { ...BUDGETS }
  /** Budgets spent from that sim/core does not know of. Most rules stop at their first condition and touch one, or none. */
  private readonly owing: BudgetName[] = []
  /** Those that it was told of since the last top rule began. For all others `left` is right as it is. */
  private readonly stale: BudgetName[] = []
  /** How often anybody had spent when that was last so. If somebody else has since, all are read again. */
  private spends = -1
  private things: Map<ThingId, ReadCopy[]> | null = null
  private readonly firsts = new Map<ThingId, number>()
  private readonly lists = new Map<string, { list: readonly ReadCopy[]; created: number; removed: number }>()
  private readonly members = new Map<string, ReadonlySet<ThingId>>()
  private readonly spaces = new Map<LayerId, string>()
  private readonly met = new Map<ContactKind, Map<string, [ReadCopy, ReadCopy][]>>()
  private raised: Map<string, ReadMoment[]> | null = null
  private serials: { of: Picked; all: ReadonlySet<Serial> } | null = null

  constructor(world: World) {
    this.world = world
    this.index = world.game.index
    this.count()
  }

  /** Notes what is fixed for the whole step. Before the first rule. */
  begin(asksPointer: boolean): void {
    const { pointer } = this.world.input
    if (asksPointer && pointer.id !== null) this.front = copiesUnder(this.world, pointer)[0] ?? null
    this.finished = this.moments('look.finishes').flatMap((moment) => {
      const copy = this.copy(moment.copy)
      return copy ? [{ copy, look: moment.name }] : []
    })
  }

  // ---- Budgets

  /** A top rule and all that is nested in it share half of each budget. */
  beginTop(rule: string): void {
    if (this.spends === this.world.budget.spends) {
      startRule(this.world, rule, this.stale)
      this.count(this.stale)
    } else {
      startRule(this.world, rule)
      this.count()
      this.spends = this.world.budget.spends
    }
    this.stale.length = 0
  }
  private count(names = BUDGET_NAMES): void {
    for (const name of names) {
      this.left[name] = budgetLeft(this.world, name)
      this.told[name] = this.left[name]
    }
  }
  /** Spends, or abandons the rule. Called for every Copy and formula, so sim/core is told in larger sums: see settle(). */
  pay(name: BudgetName, count = 1): void {
    // The two that are paid for in every formula and match have a path of their own, with names that are fixed.
    if (name === 'formulaParts') {
      const left = this.left.formulaParts
      if (left < count) this.runaway(name)
      if (left === this.told.formulaParts && count > 0) this.owing.push(name)
      this.left.formulaParts = left - count
      return
    }
    const left = this.left[name]
    if (left < count) this.runaway(name)
    if (left === this.told[name] && count > 0) this.owing.push(name)
    this.left[name] = left - count
  }
  /** Tells sim/core what has been spent. Whenever a top rule ends, and before core spends for itself. */
  settle(): void {
    for (const name of this.owing) {
      if (spend(this.world, name, this.told[name] - this.left[name])) this.spends++
      this.told[name] = this.left[name]
      this.stale.push(name)
    }
    this.owing.length = 0
  }
  /** For the functions of sim/core that spend by themselves and say no with false. */
  must(name: BudgetName, work: () => boolean): void {
    this.settle()
    const done = work()
    this.count()
    if (!done) this.runaway(name)
  }
  /** All whom the rule has picked so far. */
  pickedSerials(): ReadonlySet<Serial> {
    if (this.serials?.of !== this.picked) {
      const all = this.picked.flatMap(({ cols }) => cols.map((col) => new Set(col)))
      const list = all.flatMap((cells) => [...cells].flatMap((copy) => (copy ? [copy.serial] : [])))
      this.serials = { of: this.picked, all: new Set(list) }
    }
    return this.serials.all
  }
  /** How many more Copies and pairs this rule may test. */
  get testsLeft(): number {
    return this.left.tests
  }
  /** Reports a limit and abandons the rule. */
  runaway(name: string): never {
    report(this.world, `runaway.${name}`, 'error')
    throw new Stopped()
  }

  // ---- Copies

  private byThing(): Map<ThingId, ReadCopy[]> {
    if (!this.things) {
      this.things = new Map()
      for (const copy of this.world.copies) this.note(copy)
    }
    return this.things
  }
  private note(copy: ReadCopy): void {
    const list = this.things?.get(copy.thing)
    if (list) list.push(copy)
    else this.things?.set(copy.thing, [copy])
  }
  /** A rule has just made this one. */
  made(copy: ReadCopy): void {
    // If the lists are not there yet, they will find it.
    this.note(copy)
  }
  /** The Things a mention can stand for. */
  membersOf(ref: string): ReadonlySet<ThingId> {
    let found = this.members.get(ref)
    if (!found) {
      found = new Set(thingsIn(this.index, ref).map((thing) => thing.id))
      this.members.set(ref, found)
    }
    return found
  }
  /** Is it one of these, whether or not it has been removed? */
  is(copy: ReadCopy, ref: string): boolean {
    if (isThingId(ref)) return copy.thing === ref
    if (isAnyTrait(ref)) return traitOf(copy, traitOfAny(ref))?.on === true
    return this.membersOf(ref).has(copy.thing)
  }
  /** Every living Copy it stands for, by serial. The list never changes: later changes make a new one. */
  living(ref: string): readonly ReadCopy[] {
    const { created, removed } = this.world.budget
    const known = this.lists.get(ref)
    if (known && known.created === created && known.removed === removed) return known.list
    const all = this.byThing()
    let list: readonly ReadCopy[]
    if (isThingId(ref)) list = (all.get(ref) ?? NOBODY).filter((copy) => !copy.removed)
    else {
      const lists = [...this.membersOf(ref)].map((thing) => all.get(thing) ?? NOBODY)
      list = lists.flat().filter((copy) => !copy.removed && this.is(copy, ref))
      if (lists.length > 1) list = [...list].sort((a, b) => a.serial - b.serial)
    }
    // Which Copies are Solid can change without any being made or removed.
    if (!isAnyTrait(ref)) this.lists.set(ref, { list, created, removed })
    return list
  }
  first(ref: string): ReadCopy | null {
    if (isAnyTrait(ref)) {
      const list = this.living(ref)
      this.pay('formulaParts', list.length)
      return list[0] ?? null
    }
    let best: ReadCopy | null = null
    for (const thing of this.membersOf(ref)) {
      const list = this.byThing().get(thing) ?? NOBODY
      // Removed Copies never come back, so the search goes on from where it stopped.
      let at = this.firsts.get(thing) ?? 0
      while (list[at]?.removed) at++
      this.firsts.set(thing, at)
      const copy = list[at]
      if (copy && (!best || copy.serial < best.serial)) best = copy
    }
    return best
  }
  /** Copies on fixed layers and on backdrops are worlds of their own: they are never near those of another. */
  together(a: ReadCopy, b: ReadCopy): boolean {
    return a.layer === b.layer || this.spaceAt(a.layer) === this.spaceAt(b.layer)
  }
  spaceAt(layer: LayerId): string {
    let space = this.spaces.get(layer)
    if (space === undefined) {
      const found = this.index.layers.get(layer)?.layer
      space = found ? spaceOf(found) : ''
      this.spaces.set(layer, space)
    }
    return space
  }

  // ---- Facts of the step

  moments(id: string): readonly ReadMoment[] {
    if (!this.raised) {
      this.raised = new Map()
      for (const moment of this.world.moments) {
        const list = this.raised.get(moment.id)
        if (list) list.push(moment)
        else this.raised.set(moment.id, [moment])
      }
    }
    return this.raised.get(id) ?? []
  }
  /** Contacts between two kinds of Copy, each pair as [a, b]. Same-Thing pairs come both ways round. */
  contacts(kind: ContactKind, a: string, b: string): [ReadCopy, ReadCopy][] {
    let table = this.met.get(kind)
    if (!table) {
      table = new Map()
      const add = (x: ReadCopy, y: ReadCopy) => {
        const key = `${x.thing} ${y.thing}`
        const list = table?.get(key)
        if (list) list.push([x, y])
        else table?.set(key, [[x, y]])
      }
      for (const contact of this.world.contacts[kind]) {
        const [x, y] = [this.copy(contact.a), this.copy(contact.b)]
        if (!x || !y) continue
        add(x, y)
        add(y, x)
      }
      this.met.set(kind, table)
    }
    const out: [ReadCopy, ReadCopy][] = []
    if (table.size === 0) return out
    for (const x of this.membersOf(a)) {
      for (const y of this.membersOf(b)) for (const pair of table.get(`${x} ${y}`) ?? []) out.push(pair)
    }
    return out
  }
  copy(serial: Serial | null): ReadCopy | null {
    return serial === null ? null : findCopy<ReadCopy>(this.world, serial)
  }
}
