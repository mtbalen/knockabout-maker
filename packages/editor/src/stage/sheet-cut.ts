// A picture of tiles: how it is cut into cells, and what each cell seems to be. Guesses, for the maker to correct. Pure.
import type { SceneView, Tileset } from '@knockabout/model'

/** Red, green, blue and alpha of each pixel. */
export interface Pixels {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
}
/** All in picture pixels but the first two. */
export interface Cut {
  columns: number
  rows: number
  margin: number
  spacing: number
}
export interface Size {
  width: number
  height: number
}
export type TileShape = Tileset['tiles'][number]['shape']

/** More than this is hard to find one's way in, and slow to show. */
export const MOST_TILES = 1024
/** A cell of the model is at most this large. */
export const LARGEST_CELL = 1024
/** Less than this is as good as see-through. */
const FAINT = 32
const USUAL = [16, 32, 64, 8, 24, 48, 128, 70, 72, 80, 96, 100, 256, 512]

/** The size of a cell, whole pixels. What does not go up is left over at the right and at the bottom. */
export function cellOf({ width, height }: Size, { columns, rows, margin, spacing }: Cut): Size {
  const one = (all: number, count: number) =>
    Math.floor((all - 2 * margin - (count - 1) * spacing) / Math.max(1, count))
  return { width: one(width, columns), height: one(height, rows) }
}
export const cornerOf = (cut: Cut, cell: Size, i: number) => ({
  x: cut.margin + (i % cut.columns) * (cell.width + cut.spacing),
  y: cut.margin + Math.floor(i / cut.columns) * (cell.height + cut.spacing),
})
/** How many cells of this size a side holds. */
const countIn = (all: number, size: number, margin: number, spacing: number) =>
  Math.floor((all - 2 * margin + spacing) / (size + spacing))

// ---- Guessing the cells

interface Run {
  from: number
  to: number
}
const alphaAt = ({ width, data }: Pixels, x: number, y: number) => data[(y * width + x) * 4 + 3] ?? 0
/** The stretches along a side in which something is drawn. */
function runsOf(pixels: Pixels, across: boolean): Run[] {
  const [length, depth] = across ? [pixels.width, pixels.height] : [pixels.height, pixels.width]
  const runs: Run[] = []
  let open: Run | null = null
  for (let i = 0; i < length; i++) {
    let isDrawn = false
    for (let j = 0; j < depth && !isDrawn; j++)
      isDrawn = (across ? alphaAt(pixels, i, j) : alphaAt(pixels, j, i)) >= FAINT
    if (!isDrawn) open = null
    else if (open) open.to = i + 1
    else {
      open = { from: i, to: i + 1 }
      runs.push(open)
    }
  }
  return runs
}
interface Side {
  size: number
  margin: number
  spacing: number
}
/** Cells of one size with the same gap between them, as sheets with see-through lines have. */
function evenly(runs: readonly Run[], length: number): Side | null {
  const [first, second] = runs
  if (!first || !second) return null
  const [size, spacing] = [first.to - first.from, second.from - first.to]
  // Wide gaps are the room round a drawing, and not a line between cells.
  if (spacing > Math.max(4, size / 8)) return null
  const step = size + spacing
  if (!runs.every(({ from, to }, i) => from === first.from + i * step && to - from === size)) return null
  const last = runs.at(-1) as Run
  // A few empty cells may follow.
  const rest = length - last.to - first.from
  if (rest < 0 || rest % step !== 0) return null
  return { size, margin: first.from, spacing }
}
/** Sizes that fill a side, the usual ones first. */
const sizesOf = (length: number) => USUAL.filter((size) => size <= length && length % size === 0)
/** Is nothing drawn across a line between cells of this size? */
const isClean = (runs: readonly Run[], size: number) =>
  runs.every(({ from, to }) => Math.floor(from / size) === Math.floor((to - 1) / size))
/** How much the colours jump at the lines between cells of this size, compared with everywhere else. */
function jumps(pixels: Pixels, across: boolean): (size: number) => number {
  const [length, depth] = across ? [pixels.width, pixels.height] : [pixels.height, pixels.width]
  const { width, data } = pixels
  const jump = new Float64Array(length)
  const by = Math.max(1, Math.floor(depth / 256))
  for (let i = 1; i < length; i++) {
    let sum = 0
    for (let j = 0; j < depth; j += by) {
      const [a, b] = across ? [j * width + i - 1, j * width + i] : [(i - 1) * width + j, i * width + j]
      for (let part = 0; part < 4; part++)
        sum += Math.abs((data[a * 4 + part] ?? 0) - (data[b * 4 + part] ?? 0))
    }
    jump[i] = sum
  }
  const all = jump.reduce((sum, each) => sum + each, 0)
  return (size) => {
    let [at, count] = [0, 0]
    for (let i = size; i < length; i += size) {
      at += jump[i] ?? 0
      count++
    }
    const others = length - 1 - count
    return count === 0 ? 0 : at / count / ((all - at) / Math.max(1, others) + 1)
  }
}
/** "ground_16x16.png" says it. */
export function sizeInName(name: string, { width, height }: Size): Size | null {
  for (const [, w, h] of name.matchAll(/(\d{1,4})\s?[x×]\s?(\d{1,4})/gi)) {
    const said = { width: Number(w), height: Number(h) }
    const fits = said.width >= 4 && said.height >= 4 && said.width <= width && said.height <= height
    if (fits && width % said.width === 0 && height % said.height === 0) return said
  }
  return null
}
/** How the cells seem to lie: from the name, from see-through gaps, or from where the colours change. */
export function guessCut(pixels: Pixels, name = ''): Cut {
  const { width, height } = pixels
  const plain = (size: Size): Cut => ({
    ...{
      columns: Math.max(1, Math.round(width / size.width)),
      rows: Math.max(1, Math.round(height / size.height)),
    },
    ...{ margin: 0, spacing: 0 },
  })
  const said = sizeInName(name, pixels)
  if (said && (said.width < width || said.height < height)) return plain(said)
  const [across, down] = [runsOf(pixels, true), runsOf(pixels, false)]
  const [x, y] = [evenly(across, width), evenly(down, height)]
  const lines = x ?? y
  if (lines) {
    const { margin, spacing } = lines
    // One row or one column has no line of its own to go by.
    const columns = countIn(width, x?.size ?? lines.size, margin, spacing)
    const rows = countIn(height, y?.size ?? lines.size, margin, spacing)
    const agree = !x || !y || (x.margin === y.margin && x.spacing === y.spacing)
    if (agree && columns > 0 && rows > 0) return { columns, rows, margin, spacing }
  }
  // Square cells that fill both sides, or else a size for each side.
  const both = sizesOf(width).filter((size) => height % size === 0 && size <= height)
  const usual = both.filter((size) => size < Math.max(width, height))
  const isGapped = across.length > 1 || down.length > 1
  if (isGapped) {
    const fits = usual.filter((size) => isClean(across, size) && isClean(down, size)).sort((a, b) => a - b)
    // The smallest that cuts nothing, but not one that a drawing would be lost in.
    const [size] = fits.filter((each) => each >= 16).concat(fits)
    if (size) return plain({ width: size, height: size })
  }
  const [jumpX, jumpY] = [jumps(pixels, true), jumps(pixels, false)]
  const scored = usual
    .map((size) => ({ size, score: Math.max(jumpX(size), jumpY(size)) }))
    .sort((a, b) => a.size - b.size)
  const best = Math.max(0, ...scored.map(({ score }) => score))
  // Twice the size meets only true lines as well, so the smallest of the good ones is it.
  const found = best > 1.5 ? scored.find(({ score }) => score >= best * 0.8) : undefined
  if (found) return plain({ width: found.size, height: found.size })
  // A long strip is a row of squares.
  const short = Math.min(width, height)
  if (Math.max(width, height) % short === 0) return plain({ width: short, height: short })
  return { columns: 1, rows: 1, margin: 0, spacing: 0 }
}

// ---- What is in the cells

export interface Drawn {
  /** The box of what is there, from the corner of the cell. Null: nothing. */
  box: { x0: number; y0: number; x1: number; y1: number } | null
  /** Every pixel is there. */
  isFull: boolean
  /** How far above the bottom of the box its left corner is: half the height of a diamond. */
  corner: number
}
export function drawnIn(pixels: Pixels, cut: Cut): Drawn[] {
  const cell = cellOf(pixels, cut)
  return Array.from({ length: Math.max(0, cut.columns * cut.rows) }, (_, i) => {
    const { x, y } = cornerOf(cut, cell, i)
    let [x0, y0, x1, y1, holes, low] = [cell.width, cell.height, -1, -1, 0, -1]
    for (let left = 0; left < cell.width; left++)
      for (let top = 0; top < cell.height; top++) {
        if (alphaAt(pixels, x + left, y + top) < FAINT) {
          holes++
          continue
        }
        // The first column that holds anything: its lowest pixel is the corner of the base.
        if (x1 < 0 || left === x0) low = Math.max(low, top)
        x0 = Math.min(x0, left)
        x1 = Math.max(x1, left)
        y0 = Math.min(y0, top)
        y1 = Math.max(y1, top)
      }
    if (x1 < 0) return { box: null, isFull: false, corner: 0 }
    return { box: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, isFull: holes === 0, corner: y1 - low }
  })
}
/** Without the empty ones at the end, for a last row that is not full. */
export const lastDrawn = (drawn: readonly Drawn[]) => drawn.findLastIndex(({ box }) => box !== null) + 1

/** Only shapes that fill their square, and only where things fall: from above, grass is a floor and not a wall. */
export const guessShape = ({ isFull }: Drawn, sideOn: boolean): TileShape =>
  isFull && sideOn ? 'full' : 'open'

/** Where the diamonds are in the cells of an isometric sheet. */
export interface Diamond {
  /** Its width in picture pixels. */
  width: number
  /** The empty pixels below it. */
  below: number
  /** Its height for one of width. Ours is a half. */
  slant: number
}
export function guessDiamond(drawn: readonly Drawn[], cell: Size): Diamond {
  const there = drawn.flatMap(({ box, corner }) => (box ? [{ ...box, corner }] : []))
  const wide = Math.max(0, ...there.map(({ x0, x1 }) => x1 - x0))
  if (wide === 0) return { width: cell.width, below: 0, slant: 0.5 }
  // Edges are drawn soft, so a few pixels more or less are the whole cell.
  const width = wide >= cell.width * 0.92 ? cell.width : wide
  const base = there.filter(({ x0, x1 }) => x1 - x0 >= wide * 0.9)
  const slants = base.map(({ corner }) => (corner * 2) / wide).sort((a, b) => a - b)
  const below = Math.min(...base.map(({ y1 }) => cell.height - y1))
  return { width, below: below <= 1 ? 0 : below, slant: slants[Math.floor(slants.length / 2)] ?? 0.5 }
}
export const isWrongSlant = ({ slant }: Diamond) => Math.abs(slant - 0.5) > 0.07

/** What stands up above the diamond, in the game. */
export function guessHeight({ box }: Drawn, cell: Size, { width, below }: Diamond, tile: Size): number {
  if (!box) return 0
  const unit = width / tile.width
  const tall = (cell.height - below - box.y0) / unit - tile.height
  // Blades of grass and soft edges do not make a block.
  return tall < tile.height / 8 ? 0 : Math.round(tall)
}

// ---- The size in the game

/** One square of the ground as it is seen. A diamond is twice as wide as its square is long. */
export const squareOf = ({ kind, tile }: SceneView): Size =>
  kind === 'flat' ? tile : { width: tile.width * 2, height: tile.width }

/** Picture pixels for each unit, so that a cell fills its square. */
export const densityFor = (pixels: number, units: number) => pixels / units
export const isPossible = (density: number) => density >= 0.25 && density <= 16
/** "Extra detail is what keeps a picture sharp." 04 section 6. */
export const detailWords = (density: number, isPixel: boolean) =>
  density < 1 ? (isPixel ? 'Large pixels' : 'Soft') : density > 4 ? 'More detail than needed' : 'Sharp'

/** What is wrong with a cut, in words, or null. */
export function faultOf(picture: Size, cut: Cut, density: number): string | null {
  const cell = cellOf(picture, cut)
  if (cell.width < 1 || cell.height < 1) return 'That leaves no room for the tiles.'
  if (cut.columns * cut.rows > MOST_TILES)
    return `That is ${cut.columns * cut.rows} tiles, and ${MOST_TILES} is the most.`
  if (Math.max(cell.width, cell.height) > LARGEST_CELL)
    return `One tile would be ${cell.width} by ${cell.height} pixels, and ${LARGEST_CELL} is the most.`
  if (!isPossible(density)) return 'The tiles are too small or too large for the tiles of this scene.'
  return null
}

// ---- Isometric sheets

/**
 * Diamonds seldom leave a gap between them, so sizes are tried: in the right one, nearly every cell holds something as
 * wide as itself whose left corner is a quarter of its width above its lowest point.
 */
export function guessDiamondCut(pixels: Pixels, name = ''): Cut {
  const { width, height } = pixels
  const usual = guessCut(pixels, name)
  if (sizeInName(name, pixels)) return usual
  for (const wide of sizesOf(width).sort((a, b) => a - b)) {
    if (wide < 16) continue
    // From the flat ground up to blocks three times as high as wide, the smallest first.
    for (let rows = Math.floor((height * 2) / wide); rows >= height / (wide * 3) && rows > 0; rows--) {
      const high = height / rows
      if (!Number.isInteger(high)) continue
      const cut = { columns: width / wide, rows, margin: 0, spacing: 0 }
      if (cut.columns * cut.rows > MOST_TILES) continue
      const there = drawnIn(pixels, cut).filter(({ box }) => box)
      const good = there.filter(({ box, corner }) => {
        const own = box ? box.x1 - box.x0 : 0
        return own >= wide * 0.85 && Math.abs((corner * 2) / own - 0.5) < 0.12
      })
      if (there.length > 0 && good.length >= there.length * 0.9) return cut
    }
  }
  return usual
}
