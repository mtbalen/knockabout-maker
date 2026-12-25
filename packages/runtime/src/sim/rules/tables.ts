// What a rule has picked so far: spec 02 section 6. A table holds the slots that are linked, one column for each slot
// and one row for each match. Slots in different tables were never mentioned together, so any row of one goes with any
// row of the other. Tables never change once made; what is worked out from them is remembered beside them.
import type { SlotKey } from '@knockabout/model'
import type { ReadCopy } from '../core/index.ts'
import type { Run } from './run.ts'

/** Null is nobody: "the new Splash" when a limit stopped it being made. */
export type Cell = ReadCopy | null
export type Column = readonly Cell[]
export interface Table {
  readonly keys: readonly SlotKey[]
  readonly cols: readonly Column[]
  readonly size: number
  readonly distinct: (Column | undefined)[]
  readonly rows: (Map<Cell, number[]> | undefined)[]
}
export type Picked = readonly Table[]

export const makeTable = (keys: readonly SlotKey[], cols: readonly Column[]): Table => ({
  keys,
  cols,
  size: cols[0]?.length ?? 0,
  distinct: [],
  rows: [],
})
export function findColumn(picked: Picked, key: SlotKey): { table: Table; col: number } | null {
  for (const table of picked) {
    const col = table.keys.indexOf(key)
    if (col >= 0) return { table, col }
  }
  return null
}
export function keepRows(table: Table, rows: readonly number[]): Table {
  if (rows.length === table.size) return table
  return makeTable(
    table.keys,
    table.cols.map((col) => rows.map((row) => col[row] as Cell)),
  )
}
/** Its different Copies, by serial. Nobody comes last. */
export function distinctOf(table: Table, col: number): Column {
  let found = table.distinct[col]
  if (!found) {
    found = [...new Set(table.cols[col])].sort(bySerial)
    table.distinct[col] = found
  }
  return found
}
export const serialOf = (cell: Cell | undefined): number => cell?.serial ?? Number.POSITIVE_INFINITY
export function bySerial(a: Cell, b: Cell): number {
  const [x, y] = [serialOf(a), serialOf(b)]
  return x < y ? -1 : x > y ? 1 : 0
}
export function rowsOf(table: Table, col: number): Map<Cell, number[]> {
  let found = table.rows[col]
  if (!found) {
    found = new Map()
    const cells = table.cols[col] as Column
    for (let row = 0; row < cells.length; row++) {
      const cell = cells[row] as Cell
      const list = found.get(cell)
      if (list) list.push(row)
      else found.set(cell, [row])
    }
    table.rows[col] = found
  }
  return found
}
/** Every row of one with every row of the other. The result is paid for before it is made. */
export function joinTables(run: Run, tables: readonly Table[]): Table {
  const [first, ...rest] = tables
  if (!first) return makeTable([], [])
  let out = first
  for (const next of rest) {
    const size = out.size * next.size
    run.pay('tests', size)
    const left = out.cols.map((col) => {
      const cells: Cell[] = []
      for (const cell of col) for (let i = 0; i < next.size; i++) cells.push(cell)
      return cells
    })
    const right = next.cols.map((col) => {
      const cells: Cell[] = []
      for (let i = 0; i < out.size; i++) for (const cell of col) cells.push(cell)
      return cells
    })
    out = makeTable([...out.keys, ...next.keys], [...left, ...right])
  }
  return out
}
/** Without these columns. Null if none is left. */
export function dropColumns(table: Table, drop: (key: SlotKey) => boolean): Table | null {
  const kept = table.keys.flatMap((key, i) => (drop(key) ? [] : [i]))
  if (kept.length === table.keys.length) return table
  if (kept.length === 0) return null
  return makeTable(
    kept.map((i) => table.keys[i] as SlotKey),
    kept.map((i) => table.cols[i] as Column),
  )
}
export const without = (picked: Picked, gone: readonly Table[]): Table[] =>
  picked.filter((table) => !gone.includes(table))
