// Pictures that were read or drawn, by their file and place in it, so that Undo and other frames are there at once.
import type { Asset, Frame, ProjectDoc } from '@knockabout/model'
import type { Raster } from './raster.ts'

export type Read = (asset: Asset, frame: Frame) => Promise<Raster | null>
export interface Rasters {
  get(key: string): Raster | undefined
  set(key: string, raster: Raster): void
  /** From here if it is known, else from its file. */
  read(project: ProjectDoc, frame: Frame): Promise<Raster | null>
}
const MOST = 128 * 1024 * 1024

export const keyOf = (project: Pick<ProjectDoc, 'assets'>, frame: Frame | undefined): string | null => {
  const file = frame && project.assets.find(({ id }) => id === frame.image)?.file
  return file ? `${file} ${frame.x} ${frame.y} ${frame.w} ${frame.h}` : null
}
export function createRasters(read: Read): Rasters {
  const known = new Map<string, Raster>()
  const reading = new Map<string, Promise<Raster | null>>()
  let size = 0
  const rasters: Rasters = {
    get: (key) => known.get(key),
    set(key, raster) {
      size += raster.data.length - (known.get(key)?.data.length ?? 0)
      known.delete(key)
      known.set(key, raster)
      for (const [old, { data }] of known) {
        if (size <= MOST || old === key) break
        known.delete(old)
        size -= data.length
      }
    },
    async read(project, frame) {
      const key = keyOf(project, frame)
      const asset = project.assets.find(({ id }) => id === frame.image)
      if (!key || !asset) return null
      const have = known.get(key)
      if (have) return have
      const going =
        reading.get(key) ??
        read(asset, frame)
          .catch(() => null)
          .then((raster) => {
            reading.delete(key)
            if (raster) rasters.set(key, raster)
            return raster
          })
      reading.set(key, going)
      return going
    },
  }
  return rasters
}
