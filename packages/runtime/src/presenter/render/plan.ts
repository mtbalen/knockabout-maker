// What one step puts on the picture, back to front. Worked out once for each step, not for each drawing. No PixiJS.
import {
  type Layer,
  type ProjectIndex,
  type ReadTiles,
  readTiles,
  type Scene,
  type SceneView,
  type ThingId,
  TRAITS,
  thingsIn,
} from '@knockabout/model'
import { bodyOf, drawItemOf, spaceOf, viewOf } from '../../sim/core/geometry.ts'
import { type ReadCopy, type ReadWorld, sceneOf, traitOf } from '../../sim/core/world.ts'
import {
  type BlockItem,
  type Box,
  blockItems,
  type Camera,
  cellAt,
  cellBox,
  type DrawItem,
  drawOrder,
  outline,
  visibleItems,
} from '../../view/index.ts'
import { standsUp } from './frames.ts'

export type Entry = DrawItem &
  (
    | { is: 'copy'; copy: ReadCopy; still: boolean; share: number }
    | { is: 'block'; block: BlockItem; tiles: ReadTiles; tile: number }
    | { is: 'shadow'; copy: ReadCopy; under: number }
  )
/** Layers that are drawn together. In an isometric scene the ground layers are one. */
export interface Group {
  layers: Layer[]
  view: SceneView
  sorted: boolean
}
/** The picture of a Copy that rules can no longer see. `share` is how much of it is left. */
export interface Remnant {
  copy: ReadCopy
  share: number
}

/** Back to front. The same order in which pointers ask, turned round: see itemsUnder() in sim/core. */
export function groupsOf(world: ReadWorld): Group[] {
  const scene = sceneOf(world)
  const groups: Group[] = []
  let ground: Group | null = null
  for (const layer of [...scene.layers].reverse()) {
    if (scene.view.kind === 'isometric' && spaceOf(layer) === 'ground') {
      if (ground) ground.layers.unshift(layer)
      else {
        ground = { layers: [layer], view: scene.view, sorted: true }
        groups.push(ground)
      }
    } else groups.push({ layers: [layer], view: viewOf(world, layer), sorted: false })
  }
  if (scene.view.kind === 'isometric')
    groups.sort((a, b) => Number(b.layers[0]?.fixed) - Number(a.layers[0]?.fixed))
  return groups.reverse()
}

const cells = new WeakMap<Layer, { tiles: ReadTiles | null }>()
/** A layer's tiles, decoded once. */
export function tilesOf(index: ProjectIndex, layer: Layer): ReadTiles | null {
  if (!layer.tiles) return null
  const old = cells.get(layer)
  const { tileset } = layer.tiles
  if (old && old.tiles?.tileset === index.tilesets.get(tileset)) return old.tiles
  const tiles = readTiles(index, layer)
  cells.set(layer, { tiles })
  return tiles
}

const playerMoves = (copy: ReadCopy) =>
  copy.traits.some(
    ({ type, on, settings }) =>
      on &&
      (type === 'cameraTarget' || (TRAITS[type].mover && /^player/.test(String(settings.controlledBy)))),
  )
/** Which Copies must not be hidden by scenery. */
export function keepsInSight(index: ProjectIndex, scene: Scene): (copy: ReadCopy) => boolean {
  if (scene.view.kind === 'flat') return () => false
  const list = scene.fadeFor ?? ['player']
  const things = new Set<ThingId>()
  for (const ref of list) for (const thing of thingsIn(index, ref)) things.add(thing.id)
  const player = list.includes('player')
  return (copy) => things.has(copy.thing) || (player && playerMoves(copy))
}
/** 02: blocks may always fade, and Solid Copies unless their Thing says no. */
const mayFade = (world: ReadWorld, copy: ReadCopy) =>
  traitOf(copy, 'solid')?.on === true && !world.game.index.things.get(copy.thing)?.neverFades

const hasShadow = (world: ReadWorld, copy: ReadCopy) =>
  world.game.index.things.get(copy.thing)?.shadow ??
  (copy.height > 0 || copy.traits.some(({ type, on }) => on && TRAITS[type].mover))

/** What can hold things up near a view, as boxes: Solids and `full` tiles, on the ground or higher. */
type Tops = Box[]
/** 02, section 4: only `full` tiles hold anything up, and each counts as at least 1 high. Null for the others. */
const fullBox = (
  view: SceneView,
  { tileset }: ReadTiles,
  column: number,
  row: number,
  at: number,
  tile: number,
) => {
  const { shape, height } = tileset.tiles[tile - 1] ?? { shape: 'open', height: 0 }
  return shape === 'full' ? cellBox(view, column, row, at, Math.max(1, height)) : null
}
/** The `full` ground cells under a footprint. Only those are looked at, because a map may have 100,000. */
export function fullCellsUnder(view: SceneView, tiles: ReadTiles, body: Box): Tops {
  const { columns, rows, cells } = tiles
  const [first, last] = [cellAt(view, { x: body.x0, y: body.y0 }), cellAt(view, { x: body.x1, y: body.y1 })]
  const found: Tops = []
  for (let row = Math.max(0, first.row); row <= Math.min(rows - 1, last.row); row++)
    for (let column = Math.max(0, first.column); column <= Math.min(columns - 1, last.column); column++) {
      const box = fullBox(view, tiles, column, row, 0, cells[row * columns + column] ?? 0)
      if (box) found.push(box)
    }
  return found
}
/** The highest top at or below a Copy's feet, under its footprint. The ground if there is none. */
export function supportUnder(body: Box, height: number, tops: Tops): number {
  let found = 0
  for (const top of tops) {
    const under = top.x0 < body.x1 && top.x1 > body.x0 && top.y0 < body.y1 && top.y1 > body.y0
    if (under && top.z1 <= height && top.z1 > found) found = top.z1
  }
  return found
}

/** The entries of one group, back to front. `camera` leaves out what is far from the view. */
export function planGroup(
  world: ReadWorld,
  { layers, view, sorted }: Group,
  camera: Camera,
  { remnants, sight }: { remnants: readonly Remnant[]; sight: (copy: ReadCopy) => boolean },
): Entry[] {
  const { index } = world.game
  const shown = new Set(layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const entries: Entry[] = []
  // Between two steps a Copy moves at most 32 units, or it is not blended at all.
  const near = { ...camera, width: camera.width + 96, height: camera.height + 96 }
  const add = (copy: ReadCopy, still: boolean, share: number) => {
    if (!copy.visible || !shown.has(copy.layer)) return
    if (!sorted) {
      const order = copy.serial
      entries.push({
        ...{ is: 'copy', copy, still, share, kind: 'copy', order, layer: 0, space: 'fixed', z: copy.z },
        ...{ box: NOWHERE, shape: 'none', picture: NOWHERE },
      })
      return
    }
    const item = drawItemOf(world, copy)
    entries.push({
      ...item,
      ...{ is: 'copy', still, share, keepInSight: sight(copy), mayFade: mayFade(world, copy) },
    })
    if (hasShadow(world, copy) && item.shape !== 'none') shadows.push(copy)
  }
  const shadows: ReadCopy[] = []
  for (const copy of world.copies) if (!copy.removed) add(copy, false, 1)
  for (const { copy, share } of remnants) add(copy, true, share)
  if (!sorted) return entries.sort((a, b) => a.z - b.z || a.order - b.order)

  const tops: Tops = []
  const maps: ReadTiles[] = []
  for (const layer of layers) {
    if (!shown.has(layer.id)) continue
    const map = tilesOf(index, layer)
    if (!map) continue
    maps.push(map)
    const tiles = withStanding(view, map)
    const numbers = tileNumbers(tiles)
    const blocks = blockItems(view, tiles, index.layers.get(layer.id)?.order ?? 0)
    if (shadows.length > 0)
      for (const [column, row, base, tile] of map.blocks) {
        const box = fullBox(view, tiles, column, row, base, tile)
        if (box) tops.push(box)
      }
    for (const block of visibleItems(blocks, near)) {
      const tile = numbers.get(`${block.column},${block.row},${block.at}`) ?? 0
      entries.push({ ...block, is: 'block', block, tiles, tile })
    }
  }
  if (shadows.length > 0) {
    for (const copy of world.copies)
      if (!copy.removed && traitOf(copy, 'solid')?.on) {
        const body = bodyOf(world, copy)
        if (body && shown.has(copy.layer)) tops.push(body)
      }
  }
  for (const copy of shadows) {
    const body = bodyOf(world, copy) as Box
    const cells = maps.flatMap((tiles) => fullCellsUnder(view, tiles, body))
    const under = supportUnder(body, copy.height, [...tops, ...cells])
    const box = { ...body, z0: under, z1: under }
    const picture = outline(view, box)
    entries.push({
      ...{ is: 'shadow', copy, under, kind: 'copy', order: copy.serial - 0.5, layer: 0, space: 'ground' },
      ...{ z: 0, box, shape: 'none', picture, shadow: true },
    })
  }
  return drawOrder(view, visibleItems(entries, near))
}
const NOWHERE = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 }

const stood = new WeakMap<ReadTiles, ReadTiles>()
/** The map with every ground tile that stands among its blocks, in the order that blocks have. */
export function withStanding(view: SceneView, tiles: ReadTiles): ReadTiles {
  if (view.kind === 'flat') return tiles
  const old = stood.get(tiles)
  if (old) return old
  const standing: ReadTiles['blocks'][number][] = []
  tiles.cells.forEach((tile, i) => {
    if (tile > 0 && standsUp(view, tiles.tileset, tile))
      standing.push([i % tiles.columns, Math.floor(i / tiles.columns), 0, tile])
  })
  const all =
    standing.length === 0
      ? tiles
      : {
          ...tiles,
          blocks: [...standing, ...tiles.blocks].sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]),
        }
  stood.set(tiles, all)
  return all
}

const numbered = new WeakMap<ReadTiles, Map<string, number>>()
function tileNumbers(tiles: ReadTiles): Map<string, number> {
  let numbers = numbered.get(tiles)
  if (!numbers) {
    numbers = new Map(tiles.blocks.map(([column, row, at, tile]) => [`${column},${row},${at}`, tile]))
    numbered.set(tiles, numbers)
  }
  return numbers
}
