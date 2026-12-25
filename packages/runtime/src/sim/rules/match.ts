// Conditions: spec 02 section 6, and `match` in section 7. Given what is picked, what is left? Null means nothing.
import { type Mention, type SlotKey, slotKey } from '@knockabout/model'
import type { ReadCopy } from '../core/index.ts'
import type { AnyStep, TestStep, WhenStep } from './compile.ts'
import { squareApart } from './conditions.ts'
import { offerPairs } from './nearby.ts'
import type { Run } from './run.ts'
import {
  bySerial,
  type Cell,
  type Column,
  distinctOf,
  dropColumns,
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

const NOBODY: readonly Cell[] = Object.freeze([])

export function match(run: Run, step: WhenStep, picked: Picked): Picked | null {
  if (step.kind === 'any') return matchAny(run, step, picked)
  run.picked = picked
  const { def, mentions } = step
  if (step.entry.picks !== true || mentions.length === 0) {
    run.cells = NOBODY
    if (def.kind !== 'plain') return null
    const isTrue = step.ask && !run.notes ? step.ask(run) : def.test(run, step)
    return isTrue !== step.not ? picked : null
  }
  if (step.not) return matchNot(run, step, picked)
  if (def.kind === 'nearest') return matchNearest(run, step, picked)
  if (def.kind === 'listed') return matchListed(run, step, picked)
  if (def.kind !== 'plain') {
    const [a, b] = [sourceOf(run, picked, mentions[0]), sourceOf(run, picked, mentions[1])]
    if (mentions.length === 2 && a && b && (a.table === null || a.table !== b.table)) {
      return matchPairs(run, step, picked, a, b)
    }
  }
  return mentions.length === 1 ? matchOne(run, step, picked) : matchRows(run, step, picked)
}

/** Where the Copies of one mention come from. */
interface Source {
  mention: Mention
  /** Its slot, or the one it opens. */
  key: SlotKey
  /** Null: nothing had narrowed it. */
  table: Table | null
  col: number
}
function sourceOf(run: Run, picked: Picked, mention: Mention | undefined): Source | null {
  if (!mention) return null
  const found = mention.slot === null ? null : findColumn(picked, mention.slot)
  if (mention.slot !== null && !found) throw new Error(`Nothing is known of ${mention.slot}.`)
  run.picked = picked
  return {
    mention,
    key: mention.slot ?? slotKey(mention.ref),
    table: found?.table ?? null,
    col: found?.col ?? 0,
  }
}
const fits = (copy: Cell | undefined, { only }: Mention): copy is ReadCopy =>
  copy !== null && copy !== undefined && !copy.removed && (only === undefined || copy.thing === only)
/** The different living Copies it can stand for, by serial. */
function choices(run: Run, { mention, table, col }: Source): readonly ReadCopy[] {
  if (!table) return run.living(mention.ref.ref)
  return distinctOf(table, col).filter((copy) => fits(copy, mention))
}
const asTable = (run: Run, source: Source): Table =>
  source.table ?? makeTable([source.key], [run.living(source.mention.ref.ref)])

/** The test for one row, with the Copies already in run.cells. */
function testOf(run: Run, step: TestStep): () => boolean {
  const { def } = step
  if (def.kind === 'plain') {
    const { ask } = step
    return ask && !run.notes ? () => ask(run) : () => def.test(run, step)
  }
  if (def.kind === 'pair') {
    // This path looks at each row, so the size of the Copies does not matter: only a given distance does.
    const reach = def.reach(run, step, () => [])
    return () => def.test(run, step, reach)
  }
  if (def.kind === 'contact') {
    const { contact } = def
    const [a, b] = [step.at.a as number, step.at.b as number]
    const [refA, refB] = [step.mentions[a]?.ref.ref ?? '', step.mentions[b]?.ref.ref ?? '']
    const met = new Map<ReadCopy, Set<ReadCopy>>()
    const pairs = run.contacts(contact, refA, refB)
    run.pay('tests', pairs.length)
    for (const [x, y] of pairs) met.set(x, (met.get(x) ?? new Set()).add(y))
    return () => {
      const [x, y] = [run.cells[a] as ReadCopy, run.cells[b] as ReadCopy]
      return x !== y && met.get(x)?.has(y) === true
    }
  }
  throw new Error(`${step.id} cannot be asked row by row.`)
}

/** The usual case: one Thing. */
function matchOne(run: Run, step: TestStep, picked: Picked): Picked | null {
  const source = sourceOf(run, picked, step.mentions[0]) as Source
  const { mention, table, key } = source
  const from: Column = table ? (table.cols[source.col] as Column) : run.living(mention.ref.ref)
  run.pay('tests', from.length)
  const test = testOf(run, step)
  const cells: Cell[] = [null]
  run.cells = cells
  const kept: number[] = []
  for (let row = 0; row < from.length; row++) {
    const cell = from[row]
    if (!fits(cell, mention)) continue
    cells[0] = cell
    if (test()) kept.push(row)
  }
  if (kept.length === 0) return null
  if (table) return [...without(picked, [table]), keepRows(table, kept)]
  const opened = keepRows(makeTable([key], [from]), kept)
  // The living come by serial, each once.
  opened.distinct[0] = opened.cols[0]
  return [...picked, opened]
}

/** The general way: every row of the slots it mentions, joined. */
function matchRows(run: Run, step: TestStep, picked: Picked): Picked | null {
  const sources = step.mentions.map((mention) => sourceOf(run, picked, mention) as Source)
  const mine = [...new Set(sources.flatMap(({ table }) => (table ? [table] : [])))]
  const opened = sources.filter(({ table }) => table === null).map((source) => asTable(run, source))
  const joined = joinTables(run, [...mine, ...opened])
  const columns = sources.map(({ key }) => joined.cols[joined.keys.indexOf(key)] as Column)
  run.pay('tests', joined.size)
  const test = testOf(run, step)
  const kept: number[] = []
  const cells: Cell[] = new Array(columns.length).fill(null)
  run.cells = cells
  row: for (let row = 0; row < joined.size; row++) {
    for (let i = 0; i < columns.length; i++) {
      const cell = columns[i]?.[row]
      if (!fits(cell, step.mentions[i] as Mention)) continue row
      for (let j = 0; j < i; j++) if (cells[j] === cell) continue row
      cells[i] = cell
    }
    if (test()) kept.push(row)
  }
  return kept.length === 0 ? null : [...without(picked, mine), keepRows(joined, kept)]
}

/** Moments and the pointer: only the Copies they name are looked at. */
function matchListed(run: Run, step: TestStep, picked: Picked): Picked | null {
  const source = sourceOf(run, picked, step.mentions[0]) as Source
  if (step.def.kind !== 'listed') return null
  const { mention, table, col, key } = source
  const listed = step.def.list(run, step)
  run.pay('tests', listed.length)
  const named = [...new Set(listed)].sort(bySerial).filter((copy) => fits(copy, mention)) as ReadCopy[]
  if (!table) {
    const here = named.filter((copy) => run.is(copy, mention.ref.ref))
    return here.length === 0 ? null : [...picked, makeTable([key], [here])]
  }
  const rows = named.flatMap((copy) => rowsOf(table, col).get(copy) ?? [])
  return rows.length === 0 ? null : [...without(picked, [table]), keepRows(table, rows)]
}

/** Every pair of a and b for which it is true, where the two are not linked yet. */
function pairsOf(run: Run, step: TestStep, a: Source, b: Source): [ReadCopy, ReadCopy][] {
  const { def } = step
  const out: [ReadCopy, ReadCopy][] = []
  if (def.kind === 'contact') {
    const pairs = run.contacts(def.contact, a.mention.ref.ref, b.mention.ref.ref)
    run.pay('tests', pairs.length)
    for (const [x, y] of pairs) if (x !== y && isChoice(run, a, x) && isChoice(run, b, y)) out.push([x, y])
    // By serial, whatever order the contacts came in.
    return out.sort((x, y) => bySerial(x[0], y[0]) || bySerial(x[1], y[1]))
  }
  if (def.kind !== 'pair') return out
  const [as, bs] = [choices(run, a), choices(run, b)]
  const cells: Cell[] = [null, null]
  run.cells = cells
  const reach = def.reach(run, step, () => [...as, ...bs])
  offerPairs(
    as,
    bs,
    reach,
    (pairs) => run.pay('tests', pairs),
    (x, y) => {
      if (x === y) return
      cells[0] = x
      cells[1] = y
      if (def.test(run, step, reach)) out.push([x, y])
    },
  )
  return out
}
function isChoice(run: Run, { mention, table, col }: Source, copy: ReadCopy): boolean {
  if (!fits(copy, mention)) return false
  return table ? rowsOf(table, col).has(copy) : run.is(copy, mention.ref.ref)
}

function matchPairs(run: Run, step: TestStep, picked: Picked, a: Source, b: Source): Picked | null {
  return link(run, picked, a, b, pairsOf(run, step, a, b))
}
/** One table from two sources, with only the rows that hold one of these pairs. */
function link(
  run: Run,
  picked: Picked,
  a: Source,
  b: Source,
  pairs: readonly (readonly [ReadCopy, ReadCopy])[],
): Picked | null {
  if (pairs.length === 0) return null
  const [left, right] = [a, b].map(({ table, col, key }) => ({
    table,
    keys: table?.keys ?? [key],
    cols: (table?.keys ?? [key]).map((): Cell[] => []),
    rows: table && rowsOf(table, col),
  })) as [Side, Side]
  for (const [x, y] of pairs) {
    const [rowsX, rowsY] = [left.rows?.get(x) ?? [0], right.rows?.get(y) ?? [0]]
    const size = rowsX.length * rowsY.length
    if (size > 1) run.pay('tests', size)
    for (const rowX of rowsX) {
      for (const rowY of rowsY) {
        copyRow(left, rowX, x)
        copyRow(right, rowY, y)
      }
    }
  }
  const used = [a.table, b.table].filter((table) => table !== null)
  const joined = makeTable([...left.keys, ...right.keys], [...left.cols, ...right.cols])
  return [...without(picked, used), joined]
}
interface Side {
  table: Table | null
  keys: readonly SlotKey[]
  cols: Cell[][]
  rows: Map<Cell, number[]> | null
}
function copyRow({ table, cols }: Side, row: number, alone: ReadCopy): void {
  for (let i = 0; i < cols.length; i++) cols[i]?.push(table ? (table.cols[i]?.[row] as Cell) : alone)
}

/** "Not" keeps the Copies of the first Thing mentioned that have no match. The others are left as they were. */
function matchNot(run: Run, step: TestStep, picked: Picked): Picked | null {
  const sources = step.mentions.map((mention) => sourceOf(run, picked, mention) as Source)
  const [first, ...others] = sources as [Source, ...Source[]]
  const table = asTable(run, first)
  const cells = table.cols[first.col] as Column
  const kept: number[] = []
  const [other] = others
  if (other && others.length === 1 && step.def.kind !== 'plain' && other.table !== table) {
    // How many there are does not matter, only whether there is one.
    const having = new Set(pairsOf(run, step, first, other).map(([copy]) => copy))
    run.pay('tests', table.size)
    cells.forEach((copy, row) => {
      if (fits(copy, first.mention) && !having.has(copy)) kept.push(row)
    })
  } else {
    run.pay('tests', table.size)
    const test = testOf(run, step)
    const now: Cell[] = new Array(sources.length).fill(null)
    run.cells = now
    /** Is there a choice of the others, from this one on, that makes it true? */
    const some = (row: number, i: number): boolean => {
      const source = sources[i]
      if (!source) return test()
      const linked = source.table === table
      const from = linked ? [table.cols[source.col]?.[row] as Cell] : choices(run, source)
      if (!linked) run.pay('tests', from.length)
      for (const copy of from) {
        if (!fits(copy, source.mention) || now.slice(0, i).includes(copy)) continue
        now[i] = copy
        if (some(row, i + 1)) return true
      }
      return false
    }
    cells.forEach((copy, row) => {
      if (!fits(copy, first.mention)) return
      now[0] = copy
      if (!some(row, 1)) kept.push(row)
    })
  }
  if (kept.length === 0) return null
  return [...(first.table ? without(picked, [first.table]) : picked), keepRows(table, kept)]
}

/** One [who] for each [to]: the nearest, or the furthest. Ties go to the lowest serial. */
function matchNearest(run: Run, step: TestStep, picked: Picked): Picked | null {
  const [who, to] = [step.at.who, step.at.to].map((at) =>
    sourceOf(run, picked, step.mentions[at as number]),
  ) as [Source, Source]
  const sign = step.raw.which === 'furthest' ? -1 : 1
  const best = new Map<ReadCopy, ReadCopy>()
  const offer = (copy: Cell | undefined, near: Cell | undefined) => {
    if (!fits(copy, who.mention) || !fits(near, to.mention)) return
    if (copy === near || !run.together(copy, near)) return
    const now = best.get(near)
    const gain = now ? sign * (squareApart(now, near) - squareApart(copy, near)) : 1
    if (gain > 0 || (gain === 0 && now && copy.serial < now.serial)) best.set(near, copy)
  }
  const { table } = who
  if (table && table === to.table) {
    run.pay('tests', table.size)
    const [whos, tos] = [table.cols[who.col] as Column, table.cols[to.col] as Column]
    for (let row = 0; row < table.size; row++) offer(whos[row], tos[row])
    const kept: number[] = []
    for (let row = 0; row < table.size; row++) {
      if (whos[row] && best.get(tos[row] as ReadCopy) === whos[row]) kept.push(row)
    }
    return kept.length === 0 ? null : [...without(picked, [table]), keepRows(table, kept)]
  }
  const [all, targets] = [choices(run, who), choices(run, to)]
  for (const near of targets) {
    run.pay('tests', all.length)
    for (const copy of all) offer(copy, near)
  }
  const pairs = targets.flatMap((near) => {
    const copy = best.get(near)
    return copy ? [[copy, near] as const] : []
  })
  return link(run, picked, who, to, pairs)
}

/** Each branch starts from what was picked before. The result is every match from any true branch. */
function matchAny(run: Run, step: AnyStep, picked: Picked): Picked | null {
  const ends: Picked[] = []
  for (const branch of step.branches) {
    let now: Picked | null = picked
    for (const test of branch) {
      now = match(run, test, now)
      if (!now) break
    }
    if (now) ends.push(now)
  }
  if (ends.length === 0) return null
  // What no true branch has touched stays as it is.
  const same = picked.filter((table) => ends.every((end) => end.includes(table)))
  const changed = step.keeps.filter((key) => !same.some((table) => table.keys.includes(key)))
  if (changed.length === 0) return same
  const seen = new Set<string>()
  const cols = changed.map((): Cell[] => [])
  for (const end of ends) {
    const tables = end.filter(
      (table) => !same.includes(table) && table.keys.some((key) => changed.includes(key)),
    )
    const slim = tables.map((table) => dropColumns(table, (key) => !changed.includes(key)) as Table)
    const joined = joinTables(run, slim)
    const from = changed.map((key) => joined.cols[joined.keys.indexOf(key)] as Column)
    run.pay('tests', joined.size)
    for (let row = 0; row < joined.size; row++) {
      const key = from.map((col) => serialOf(col[row])).join()
      if (seen.has(key)) continue
      seen.add(key)
      from.forEach((col, i) => {
        cols[i]?.push(col[row] as Cell)
      })
    }
  }
  return [...same, makeTable(changed, cols)]
}
