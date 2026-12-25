// Painting: which cells a stroke covers, and what a tile map holds afterwards. Pure.
import { type Block, decodeCells, encodeCells, type TileMap, type Tileset } from '@knockabout/model'

export interface Cell {
  column: number
  row: number
}
export interface Grid {
  columns: number
  rows: number
}
export const same = (a: Cell | null, b: Cell | null) => a?.column === b?.column && a?.row === b?.row
export const inside = ({ columns, rows }: Grid, { column, row }: Cell) =>
  column >= 0 && row >= 0 && column < columns && row < rows
export const cellKey = ({ column, row }: Cell) => `${column},${row}`

/** Every cell a straight stroke passes, so that a fast pointer leaves no holes. */
export function lineOf(from: Cell, to: Cell): Cell[] {
  const [across, down] = [to.column - from.column, to.row - from.row]
  const steps = Math.max(Math.abs(across), Math.abs(down))
  return Array.from({ length: steps + 1 }, (_, i) => ({
    column: from.column + Math.round((across * i) / (steps || 1)),
    row: from.row + Math.round((down * i) / (steps || 1)),
  }))
}
/** A wall runs along a row or a column, whichever the pointer has gone further along. */
export function wallOf(from: Cell, to: Cell): Cell[] {
  const along = Math.abs(to.column - from.column) >= Math.abs(to.row - from.row)
  return lineOf(from, along ? { ...from, column: to.column } : { ...from, row: to.row })
}
export function rectangleOf(a: Cell, b: Cell, grid: Grid): Cell[] {
  const c0 = Math.max(0, Math.min(a.column, b.column))
  const c1 = Math.min(grid.columns - 1, Math.max(a.column, b.column))
  const r0 = Math.max(0, Math.min(a.row, b.row))
  const r1 = Math.min(grid.rows - 1, Math.max(a.row, b.row))
  const cells: Cell[] = []
  for (let row = r0; row <= r1; row++)
    for (let column = c0; column <= c1; column++) cells.push({ column, row })
  return cells
}
/** The joined cells that hold the same tile, edge to edge. */
export function regionOf(cells: Uint16Array, grid: Grid, from: Cell): Cell[] {
  if (!inside(grid, from)) return []
  const at = (cell: Cell) => cell.row * grid.columns + cell.column
  const wanted = cells[at(from)]
  const seen = new Uint8Array(cells.length)
  seen[at(from)] = 1
  const found = [from]
  for (let i = 0; i < found.length; i++) {
    const { column, row } = found[i] as Cell
    for (const next of [
      { column: column + 1, row },
      { column: column - 1, row },
      { column, row: row + 1 },
      { column, row: row - 1 },
    ]) {
      if (!inside(grid, next) || seen[at(next)] || cells[at(next)] !== wanted) continue
      seen[at(next)] = 1
      found.push(next)
    }
  }
  return found
}

/** Several tiles from the palette, painted as one pattern. A tile is its place in the tileset, from 1; 0 is empty. */
export interface Stamp {
  columns: number
  rows: number
  tiles: readonly number[]
}
export const ONE_EMPTY: Stamp = { columns: 1, rows: 1, tiles: [0] }
export type Painted = readonly [column: number, row: number, tile: number]

/** The brush: the whole stamp at each cell, its top left corner under the pointer. */
export function brush(cells: readonly Cell[], stamp: Stamp, grid: Grid): Painted[] {
  const out = new Map<string, Painted>()
  const [first] = cells
  if (!first) return []
  // Only every stamp's width along a stroke, so that a large stamp is not smeared.
  const meets = (away: number, size: number) => away % size === 0
  for (const cell of cells) {
    if (!meets(cell.column - first.column, stamp.columns) || !meets(cell.row - first.row, stamp.rows))
      continue
    stamp.tiles.forEach((tile, i) => {
      const to = { column: cell.column + (i % stamp.columns), row: cell.row + Math.floor(i / stamp.columns) }
      if (inside(grid, to)) out.set(cellKey(to), [to.column, to.row, tile])
    })
  }
  return [...out.values()]
}
/** Rectangle and fill: the stamp repeats from the first cell. */
export function tiled(cells: readonly Cell[], stamp: Stamp): Painted[] {
  let [c0, r0] = [Infinity, Infinity]
  for (const { column, row } of cells) [c0, r0] = [Math.min(c0, column), Math.min(r0, row)]
  return cells.map(({ column, row }) => {
    const i = ((row - r0) % stamp.rows) * stamp.columns + ((column - c0) % stamp.columns)
    return [column, row, stamp.tiles[i] ?? 0]
  })
}

export const emptyMap = (tileset: string, { columns, rows }: Grid): TileMap => ({
  tileset,
  columns,
  rows,
  cells: encodeCells(new Uint16Array(columns * rows)),
})
/** Is anything painted or stacked on it? */
export const isPainted = (map: TileMap | undefined): map is TileMap =>
  Boolean(map && (map.blocks?.length || decodeCells(map.cells)?.some((tile) => tile > 0)))
/** The map as large as the scene, keeping what is on it. */
export function resized(map: TileMap, { columns, rows }: Grid): TileMap {
  if (map.columns === columns && map.rows === rows) return map
  const old = decodeCells(map.cells)
  const next = new Uint16Array(columns * rows)
  if (old && old.length === map.columns * map.rows)
    for (let row = 0; row < Math.min(rows, map.rows); row++)
      for (let column = 0; column < Math.min(columns, map.columns); column++)
        next[row * columns + column] = old[row * map.columns + column] ?? 0
  const { blocks, ...rest } = map
  const kept = blocks?.filter(([column, row]) => column < columns && row < rows)
  return { ...rest, columns, rows, cells: encodeCells(next), ...(kept?.length ? { blocks: kept } : {}) }
}
/** The one tile that covers all of the ground, or null. What stands on it does not count. */
export function coverOf(map: TileMap, { columns, rows }: Grid): number | null {
  const cells = decodeCells(map.cells)
  const [tile] = cells ?? []
  if (!cells || !tile || map.columns < columns || map.rows < rows) return null
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      if (cells[row * map.columns + column] !== tile) return null
  return tile
}
/** The scene grows: a floor of one tile that covered it covers it still. Any other is left as it is. */
export function floorGrown(map: TileMap, was: Grid, now: Grid): TileMap {
  if (now.columns <= was.columns && now.rows <= was.rows) return map
  const tile = coverOf(map, was)
  if (tile === null) return map
  // The map is not cut when a scene shrinks, so it may reach further than the scene did.
  const larger = resized(map, {
    columns: Math.max(map.columns, now.columns),
    rows: Math.max(map.rows, now.rows),
  })
  const cells = decodeCells(larger.cells) ?? new Uint16Array()
  for (let row = 0; row < now.rows; row++)
    for (let column = 0; column < now.columns; column++) {
      const i = row * larger.columns + column
      if (cells[i] === 0) cells[i] = tile
    }
  return { ...larger, cells: encodeCells(cells) }
}
export function paintCells(map: TileMap, painted: readonly Painted[]): TileMap {
  const cells = decodeCells(map.cells)
  if (!cells) return map
  let changed = false
  for (const [column, row, tile] of painted) {
    const i = row * map.columns + column
    if (!inside(map, { column, row }) || cells[i] === tile) continue
    cells[i] = tile
    changed = true
  }
  return changed ? { ...map, cells: encodeCells(cells) } : map
}

// ---- Blocks: what stands on the ground of an isometric scene

const inOrder = (a: Block, b: Block) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]
const heightOf = (tileset: Tileset, tile: number) => tileset.tiles[tile - 1]?.height ?? 0
/** The top of what stands in a cell, the ground tile included if it is Solid. */
export function topOf(map: TileMap, tileset: Tileset, { column, row }: Cell): number {
  const tile = decodeCells(map.cells)?.[row * map.columns + column] ?? 0
  const ground = tile > 0 && tileset.tiles[tile - 1]?.shape === 'full' ? heightOf(tileset, tile) : 0
  return (map.blocks ?? []).reduce(
    (top, [c, r, at, block]) =>
      c === column && r === row ? Math.max(top, at + heightOf(tileset, block)) : top,
    ground,
  )
}
/** Puts a block in each cell: on top of what is there, or at a height if one is given and nothing is in the way. */
export function stackOn(
  map: TileMap,
  tileset: Tileset,
  cells: readonly Cell[],
  tile: number,
  at?: number,
): TileMap {
  const tall = Math.max(1, heightOf(tileset, tile))
  const added = cells.flatMap((cell): Block[] => {
    if (!inside(map, cell)) return []
    const base = at === undefined ? topOf(map, tileset, cell) : Math.max(at, 0)
    const blocked = (map.blocks ?? []).some(([c, r, z, other]) => {
      const here = c === cell.column && r === cell.row
      return here && z < base + tall && base < z + Math.max(1, heightOf(tileset, other))
    })
    return blocked ? [] : [[cell.column, cell.row, base, tile]]
  })
  return added.length === 0 ? map : { ...map, blocks: [...(map.blocks ?? []), ...added].sort(inOrder) }
}
/** Takes off the block with its base at `at`. Those above stay, or drop into the gap. */
export function takeOff(
  map: TileMap,
  tileset: Tileset,
  { column, row }: Cell,
  at: number,
  drop: boolean,
): TileMap {
  const { blocks = [], ...rest } = map
  const gone = blocks.find(([c, r, z]) => c === column && r === row && z === at)
  if (!gone) return map
  const fall = heightOf(tileset, gone[3])
  const left = blocks
    .filter((block) => block !== gone)
    .map((block): Block => {
      const [c, r, z, tile] = block
      return drop && c === column && r === row && z > at ? [c, r, Math.max(at, z - fall), tile] : block
    })
  return left.length > 0 ? { ...rest, blocks: left } : rest
}
