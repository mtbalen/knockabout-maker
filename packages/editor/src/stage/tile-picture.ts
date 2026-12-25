// Pictures of tiles from the maker's computer, opened to be cut, and written again only if they have to be.
import { type Asset, newId, type ProjectDoc, type SceneView, type Tileset } from '@knockabout/model'
import { assetOfFile, chance, freeName, type Keep } from '../things/make.ts'
import {
  type Cut,
  cellOf,
  cornerOf,
  type Diamond,
  densityFor,
  type Pixels,
  type Size,
  squareOf,
  type TileShape,
} from './sheet-cut.ts'

export const TILE_FILES = 'image/png,image/webp,image/jpeg,image/svg+xml'
const LARGEST_SIDE = 4096
const LARGEST_FILE = 50 * 1024 * 1024
/** Drawings made of lines have no pixels of their own, so they are drawn as finely as our own pictures. */
const FINE = 4

export interface Opened {
  name: string
  canvas: HTMLCanvasElement
  pixels: Pixels
  /** The file, if it can be kept as it is. */
  file: File | null
  /** Known already, if each picture was a tile of its own. */
  cut: Cut | null
}
const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error('This browser cannot draw a picture.')
  return { canvas, pen }
}
const nameOf = (file: File) =>
  file.name
    .replace(/\.\w+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 60) || 'My tiles'

async function read(file: File): Promise<{ image: HTMLImageElement; size: Size } | string> {
  if (file.size > LARGEST_FILE) return `${file.name} is larger than 50 MB. Try a smaller picture.`
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const [width, height] = [image.naturalWidth || 256, image.naturalHeight || 256]
    if (Math.max(width, height) > LARGEST_SIDE)
      return `${file.name} is wider or taller than ${LARGEST_SIDE} pixels. Make it smaller, then try again.`
    const fine = file.type === 'image/svg+xml' ? Math.min(FINE, LARGEST_SIDE / Math.max(width, height)) : 1
    return { image, size: { width: Math.round(width * fine), height: Math.round(height * fine) } }
  } catch {
    return `${file.name} could not be read as a picture. Try a PNG, WebP or JPEG file.`
  } finally {
    URL.revokeObjectURL(url)
  }
}
/** One picture is a sheet of tiles. Several are a tile each, in the order of their names. Words if it cannot be. */
export async function openPictures(files: readonly File[]): Promise<Opened | string> {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  const images: { image: HTMLImageElement; size: Size }[] = []
  for (const file of sorted) {
    const one = await read(file)
    if (typeof one === 'string') return one
    images.push(one)
  }
  const [first, ...others] = images
  const [file] = sorted
  if (!first || !file) return 'There is no picture among these files.'
  if (others.length === 0) {
    const { width, height } = first.size
    const { canvas, pen } = canvasOf(width, height)
    pen.drawImage(first.image, 0, 0, width, height)
    const pixels = pen.getImageData(0, 0, width, height)
    const isKept = file.type !== 'image/svg+xml'
    return { name: nameOf(file), canvas, pixels, file: isKept ? file : null, cut: null }
  }
  const cell = {
    width: Math.max(...images.map(({ size }) => size.width)),
    height: Math.max(...images.map(({ size }) => size.height)),
  }
  const columns = Math.min(8, images.length)
  const rows = Math.ceil(images.length / columns)
  if (Math.max(columns * cell.width, rows * cell.height) > LARGEST_SIDE)
    return 'Together these pictures are too large. Bring in fewer of them, or smaller ones.'
  const { canvas, pen } = canvasOf(columns * cell.width, rows * cell.height)
  images.forEach(({ image, size }, i) => {
    // A smaller one is made as large as the others. Its foot is at the bottom, as a block's has to be.
    const by = Math.min(cell.width / size.width, cell.height / size.height)
    const [w, h] = [Math.round(size.width * by), Math.round(size.height * by)]
    const [x, y] = [(i % columns) * cell.width, Math.floor(i / columns) * cell.height]
    pen.imageSmoothingEnabled = !Number.isInteger(by)
    pen.drawImage(image, x + Math.floor((cell.width - w) / 2), y + cell.height - h, w, h)
  })
  const pixels = pen.getImageData(0, 0, canvas.width, canvas.height)
  const cut = { columns, rows, margin: 0, spacing: 0 }
  return { name: 'My tiles', canvas, pixels, file: null, cut }
}

export interface Chosen {
  name: string
  cut: Cut
  /** One for each tile that is kept. */
  tiles: readonly { shape: TileShape; height: number }[]
  /** Null in a flat scene. */
  diamond: Diamond | null
}
/** Is the picture cut like this by those who draw it? They count the columns from its width. */
const isPlain = (picture: Size, cut: Cut, cell: Size) =>
  Math.floor((picture.width - 2 * cut.margin + cut.spacing) / (cell.width + cut.spacing)) === cut.columns

export async function tilesetOf(
  { canvas, file }: Opened,
  { name, cut, tiles, diamond }: Chosen,
  view: SceneView,
  project: ProjectDoc,
  keep: Keep,
): Promise<{ tileset: Tileset; asset: Asset } | string> {
  const cell = cellOf(canvas, cut)
  const below = diamond?.below ?? 0
  let own = file
  let lines = { margin: cut.margin, spacing: cut.spacing }
  if (!own || below > 0 || !isPlain(canvas, cut, cell)) {
    let from = canvas
    if (below > 0 || !isPlain(canvas, cut, cell)) {
      // The foot of a block is at the bottom of its cell, and nothing is left over at the right.
      const rows = Math.ceil(tiles.length / cut.columns)
      const { canvas: made, pen } = canvasOf(cut.columns * cell.width, rows * cell.height)
      tiles.forEach((_, i) => {
        const { x, y } = cornerOf(cut, cell, i)
        const to = cornerOf({ ...cut, margin: 0, spacing: 0 }, cell, i)
        const { width, height } = cell
        pen.drawImage(canvas, x, y, width, height - below, to.x, to.y + below, width, height - below)
      })
      from = made
      lines = { margin: 0, spacing: 0 }
    }
    const blob = await new Promise<Blob | null>((done) => from.toBlob(done, 'image/png'))
    if (!blob) return 'This browser could not write the picture. Nothing has changed.'
    own = new File([blob], file?.name ?? `${name}.png`, { type: 'image/png' })
  }
  const read = await assetOfFile(own, keep, project.author)
  if (!read.ok) return read.words
  const asset = project.assets.find((each) => each.file === read.made.asset.file) ?? read.made.asset
  const density = densityFor(diamond?.width ?? cell.width, squareOf(view).width)
  return {
    asset,
    tileset: {
      ...{ id: newId('tileset', chance), name: freeName(project.tilesets, name.trim() || 'My tiles') },
      ...{ image: asset.id, view: view.kind, tileWidth: cell.width, tileHeight: cell.height, ...lines },
      ...(density === 1 ? {} : { density }),
      tiles: tiles.map(({ shape, height }) => ({ shape, height })),
    },
  }
}
