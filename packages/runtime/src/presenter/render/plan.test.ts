import { type Block, encodeCells, type Layer, newProject, type Scene, type Thing } from '@knockabout/model'
import { expect, it } from 'vitest'
import { noInput } from '../../sim/core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../../sim/core/step.ts'
import { sceneOf } from '../../sim/core/world.ts'
import { type Group, groupsOf, keepsInSight, planGroup, supportUnder } from './plan.ts'

const box = (x0: number, y0: number, z1: number, side = 10) => ({
  x0,
  y0,
  z0: 0,
  x1: x0 + side,
  y1: y0 + side,
  z1,
})
it('finds the highest top under a Copy that is not above its feet', () => {
  const tops = [box(0, 0, 32), box(5, 5, 16), box(0, 0, 80), box(10, 0, 40), box(100, 0, 48)]
  const body = box(0, 0, 0)
  expect([
    supportUnder(body, 50, tops),
    supportUnder(body, 32, tops),
    supportUnder(body, 20, tops),
    supportUnder(body, 3, tops),
  ]).toEqual([32, 32, 16, 0])
  expect(supportUnder(box(8, 0, 0), 50, tops)).toBe(40)
})

// ---- Whole scenes. Cells are 32 square. Tile 1 is open and flat, 2 is full, 3 is open and tall, 4 is full and flat.

const LAYER = 'l_ground'
const thing = (id: string, more: Partial<Thing> = {}): Thing => ({
  ...{ id, name: id, kind: 'picture', traits: [], values: [] },
  looks: [
    {
      ...{
        id: `k_${id}`,
        name: 'Look',
        facings: [{ frames: [{ image: 'a_none', x: 0, y: 0, w: 10, h: 10 }] }],
      },
      ...{
        madeFor: 'both',
        fps: 1,
        repeats: 'loop',
        anchor: { x: 5, y: 10 },
        shape: { kind: 'box', x: -5, y: -5, w: 10, h: 10 },
      },
      solidHeight: 20,
    },
  ],
  ...more,
})
const SOLID: Thing['traits'] = [{ type: 'solid', on: true, settings: {} }]
const mover = (controlledBy: string): Thing['traits'] => [
  { type: 'topDownMover', on: true, settings: { controlledBy } },
]
function worldWith({
  things = [thing('t_a')],
  copies = [],
  cells = {},
  blocks = [],
  scene = {},
}: {
  things?: Thing[]
  copies?: { id: string; thing: string; x: number; y: number; height?: number }[]
  cells?: Record<number, number>
  blocks?: Block[]
  scene?: Partial<Scene>
}) {
  const doc = newProject('p_test', 'Test')
  const map = new Array(100).fill(1).map((tile, i) => cells[i] ?? tile)
  const [first] = doc.scenes as [Scene]
  const [layer] = first.layers as [Layer]
  doc.things = things
  doc.tilesets = [
    {
      ...{ id: 'u_set', name: 'Set', image: 'a_none', view: 'isometric', tileWidth: 64, tileHeight: 64 },
      ...{ margin: 0, spacing: 0 },
      tiles: [
        { shape: 'open', height: 0 },
        { shape: 'full', height: 32 },
        { shape: 'open', height: 32 },
        { shape: 'full', height: 0 },
      ],
    },
  ]
  doc.scenes = [
    {
      ...first,
      ...{ view: { kind: 'isometric', tile: { width: 32, height: 32 } }, width: 320, height: 320 },
      layers: [
        {
          ...{ ...layer, id: LAYER },
          tiles: { tileset: 'u_set', columns: 10, rows: 10, cells: encodeCells(map), blocks },
        },
      ],
      copies: copies.map((copy) => ({ ...copy, layer: LAYER })),
      ...scene,
    },
  ]
  const world = newWorld(newGame(doc), { seed: 1 })
  // The Copies are made in the first phases of the first step.
  stepWorld(
    world,
    noInput(),
    standardPhases().filter(({ number }) => number === 0),
  )
  return world
}
const ALL = { x: 0, y: 160, width: 2000, height: 2000 }
const planOf = (world: ReturnType<typeof worldWith>) => {
  const [group] = groupsOf(world) as [Group]
  const sight = keepsInSight(world.game.index, sceneOf(world))
  return planGroup(world, group, ALL, { remnants: [], sight })
}
/** Where the shadow of a Copy at this height lies, over the middle of the cell in column 3 of row 2. */
const shadowOver = (made: Parameters<typeof worldWith>[0], height: number) => {
  const copies = [...(made.copies ?? []), { id: 'c_a', thing: 't_a', x: 112, y: 80, height }]
  const plan = planOf(worldWith({ ...made, copies }))
  return plan.flatMap((entry) => (entry.is === 'shadow' ? [entry.under] : []))
}

it('sorts a full ground tile with a height among the blocks, and leaves the others to the ground', () => {
  // Tiles 2 and 4 are full, and 4 has no height. Tile 3 is tall but open: Copies walk over it.
  const world = worldWith({
    cells: { 23: 2, 24: 3, 25: 4, 43: 2 },
    blocks: [[3, 2, 32, 2]],
    copies: [{ id: 'c_a', thing: 't_a', x: 86, y: 80 }],
  })
  const order = planOf(world).flatMap((entry) => {
    if (entry.is === 'block') return [`${entry.block.column},${entry.block.row} at ${entry.block.at}`]
    return entry.is === 'copy' ? ['copy'] : []
  })
  // The Copy touches the back of the first stack, and what is painted there stacks with the block on it.
  expect(order).toEqual(['copy', '3,2 at 0', '3,2 at 32', '3,4 at 0'])
})
it('puts a shadow on a full ground cell, as on a full block', () => {
  const over = (tile: number, height: number) => shadowOver({ cells: { 23: tile } }, height)
  expect(over(2, 40)).toEqual([32])
  expect(over(2, 32)).toEqual([32])
  expect(over(2, 31)).toEqual([0])
  expect(shadowOver({ blocks: [[3, 2, 0, 2]] }, 40)).toEqual([32])
  // One that is full but flat counts as 1 high, as in 02 section 4.
  expect(over(4, 40)).toEqual([1])
})
it('takes the highest full tile: a block over a cell, and any cell under the footprint', () => {
  expect(shadowOver({ cells: { 23: 2 }, blocks: [[3, 2, 32, 2]] }, 70)).toEqual([64])
  expect(shadowOver({ cells: { 23: 2 }, blocks: [[3, 2, 32, 2]] }, 50)).toEqual([32])
  // The cell to the left is only met by the edge of the footprint, or not at all.
  const at = (x: number) => {
    const world = worldWith({ cells: { 22: 2 }, copies: [{ id: 'c_a', thing: 't_a', x, y: 80, height: 40 }] })
    return planOf(world).flatMap((entry) => (entry.is === 'shadow' ? [entry.under] : []))
  }
  expect([at(100), at(101)]).toEqual([[32], [0]])
})
it('does not put a shadow on open tiles, which hold nothing up', () => {
  expect(shadowOver({ cells: { 23: 3 } }, 40)).toEqual([0])
  expect(shadowOver({ blocks: [[3, 2, 0, 3]] }, 40)).toEqual([0])
})
it('looks for full cells only on the map', () => {
  const at = (x: number, y: number) => {
    const cells = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, 2]))
    const world = worldWith({ cells, copies: [{ id: 'c_a', thing: 't_a', x, y, height: 40 }] })
    return planOf(world).flatMap((entry) => (entry.is === 'shadow' ? [entry.under] : []))
  }
  expect([at(-10, 80), at(330, 80), at(160, -10), at(160, 330), at(315, 315)]).toEqual([
    [0],
    [0],
    [0],
    [0],
    [32],
  ])
})
it('gives each block of a stack its own tile', () => {
  const plan = planOf(
    worldWith({
      blocks: [
        [3, 2, 0, 2],
        [3, 2, 32, 3],
        [4, 2, 0, 1],
      ],
    }),
  )
  const tiles = plan.flatMap((entry) =>
    entry.is === 'block' ? [[entry.block.column, entry.block.at, entry.tile]] : [],
  )
  expect(tiles.toSorted()).toEqual([
    [3, 0, 2],
    [3, 32, 3],
    [4, 0, 1],
  ])
})
it('lets Solid Copies fade, but not others, nor those that say no', () => {
  const things = [
    thing('t_wall', { traits: SOLID }),
    thing('t_statue', { traits: SOLID, neverFades: true }),
    thing('t_off', { traits: [{ type: 'solid', on: false, settings: {} }] }),
    thing('t_a'),
  ]
  const copies = things.map(({ id }, i) => ({ id: `c_${i}`, thing: id, x: 50 + i * 50, y: 50 }))
  const plan = planOf(worldWith({ things, copies }))
  const fades = plan.flatMap((entry) => (entry.is === 'copy' && entry.mayFade ? [entry.copy.thing] : []))
  expect(fades).toEqual(['t_wall'])
})
it('keeps in sight whoever a player moves or the camera follows, unless the scene lists others', () => {
  const things = [
    thing('t_one', { traits: mover('player1') }),
    thing('t_two', { traits: mover('player2') }),
    thing('t_ruled', { traits: mover('rules') }),
    thing('t_target', { traits: [{ type: 'cameraTarget', on: true, settings: {} }] }),
    thing('t_still'),
  ]
  const copies = things.map(({ id }, i) => ({ id: `c_${i}`, thing: id, x: 50 + i * 40, y: 50 }))
  const kept = (scene: Partial<Scene>) =>
    planOf(worldWith({ things, copies, scene }))
      .flatMap((entry) => (entry.is === 'copy' && entry.keepInSight ? [entry.copy.thing] : []))
      .toSorted()
  expect(kept({})).toEqual(['t_one', 't_target', 't_two'])
  expect(kept({ fadeFor: ['t_still'] })).toEqual(['t_still'])
  expect(kept({ fadeFor: ['player', 't_still'] })).toEqual(['t_one', 't_still', 't_target', 't_two'])
  expect(kept({ fadeFor: [] })).toEqual([])
})
