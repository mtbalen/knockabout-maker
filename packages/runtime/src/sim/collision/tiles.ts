// Tiles and blocks, ready to look up by column and row. They never enter the grid.
import { type LayerId, readTiles } from '@knockabout/model'
import type { Game, ReadWorld } from '../core/index.ts'
import { onGrid, sceneOf, spaceOf } from '../core/index.ts'
import type { Realm } from './shapes.ts'

export interface TileLayer {
  id: LayerId
  realm: Realm
  columns: number
  rows: number
  /** Size of a cell on the ground. */
  size: readonly [number, number]
  /** Where the entries of each cell start, row by row, with one more at the end. Open tiles have none. */
  start: Int32Array
  /** For each entry: where its base and top are, as the scene counts them, and the "at" of its block. */
  bottom: Float64Array
  top: Float64Array
  at: Float64Array
  ledge: Uint8Array
}

const CACHE = new WeakMap<Game, Map<string, TileLayer[]>>()
/** Every layer of the scene with a tile that can stop something. */
export function tilesOf(world: ReadWorld): readonly TileLayer[] {
  let scenes = CACHE.get(world.game)
  if (!scenes) {
    scenes = new Map()
    CACHE.set(world.game, scenes)
  }
  let layers = scenes.get(world.scene)
  if (!layers) {
    layers = compile(world)
    scenes.set(world.scene, layers)
  }
  return layers
}

function compile(world: ReadWorld): TileLayer[] {
  const scene = sceneOf(world)
  const flat = scene.view.kind === 'flat'
  const out: TileLayer[] = []
  for (const layer of scene.layers) {
    const realm = spaceOf(layer)
    // Drawn elsewhere than it stands, so it stops nothing.
    if (realm === 'backdrop') continue
    const map = readTiles(world.game.index, layer)
    if (!map) continue
    const { columns, rows, tileset } = map
    const found: { cell: number; at: number; tall: number; ledge: number }[] = []
    const add = (cell: number, at: number, tile: number) => {
      const { shape, height } = tileset.tiles[tile] ?? { shape: 'open', height: 0 }
      if (shape === 'open' || (shape === 'ledge' && !flat)) return
      found.push({ cell, at, tall: Math.max(1, height), ledge: shape === 'ledge' ? 1 : 0 })
    }
    map.cells.forEach((value, cell) => {
      if (value > 0) add(cell, 0, value - 1)
    })
    for (const [column, row, at, tile] of map.blocks) {
      if (column >= 0 && column < columns && row >= 0 && row < rows) add(row * columns + column, at, tile - 1)
    }
    if (found.length === 0) continue
    found.sort((a, b) => a.cell - b.cell || a.at - b.at || a.ledge - b.ledge)
    const start = new Int32Array(columns * rows + 1)
    for (const { cell } of found) start[cell + 1]!++
    for (let i = 0; i < columns * rows; i++) start[i + 1]! += start[i]!
    const { width, height } = scene.view.tile
    out.push({
      id: layer.id,
      realm,
      columns,
      rows,
      // Fixed layers are drawn flat in both views.
      size: [width, flat || realm === 'fixed' ? height : width],
      start,
      bottom: Float64Array.from(found, ({ at }) => onGrid(at)),
      top: Float64Array.from(found, ({ at, tall }) => onGrid(at + tall)),
      at: Float64Array.from(found, ({ at }) => at),
      ledge: Uint8Array.from(found, ({ ledge }) => ledge),
    })
  }
  return out
}
/** The first and last cell strictly overlapped from `low` to `high`, kept on the map. None if first > last. */
export const firstCell = (low: number, size: number): number => Math.max(0, Math.floor(low / size))
export const lastCell = (high: number, size: number, count: number): number =>
  Math.min(count - 1, Math.ceil(high / size) - 1)
