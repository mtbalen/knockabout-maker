import { decodeCells, type ProjectDoc, type Scene, type TileMap, type Tileset } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import {
  changeCopies,
  changeLayer,
  deleteLayer,
  moveCopies,
  moveLayer,
  paintTiles,
  placeCopies,
  STAGE_COMMANDS,
  stackBlocks,
} from './commands.ts'
import {
  fit,
  fromPane,
  layerShift,
  nextZoom,
  onLayer,
  placed,
  startingLook,
  toPane,
  zoomAt,
} from './geometry.ts'
import { snap } from './snap.ts'
import {
  brush,
  emptyMap,
  floorGrown,
  lineOf,
  paintCells,
  rectangleOf,
  regionOf,
  resized,
  stackOn,
  takeOff,
  tiled,
  topOf,
  wallOf,
} from './tiles.ts'

const isometric = (project = beach()): ProjectDoc => ({
  ...project,
  scenes: project.scenes.map((scene) => ({
    ...scene,
    view: { kind: 'isometric', tile: { width: 32, height: 32 } },
  })),
})
const first = (project: ProjectDoc) => project.scenes[0] as Scene
const set: Tileset = {
  id: 'u_yard',
  name: 'Yard',
  image: 'a_all',
  view: 'isometric',
  tileWidth: 64,
  tileHeight: 64,
  margin: 0,
  spacing: 0,
  tiles: [
    { shape: 'open', height: 0 },
    { shape: 'full', height: 32 },
    { shape: 'full', height: 16 },
  ],
}

test('a layer that no longer lies on the ground is as if it never had', () => {
  const before = isometric()
  const at = { scene: first(before).id, id: 'l_main', what: 'order' }
  const on = changeLayer.run(before, { ...at, set: { liesOnGround: true } })
  expect(first(on).layers.find(({ id }) => id === 'l_main')?.liesOnGround).toBe(true)
  expect(changeLayer.run(on, { ...at, set: { liesOnGround: false } })).toEqual(before)
  expect(changeLayer.run(before, { ...at, set: { liesOnGround: false } })).toEqual(before)
})

describe('where a Copy is', () => {
  test('flat: its picture hangs from the anchor, and grows with its size', () => {
    const project = beach()
    const scene = first(project)
    const crab = project.things[1]
    const at = (more: object) =>
      placed(project, scene, { id: 'c', thing: 't_crab', layer: 'l_main', x: 100, y: 50, ...more }, crab)
    expect(at({}).frame).toEqual({ x0: 92, y0: 42, x1: 108, y1: 58 })
    expect(at({ size: 200 }).frame).toEqual({ x0: 84, y0: 34, x1: 116, y1: 66 })
    expect(at({ height: 40 }).frame).toEqual({ x0: 92, y0: 42, x1: 108, y1: 58 })
  })
  test('isometric: height lifts the picture, not the footprint', () => {
    const project = isometric()
    const copy = { id: 'c', thing: 't_crab', layer: 'l_main', x: 100, y: 50, height: 40 }
    const { box, frame } = placed(project, first(project), copy, project.things[1])
    expect(box).toEqual({ x0: 92, y0: 42, x1: 108, y1: 58, z0: 40, z1: 56 })
    expect(frame).toEqual({ x0: 42, y0: 27, x1: 58, y1: 43 })
  })
  test('a density of 4 makes the picture a quarter as large', () => {
    const project = beach()
    const crab = project.things[1] as ProjectDoc['things'][number]
    const sharp = {
      ...crab,
      looks: crab.looks.map((look) => ({ ...look, density: 4, anchor: { x: 2, y: 2 } })),
    }
    const copy = { id: 'c', thing: 't_crab', layer: 'l_main', x: 100, y: 50 }
    // 16 / 4 is 4, and nothing is held by a frame smaller than 8.
    expect(placed(project, first(project), copy, sharp).frame).toEqual({ x0: 96, y0: 46, x1: 104, y1: 54 })
  })
  test('a layer fixed to the screen sits in the camera frame, in both views', () => {
    for (const project of [beach(), isometric()]) {
      const scene: Scene = { ...first(project), cameraStart: { x: 500, y: 300 } }
      const fixed = { ...scene.layers[0]!, fixed: true }
      const corner = layerShift(project, scene, fixed)
      const middle =
        project === undefined ? null : scene.view.kind === 'flat' ? { x: 500, y: 300 } : { x: 200, y: 400 }
      expect(corner).toEqual({ x: middle!.x - 320, y: middle!.y - 180 })
      expect(onLayer(project, scene, fixed, corner)).toEqual({ x: 0, y: 0 })
      const half = layerShift(project, scene, { ...fixed, fixed: false, parallax: { x: 0.5, y: 1 } })
      expect(half).toEqual({ x: corner.x / 2, y: 0 })
      expect(layerShift(project, scene, { ...fixed, fixed: false })).toEqual({ x: 0, y: 0 })
    }
  })
  test('the Look it starts with: its own, then one made for the view, then the first', () => {
    const project = isometric()
    const [usual] = project.things[1]!.looks
    const looks = [
      { ...usual!, id: 'k_flat', madeFor: 'flat' as const },
      { ...usual!, id: 'k_iso', madeFor: 'isometric' as const },
    ]
    const thing = { ...project.things[1]!, looks }
    expect(startingLook(first(project), thing, {})?.id).toBe('k_iso')
    expect(startingLook(first(beach()), thing, {})?.id).toBe('k_flat')
    expect(startingLook(first(project), thing, { look: 'k_flat' })?.id).toBe('k_flat')
    expect(startingLook(first(project), { ...thing, looks: looks.slice(0, 1) }, {})?.id).toBe('k_flat')
  })
})

describe('the camera', () => {
  const size = { width: 720, height: 420 }
  test('a 16:9 scene fits the pane at 109%', () => {
    const camera = fit({ x0: 0, y0: 0, x1: 640, y1: 360 }, size)
    expect(camera).toEqual({ zoom: 1.0875, x: 320, y: 180 })
  })
  test('there and back, and zooming keeps the point under the pointer', async () => {
    const n = fc.integer({ min: -2000, max: 2000 })
    await fc.assert(
      fc.property(
        n,
        n,
        n,
        n,
        fc.double({ min: 0.25, max: 8, noNaN: true }),
        fc.double({ min: 0.01, max: 20, noNaN: true }),
        (x, y, px, py, zoom, to) => {
          const camera = { x, y, zoom }
          const at = { x: px, y: py }
          const p = fromPane(at, camera, size)
          const back = toPane(p, camera, size)
          expect(back.x).toBeCloseTo(px, 6)
          expect(back.y).toBeCloseTo(py, 6)
          const next = zoomAt(camera, size, to, at)
          const still = toPane(p, next, size)
          expect(still.x).toBeCloseTo(px, 5)
          expect(still.y).toBeCloseTo(py, 5)
          expect(next.zoom).toBeGreaterThanOrEqual(0.25)
          expect(next.zoom).toBeLessThanOrEqual(8)
        },
      ),
    )
  })
  test('pixel projects take whole steps above 100%', () => {
    expect(nextZoom(1, 1, true)).toBe(2)
    expect(nextZoom(1, 1)).toBe(1.25)
    expect(nextZoom(1.0875, -1)).toBe(1)
    expect(nextZoom(8, 1)).toBe(8)
    expect(nextZoom(0.25, -1)).toBe(0.25)
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, size, 2.4, { x: 0, y: 0 }, true).zoom).toBe(2)
  })
})

describe('snapping', () => {
  const options = { on: true, cell: { width: 32, height: 32 }, parts: 2, reach: 6 } as const
  const box = (x: number, y: number) => ({ x0: x - 10, y0: y - 10, x1: x + 10, y1: y + 10 })
  test('to corners and centres of cells', () => {
    expect(snap({ x: 70, y: 23 }, box(70, 23), [], options)).toEqual({ x: 64, y: 16, lines: {} })
    expect(snap({ x: 70, y: 23 }, box(70, 23), [], { ...options, parts: 1 })).toMatchObject({ x: 64, y: 32 })
  })
  test('to an edge that is nearer than the grid', () => {
    const wall = { x0: 83, y0: 0, x1: 120, y1: 200 }
    expect(snap({ x: 71, y: 16 }, box(71, 16), [wall], options)).toEqual({
      x: 73,
      y: 16,
      lines: { across: 83 },
    })
    // Out of reach.
    expect(snap({ x: 70, y: 16 }, box(70, 16), [{ ...wall, x0: 90 }], options).x).toBe(64)
  })
  test('off: whole numbers only', () => {
    expect(snap({ x: 70.4, y: -0.2 }, box(70, 0), [], { ...options, on: false })).toEqual({
      x: 70,
      y: 0,
      lines: {},
    })
  })
})

describe('tiles', () => {
  const grid = { columns: 6, rows: 4 }
  test('a stroke has no holes; a wall keeps to a row or a column', () => {
    expect(lineOf({ column: 0, row: 0 }, { column: 5, row: 2 })).toHaveLength(6)
    expect(wallOf({ column: 1, row: 1 }, { column: 4, row: 2 }).every(({ row }) => row === 1)).toBe(true)
    expect(wallOf({ column: 1, row: 1 }, { column: 2, row: 3 }).every(({ column }) => column === 1)).toBe(
      true,
    )
  })
  test('a rectangle stops at the edge of the map', () => {
    expect(rectangleOf({ column: 4, row: 3 }, { column: 9, row: -5 }, grid)).toHaveLength(8)
  })
  test('fill stays inside its border and never goes round the edge', () => {
    const cells = new Uint16Array(24)
    for (let row = 0; row < 4; row++) cells[row * 6 + 2] = 1
    expect(regionOf(cells, grid, { column: 0, row: 0 })).toHaveLength(8)
    expect(regionOf(cells, grid, { column: 5, row: 3 })).toHaveLength(12)
  })
  test('a stamp repeats in a rectangle, and is not smeared by a stroke', () => {
    const stamp = { columns: 2, rows: 1, tiles: [1, 2] }
    const cells = rectangleOf({ column: 1, row: 0 }, { column: 3, row: 0 }, grid)
    expect(tiled(cells, stamp)).toEqual([
      [1, 0, 1],
      [2, 0, 2],
      [3, 0, 1],
    ])
    expect(brush(cells, stamp, grid)).toEqual([
      [1, 0, 1],
      [2, 0, 2],
      [3, 0, 1],
      [4, 0, 2],
    ])
    expect(brush([{ column: 5, row: 0 }], stamp, grid)).toEqual([[5, 0, 1]])
  })
  test('painting what is there already changes nothing; a larger map keeps its tiles', () => {
    const map = paintCells(emptyMap('u_yard', grid), [[5, 3, 2]])
    expect(
      paintCells(map, [
        [5, 3, 2],
        [6, 3, 1],
      ]),
    ).toBe(map)
    const larger = resized(map, { columns: 8, rows: 5 })
    expect(decodeCells(larger.cells)?.[3 * 8 + 5]).toBe(2)
    expect(resized(larger, grid)).toEqual(map)
  })
  test('a floor of one tile grows with its scene, and any other does not', () => {
    const was = { columns: 3, rows: 2 }
    const all = rectangleOf({ column: 0, row: 0 }, { column: 2, row: 1 }, was)
    const full = paintCells(
      emptyMap('u_yard', was),
      all.map(({ column, row }) => [column, row, 2]),
    )
    const cellsOf = (map: TileMap) => [...(decodeCells(map.cells) ?? [])]
    const now = { columns: 5, rows: 3 }
    expect(floorGrown(full, was, now)).toMatchObject(now)
    expect(cellsOf(floorGrown(full, was, now))).toEqual(Array(15).fill(2))
    expect(floorGrown(full, was, { columns: 3, rows: 1 })).toBe(full)
    // One hole, one other tile, or a scene that was larger than its map.
    expect(floorGrown(paintCells(full, [[2, 1, 0]]), was, now).columns).toBe(3)
    expect(floorGrown(paintCells(full, [[2, 1, 1]]), was, now).columns).toBe(3)
    expect(floorGrown(full, { columns: 4, rows: 2 }, now)).toBe(full)
    expect(floorGrown(emptyMap('u_yard', was), was, now).columns).toBe(3)
    // Smaller and larger again: what was painted out there before stays.
    const wide = paintCells(resized(full, { columns: 5, rows: 2 }), [[4, 1, 1]])
    expect(cellsOf(floorGrown(wide, was, { columns: 4, rows: 2 }))).toEqual([2, 2, 2, 2, 0, 2, 2, 2, 2, 1])
    expect(cellsOf(floorGrown(wide, was, { columns: 5, rows: 2 }))).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 1])
    // What stands on it is not the floor.
    const stood: TileMap = { ...full, blocks: [[1, 1, 0, 1]] }
    expect(floorGrown(stood, was, now).blocks).toEqual(stood.blocks)
  })
  test('blocks stack on what is there, and come off', () => {
    const start: TileMap = paintCells(emptyMap('u_yard', grid), [[0, 0, 2]])
    const cell = { column: 0, row: 0 }
    // The ground there is a full tile 32 high.
    let map = stackOn(start, set, [cell], 3)
    map = stackOn(map, set, [cell], 2)
    expect(map.blocks).toEqual([
      [0, 0, 32, 3],
      [0, 0, 48, 2],
    ])
    expect(topOf(map, set, cell)).toBe(80)
    expect(takeOff(map, set, cell, 32, false).blocks).toEqual([[0, 0, 48, 2]])
    expect(takeOff(map, set, cell, 32, true).blocks).toEqual([[0, 0, 32, 2]])
    expect(takeOff(takeOff(map, set, cell, 32, false), set, cell, 48, false)).toEqual(start)
    // A bridge, and no two blocks in one place.
    const bridge = stackOn(start, set, [{ column: 1, row: 0 }], 2, 64)
    expect(bridge.blocks).toEqual([[1, 0, 64, 2]])
    expect(stackOn(bridge, set, [{ column: 1, row: 0 }], 2, 40)).toBe(bridge)
  })
})

describe('the edits', () => {
  const open = (project = beach()) => createBench({ project, commands: { stage: STAGE_COMMANDS } })
  const scene = 's_beach'
  test('their names', () => {
    const { project } = open()
    project.run(moveCopies, { scene, ids: ['c_1'], dx: 5, dy: 0 })
    expect(project.get().undo).toBe('move Crab')
    project.run(moveCopies, { scene, ids: ['c_1', 'c_2'], dx: 5, dy: 0 })
    expect(project.get().undo).toBe('move 2 Crabs')
    project.run(moveCopies, { scene, ids: ['c_0', 'c_2'], dx: 0, dy: 0, dh: 8 })
    expect(project.get().undo).toBe('raise 2 things')
    project.run(changeCopies, { scene, ids: ['c_1'], what: 'size', set: { size: 50 } })
    expect(project.get().undo).toBe('change the size of Crab')
  })
  test('the usual value is not written', () => {
    const { project } = open()
    const copy = () => project.get().project.scenes[0]!.copies[1]!
    project.run(changeCopies, { scene, ids: ['c_1'], what: 'size', set: { size: 50, opacity: 100 } })
    expect(copy()).toMatchObject({ size: 50 })
    expect(copy()).not.toHaveProperty('opacity')
    project.run(changeCopies, { scene, ids: ['c_1'], what: 'size', set: { size: 100 } })
    expect(copy()).not.toHaveProperty('size')
  })
  test('nothing sinks below the ground', () => {
    const { project } = open()
    project.run(moveCopies, { scene, ids: ['c_1'], dx: 0, dy: 0, dh: 8 })
    project.run(moveCopies, { scene, ids: ['c_1'], dx: 0, dy: 0, dh: -20 })
    expect(project.get().project.scenes[0]!.copies[1]).not.toHaveProperty('height')
  })
  test('a layer goes with what is on it, but the last one stays', () => {
    const { project } = open()
    const args = { scene, id: 'l_main' }
    expect(project.run(deleteLayer, args)).toBe('unchanged')
    const layer = { ...beach().scenes[0]!.layers[0]!, id: 'l_front', name: 'Front' }
    project.run(STAGE_COMMANDS.find(({ id }) => id === 'stage.addLayer')!, { scene, layer })
    project.run(moveLayer, { scene, id: 'l_front', to: 0 })
    expect(project.get().project.scenes[0]!.layers.map(({ id }) => id)).toEqual(['l_front', 'l_main'])
    project.run(deleteLayer, args)
    expect(project.get().project.scenes[0]!.copies).toEqual([])
    project.undo()
    expect(project.get().project.scenes[0]!.copies).toHaveLength(6)
  })
  test('the first stroke makes the map, as large as the scene', () => {
    const { project } = open({ ...isometric(), tilesets: [set] })
    const on = { scene, layer: 'l_main', tileset: 'u_yard' }
    project.run(paintTiles, { ...on, painted: [[0, 0, 1]] })
    project.run(stackBlocks, { ...on, cells: [{ column: 0, row: 0 }], tile: 2 })
    const map = project.get().project.scenes[0]!.layers[0]!.tiles!
    expect([map.columns, map.rows, map.blocks]).toEqual([20, 12, [[0, 0, 0, 2]]])
    expect(project.get().undo).toBe('stack a block')
  })
  test('undo then redo gives the same document', () => {
    const { project } = open()
    const copies = [{ id: 'c_new', thing: 't_crab', layer: 'l_main', x: 1, y: 2 }]
    project.run(placeCopies, { scene, copies, words: 'duplicate' })
    const after = project.get().project
    expect(project.get().undo).toBe('duplicate Crab')
    project.undo()
    expect(project.redo()).toEqual({ scene, selection: { kind: 'copies', scene, ids: ['c_new'] } })
    expect(project.get().project).toBe(after)
  })
})
