// The ground of one layer, as chunks of quads: spec 03 section 4, "Tilemaps". Each chunk and page is one draw. A chunk
// is made when it first comes into view, and thrown away when its cells, its pictures or the view change.
import type { ReadTiles, SceneView } from '@knockabout/model'
import { Container, Mesh, MeshGeometry, type Shader, type TextureSource } from 'pixi.js'
import { type Camera, type CellArea, tilePicture, visibleChunks } from '../../view/index.ts'
import { tileShader } from './engine.ts'
import { standsUp } from './frames.ts'
import type { PictureStore, Piece } from './pictures.ts'

interface Chunk {
  meshes: Mesh<MeshGeometry, Shader>[]
  shown: number
}
export interface TileLayer {
  container: Container
  update(view: SceneView, tiles: ReadTiles, camera: Camera): void
  destroy(): void
}
interface Quads {
  positions: number[]
  uvs: number[]
}

export function createTileLayer(pictures: PictureStore): TileLayer {
  const container = new Container()
  const chunks = new Map<string, Chunk>()
  const shaders = new Map<TextureSource, Shader>()
  let made: { tiles: ReadTiles; version: number; kind: string; width: number; height: number } | null = null
  /** In a flat scene the highest block of a cell is drawn over its ground. */
  let blocks = new Map<number, number>()
  let drawing = 0

  const drop = (key: string) => {
    for (const mesh of chunks.get(key)?.meshes ?? []) {
      mesh.geometry.destroy(true)
      mesh.destroy()
    }
    chunks.delete(key)
  }
  const dropAll = () => {
    for (const key of [...chunks.keys()]) drop(key)
    for (const shader of shaders.values()) shader.destroy()
    shaders.clear()
  }
  const build = (view: SceneView, { tileset, columns, cells }: ReadTiles, area: CellArea): Chunk => {
    const pages = new Map<TextureSource, Quads>()
    const add = (tile: number, column: number, row: number) => {
      const piece = pictures.tile(tileset, tile, view.kind === 'flat' ? 'tile' : 'ground')
      if (!piece) return
      const at = tilePicture(view, tileset, column, row)
      const page = piece.texture.source
      const quads = pages.get(page) ?? { positions: [], uvs: [] }
      pages.set(page, quads)
      addQuad(quads, piece, at.x0, at.y0)
    }
    for (let row = area.row0; row < area.row1; row++) {
      for (let column = area.column0; column < area.column1; column++) {
        const i = row * columns + column
        const tile = cells[i] as number
        // What stands is sorted with the Copies, or it could not hide one behind it.
        if (tile > 0 && !standsUp(view, tileset, tile)) add(tile, column, row)
        const block = blocks.get(i)
        if (block !== undefined) add(block, column, row)
      }
    }
    const meshes = [...pages].map(([page, { positions, uvs }]) => {
      const count = positions.length / 8
      const indices = new Uint32Array(count * 6)
      for (let i = 0; i < count; i++)
        indices.set(
          [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner),
          i * 6,
        )
      const geometry = new MeshGeometry({
        positions: new Float32Array(positions),
        uvs: new Float32Array(uvs),
        indices,
      })
      const shader = shaders.get(page) ?? tileShader(page)
      shaders.set(page, shader)
      return new Mesh<MeshGeometry, Shader>({ geometry, shader })
    })
    return { meshes, shown: 0 }
  }
  return {
    container,
    update(view, tiles, camera) {
      const { version } = pictures
      const { kind, tile } = view
      // An edited map is another object.
      const same =
        made?.tiles === tiles &&
        made.version === version &&
        made.kind === kind &&
        made.width === tile.width &&
        made.height === tile.height
      if (!same) {
        dropAll()
        blocks = new Map()
        if (kind === 'flat')
          for (const [column, row, , block] of tiles.blocks) blocks.set(row * tiles.columns + column, block)
      }
      made = { tiles, version, kind, width: tile.width, height: tile.height }
      drawing++
      // A picture of ground may be taller than its diamond, and so rise into the view from below it.
      const { tileHeight, density = 1 } = tiles.tileset
      const tall = kind === 'flat' ? 0 : Math.max(0, tileHeight / density - tile.width)
      for (const area of visibleChunks(view, camera, tiles, tall)) {
        const key = [area.column0, area.row0, area.column1, area.row1].join()
        let chunk = chunks.get(key)
        if (!chunk) {
          chunk = build(view, tiles, area)
          chunks.set(key, chunk)
          for (const mesh of chunk.meshes) container.addChild(mesh)
        }
        chunk.shown = drawing
      }
      for (const { meshes, shown } of chunks.values())
        for (const mesh of meshes) mesh.visible = shown === drawing
    },
    destroy() {
      dropAll()
      container.destroy()
    },
  }
}
function addQuad({ positions, uvs }: Quads, { texture, x0, y0, x1, y1 }: Piece, x: number, y: number): void {
  positions.push(x + x0, y + y0, x + x1, y + y0, x + x1, y + y1, x + x0, y + y1)
  const { uvs: at } = texture
  uvs.push(at.x0, at.y0, at.x1, at.y1, at.x2, at.y2, at.x3, at.y3)
}
