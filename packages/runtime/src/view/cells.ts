// Tiles and blocks, and the part of a large scene that a view shows.
import type { ReadTiles, SceneView, Tileset } from '@knockabout/model'
import { of } from './kinds.ts'
import { inNumberOrder, meets, pictureOf, stacksOf } from './order.ts'
import type { BlockItem, Box, Camera, CellArea, DrawItem, GroundPoint, Rect } from './types.ts'

/** The size of a cell on the ground. An isometric one is square. */
export const cellSize = ({ kind, tile }: SceneView) => ({
  width: tile.width,
  height: kind === 'flat' ? tile.height : tile.width,
})
/** The cell that holds a point of the ground. It may lie outside the map. */
export function cellAt(view: SceneView, p: GroundPoint): { column: number; row: number } {
  const { width, height } = cellSize(view)
  return { column: Math.floor(p.x / width), row: Math.floor(p.y / height) }
}
/** The space above a cell from `at` upwards. */
export function cellBox(view: SceneView, column: number, row: number, at = 0, tall = 0): Box {
  const { width, height } = cellSize(view)
  const [x0, y0] = [column * width, row * height]
  return { x0, y0, x1: x0 + width, y1: y0 + height, z0: at, z1: at + tall }
}
/**
 * Where the picture of a tile falls. In an isometric scene the lowest point of the base is at the middle of the
 * picture's bottom edge, so that a taller picture rises. In a flat scene the top left corners meet.
 */
export function tilePicture(view: SceneView, tileset: Tileset, column: number, row: number, at = 0): Rect {
  const { density = 1 } = tileset
  const [w, h] = [tileset.tileWidth / density, tileset.tileHeight / density]
  const box = cellBox(view, column, row, at)
  if (view.kind === 'flat') return { x0: box.x0, y0: box.y0, x1: box.x0 + w, y1: box.y0 + h }
  const foot = of(view).toScreen({ x: box.x1, y: box.y1 }, at)
  return { x0: foot.x - w / 2, y0: foot.y - h, x1: foot.x + w / 2, y1: foot.y }
}

// A block's number is below every Copy's, then goes by layer, row, column and base.
const LOWEST = -9007199254740991
const EACH_LAYER = 4294967296
function makeBlocks(view: SceneView, { tileset, blocks }: ReadTiles, layer: number): BlockItem[] {
  const items = blocks.map(
    ([column, row, at, tile], i): BlockItem => ({
      ...{ kind: 'block', column, row, at, layer, space: 'ground', shape: 'box' },
      order: LOWEST + layer * EACH_LAYER + i,
      // In a flat scene, behind the Copies of its layer. It has no effect in an isometric one.
      z: -Number.MAX_VALUE,
      box: cellBox(view, column, row, at, tileset.tiles[tile - 1]?.height ?? 0),
      picture: tilePicture(view, tileset, column, row, at),
    }),
  )
  if (view.kind === 'isometric') return items
  // All stand on the ground there, and the highest is drawn.
  return items.filter(({ column, row }, i) => {
    const above = items[i + 1]
    return above?.column !== column || above.row !== row
  })
}

interface Made {
  kind: SceneView['kind']
  width: number
  height: number
  tileset: Tileset
  layer: number
  items: BlockItem[]
}
const made = new WeakMap<ReadTiles['blocks'], Made>()
/**
 * The blocks of a tile layer, ready for drawOrder() and pickAt(). `layer` is its place, back to front. The answer is
 * kept until the document changes and given again, so do not alter it.
 */
export function blockItems(view: SceneView, tiles: ReadTiles, layer: number): BlockItem[] {
  if (tiles.blocks.length === 0) return []
  const { kind } = view
  const { width, height } = cellSize(view)
  const { tileset } = tiles
  const old = made.get(tiles.blocks)
  if (
    old?.kind === kind &&
    old.width === width &&
    old.height === height &&
    old.tileset === tileset &&
    old.layer === layer
  )
    return old.items
  const items = makeBlocks(view, tiles, layer)
  made.set(tiles.blocks, { kind, width, height, tileset, layer, items })
  return items
}

/** The part of the picture that a view shows. */
export const seenBy = ({ x, y, width, height }: Camera): Rect => ({
  x0: x - width / 2,
  y0: y - height / 2,
  x1: x + width / 2,
  y1: y + height / 2,
})
/**
 * The items whose picture meets the view. Give these to drawOrder(). A stack is kept whole, because it is sorted as one: if
 * blocks left it as the camera moved, its place in the order could change.
 */
export function visibleItems<T extends DrawItem>(items: readonly T[], camera: Camera): T[] {
  const seen = seenBy(camera)
  const blocks = inNumberOrder(items.filter(({ kind }) => kind === 'block'))
  return [
    ...stacksOf(blocks)
      .filter((parts) => meets(pictureOf(parts), seen))
      .flat(),
    ...items.filter((item) => item.kind !== 'block' && meets(item.picture, seen)),
  ]
}

/** Ground tiles are drawn this much larger on every side, so that no background shows between them. */
const GROWN = 1
const CHUNK = { flat: 32, isometric: 16 } as const
/**
 * The parts of a tile map that a view may show, for drawing it in chunks. `tallest` is how far anything in it rises above
 * the ground: the top of the highest block, or of its picture.
 */
export function visibleChunks(
  view: SceneView,
  camera: Camera,
  map: { columns: number; rows: number },
  tallest = 0,
  size: number = CHUNK[view.kind],
): CellArea[] {
  const reach = { ...camera, width: camera.width + 2 * GROWN, height: camera.height + 2 * GROWN }
  // What stands below the view may still rise into it.
  const ground = of(view).visibleGround({
    ...reach,
    y: reach.y + tallest / 2,
    height: reach.height + tallest,
  })
  const seen = seenBy(reach)
  const cell = cellSize(view)
  const [across, down] = [cell.width * size, cell.height * size]
  const chunks: CellArea[] = []
  const [r1, c1] = [
    Math.min(Math.ceil(map.rows / size), Math.ceil(ground.y1 / down)),
    Math.min(Math.ceil(map.columns / size), Math.ceil(ground.x1 / across)),
  ]
  for (let r = Math.max(0, Math.floor(ground.y0 / down)); r < r1; r++) {
    for (let c = Math.max(0, Math.floor(ground.x0 / across)); c < c1; c++) {
      const area = {
        column0: c * size,
        row0: r * size,
        column1: Math.min(map.columns, (c + 1) * size),
        row1: Math.min(map.rows, (r + 1) * size),
      }
      const box = {
        x0: area.column0 * cell.width,
        y0: area.row0 * cell.height,
        x1: area.column1 * cell.width,
        y1: area.row1 * cell.height,
        z0: 0,
        z1: tallest,
      }
      if (meets(of(view).outline(box), seen)) chunks.push(area)
    }
  }
  return chunks
}
