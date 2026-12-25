// The one way for a set of tiles to come into the game: ours, your own picture, and the Shelf.
import type { Asset, Tileset } from '@knockabout/model'
import type { Bench } from '../state/index.ts'
import { addTileset } from './commands.ts'
import { tools } from './tools.ts'

/**
 * Adds the set as one step in Undo and puts it in hand with the brush. One that is in the game already is only taken in
 * hand. `first` is the tile to begin with, from 1.
 */
export function takeTiles(bench: Bench, made: { tileset: Tileset; asset: Asset }, first = 1): void {
  const isThere = bench.project.get().project.tilesets.some(({ id }) => id === made.tileset.id)
  if (!isThere) bench.project.run(addTileset, made)
  tools.set({
    tileset: made.tileset.id,
    ...(tools.get().tool === 'select' ? { tool: 'brush' as const } : {}),
    stamp: { columns: 1, rows: 1, tiles: [first] },
  })
}
