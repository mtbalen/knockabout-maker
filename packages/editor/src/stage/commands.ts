// Every edit the Stage makes. Ids and chance come in the args, so that doing it again gives the same.
import {
  type CopyPlacement,
  decodeCells,
  encodeCells,
  type Layer,
  type LayerId,
  type PlacementId,
  type ProjectDoc,
  type Scene,
  type SceneId,
  type ThingId,
  type Tileset,
  type TilesetId,
} from '@knockabout/model'
import { type Draft, produce } from 'immer'
import { countOf } from '../shell/ui/count.ts'
import type { AnyCommand, Command, Place } from '../state/index.ts'
import { PATH_COMMANDS } from './path-commands.ts'
import {
  type Cell,
  emptyMap,
  type Grid,
  type Painted,
  paintCells,
  resized,
  stackOn,
  takeOff,
} from './tiles.ts'
import { VIEW_COMMANDS } from './view-commands.ts'

export const sceneIn = (project: ProjectDoc, id: SceneId): Scene | undefined =>
  project.scenes.find((scene) => scene.id === id)

interface Some {
  scene: SceneId
  ids: readonly PlacementId[]
}
const copiesAt = (_: ProjectDoc, { scene, ids }: Some): Place => ({
  scene,
  selection: { kind: 'copies', scene, ids },
})
/** "3 Crabs", "Crab", or "5 things" when they differ. */
export function whichCopies(project: ProjectDoc, copies: readonly Pick<CopyPlacement, 'thing'>[]): string {
  const kinds = new Set(copies.map(({ thing }) => thing))
  const [only] = kinds
  const thing = kinds.size === 1 ? project.things.find(({ id }) => id === only) : undefined
  if (!thing) return `${copies.length} ${copies.length === 1 ? 'thing' : 'things'}`
  return copies.length === 1 ? thing.name : countOf(copies.length, thing)
}
const chosen = (project: ProjectDoc, { scene, ids }: Some) => {
  const wanted = new Set(ids)
  return (sceneIn(project, scene)?.copies ?? []).filter(({ id }) => wanted.has(id))
}
const words = (project: ProjectDoc, args: Some) => whichCopies(project, chosen(project, args))

/** Fields that hold their usual value are left out, so that a file says only what is special. */
const USUAL: Partial<CopyPlacement> = {
  ...{ height: 0, facing: 0, z: 0, angle: 0, size: 100, opacity: 100, visible: true, fill: 100 },
  ...{ flipX: false, flipY: false },
}
export type CopyChange = { [K in keyof Omit<CopyPlacement, 'id'>]?: CopyPlacement[K] | undefined }
function change(copy: CopyPlacement, next: CopyChange) {
  for (const [key, value] of Object.entries(next) as [keyof CopyPlacement, never][]) {
    if (value === undefined || USUAL[key] === value) delete copy[key]
    else copy[key] = value
  }
}

const needLayer = (scene: Draft<Scene>, layer: Layer | undefined) => {
  if (layer && !scene.layers.some(({ id }) => id === layer.id)) scene.layers.push(layer)
}
export const placeCopies: Command<{
  scene: SceneId
  copies: readonly CopyPlacement[]
  words?: 'place' | 'add' | 'duplicate' | 'paste'
  /** One that they need and the scene may not have. */
  layer?: Layer
  /** The colour of new words, chosen by where they are placed. */
  ink?: { thing: ThingId; colour: string } | undefined
}> = {
  id: 'stage.placeCopies',
  label: (project, { copies, words = 'place' }) => `${words} ${whichCopies(project, copies)}`,
  run: (project, { scene, copies, layer, ink }) =>
    produce(project, (draft) => {
      const at = sceneIn(draft, scene)
      if (at) needLayer(at, layer)
      const words = ink && draft.things.find(({ id }) => id === ink.thing)?.text
      if (words) words.colour = ink.colour
      at?.copies.push(...copies)
    }),
  where: (project, { scene, copies }) => copiesAt(project, { scene, ids: copies.map(({ id }) => id) }),
}

export const moveCopies: Command<Some & { dx: number; dy: number; dh?: number }> = {
  id: 'stage.moveCopies',
  label: (project, args) => `${args.dh ? (args.dh > 0 ? 'raise' : 'lower') : 'move'} ${words(project, args)}`,
  run: (project, { scene, ids, dx, dy, dh = 0 }) =>
    produce(project, (draft) => {
      const wanted = new Set(ids)
      for (const copy of sceneIn(draft, scene)?.copies ?? []) {
        if (!wanted.has(copy.id)) continue
        copy.x += dx
        copy.y += dy
        if (dh) change(copy, { height: Math.max(0, (copy.height ?? 0) + dh) })
      }
    }),
  where: copiesAt,
}

/** The same change to all, or one for each. `what` is for its name in Undo: "change the size of 3 Crabs". */
export const changeCopies: Command<
  Some & { what: string; set?: CopyChange; each?: Readonly<Record<PlacementId, CopyChange>> }
> = {
  id: 'stage.changeCopies',
  label: (project, args) => `change the ${args.what} of ${words(project, args)}`,
  run: (project, { scene, ids, set, each }) =>
    produce(project, (draft) => {
      const wanted = new Set(ids)
      for (const copy of sceneIn(draft, scene)?.copies ?? []) {
        if (!wanted.has(copy.id)) continue
        if (set) change(copy, set)
        const own = each?.[copy.id]
        if (own) change(copy, own)
      }
    }),
  where: copiesAt,
}

/** Counters that would be left behind go on the layer that stays on the screen, where they are seen now. */
export const keepOnScreen: Command<{
  scene: SceneId
  layer: Layer
  each: Readonly<Record<PlacementId, CopyChange>>
}> = {
  id: 'stage.keepOnScreen',
  label: (project, { scene, each }) =>
    `keep ${words(project, { scene, ids: Object.keys(each) })} on the screen`,
  run: (project, { scene, layer, each }) =>
    produce(project, (draft) => {
      const at = sceneIn(draft, scene)
      if (!at) return
      needLayer(at, layer)
      for (const copy of at.copies) {
        const own = each[copy.id]
        if (own) change(copy, own)
      }
    }),
  where: (project, { scene, each }) => copiesAt(project, { scene, ids: Object.keys(each) }),
}

export const deleteCopies: Command<Some> = {
  id: 'stage.deleteCopies',
  label: (project, args) => `delete ${words(project, args)}`,
  run: (project, { scene, ids }) =>
    produce(project, (draft) => {
      const from = sceneIn(draft, scene)
      const wanted = new Set(ids)
      if (from) from.copies = from.copies.filter(({ id }) => !wanted.has(id))
    }),
  where: copiesAt,
  finder: {
    words: 'Delete what is selected',
    args: ({ view: { selection } }) =>
      selection.kind === 'copies' ? { scene: selection.scene, ids: selection.ids } : null,
  },
}

// ---- Layers

const layerName = (project: ProjectDoc, scene: SceneId, id: LayerId) =>
  sceneIn(project, scene)?.layers.find((layer) => layer.id === id)?.name ?? 'the layer'
const layerAt = (_: ProjectDoc, { scene, id }: { scene: SceneId; id: LayerId }): Place => ({
  scene,
  selection: { kind: 'layers', scene, ids: [id] },
})
/** It goes in front of the others. */
export const addLayer: Command<{ scene: SceneId; layer: Layer }> = {
  id: 'stage.addLayer',
  label: (_, { layer }) => `add the layer ${layer.name}`,
  run: (project, { scene, layer }) =>
    produce(project, (draft) => {
      sceneIn(draft, scene)?.layers.push(layer)
    }),
  where: (project, { scene, layer }) => layerAt(project, { scene, id: layer.id }),
}
export const changeLayer: Command<{
  scene: SceneId
  id: LayerId
  set: Partial<Omit<Layer, 'id' | 'tiles'>>
  what: string
}> = {
  id: 'stage.changeLayer',
  label: (project, { scene, id, what }) => `change the ${what} of ${layerName(project, scene, id)}`,
  run: (project, { scene, id, set }) =>
    produce(project, (draft) => {
      const layer = sceneIn(draft, scene)?.layers.find((each) => each.id === id)
      if (!layer) return
      Object.assign(layer, set)
      // Off is how a layer is without it.
      if (!layer.liesOnGround) delete layer.liesOnGround
    }),
  where: layerAt,
}
export const moveLayer: Command<{ scene: SceneId; id: LayerId; to: number }> = {
  id: 'stage.moveLayer',
  label: (project, { scene, id }) => `move the layer ${layerName(project, scene, id)}`,
  run: (project, { scene, id, to }) =>
    produce(project, (draft) => {
      const layers = sceneIn(draft, scene)?.layers
      const from = layers?.findIndex((layer) => layer.id === id) ?? -1
      if (!layers || from < 0) return
      const [layer] = layers.splice(from, 1)
      if (layer) layers.splice(Math.min(layers.length, Math.max(0, to)), 0, layer)
    }),
  where: layerAt,
}
/** With all that is on it. The last layer stays. */
export const deleteLayer: Command<{ scene: SceneId; id: LayerId }> = {
  id: 'stage.deleteLayer',
  label: (project, { scene, id }) => `delete the layer ${layerName(project, scene, id)}`,
  run: (project, { scene, id }) =>
    produce(project, (draft) => {
      const from = sceneIn(draft, scene)
      if (!from || from.layers.length < 2) return
      from.layers = from.layers.filter((layer) => layer.id !== id)
      from.copies = from.copies.filter(({ layer }) => layer !== id)
    }),
  where: layerAt,
}

// ---- Tiles

export function gridOf(scene: Scene): Grid {
  const { kind, tile } = scene.view
  const down = kind === 'flat' ? tile.height : tile.width
  return {
    columns: Math.max(1, Math.ceil(scene.width / tile.width)),
    rows: Math.max(1, Math.ceil(scene.height / down)),
  }
}
interface OnLayer {
  scene: SceneId
  layer: LayerId
  tileset: TilesetId
}
/** The layer's map, made or grown to the size of the scene. A layer has one tileset. */
const withMap = (
  project: ProjectDoc,
  { scene, layer, tileset }: OnLayer,
  run: (map: Layer & { tiles: NonNullable<Layer['tiles']> }, set: Tileset) => void,
) =>
  produce(project, (draft) => {
    const at = sceneIn(draft, scene)
    const on = at?.layers.find(({ id }) => id === layer)
    const found = draft.tilesets.find(({ id }) => id === tileset)
    if (!at || !on || !found) return
    on.tiles = on.tiles?.tileset === tileset ? resized(on.tiles, gridOf(at)) : emptyMap(tileset, gridOf(at))
    run(on as Layer & { tiles: NonNullable<Layer['tiles']> }, found)
  })
const tilesAt = (_: ProjectDoc, { scene }: OnLayer): Place => ({ scene })
const tileCount = (count: number) => (count === 1 ? '1 tile' : `${count} tiles`)

export const paintTiles: Command<OnLayer & { painted: readonly Painted[] }> = {
  id: 'stage.paintTiles',
  label: (_, { painted }) =>
    `${painted.every(([, , tile]) => tile === 0) ? 'rub out' : 'paint'} ${tileCount(painted.length)}`,
  run: (project, args) =>
    withMap(project, args, (layer) => {
      layer.tiles = paintCells(layer.tiles, args.painted)
    }),
  where: tilesAt,
}
export const stackBlocks: Command<OnLayer & { cells: readonly Cell[]; tile: number; at?: number }> = {
  id: 'stage.stackBlocks',
  label: (_, { cells }) => `stack ${cells.length === 1 ? 'a block' : `${cells.length} blocks`}`,
  run: (project, args) =>
    withMap(project, args, (layer, set) => {
      layer.tiles = stackOn(layer.tiles, set, args.cells, args.tile, args.at)
    }),
  where: tilesAt,
}
export const takeOffBlock: Command<OnLayer & { cell: Cell; at: number; drop: boolean }> = {
  id: 'stage.takeOffBlock',
  label: () => 'take off a block',
  run: (project, args) =>
    withMap(project, args, (layer, set) => {
      layer.tiles = takeOff(layer.tiles, set, args.cell, args.at, args.drop)
    }),
  where: tilesAt,
}
/** The tiles of a layer go to a new one right behind it, so that it is free for another set. Its Copies stay in front. */
export const tilesBehind: Command<{ scene: SceneId; layer: LayerId; behind: Layer }> = {
  id: 'stage.tilesBehind',
  label: (project, { scene, layer }) =>
    `put the tiles of ${layerName(project, scene, layer)} on a layer behind`,
  run: (project, { scene, layer, behind }) =>
    produce(project, (draft) => {
      const layers = sceneIn(draft, scene)?.layers ?? []
      const at = layers.findIndex(({ id }) => id === layer)
      const { tiles, ...rest } = layers[at] ?? {}
      if (!tiles) return
      layers.splice(at, 1, { ...behind, tiles }, rest as Layer)
    }),
  where: (project, { scene, layer }) => layerAt(project, { scene, id: layer }),
}
/** Every painted square of a layer becomes one tile of another set, as a layer holds one set only. */
export const repaint: Command<OnLayer & { tile: number }> = {
  id: 'stage.repaint',
  label: (project, { scene, layer }) => `repaint ${layerName(project, scene, layer)}`,
  run: (project, { scene, layer, tileset, tile }) =>
    produce(project, (draft) => {
      const on = sceneIn(draft, scene)?.layers.find(({ id }) => id === layer)
      if (!on?.tiles) return
      const cells = decodeCells(on.tiles.cells)?.map((old) => (old > 0 ? tile : 0))
      const { blocks: _, ...map } = on.tiles
      if (cells) on.tiles = { ...map, tileset, cells: encodeCells(cells) }
    }),
  where: tilesAt,
}
/** Marked once, on the tileset: open, Solid or One-way Ledge. */
export const setTile: Command<{ tileset: TilesetId; tile: number; set: Partial<Tileset['tiles'][number]> }> =
  {
    id: 'stage.setTile',
    label: () => 'change a tile',
    run: (project, { tileset, tile, set }) =>
      produce(project, (draft) => {
        const found = draft.tilesets.find(({ id }) => id === tileset)?.tiles[tile - 1]
        if (found) Object.assign(found, set)
      }),
  }
export const addTileset: Command<{ tileset: Tileset; asset?: ProjectDoc['assets'][number] }> = {
  id: 'stage.addTileset',
  label: (_, { tileset }) => `add the tiles ${tileset.name}`,
  run: (project, { tileset, asset }) =>
    produce(project, (draft) => {
      if (asset && !draft.assets.some(({ id }) => id === asset.id)) draft.assets.push(asset)
      draft.tilesets.push(tileset)
    }),
}

export const STAGE_COMMANDS: readonly AnyCommand[] = [
  ...[placeCopies, moveCopies, changeCopies, deleteCopies, keepOnScreen],
  ...[addLayer, changeLayer, moveLayer, deleteLayer],
  ...[paintTiles, stackBlocks, takeOffBlock, tilesBehind, repaint, setTile, addTileset],
  ...PATH_COMMANDS,
  ...VIEW_COMMANDS,
]
