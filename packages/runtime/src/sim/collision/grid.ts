// The broad phase: a uniform grid of 64 px cells in integer arrays, found through a hash of the cell. Spec 03 section 5.
// Both grids are built afresh each step they are needed, so nothing has to be kept in step with the world.

const CELL = 64
/** Anything covering more cells than this is compared with everything instead. */
const MOST_CELLS = 64
const FAR = 0x40000000

export interface Grid {
  /** Four numbers for each item: x0, y0, x1, y1. */
  boxes: Float64Array
  count: number
  mask: number
  /** Where each bucket starts in the three lists below. */
  start: Int32Array
  item: Int32Array
  cellX: Int32Array
  cellY: Int32Array
  large: number[]
}
// The clamp keeps any position inside 32 bits. It never changes which of two cells comes first.
const cellOf = (n: number): number => Math.max(-FAR, Math.min(FAR, Math.floor(n / CELL)))
const bucket = (x: number, y: number, mask: number): number =>
  (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & mask

export function buildGrid(boxes: Float64Array): Grid {
  const count = boxes.length / 4
  const large: number[] = []
  const cells = new Int32Array(count)
  let entries = 0
  for (let i = 0; i < count; i++) {
    const at = i * 4
    const wide = cellOf(boxes[at + 2]!) - cellOf(boxes[at]!) + 1
    const high = cellOf(boxes[at + 3]!) - cellOf(boxes[at + 1]!) + 1
    if (wide * high > MOST_CELLS) large.push(i)
    else cells[i] = wide * high
    entries += cells[i]!
  }
  let size = 16
  while (size < entries * 2) size *= 2
  const mask = size - 1
  const start = new Int32Array(size + 1)
  const each = (visit: (item: number, x: number, y: number) => void) => {
    for (let i = 0; i < count; i++) {
      if (cells[i] === 0) continue
      const at = i * 4
      const [x1, y1] = [cellOf(boxes[at + 2]!), cellOf(boxes[at + 3]!)]
      for (let y = cellOf(boxes[at + 1]!); y <= y1; y++) {
        for (let x = cellOf(boxes[at]!); x <= x1; x++) visit(i, x, y)
      }
    }
  }
  each((_, x, y) => {
    start[bucket(x, y, mask) + 1]!++
  })
  for (let b = 0; b < size; b++) start[b + 1]! += start[b]!
  const next = start.slice()
  const [item, cellX, cellY] = [new Int32Array(entries), new Int32Array(entries), new Int32Array(entries)]
  each((i, x, y) => {
    const at = next[bucket(x, y, mask)]!++
    item[at] = i
    cellX[at] = x
    cellY[at] = y
  })
  return { boxes, count, mask, start, item, cellX, cellY, large }
}

/** Every item whose box meets this one, edges included, once each, in no useful order. */
export function queryGrid(
  grid: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  visit: (item: number) => void,
): void {
  const { boxes, count, mask, start, item, cellX, cellY, large } = grid
  const meets = (i: number) => {
    const at = i * 4
    return boxes[at]! <= x1 && boxes[at + 1]! <= y1 && boxes[at + 2]! >= x0 && boxes[at + 3]! >= y0
  }
  const [cx0, cy0, cx1, cy1] = [cellOf(x0), cellOf(y0), cellOf(x1), cellOf(y1)]
  if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > count) {
    for (let i = 0; i < count; i++) if (meets(i)) visit(i)
    return
  }
  for (const i of large) if (meets(i)) visit(i)
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      const b = bucket(x, y, mask)
      for (let k = start[b]!; k < start[b + 1]!; k++) {
        if (cellX[k] !== x || cellY[k] !== y) continue
        const i = item[k]!
        // Only in the cell that holds the top left corner of what the two boxes share, so once each.
        if (cellOf(Math.max(boxes[i * 4]!, x0)) !== x || cellOf(Math.max(boxes[i * 4 + 1]!, y0)) !== y)
          continue
        if (meets(i)) visit(i)
      }
    }
  }
}

/**
 * Every pair of items whose boxes overlap and that `wanted` lets through, once each, lower number first, in no useful
 * order. Stops after `limit` comparisons. Returns how many it wanted to make: more than the limit if it stopped.
 */
export function eachPair(
  grid: Grid,
  wanted: (a: number, b: number) => boolean,
  limit: number,
  visit: (a: number, b: number) => void,
): number {
  const { boxes, count, mask, start, item, cellX, cellY, large } = grid
  let tested = 0
  const overlaps = (a: number, b: number) =>
    boxes[a]! < boxes[b + 2]! &&
    boxes[b]! < boxes[a + 2]! &&
    boxes[a + 1]! < boxes[b + 3]! &&
    boxes[b + 1]! < boxes[a + 3]!
  const isLarge = new Uint8Array(count)
  for (const i of large) isLarge[i] = 1
  for (const i of large) {
    for (let j = 0; j < count; j++) {
      if (j === i || (isLarge[j] === 1 && j < i) || !wanted(i, j)) continue
      if (++tested > limit) return tested
      if (overlaps(i * 4, j * 4)) visit(Math.min(i, j), Math.max(i, j))
    }
  }
  for (let b = 0; b <= mask; b++) {
    const end = start[b + 1]!
    for (let k = start[b]!; k < end; k++) {
      const [i, x, y] = [item[k]!, cellX[k]!, cellY[k]!]
      for (let m = k + 1; m < end; m++) {
        if (cellX[m] !== x || cellY[m] !== y || !wanted(i, item[m]!)) continue
        if (++tested > limit) return tested
        const [p, q] = [i * 4, item[m]! * 4]
        if (!overlaps(p, q)) continue
        if (cellOf(Math.max(boxes[p]!, boxes[q]!)) !== x) continue
        if (cellOf(Math.max(boxes[p + 1]!, boxes[q + 1]!)) !== y) continue
        // Items go into a bucket in order, so i is the lower.
        visit(i, item[m]!)
      }
    }
  }
  return tested
}
