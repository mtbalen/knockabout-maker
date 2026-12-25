// A picture as pixels, and everything that changes them. Pure: no canvas, so every browser draws the same picture.

export interface Raster {
  readonly width: number
  readonly height: number
  /** Red, green, blue and alpha, not multiplied. */
  readonly data: Uint8ClampedArray<ArrayBuffer>
}
export interface Point {
  x: number
  y: number
}
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export type Ink = readonly [red: number, green: number, blue: number]

export const blank = (width: number, height: number): Raster => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
})
export const copyOf = ({ width, height, data }: Raster): Raster => ({
  width,
  height,
  data: new Uint8ClampedArray(data),
})
export const isClear = ({ data }: Raster): boolean => {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false
  return true
}
export const inkOf = (hex: string): Ink => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
export const hexOf = (red: number, green: number, blue: number): string =>
  `#${((1 << 24) | (red << 16) | (green << 8) | blue).toString(16).slice(1)}`
/** The colour under a point, or null where it is see-through or outside. */
export function colourAt({ width, height, data }: Raster, { x, y }: Point): string | null {
  const [px, py] = [Math.floor(x), Math.floor(y)]
  if (px < 0 || py < 0 || px >= width || py >= height) return null
  const i = (py * width + px) * 4
  return (data[i + 3] as number) < 32
    ? null
    : hexOf(data[i] as number, data[i + 1] as number, data[i + 2] as number)
}

export const join = (a: Box | null, b: Box | null): Box | null => {
  if (!a || !b) return a ?? b
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}
/** Whole pixels inside the picture, or null if there are none. */
export function clip({ width, height }: Pick<Raster, 'width' | 'height'>, box: Box): Box | null {
  const [x, y] = [Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y))]
  const [right, bottom] = [
    Math.min(width, Math.ceil(box.x + box.w)),
    Math.min(height, Math.ceil(box.y + box.h)),
  ]
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null
}

// ---- Strokes

/**
 * One stroke on a picture. However often it crosses itself it covers once, so a soft edge stays soft. `ink` null rubs
 * out. `hard` puts down whole pixels, for pixel pictures.
 */
export class Stroke {
  readonly result: Raster
  readonly #base: Raster
  readonly #cover: Uint8Array
  readonly #ink: Ink | null
  readonly #hard: boolean
  readonly #both: boolean
  #touched: Box | null = null
  #reach: Box | null = null
  /** The dark outline of a full shape lies over its colour, so it is counted for itself. */
  readonly #outline: Ink | null
  readonly #lines: Uint8Array | null
  #lining = false
  /** How much of each pixel of the picture is outline, which stays on top: 0 to 1, or -1 for not known yet. */
  readonly #under: Ink | null
  readonly #share: Float32Array | null

  /**
   * `both`: everything is done on the other side of the middle too, as in a mirror. `outline`: a full shape gets a line
   * of this colour round it. `under`: lines of this colour that are there already stay on top.
   */
  constructor(
    base: Raster,
    ink: Ink | null,
    hard: boolean,
    both = false,
    { outline = null, under = null }: { outline?: Ink | null; under?: Ink | null } = {},
  ) {
    this.#both = both
    this.#outline = outline
    this.#lines = outline ? new Uint8Array(base.width * base.height) : null
    this.#under = under
    this.#share = under ? new Float32Array(base.width * base.height).fill(-1) : null
    this.#base = base
    this.#ink = ink
    this.#hard = hard
    this.result = copyOf(base)
    this.#cover = new Uint8Array(base.width * base.height)
  }
  /** Everything that it has changed so far. */
  get touched(): Box | null {
    return this.#touched
  }
  /** As far as it would go on paper without an end, in pixels of the picture. */
  get reach(): Box | null {
    return this.#reach
  }
  /** Takes it all back, to draw a shape again at another size. Gives the part to show again. */
  reset(): Box | null {
    const box = this.#touched
    this.#reach = null
    if (!box) return null
    const { width } = this.#base
    for (let y = box.y; y < box.y + box.h; y++) {
      const [from, to] = [y * width + box.x, y * width + box.x + box.w]
      this.#cover.fill(0, from, to)
      this.#lines?.fill(0, from, to)
      this.result.data.set(this.#base.data.subarray(from * 4, to * 4), from * 4)
    }
    this.#touched = null
    return box
  }
  /** A box that was drawn in, and its mirror picture if there is one. */
  #mark(box: Box): Box {
    const { width } = this.#base
    const all = this.#both ? (join(box, { ...box, x: width - box.x - box.w }) as Box) : box
    this.#touched = join(this.#touched, all)
    return all
  }
  #far(box: Box) {
    const { width } = this.#base
    this.#reach = join(this.#reach, box)
    if (this.#both) this.#reach = join(this.#reach, { ...box, x: width - box.x - box.w })
  }
  #put(x: number, y: number, cover: number) {
    const { width } = this.#base
    this.#one(y * width + x, cover)
    if (this.#both) this.#one(y * width + width - 1 - x, cover)
  }
  #one(i: number, cover: number) {
    const layer = this.#lining && this.#lines ? this.#lines : this.#cover
    if (cover <= (layer[i] as number)) return
    layer[i] = cover
    const { data: from } = this.#base
    const { data: to } = this.result
    const at = i * 4
    const line = this.#lines ? (this.#lines[i] as number) / 255 : 0
    const c = (this.#cover[i] as number) / 255
    const under = ((from[at + 3] as number) / 255) * (1 - c)
    if (!this.#ink) {
      to[at + 3] = under * 255
      // Nothing is left of the colour of a see-through pixel, or it would come back in a file.
      if (to[at + 3] === 0) to[at] = to[at + 1] = to[at + 2] = 0
      return
    }
    const alpha = c + under
    const [top, share] = [this.#under, this.#shareOf(i)]
    for (let k = 0; k < 3; k++) {
      const ink = top ? (this.#ink[k] as number) * (1 - share) + (top[k] as number) * share : this.#ink[k]
      const mixed = (ink as number) * c + (from[at + k] as number) * under
      const over = this.#outline ? (this.#outline[k] as number) * line : 0
      to[at + k] = (over + mixed * (1 - line)) / (line + alpha * (1 - line))
    }
    to[at + 3] = (line + alpha * (1 - line)) * 255
  }
  #shareOf(i: number): number {
    if (!this.#under || !this.#share) return 0
    if ((this.#share[i] as number) < 0) this.#share[i] = lineShare(this.#base, i, this.#under)
    return this.#share[i] as number
  }
  /** A line with round ends. The thickness may change along it. */
  line(a: Point, b: Point, thickA: number, thickB = thickA): Box | null {
    return this.#hard
      ? this.#steps(a, b, Math.max(1, Math.round(thickA)))
      : this.#round(a, b, thickA / 2, thickB / 2)
  }
  #round(a: Point, b: Point, ra: number, rb: number): Box | null {
    const reach = Math.max(ra, rb) + 1
    this.#far({
      ...{ x: Math.min(a.x - ra, b.x - rb), y: Math.min(a.y - ra, b.y - rb) },
      w: Math.max(a.x + ra, b.x + rb) - Math.min(a.x - ra, b.x - rb),
      h: Math.max(a.y + ra, b.y + rb) - Math.min(a.y - ra, b.y - rb),
    })
    const box = clip(this.#base, {
      ...{ x: Math.min(a.x, b.x) - reach, y: Math.min(a.y, b.y) - reach },
      ...{ w: Math.abs(a.x - b.x) + 2 * reach, h: Math.abs(a.y - b.y) + 2 * reach },
    })
    if (!box) return null
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const long = dx * dx + dy * dy
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        const [px, py] = [x + 0.5 - a.x, y + 0.5 - a.y]
        const t = long === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / long))
        const away = Math.sqrt((px - t * dx) ** 2 + (py - t * dy) ** 2)
        const cover = ra + (rb - ra) * t + 0.5 - away
        if (cover > 0) this.#put(x, y, Math.min(255, Math.round(cover * 255)))
      }
    }
    return this.#mark(box)
  }
  #steps(a: Point, b: Point, thick: number): Box | null {
    const back = Math.floor((thick - 1) / 2)
    let [x, y] = [Math.floor(a.x), Math.floor(a.y)]
    const [toX, toY] = [Math.floor(b.x), Math.floor(b.y)]
    const [dx, dy] = [Math.abs(toX - x), -Math.abs(toY - y)]
    const [stepX, stepY] = [Math.sign(toX - x), Math.sign(toY - y)]
    let off = dx + dy
    let box: Box | null = null
    for (;;) {
      box = join(box, this.block({ x: x - back, y: y - back, w: thick, h: thick }))
      if (x === toX && y === toY) return box
      const twice = 2 * off
      if (twice >= dy) {
        off += dy
        x += stepX
      }
      if (twice <= dx) {
        off += dx
        y += stepY
      }
    }
  }
  /** Whole pixels, for insides. */
  block(area: Box): Box | null {
    this.#far(area)
    const box = clip(this.#base, area)
    if (!box) return null
    for (let y = box.y; y < box.y + box.h; y++)
      for (let x = box.x; x < box.x + box.w; x++) this.#put(x, y, 255)
    return this.#mark(box)
  }
  box(a: Point, b: Point, thick: number, filled: boolean): void {
    const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
    this.outline(corners, thick)
    if (!filled) return
    const [x, y] = [Math.round(Math.min(a.x, b.x)), Math.round(Math.min(a.y, b.y))]
    this.block({ x, y, w: Math.round(Math.max(a.x, b.x)) - x, h: Math.round(Math.max(a.y, b.y)) - y })
  }
  /** The largest circle or oval between two corners. */
  oval(a: Point, b: Point, thick: number, filled: boolean): void {
    const [cx, cy] = [(a.x + b.x) / 2, (a.y + b.y) / 2]
    const [rx, ry] = [Math.abs(a.x - b.x) / 2, Math.abs(a.y - b.y) / 2]
    const count = Math.max(12, Math.min(180, Math.ceil(Math.max(rx, ry))))
    this.outline(
      Array.from({ length: count }, (_, i) => {
        const turn = (i / count) * 2 * Math.PI
        return { x: cx + rx * Math.cos(turn), y: cy + ry * Math.sin(turn) }
      }),
      thick,
    )
    if (!filled || rx < 1) return
    for (let y = Math.ceil(cy - ry); y < cy + ry; y++) {
      const half = rx * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - cy) / ry) ** 2))
      const x = Math.round(cx - half)
      this.block({ x, y, w: Math.round(cx + half) - x, h: 1 })
    }
  }
  outline(corners: readonly Point[], thick: number): void {
    this.#lining = true
    corners.forEach((corner, i) => {
      this.line(corner, corners[(i + 1) % corners.length] as Point, thick)
    })
    this.#lining = false
  }
}
/** How far a soft edge goes beside a line, in pixels. */
const SOFT = 2
/** How much of a pixel is a line of this colour, from what the line lies on: 1 in the line, less in its soft edge. */
export function lineShare({ width, height, data }: Raster, i: number, line: Ink): number {
  const ink: Four = [...line, 255]
  const here = gapBetween(mixOf(data, i), ink)
  if (here <= ALIKE) return 1
  const [x, y] = [i % width, Math.floor(i / width)]
  let [near, ground] = [false, here]
  for (let ny = Math.max(0, y - SOFT); ny <= Math.min(height - 1, y + SOFT); ny++)
    for (let nx = Math.max(0, x - SOFT); nx <= Math.min(width - 1, x + SOFT); nx++) {
      const gap = gapBetween(mixOf(data, ny * width + nx), ink)
      if (gap <= ALIKE) near = true
      ground = Math.max(ground, gap)
    }
  return near ? 1 - here / ground : 0
}

/** Two corners of a shape: if it lies over the middle, it reaches as far on both sides. */
export function acrossMiddle(a: Point, b: Point, middle: number): [Point, Point] {
  const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
  if (left >= middle || right <= middle) return [a, b]
  const far = Math.max(middle - left, right - middle)
  return [
    { x: middle - far, y: a.y },
    { x: middle + far, y: b.y },
  ]
}

// ---- Filling

/** How much two colours may differ and still be one area, of 255. */
const ALIKE = 24
/** How far a soft edge reaches, in pixels. */
const EDGE = 3
/** Gaps in a line up to this wide are taken for closed, in pixels of a smooth picture. */
const GAP = 9

export interface Filled {
  picture: Raster
  /** It went over the edge of the picture, so most likely round the drawing and not into it. */
  ranOut: boolean
}
type Four = [number, number, number, number]
/** Multiplied, because that is how a soft edge is a mixture of the two colours beside it, clear ones too. */
const mixOf = (data: Uint8ClampedArray, i: number): Four => {
  const a = data[i * 4 + 3] as number
  const m = a / 255
  return [(data[i * 4] as number) * m, (data[i * 4 + 1] as number) * m, (data[i * 4 + 2] as number) * m, a]
}
const gapBetween = (a: Four, b: Four) =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]))

/**
 * Colours the area around a point. In a smooth picture the soft edge of the line around it is mixed again with the new
 * colour, so no pale rim stays, and a small gap in the line does not let the colour out. `ink` null makes it clear.
 */
export function fill(base: Raster, at: Point, ink: Ink | null, hard: boolean): Filled {
  const { width, height } = base
  const [sx, sy] = [Math.floor(at.x), Math.floor(at.y)]
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return { picture: base, ranOut: false }
  const seed = sy * width + sx
  const old = mixOf(base.data, seed)
  const open = new Uint8Array(width * height)
  for (let i = 0; i < open.length; i++) {
    const other = mixOf(base.data, i)
    open[i] = (hard ? other.every((part, k) => part === old[k]) : gapBetween(other, old) <= ALIKE) ? 1 : 0
  }
  let area = flood(open, width, height, seed)
  let ranOut = old[3] < 32 && touchesEdge(area, width, height)
  if (ranOut && !hard) {
    const closed = floodWithoutGaps(open, width, height, seed)
    if (closed && !touchesEdge(closed, width, height)) {
      area = closed
      ranOut = false
    }
  }
  return { picture: painted(base, area, old, ink, hard), ranOut }
}
function painted(base: Raster, area: Uint8Array, old: Four, ink: Ink | null, hard: boolean): Raster {
  const picture = copyOf(base)
  const fresh: Four = ink ? [...ink, 255] : [0, 0, 0, 0]
  for (let i = 0; i < area.length; i++) if (area[i]) picture.data.set(fresh, i * 4)
  if (!hard) mixEdge(base, picture, area, old, fresh)
  return picture
}

/** Every pixel along the four sides. */
function sidesOf({ width, height }: Raster): number[] {
  const out: number[] = []
  for (let x = 0; x < width; x++) out.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y++) out.push(y * width, y * width + width - 1)
  return out
}
/** The one colour all round the edge of a picture, if it has one: most likely its background. */
export function flatBackground(base: Raster): Point | null {
  const { width, height, data } = base
  const sides = sidesOf(base)
  let best = { seed: 0, n: 0 }
  for (const corner of [0, width - 1, (height - 1) * width, height * width - 1]) {
    const colour = mixOf(data, corner)
    if (colour[3] < 250) continue
    const n = sides.filter((i) => gapBetween(mixOf(data, i), colour) <= ALIKE).length
    if (n > best.n) best = { seed: corner, n }
  }
  return best.n >= sides.length * 0.7 ? { x: best.seed % width, y: Math.floor(best.seed / width) } : null
}
/** Makes a flat background see-through, from the edge inwards. The same colour inside the drawing stays. */
export function seeThrough(base: Raster, hard: boolean): Raster | null {
  const from = flatBackground(base)
  if (!from) return null
  const { width, height, data } = base
  const old = mixOf(data, from.y * width + from.x)
  const open = new Uint8Array(width * height)
  for (let i = 0; i < open.length; i++) open[i] = gapBetween(mixOf(data, i), old) <= ALIKE ? 1 : 0
  // The drawing may cut the corners off from each other.
  const area = new Uint8Array(open.length)
  for (const seed of sidesOf(base)) if (open[seed] && !area[seed]) flood(open, width, height, seed, area)
  return painted(base, area, old, null, hard)
}
/** Another size. Smooth pictures are averaged, and pixels are taken as they are. */
export function scaled(base: Raster, width: number, height: number, hard: boolean): Raster {
  const out = blank(width, height)
  const [sx, sy] = [base.width / width, base.height / height]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (hard) {
        const from = Math.floor((y + 0.5) * sy) * base.width + Math.floor((x + 0.5) * sx)
        out.data.set(base.data.subarray(from * 4, from * 4 + 4), (y * width + x) * 4)
        continue
      }
      const sum: Four = [0, 0, 0, 0]
      let all = 0
      for (let v = Math.floor(y * sy); v < Math.min(base.height, (y + 1) * sy); v++) {
        for (let u = Math.floor(x * sx); u < Math.min(base.width, (x + 1) * sx); u++) {
          const share =
            (Math.min(u + 1, (x + 1) * sx) - Math.max(u, x * sx)) *
            (Math.min(v + 1, (y + 1) * sy) - Math.max(v, y * sy))
          mixOf(base.data, v * base.width + u).forEach((part, k) => {
            sum[k] = (sum[k] as number) + part * share
          })
          all += share
        }
      }
      const alpha = sum[3] / all
      const back = alpha > 0 ? 255 / alpha / all : 0
      out.data.set([sum[0] * back, sum[1] * back, sum[2] * back, alpha], (y * width + x) * 4)
    }
  }
  return out
}

function flood(
  open: Uint8Array,
  width: number,
  height: number,
  seed: number,
  area = new Uint8Array(open.length),
): Uint8Array {
  const next = [seed]
  area[seed] = 1
  const go = (i: number) => {
    if (open[i] && !area[i]) {
      area[i] = 1
      next.push(i)
    }
  }
  for (let i = next.pop(); i !== undefined; i = next.pop()) {
    const x = i % width
    if (x > 0) go(i - 1)
    if (x < width - 1) go(i + 1)
    if (i >= width) go(i - width)
    if (i < width * (height - 1)) go(i + width)
  }
  return area
}
function touchesEdge(area: Uint8Array, width: number, height: number): boolean {
  for (let x = 0; x < width; x++) if (area[x] || area[(height - 1) * width + x]) return true
  for (let y = 0; y < height; y++) if (area[y * width] || area[y * width + width - 1]) return true
  return false
}
/** Lines are made thicker, which closes the gaps; then what was found grows back to the lines as they are. */
function floodWithoutGaps(open: Uint8Array, width: number, height: number, seed: number): Uint8Array | null {
  const reach = Math.ceil(GAP / 2)
  // Steps from the nearest line, counted twice through.
  const far = new Uint16Array(open.length).fill(1000)
  const pass = (i: number, other: number, there: boolean) => {
    if (there) far[i] = Math.min(far[i] as number, (far[other] as number) + 1)
  }
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) far[i] = 0
    pass(i, i - 1, i % width > 0)
    pass(i, i - width, i >= width)
  }
  for (let i = open.length - 1; i >= 0; i--) {
    pass(i, i + 1, i % width < width - 1)
    pass(i, i + width, i < width * (height - 1))
  }
  const roomy = open.map((is, i) => (is && (far[i] as number) > reach ? 1 : 0))
  if (!roomy[seed]) return null
  const area = flood(roomy, width, height, seed)
  let ring: number[] = []
  for (let i = 0; i < area.length; i++) if (area[i]) ring.push(i)
  for (let step = 0; step <= reach; step++) {
    const next: number[] = []
    for (const i of ring) {
      for (const n of around(i, width, height)) {
        if (!open[n] || area[n]) continue
        area[n] = 1
        next.push(n)
      }
    }
    ring = next
  }
  return area
}
function around(i: number, width: number, height: number): number[] {
  const x = i % width
  const out: number[] = []
  if (x > 0) out.push(i - 1)
  if (x < width - 1) out.push(i + 1)
  if (i >= width) out.push(i - width)
  if (i < width * (height - 1)) out.push(i + width)
  return out
}

function mixEdge(base: Raster, picture: Raster, area: Uint8Array, old: Four, fresh: Four): void {
  const { width, height } = base
  const seen = new Set<number>()
  /** How much of a pixel is the line beside it, and the colour of that line. */
  const shareOf = (i: number): { share: number; line: Four } | null => {
    const here = mixOf(base.data, i)
    const from = here.map((part, k) => part - (old[k] as number))
    const size = Math.hypot(...from)
    if (size < 1) return null
    const [x, y] = [i % width, Math.floor(i / width)]
    let best: { share: number; line: Four; off: number; far: number } | null = null
    for (let ny = Math.max(0, y - EDGE); ny <= Math.min(height - 1, y + EDGE); ny++) {
      for (let nx = Math.max(0, x - EDGE); nx <= Math.min(width - 1, x + EDGE); nx++) {
        const line = mixOf(base.data, ny * width + nx)
        const to = line.map((part, k) => part - (old[k] as number))
        const far = Math.hypot(...to)
        if (far < size) continue
        const share = from.reduce((sum, part, k) => sum + part * (to[k] as number), 0) / (far * far)
        const off = Math.hypot(...from.map((part, k) => part - share * (to[k] as number)))
        const good = off <= 12
        if (!best || (good ? best.off > 12 || far > best.far : off < best.off))
          best = { share, line, off, far }
      }
    }
    return best && best.off <= 40 ? best : null
  }
  const mix = (i: number, share: number, line: Four) => {
    const four = line.map((part, k) => part * share + (fresh[k] as number) * (1 - share)) as Four
    const alpha = four[3]
    const back = alpha > 0 ? 255 / alpha : 0
    picture.data.set([four[0] * back, four[1] * back, four[2] * back, alpha], i * 4)
  }
  let ring: number[] = []
  for (let i = 0; i < area.length; i++) {
    if (!area[i] || !around(i, width, height).some((n) => !area[n])) continue
    ring.push(i)
    const found = shareOf(i)
    if (found) mix(i, found.share, found.line)
    seen.add(i)
  }
  for (let step = 0; step < EDGE; step++) {
    const next: number[] = []
    for (const i of ring) {
      for (const n of around(i, width, height)) {
        if (area[n] || seen.has(n)) continue
        const found = shareOf(n)
        if (!found) continue
        seen.add(n)
        // The middle of the line: behind it is the edge of what lies on the other side.
        if (found.share > 0.98) continue
        mix(n, found.share, found.line)
        next.push(n)
      }
    }
    ring = next
  }
}

// ---- Parts of a picture

export function cut({ width, height, data }: Raster, area: Box): Raster {
  const out = blank(area.w, area.h)
  for (let y = 0; y < area.h; y++) {
    for (let x = 0; x < area.w; x++) {
      const [fx, fy] = [area.x + x, area.y + y]
      if (fx < 0 || fy < 0 || fx >= width || fy >= height) continue
      const from = (fy * width + fx) * 4
      out.data.set(data.subarray(from, from + 4), (y * area.w + x) * 4)
    }
  }
  return out
}
export function without(base: Raster, area: Box): Raster {
  const out = copyOf(base)
  const box = clip(base, area)
  if (box)
    for (let y = box.y; y < box.y + box.h; y++)
      out.data.fill(0, (y * base.width + box.x) * 4, (y * base.width + box.x + box.w) * 4)
  return out
}
/** Lays one picture over another. */
export function laid(base: Raster, top: Raster, at: Point): Raster {
  const out = copyOf(base)
  const box = clip(base, { x: at.x, y: at.y, w: top.width, h: top.height })
  if (!box) return out
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      const from = ((y - at.y) * top.width + (x - at.x)) * 4
      const to = (y * base.width + x) * 4
      const over = (top.data[from + 3] as number) / 255
      if (over === 0) continue
      const under = ((out.data[to + 3] as number) / 255) * (1 - over)
      for (let k = 0; k < 3; k++)
        out.data[to + k] =
          ((top.data[from + k] as number) * over + (out.data[to + k] as number) * under) / (over + under)
      out.data[to + 3] = (over + under) * 255
    }
  }
  return out
}
export function flipped(base: Raster, way: 'across' | 'down'): Raster {
  const { width, height } = base
  const out = blank(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (way === 'across' ? y * width + width - 1 - x : (height - 1 - y) * width + x) * 4
      out.data.set(base.data.subarray(from, from + 4), (y * width + x) * 4)
    }
  }
  return out
}
/** The colours that cover most of it, the largest first. Near shades, such as soft edges, count as one. */
export function coloursOf({ data }: Raster, most = 12): string[] {
  const counts = new Map<number, { n: number; exact: Map<number, number> }>()
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] as number) < 250) continue
    total++
    const [r, g, b] = [data[i] as number, data[i + 1] as number, data[i + 2] as number]
    const near = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const one = counts.get(near) ?? { n: 0, exact: new Map<number, number>() }
    one.n++
    const exact = (r << 16) | (g << 8) | b
    one.exact.set(exact, (one.exact.get(exact) ?? 0) + 1)
    counts.set(near, one)
  }
  const all = [...counts.values()]
    .filter(({ n }) => n >= total * 0.004)
    .sort((a, b) => b.n - a.n)
    .map(({ exact }) => {
      const colour = [...exact].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
      return hexOf(colour >> 16, (colour >> 8) & 255, colour & 255)
    })
  // Two shades beside each other may lie in two boxes of the count.
  const out: string[] = []
  for (const colour of all) {
    const [r, g, b] = inkOf(colour)
    const isNew = out.every((other) => {
      const [r2, g2, b2] = inkOf(other)
      return Math.max(Math.abs(r - r2), Math.abs(g - g2), Math.abs(b - b2)) > ALIKE
    })
    if (isNew) out.push(colour)
  }
  return out.slice(0, most)
}
