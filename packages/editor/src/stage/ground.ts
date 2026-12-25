// The ground of a scene: the one tile that covers it, which also covers its colour. Changed as a whole, in one step.
import {
  type Asset,
  decodeCells,
  encodeCells,
  type Layer,
  type LayerId,
  newId,
  type ProjectDoc,
  type Scene,
  type SceneId,
  type Tileset,
  type TilesetId,
} from '@knockabout/model'
import { produce } from 'immer'
import type { Bench, Command } from '../state/index.ts'
import { FLAT_TILES, ISOMETRIC_TILES } from '../things/drawings.ts'
import { chance, freeName } from '../things/make.ts'
import { gridOf } from './commands.ts'
import { isGround } from './geometry.ts'
import { emptyMap, resized } from './tiles.ts'

export interface Ground {
  layer: LayerId
  /** The tiles that make it. None: nothing covers the scene, and this is where a ground would go. */
  tiles: readonly number[]
  /** "grass", or null if nobody has named it. */
  name: string | null
}
/** Our own tiles have names. The model knows none. */
function namesIn(project: ProjectDoc, id: string): readonly string[] {
  const set = project.tilesets.find((each) => each.id === id)
  if (set?.name !== 'Plain tiles') return []
  return (set.view === 'isometric' ? ISOMETRIC_TILES : FLAT_TILES).map(({ name }) => name)
}
export const isFloor = (tile: Tileset['tiles'][number] | undefined) =>
  tile?.shape === 'open' && tile.height === 0
/** What one can walk on among our own tiles, for a menu. */
export function groundsIn(project: ProjectDoc, id: string): { tile: number; name: string }[] {
  const set = project.tilesets.find((each) => each.id === id)
  return namesIn(project, id).flatMap((name, i) => (isFloor(set?.tiles[i]) ? [{ tile: i + 1, name }] : []))
}
/** More than half of the scene under open tiles of a layer that is seen. Walls are no ground. */
export function groundOf(project: ProjectDoc, scene: Scene): (Ground & { tileset: TilesetId }) | null {
  const { columns, rows } = gridOf(scene)
  for (const layer of [...scene.layers].reverse()) {
    const set = layer.tiles && project.tilesets.find(({ id }) => id === layer.tiles?.tileset)
    const cells = layer.tiles && decodeCells(layer.tiles.cells)
    if (!layer.tiles || !set || !cells || !layer.visible || layer.opacity === 0) continue
    const counts = new Map<number, number>()
    let all = 0
    for (let row = 0; row < Math.min(rows, layer.tiles.rows); row++)
      for (let column = 0; column < Math.min(columns, layer.tiles.columns); column++) {
        const tile = cells[row * layer.tiles.columns + column] ?? 0
        if (tile === 0 || set.tiles[tile - 1]?.shape !== 'open') continue
        counts.set(tile, (counts.get(tile) ?? 0) + 1)
        all++
      }
    if (all * 2 <= columns * rows) continue
    const [most, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
    const one = count * 2 > columns * rows
    const name = one ? namesIn(project, set.id)[most - 1]?.toLowerCase() : undefined
    return { layer: layer.id, tileset: set.id, tiles: one ? [most] : [...counts.keys()], name: name ?? null }
  }
  return null
}
/** Does somebody run and jump here? Then the empty squares are the sky. */
const falls = ({ things }: ProjectDoc) =>
  things.some(({ traits }) => traits.some(({ type, on }) => on && type === 'platformWalker'))
export const plainIn = (project: ProjectDoc, scene: Scene): Tileset | undefined =>
  project.tilesets.find((set) => set.name === 'Plain tiles' && set.view === scene.view.kind)
/** Where a ground could go if there is none: the backmost layer that has room, or behind the walls that are there. */
export function groundPlace(project: ProjectDoc, scene: Scene): Ground | null {
  if (falls(project)) return null
  const layers = scene.layers.filter(isGround)
  const layer = layers.find(({ tiles }) => !tiles) ?? layers[0]
  return layer ? { layer: layer.id, tiles: [], name: null } : null
}

const SKY = '#101030'
export const NIGHT = { words: 'Night sky', background: SKY }
export const changeGround: Command<{
  scene: SceneId
  ground: Ground
  /** Null: none, so that the colour behind it is seen. */
  to: { tileset: Tileset; tile: number; asset?: Asset } | null
  /** For the ground, if walls of another set stay on its layer. */
  behind: Layer
  /** "sand", for Undo. */
  words?: string
  background?: string
}> = {
  id: 'shell.changeGround',
  label: (_, { ground, to, words }) =>
    words
      ? `change the ground to ${words}`
      : to === null
        ? `take away the ${ground.name ?? 'ground'}`
        : 'change the ground',
  run: (project, { scene, ground, to, behind, background }) =>
    produce(project, (draft) => {
      const at = draft.scenes.find(({ id }) => id === scene)
      const layer = at?.layers.find(({ id }) => id === ground.layer)
      if (!at || !layer) return
      if (background) at.background = background
      if (to) {
        const { tileset, asset } = to
        if (asset && !draft.assets.some(({ id }) => id === asset.id)) draft.assets.push(asset)
        if (!draft.tilesets.some(({ id }) => id === tileset.id)) draft.tilesets.push(tileset)
      }
      const old = new Set(ground.tiles)
      const grows = ground.tiles.length === 0
      const grid = gridOf(at)
      if (layer.tiles && to?.tileset.id === layer.tiles.tileset) {
        const { tile } = to
        const { columns, rows } = layer.tiles
        // The map is not cut when a scene shrinks, so it may reach further than the scene does.
        const map = resized(layer.tiles, {
          columns: Math.max(columns, grid.columns),
          rows: Math.max(rows, grid.rows),
        })
        const cells = decodeCells(map.cells)?.map((each) =>
          old.has(each) || (grows && each === 0) ? tile : each,
        )
        if (cells) layer.tiles = { ...map, cells: encodeCells(cells) }
        return
      }
      if (layer.tiles) {
        // Walls stay as they are.
        const rest = decodeCells(layer.tiles.cells)?.map((each) => (old.has(each) ? 0 : each))
        if (!rest) return
        if (rest.some((each) => each > 0) || layer.tiles.blocks?.length)
          layer.tiles = { ...layer.tiles, cells: encodeCells(rest) }
        else delete layer.tiles
      }
      if (!to) return
      const empty = emptyMap(to.tileset.id, grid)
      const full = { ...empty, cells: encodeCells(new Uint16Array(empty.columns * empty.rows).fill(to.tile)) }
      if (layer.tiles) at.layers.splice(at.layers.indexOf(layer), 0, { ...behind, tiles: full })
      else layer.tiles = full
    }),
  where: (_, { scene }) => ({ scene, selection: { kind: 'nothing' } }),
}
/** A layer for a ground behind walls. Locked, or it would be the first free one, and new Things would go under them. */
export function layerBehind(scene: Scene, random: () => number): Layer {
  return {
    ...{ id: newId('layer', random), name: freeName(scene.layers, 'Ground'), fixed: false, visible: true },
    ...{ parallax: { x: 1, y: 1 }, opacity: 100, editor: { locked: true } },
  }
}
/**
 * For a set from the Shelf: covers the scene with its `first` tile, or with its first open one if that is solid, as
 * nobody could move on it. False: it has none, and nothing has changed.
 */
export function coverGround(bench: Bench, made: { tileset: Tileset; asset: Asset }, first = 1): boolean {
  const { project } = bench.project.get()
  const scene = project.scenes.find(({ id }) => id === bench.view.get().scene) ?? project.scenes[0]
  const { tiles } = made.tileset
  const tile = isFloor(tiles[first - 1]) ? first : tiles.findIndex(isFloor) + 1
  const ground = scene && (groundOf(project, scene) ?? groundPlace(project, scene))
  if (!ground || tile === 0) return false
  bench.project.run(changeGround, {
    ...{ scene: scene.id, ground, to: { ...made, tile }, behind: layerBehind(scene, chance) },
    words: made.tileset.name,
  })
  return true
}
