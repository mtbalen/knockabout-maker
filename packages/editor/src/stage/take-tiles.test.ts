import type { Asset, Tileset } from '@knockabout/model'
import { beforeEach, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import { STAGE_COMMANDS } from './commands.ts'
import { takeTiles } from './take-tiles.ts'
import { resetTools, tools } from './tools.ts'

beforeEach(resetTools)
const asset: Asset = {
  ...{ id: 'a_snow', name: 'Snow', kind: 'image', file: `assets/${'a'.repeat(64)}.png`, bytes: 90 },
  ...{ width: 96, height: 32, author: 'Us', sourceUrl: '', licence: 'CC0-1.0', origin: 'drawn' },
}
const tileset: Tileset = {
  ...{ id: 'u_snow', name: 'Snow', image: 'a_snow', view: 'flat', tileWidth: 32, tileHeight: 32 },
  ...{ margin: 0, spacing: 0, tiles: [1, 2, 3].map(() => ({ shape: 'open' as const, height: 0 })) },
}

test('a set comes into the game in one step, and one that is there is only taken in hand', () => {
  const bench = createBench({ project: beach(), commands: { stage: [...STAGE_COMMANDS] } })
  const start = bench.project.get().project
  takeTiles(bench, { tileset, asset }, 2)
  const added = bench.project.get().project
  expect(added.tilesets).toHaveLength(start.tilesets.length + 1)
  expect(added.assets).toContainEqual(asset)
  expect(tools.get()).toMatchObject({ tool: 'brush', tileset: 'u_snow', stamp: { tiles: [2] } })
  tools.set({ tool: 'rectangle', tileset: null })
  takeTiles(bench, { tileset, asset }, 3)
  expect(bench.project.get().project).toBe(added)
  // Whoever is drawing rectangles goes on with that.
  expect(tools.get()).toMatchObject({ tool: 'rectangle', tileset: 'u_snow', stamp: { tiles: [3] } })
  bench.project.undo()
  expect(bench.project.get().project).toEqual(start)
})
