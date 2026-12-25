// Blocks cut down to their tops, for the Stage's low walls. The cut follows the diamond, so each is drawn once into a
// small texture of its own.
import { Mesh, MeshGeometry, RenderTexture } from 'pixi.js'
import { type Engine, tileShader } from './engine.ts'
import type { Piece } from './pictures.ts'

/** What stays below the top of a block, in units. */
const SLAB = 4

export interface LowBlocks {
  /** `height` is how tall the block is. One no thicker than the slab stays as it is. */
  low(whole: Piece, height: number): Piece
  clear(): void
}
export function createLowBlocks(engine: Engine): LowBlocks {
  const made = new Map<Piece, Piece>()
  const cut = (whole: Piece, height: number): Piece => {
    const { texture, x0, y0, x1, y1, width } = whole
    const { frame, source } = texture
    const [kx, ky] = [frame.width / (x1 - x0), frame.height / (y1 - y0)]
    const tall = whole.height - height + SLAB
    const side = tall - width / 4 // where the cut meets the sides of the picture
    const middle = width / 2
    const points = [
      [x0, y0],
      [x1, y0],
      [x1, side],
      [middle, tall],
      [x0, side],
    ] as const
    const [w, h] = [Math.ceil((x1 - x0) * kx), Math.ceil((tall - y0) * ky)]
    const target = RenderTexture.create({
      ...{ width: w, height: h, resolution: 1, scaleMode: source.style.magFilter ?? 'linear' },
      autoGarbageCollect: false,
    })
    const geometry = new MeshGeometry({
      positions: new Float32Array(points.flatMap(([x, y]) => [(x - x0) * kx, (y - y0) * ky])),
      uvs: new Float32Array(
        points.flatMap(([x, y]) => [
          (frame.x + (x - x0) * kx) / source.width,
          (frame.y + (y - y0) * ky) / source.height,
        ]),
      ),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4]),
    })
    const shader = tileShader(source)
    const mesh = new Mesh({ geometry, shader })
    engine.renderer.render({ container: mesh, target, clear: true, clearColor: [0, 0, 0, 0] })
    mesh.destroy()
    geometry.destroy(true)
    shader.destroy()
    return { texture: target, x0, y0, x1: x0 + w / kx, y1: y0 + h / ky, width, height: tall }
  }
  return {
    low(whole, height) {
      if (height <= SLAB) return whole
      const piece = made.get(whole) ?? cut(whole, height)
      made.set(whole, piece)
      return piece
    },
    clear() {
      for (const { texture } of made.values()) texture.destroy(true)
      made.clear()
    },
  }
}
