import {
  type Frame,
  indexProject,
  type ProjectDoc,
  type ProjectIndex,
  type Scene,
  type SceneId,
} from '@knockabout/model'
import type { AssetSource } from './api.ts'
import { LARGEST, PADDING, room, type Size, TILE_PADDING } from './presenter/render/pack.ts'
import { type Box, type Boxes, boxKey, byImage, partOf, readBoxes } from './presenter/render/trim.ts'
import { looksUsed } from './scene-uses.ts'

/** Four bytes a pixel, and a third more for the smaller copies that smooth pictures keep. */
const BYTES = { pixel: 4, smooth: (4 * 4) / 3 }

/** The frames of Looks that a scene can show, each once, with their densities. */
function framesOf(index: ProjectIndex, scene: Scene): { frame: Frame; density: number }[] {
  const found = new Map<string, { frame: Frame; density: number }>()
  for (const looks of looksUsed(index, scene).values()) {
    for (const { facings, density = 1 } of looks) {
      for (const facing of facings) {
        if (!facing || !('frames' in facing)) continue
        for (const frame of facing.frames)
          if (index.assets.has(frame.image)) found.set(`${boxKey(frame)},${density}`, { frame, density })
      }
    }
  }
  return [...found.values()]
}

/** Reads the pictures of a scene to find the clear edges of their frames, which take no memory. For pictureMemory(). */
export async function clearEdges(project: ProjectDoc, sceneId: SceneId, assets: AssetSource): Promise<Boxes> {
  const index = indexProject(project)
  const scene = index.scenes.get(sceneId)
  const found = new Map<string, Box>()
  if (!scene) return found
  for (const [image, frames] of byImage(framesOf(index, scene).map(({ frame }) => frame))) {
    try {
      const bitmap = await createImageBitmap(await assets.get(image))
      readBoxes(bitmap, frames, found)
      bitmap.close()
    } catch {
      // A picture that cannot be read is counted whole, as it is packed.
    }
  }
  return found
}

/**
 * MB of graphics memory for a scene's pictures at full size, padding included. The editor warns above 128. Without `edges`, from
 * clearEdges(), every frame counts whole, which is the most it can be.
 */
export function pictureMemory(project: ProjectDoc, sceneId: SceneId, edges: Boxes = new Map()): number {
  const index = indexProject(project)
  const scene = index.scenes.get(sceneId)
  if (!scene) return 0
  const smooth = project.picture === 'smooth'
  let pixels = 0
  const add = (
    whole: Size,
    density: number,
    padding: number,
    { times = 1, box }: { times?: number; box?: Box | undefined },
  ) => {
    let scale = 1
    // Pixel projects reduce finer pictures to 1. Smooth ones repeat the pixels of a picture drawn at 1.
    if (!smooth) scale = 1 / density
    else if (density === 1)
      scale = Math.max(1, Math.min(4, Math.floor(LARGEST / Math.max(whole.width, whole.height))))
    const onPage = { width: Math.ceil(whole.width * scale), height: Math.ceil(whole.height * scale) }
    const { w, h } = partOf(whole, box, onPage, smooth)
    pixels += room(w, padding) * room(h, padding) * times
  }
  for (const { frame, density } of framesOf(index, scene))
    add({ width: frame.w, height: frame.h }, density, PADDING, { box: edges.get(boxKey(frame)) })
  for (const id of new Set(scene.layers.map((layer) => layer.tiles?.tileset ?? ''))) {
    const tileset = index.tilesets.get(id)
    if (!tileset || !index.assets.has(tileset.image)) continue
    const { tileWidth: width, tileHeight: height, density = 1, tiles } = tileset
    add({ width, height }, density, TILE_PADDING, { times: tiles.length })
  }
  return (pixels * BYTES[project.picture]) / 2 ** 20
}
