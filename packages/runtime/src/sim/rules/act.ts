// How often an action runs, and on which Copies: spec 02 section 6, "Actions". Also where its juice lands: spec 07.
import type { Mention, SlotKey } from '@knockabout/model'
import { addJuice, type Nobody, type ReadCopy } from '../core/index.ts'
import type { ActStep } from './compile.ts'
import { squareApart } from './conditions.ts'
import type { Run } from './run.ts'
import {
  bySerial,
  type Cell,
  type Column,
  distinctOf,
  dropColumns,
  findColumn,
  joinTables,
  makeTable,
  type Picked,
  rowsOf,
  serialOf,
  type Table,
} from './tables.ts'

/** The different combinations of Copies that an action runs for, in order of serial. */
interface Runs {
  /** One cell for each of `per`. */
  list: readonly (readonly Cell[])[]
  /** The rows they came from, for linking a new Copy to its match. Null if nothing narrowed was mentioned. */
  wide: Table | null
  /** The columns of `wide` that hold each of `per`. */
  cols: readonly number[]
}
/** A column for Copies that nobody narrowed: not a slot, and dropped again. */
const LOOSE = '*'

/** For an action about no Copy. */
const ONCE: Readonly<Runs> = Object.freeze({
  list: Object.freeze([Object.freeze([])]),
  wide: null,
  cols: Object.freeze([]),
})

function runsOf(run: Run, step: ActStep, picked: Picked): Runs {
  if (step.per.length === 0) return ONCE
  const mentions = step.per.map((at) => step.mentions[at] as Mention)
  const [first] = mentions
  if (first && mentions.length === 1) {
    if (first.slot === null) {
      return { list: run.living(first.ref.ref).map((copy) => [copy]), wide: null, cols: [] }
    }
    const { table, col } = columnOf(picked, first.slot)
    return { list: distinctOf(table, col).map((cell) => [cell]), wide: table, cols: [col] }
  }
  const tables: Table[] = []
  mentions.forEach((mention, i) => {
    if (mention.slot === null) tables.push(makeTable([`${LOOSE}${i}`], [run.living(mention.ref.ref)]))
    else {
      const { table } = columnOf(picked, mention.slot)
      if (!tables.includes(table)) tables.push(table)
    }
  })
  const wide = joinTables(run, tables)
  const cols = mentions.map((mention, i) => wide.keys.indexOf(mention.slot ?? `${LOOSE}${i}`))
  run.pay('tests', wide.size)
  const found = new Map<string, Cell[]>()
  for (let row = 0; row < wide.size; row++) {
    const cells = cols.map((col) => wide.cols[col]?.[row] as Cell)
    const key = keyOf(cells)
    if (!found.has(key)) found.set(key, cells)
  }
  const list = [...found.values()].sort((a, b) => {
    for (let i = 0; i < a.length; i++) {
      const order = bySerial(a[i] as Cell, b[i] as Cell)
      if (order !== 0) return order
    }
    return 0
  })
  return { list, wide, cols }
}
const keyOf = (cells: readonly Cell[]): string => cells.map(serialOf).join()
function columnOf(picked: Picked, key: SlotKey): { table: Table; col: number } {
  const found = findColumn(picked, key)
  if (!found) throw new Error(`Nothing is known of ${key}.`)
  return found
}

/** The nearest one to aim at: of those picked, only the ones linked to this run. Null if there is nobody. */
function targetOf(
  run: Run,
  step: ActStep,
  picked: Picked,
  mention: Mention,
  subject: ReadCopy,
  cells: readonly Cell[],
): ReadCopy | null {
  let from: Column
  if (mention.slot === null) from = run.living(mention.ref.ref)
  else {
    const { table, col } = columnOf(picked, mention.slot)
    // The rows of its table that belong to this run.
    const linked = step.per.flatMap((at, i) => {
      const slot = step.mentions[at]?.slot
      const found = typeof slot === 'string' ? table.keys.indexOf(slot) : -1
      return found >= 0 ? [{ col: found, cell: cells[i] as Cell }] : []
    })
    const [first, ...rest] = linked
    if (!first) from = distinctOf(table, col)
    else {
      const rows = rowsOf(table, first.col).get(first.cell) ?? []
      run.pay('tests', rows.length)
      from = rows
        .filter((row) => rest.every((other) => table.cols[other.col]?.[row] === other.cell))
        .map((row) => table.cols[col]?.[row] as Cell)
    }
  }
  run.pay('tests', from.length)
  let best: ReadCopy | null = null
  let least = 0
  for (const copy of from) {
    if (!copy || copy === subject || (mention.only !== undefined && copy.thing !== mention.only)) continue
    if (!run.together(copy, subject)) continue
    const far = squareApart(copy, subject)
    if (!best || far < least || (far === least && copy.serial < best.serial)) {
      best = copy
      least = far
    }
  }
  return best
}

const isAside = ({ use }: Mention) => use === 'formula' || use === 'juice'
/** Whom an action, or a loop, looked for in vain. Asked only when it found nobody, so it costs a game nothing. */
export function missing(run: Run, mentions: readonly Mention[], picked: Picked): Omit<Nobody, 'step'> | null {
  const named = ({ ref: { ref, as } }: Mention) => (as ? `${ref}~${as}` : ref)
  const target = mentions.find(({ use }) => use === 'target')
  // What a sum reads, and where juice lands, comes last: with nobody there the action goes on.
  const asked = [...mentions].sort((a, b) => Number(isAside(a)) - Number(isAside(b)))
  for (const mention of asked) {
    const { slot, ref, only } = mention
    const found = slot === null ? null : findColumn(picked, slot)
    const all = (found ? distinctOf(found.table, found.col) : run.living(ref.ref)).filter(
      (copy) => copy && (only === undefined || copy.thing === only),
    )
    if (all.length === 0) return { who: named(mention), why: 'none' }
    if (mention !== target && all.every((copy) => copy?.removed)) return { who: named(mention), why: 'gone' }
  }
  if (!target) return null
  // Somebody is there, but only the one who looks, or nobody who can be reached.
  const subject = mentions.find(({ use }) => use === 'subject')
  const isSame =
    subject && [...run.membersOf(subject.ref.ref)].some((thing) => run.membersOf(target.ref.ref).has(thing))
  return isSame ? { who: `${target.ref.ref}~other`, why: 'none' } : { who: named(target), why: 'apart' }
}

/** Does one action for all its runs. Gives back what is picked afterwards: "the new Splash" may have joined it. */
export function act(run: Run, step: ActStep, picked: Picked): Picked {
  const { mentions, from, subject: subjectAt } = step
  const runs = runsOf(run, step, picked)
  const made = new Map<string, Cell>()
  let did = false
  run.picked = picked
  next: for (const cells of runs.list) {
    const now: Cell[] = new Array(mentions.length).fill(null)
    for (let i = 0; i < mentions.length; i++) {
      const mention = mentions[i] as Mention
      if (mention.use === 'target') continue
      const at = from[i] as number
      const cell = at < 0 ? run.first(mention.ref.ref) : (cells[at] as Cell)
      if (at >= 0) {
        // Nobody to act on, or a Baddie that is no Crab where the rule says Crab.
        if (cell === null && mention.use === 'subject') continue next
        if (cell !== null && mention.only !== undefined && cell.thing !== mention.only) continue next
      }
      now[i] = cell
    }
    const subject = subjectAt < 0 ? null : (now[subjectAt] ?? null)
    for (let i = 0; i < mentions.length; i++) {
      const mention = mentions[i] as Mention
      if (mention.use !== 'target') continue
      const target = subject && targetOf(run, step, picked, mention, subject, cells)
      if (!target) continue next
      now[i] = target
    }
    run.pay('actions')
    run.cells = now
    const result = step.def(run, step)
    if (!subject?.removed || result !== false) run.reached = true
    if (result === false) continue
    did = true
    if (step.makes !== null && result !== true) made.set(keyOf(cells), result)
    if (step.juice) {
      if (step.juice.on === 'subject') land(run, step, subject)
      else if (step.juice.on === 'new' && result !== true) land(run, step, result)
    }
  }
  if (did && step.juice && typeof step.juice.on === 'object') {
    for (const copy of pickedNow(run, picked, step.juice.on)) if (copy) land(run, step, copy)
  } else if (did && step.juice?.on === 'screen') land(run, step, null)
  return step.makes === null ? picked : withNew(step.makes, runs, made, picked)
}

/** Each picked Copy, or every living one. */
function pickedNow(run: Run, picked: Picked, { slot, ref, only }: Mention): Column {
  if (slot === null) return run.living(ref.ref)
  const { table, col } = columnOf(picked, slot)
  return distinctOf(table, col).filter((copy) => copy && (only === undefined || copy.thing === only))
}
/** A Copy gets one landing for each action in a step. Juice costs a rule nothing. */
function land(run: Run, step: ActStep, copy: ReadCopy | null): void {
  if (!step.juice) return
  const key = `${step.id} ${serialOf(copy)}`
  if (run.landed.has(key)) return
  run.landed.add(key)
  addJuice(run.world, step.id, copy, step.juice.juice)
}

/** Fills the slot "the new Splash", linked to the match each was made for. A second one takes the place of the first. */
function withNew(key: SlotKey, { wide, cols, list }: Runs, made: Map<string, Cell>, picked: Picked): Picked {
  const others = picked.flatMap((table) => {
    const used = wide?.keys.some((k) => table.keys.includes(k))
    const kept = used ? null : dropColumns(table, (k) => k === key)
    return kept ? [kept] : []
  })
  if (!wide) {
    const copies = list.map((cells) => made.get(keyOf(cells)) ?? null).filter((copy) => copy !== null)
    return [...others, makeTable([key], [copies.length > 0 ? copies : [null]])]
  }
  const fresh: Cell[] = []
  for (let row = 0; row < wide.size; row++) {
    fresh.push(made.get(keyOf(cols.map((col) => wide.cols[col]?.[row] as Cell))) ?? null)
  }
  const kept = dropColumns(wide, (k) => k === key || k.startsWith(LOOSE))
  return [...others, makeTable([...(kept?.keys ?? []), key], [...(kept?.cols ?? []), fresh])]
}
