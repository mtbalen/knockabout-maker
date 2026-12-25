// Fitting pictures on to pages. Pure arithmetic: spec 03 section 4.

/** Repeated pixels on every side of a tile, and clear ones on every side of anything else. */
export const TILE_PADDING = 8
export const PADDING = 4
export const GRID = 4
export const PAGE = 2048
/** The largest texture that every device takes. */
export const LARGEST = 4096
/** Six pages of 2048 with their mipmaps. */
export const BUDGET = 6 * PAGE * PAGE * 4 * (4 / 3)

export interface Size {
  width: number
  height: number
}
/** A picture, and the padding it needs on every side. */
export interface Padded extends Size {
  padding: number
}
export interface Place {
  page: number
  x: number
  y: number
}
export interface Packed {
  /** Where the padding of each picture begins, in the order given. */
  places: Place[]
  pages: Size[]
}
/** The room a picture takes, padding included. */
export const room = (length: number, padding: number): number =>
  Math.ceil((length + 2 * padding) / GRID) * GRID

/**
 * Tallest first, each as low as it will go. One too large for a page has a page to itself. Pages end where their
 * pictures do.
 */
export function packPages(sizes: readonly Padded[]): Packed {
  const places: Place[] = sizes.map(() => ({ page: 0, x: 0, y: 0 }))
  const pages: Size[] = []
  const shared: { page: number; line: Int32Array }[] = []
  const order = sizes
    .map(({ width, height, padding }, i) => ({ i, w: room(width, padding), h: room(height, padding) }))
    .sort((a, b) => b.h - a.h || b.w - a.w || a.i - b.i)
  for (const { i, w, h } of order) {
    const place = places[i] as Place
    if (w > PAGE || h > PAGE) {
      place.page = pages.push({ width: w, height: h }) - 1
      continue
    }
    let spot: { x: number; y: number } | null = null
    let on = shared.find(({ line }) => {
      spot = lowest(line, w / GRID, h / GRID)
      return spot !== null
    })
    if (!on) {
      on = { page: pages.push({ width: 0, height: 0 }) - 1, line: new Int32Array(PAGE / GRID) }
      shared.push(on)
      spot = { x: 0, y: 0 }
    }
    const { x, y } = spot as unknown as { x: number; y: number }
    on.line.fill(y + h / GRID, x, x + w / GRID)
    Object.assign(place, { page: on.page, x: x * GRID, y: y * GRID })
    const page = pages[on.page] as Size
    page.width = Math.max(page.width, place.x + w)
    page.height = Math.max(page.height, place.y + h)
  }
  return { places, pages }
}
/** `line` is how far down each column is filled. */
function lowest(line: Int32Array, w: number, h: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null
  // The columns under the picture that could still be the deepest, falling: the first one is.
  let [first, last] = [0, 0]
  for (let i = 0; i < line.length; i++) {
    const here = line[i] as number
    while (last > first && (line[deep[last - 1] as number] as number) <= here) last--
    deep[last++] = i
    const x = i - w + 1
    if (x < 0) continue
    if ((deep[first] as number) < x) first++
    const y = line[deep[first] as number] as number
    if (y + h <= line.length && (!best || y < best.y)) best = { x, y }
  }
  return best
}
const deep = new Int32Array(PAGE / GRID)
export const bytesOf = (pages: readonly Size[], mipmaps: boolean): number =>
  pages.reduce((sum, { width, height }) => sum + width * height * 4 * (mipmaps ? 4 / 3 : 1), 0)

/** The density that drawn pixels are enlarged to, in a smooth project. */
const HARD = 4
/** At or below this share of its density, a picture is kept at half size. */
const HALF = 0.6
/**
 * How many pixels a page has for each pixel of the picture. `scale` is device pixels for each unit on this screen.
 */
export function pageScale(size: Size, density: number, picture: 'pixel' | 'smooth', scale: number): number {
  if (picture === 'pixel') return 1 / density
  const longest = Math.max(size.width, size.height, 1)
  let k = density === 1 ? Math.max(1, Math.min(HARD, Math.floor((LARGEST - 2 * TILE_PADDING) / longest))) : 1
  if (longest * k > LARGEST - 2 * TILE_PADDING) k = (LARGEST - 2 * TILE_PADDING) / longest
  // Drawn pixels are never made smaller than they are: they would blur.
  while (scale <= HALF * density * k && (density !== 1 || k >= 2))
    k = density === 1 ? Math.floor(k / 2) : k / 2
  return k
}
