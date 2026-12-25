import { decodeCells, type ProjectDoc, type Scene } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { validate } from '../../../model/src/validate/index.ts'
import { start } from '../shell/starters.ts'
import { createBench } from '../state/index.ts'
import { FLAT_TILES, ISOMETRIC_TILES } from '../things/drawings.ts'
import { gridOf } from './commands.ts'
import { changeGround, coverGround, type Ground, groundOf, groundPlace, groundsIn } from './ground.ts'
import { emptyMap, paintCells, rectangleOf } from './tiles.ts'

/** As the starts are. Node cannot draw the picture of the tiles, so that is a stand-in. */
async function begun(view: 'flat' | 'isometric' = 'flat', tile = 1) {
  const { project } = await start('empty')
  const [scene] = project.scenes as [Scene]
  scene.view = { ...scene.view, kind: view }
  const drawn = view === 'flat' ? FLAT_TILES : ISOMETRIC_TILES
  project.assets.push({ ...(beach().assets[0] as ProjectDoc['assets'][number]), id: 'a_tiles' })
  project.tilesets.push({
    ...{ id: 'u_plain', name: 'Plain tiles', image: 'a_tiles', view, tileWidth: 32, tileHeight: 32 },
    ...{ margin: 0, spacing: 0, tiles: drawn.map(({ shape, height }) => ({ shape, height })) },
  })
  const grid = gridOf(scene)
  const all = rectangleOf({ column: 0, row: 0 }, { column: grid.columns, row: grid.rows }, grid)
  const [main] = scene.layers as [Scene['layers'][number]]
  main.tiles = paintCells(
    emptyMap('u_plain', grid),
    all.map(({ column, row }) => [column, row, tile] as const),
  )
  return { project, scene }
}
const first = ({ scenes }: ProjectDoc) => scenes[0] as Scene
const cells = (project: ProjectDoc) =>
  new Set(first(project).layers.flatMap(({ tiles }) => (tiles ? [...(decodeCells(tiles.cells) ?? [])] : [])))
const behind = {
  id: 'l_behind',
  name: 'Ground',
  fixed: false,
  visible: true,
  opacity: 100,
  parallax: { x: 1, y: 1 },
}
const change = (project: ProjectDoc, ground: Ground, tile: number, background?: string, set = 'u_plain') => {
  const tileset = project.tilesets.find(({ id }) => id === set)
  return changeGround.run(project, {
    ...{ scene: first(project).id, ground, behind },
    to: tile > 0 && tileset ? { tileset, tile } : null,
    ...(background ? { background } : {}),
  })
}
/** As one from the Shelf, that begins with a solid tile. */
const meadow = {
  tileset: {
    ...{
      id: 'u_meadow',
      name: 'Meadow',
      image: 'a_meadow',
      view: 'flat' as const,
      tileWidth: 32,
      tileHeight: 32,
    },
    ...{ margin: 0, spacing: 0 },
    tiles: [
      { shape: 'full' as const, height: 0 },
      { shape: 'open' as const, height: 0 },
      { shape: 'open' as const, height: 0 },
    ],
  },
  asset: { ...(beach().assets[0] as ProjectDoc['assets'][number]), id: 'a_meadow' },
}
const benchOf = (project: ProjectDoc) => createBench({ project, commands: { shell: [changeGround] } })

describe('the ground of a scene', () => {
  test('is the grass of the starts from above', async () => {
    for (const view of ['flat', 'isometric'] as const) {
      const { project, scene } = await begun(view)
      expect(groundOf(project, scene), view).toMatchObject({ name: 'grass', tiles: [1] })
    }
  })
  test('there is none, but a place for one, unless somebody runs and jumps', async () => {
    const { project, scene } = await begun('flat', 0)
    expect(groundOf(project, scene)).toBeNull()
    expect(groundPlace(project, scene)).toMatchObject({ tiles: [] })
    const [crab] = beach().things as [ProjectDoc['things'][number]]
    const walker = { ...crab, traits: [{ type: 'platformWalker', on: true, settings: {} }] }
    expect(groundPlace({ ...project, things: [walker] } as ProjectDoc, scene)).toBeNull()
  })
  test('sand for grass, and a wall stays where it is', async () => {
    const { project, scene } = await begun()
    const on = scene.layers.find(({ tiles }) => tiles)
    if (!on?.tiles) throw new Error('No tiles')
    on.tiles = paintCells(on.tiles, [[3, 3, 7]])
    const ground = groundOf(project, scene) as Ground
    const sand = change(project, ground, 2)
    expect(cells(sand)).toEqual(new Set([2, 7]))
    expect(groundOf(sand, first(sand))?.name).toBe('sand')
    const night = change(sand, groundOf(sand, first(sand)) as Ground, 0, '#101030')
    expect(cells(night)).toEqual(new Set([0, 7]))
    expect(first(night).background).toBe('#101030')
    expect(validate(night)).toMatchObject({ ok: true })
    // And back again: only the empty squares are filled.
    expect(groundOf(night, first(night))).toBeNull()
    expect(cells(change(night, groundPlace(night, first(night)) as Ground, 1))).toEqual(new Set([1, 7]))
  })
  test('half of a scene is not covered, nor is one under a hidden layer or behind walls', async () => {
    const { project, scene } = await begun()
    const on = scene.layers.find(({ tiles }) => tiles)
    if (!on?.tiles) throw new Error('No tiles')
    const { tiles } = on
    const half = (rows: number, tile: number) =>
      paintCells(
        tiles,
        Array.from({ length: rows * tiles.columns }, (_, i) => [
          i % tiles.columns,
          Math.floor(i / tiles.columns),
          tile,
        ]),
      )
    on.tiles = half(tiles.rows / 2, 0)
    expect(groundOf(project, scene)).toBeNull()
    on.tiles = half(tiles.rows, 7)
    expect(groundOf(project, scene)).toBeNull()
    on.tiles = tiles
    on.visible = false
    expect(groundOf(project, scene)).toBeNull()
  })
  test('several tiles together have no name, and go together', async () => {
    const { project, scene } = await begun()
    const on = scene.layers.find(({ tiles }) => tiles)
    if (!on?.tiles) throw new Error('No tiles')
    const { columns, rows } = on.tiles
    on.tiles = paintCells(
      on.tiles,
      Array.from({ length: columns * rows }, (_, i) => [i % columns, Math.floor(i / columns), 1 + (i % 3)]),
    )
    const ground = groundOf(project, scene) as Ground
    expect(ground.name).toBeNull()
    expect(cells(change(project, ground, 0))).toEqual(new Set())
  })
  test('the menu has what one can walk on, and nothing solid', async () => {
    const { project } = await begun()
    const names = groundsIn(project, project.tilesets[0]?.id ?? '').map(({ name }) => name)
    expect(names).toEqual(expect.arrayContaining(['Grass', 'Sand', 'Water', 'Floor']))
    expect(names).not.toContain('Stone')
    expect(
      groundsIn(
        { ...project, tilesets: [{ ...(project.tilesets[0] as object), name: 'Mine' }] } as ProjectDoc,
        project.tilesets[0]?.id ?? '',
      ),
    ).toEqual([])
  })

  test('one from the Shelf covers all, with a tile that one can walk on, in one step', async () => {
    const { project } = await begun()
    const bench = benchOf(project)
    const now = () => bench.project.get().project
    expect(coverGround(bench, meadow, 1)).toBe(true)
    expect(cells(now())).toEqual(new Set([2]))
    expect(now().assets.some(({ id }) => id === 'a_meadow')).toBe(true)
    expect(first(now()).layers).toHaveLength(2)
    expect(validate(now())).toMatchObject({ ok: true })
    // The tile that the set begins with, if it is open.
    expect(coverGround(bench, meadow, 3)).toBe(true)
    expect(cells(now())).toEqual(new Set([3]))
    bench.project.undo()
    bench.project.undo()
    expect(now()).toEqual(project)
    const walls = { ...meadow, tileset: { ...meadow.tileset, tiles: meadow.tileset.tiles.slice(0, 1) } }
    expect(coverGround(bench, walls, 1)).toBe(false)
    expect(now()).toEqual(project)
  })
  test('walls of the old set stay, and the new ground lies behind them, locked', async () => {
    const { project, scene } = await begun()
    const [on] = scene.layers as [Scene['layers'][number]]
    on.tiles = paintCells(on.tiles as NonNullable<typeof on.tiles>, [[3, 3, 7]])
    const bench = benchOf(project)
    const layers = () => first(bench.project.get().project).layers
    const seen = () =>
      layers().map(({ name, tiles }) => [name, tiles ? new Set(decodeCells(tiles.cells)) : null])
    coverGround(bench, meadow, 2)
    expect(seen()).toEqual([
      ['Ground', new Set([2])],
      ['Main', new Set([0, 7])],
      ['Scores', null],
    ])
    expect(layers()[0]?.editor).toEqual({ locked: true })
    // The next one takes its place, and does not come on top of it.
    coverGround(bench, meadow, 3)
    expect(seen()[0]).toEqual(['Ground', new Set([3])])
    const now = bench.project.get().project
    const none = change(now, groundOf(now, first(now)) as Ground, 0)
    expect(groundPlace(none, first(none))?.layer).toBe(layers()[0]?.id)
    expect(first(change(none, groundPlace(none, first(none)) as Ground, 1)).layers).toHaveLength(3)
  })
  test('holes that somebody left are not filled, and a floor beyond the scene is kept', async () => {
    const { project, scene } = await begun()
    const [on] = scene.layers as [Scene['layers'][number]]
    on.tiles = paintCells(on.tiles as NonNullable<typeof on.tiles>, [[3, 3, 0]])
    const { columns } = on.tiles
    scene.width -= 64
    const sand = change(project, groundOf(project, scene) as Ground, 2)
    expect(cells(sand)).toEqual(new Set([0, 2]))
    expect(first(sand).layers[0]?.tiles?.columns).toBe(columns)
  })
})
