// A picture from the maker's computer, as something to draw on.
import type { Asset } from '@knockabout/model'
import type { ProjectSession } from '@knockabout/store'
import type { Pictures } from '../shell/ui/index.ts'
import { assetOfFile, guessDensity } from '../things/make.ts'
import { LARGEST } from './paper.ts'
import { type Raster, scaled } from './raster.ts'
import type { Read } from './rasters.ts'

/** The pixels of a part of a file, not multiplied. */
export const readerOf =
  (pictures: Pick<Pictures, 'blob'>): Read =>
  async (asset, { x, y, w, h }) => {
    const file = await pictures.blob(asset)
    if (!file) return null
    const image = await createImageBitmap(file, { premultiplyAlpha: 'none' })
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const pen = canvas.getContext('2d', { willReadFrequently: true })
    pen?.drawImage(image, -x, -y)
    image.close()
    if (!pen) return null
    return { width: w, height: h, data: new Uint8ClampedArray(pen.getImageData(0, 0, w, h).data) }
  }

export interface Brought {
  raster: Raster
  asset: Asset
  density: number
  /** What had to be changed, for the maker. */
  words: string | null
}
export async function bringIn(
  file: File,
  session: Pick<ProjectSession, 'addAsset'>,
  read: Read,
  author: string,
  pixels: boolean,
): Promise<Brought | string> {
  const made = await assetOfFile(file, session, author)
  if (!made.ok) return made.words
  const { asset, width, height } = made.made
  const raster = await read(asset, { image: asset.id, x: 0, y: 0, w: width, h: height })
  if (!raster) return `${file.name} could not be read as a picture. Nothing has changed.`
  const density = pixels ? 1 : guessDensity(height)
  const part = (LARGEST * density) / Math.max(width, height)
  if (part >= 1) return { raster, asset, density, words: null }
  return {
    ...{ asset, density },
    raster: scaled(
      raster,
      Math.max(1, Math.round(width * part)),
      Math.max(1, Math.round(height * part)),
      density === 1,
    ),
    words: `${file.name} was very large, so it is now ${LARGEST} on its longer side. For a whole background, a backdrop is better.`,
  }
}
/** As large as fits on the paper, and at the size it would have in the game if that is smaller. */
export function toFit(brought: Brought, paper: Raster, density: number): Raster {
  const { raster } = brought
  const part = Math.min(density / brought.density, paper.width / raster.width, paper.height / raster.height)
  const [w, h] = [Math.max(1, Math.round(raster.width * part)), Math.max(1, Math.round(raster.height * part))]
  return w === raster.width && h === raster.height ? raster : scaled(raster, w, h, density === 1)
}
