// The drawing order of an isometric scene: spec 03 section 7. One number for each item cannot give it. So items whose
// pictures overlap are compared in pairs, and then drawn so that nothing comes before what is behind it.
import * as flat from './flat.ts'
import type { Box, DrawItem, Rect } from './types.ts'

/** Something sorted as one: a Copy, or blocks of one cell that touch, from the bottom up. */
interface Node<T> {
  parts: T[]
  box: Box
  picture: Rect
  order: number
  /** The centre sum: twice the depth of its centre along the line of sight. */
  sum: number
}

const LIES_FLAT = 4 // px that a picture may rise above its footprint and still be a mark on the ground
const CELL = 64
/** A picture over more cells than this is compared with everything instead, so that a huge one cannot fill memory. */
const MOST_CELLS = 1024

export const meets = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

const standsOn = (above: DrawItem, below: DrawItem) =>
  above.kind === 'block' &&
  below.kind === 'block' &&
  above.layer === below.layer &&
  above.box.z0 === below.box.z1 &&
  above.box.x0 === below.box.x0 &&
  above.box.y0 === below.box.y0 &&
  above.box.x1 === below.box.x1 &&
  above.box.y1 === below.box.y1

/** Neighbours in the list that make one stack go together. Blocks in the order of their numbers do, and so does drawOrder(). */
export function stacksOf<T extends DrawItem>(items: readonly T[]): T[][] {
  const stacks: T[][] = []
  let last: T | undefined
  for (const item of items) {
    if (last && standsOn(item, last)) stacks.at(-1)?.push(item)
    else stacks.push([item])
    last = item
  }
  return stacks
}
export function pictureOf(parts: readonly DrawItem[]): Rect {
  const all = { ...(parts[0] as DrawItem).picture }
  for (const { picture } of parts) {
    all.x0 = Math.min(all.x0, picture.x0)
    all.y0 = Math.min(all.y0, picture.y0)
    all.x1 = Math.max(all.x1, picture.x1)
    all.y1 = Math.max(all.y1, picture.y1)
  }
  return all
}
export function inNumberOrder<T extends DrawItem>(items: T[]): T[] {
  const sorted = items.every((item, i) => i === 0 || (items[i - 1] as T).order <= item.order)
  return sorted ? items : items.sort((a, b) => a.order - b.order)
}

function nodeOf<T extends DrawItem>(parts: T[]): Node<T> {
  const first = parts[0] as T
  const { x0, y0, z0, x1, y1 } = first.box
  const { z1 } = (parts.at(-1) as T).box
  return {
    parts,
    box: { x0, y0, z0, x1, y1, z1 },
    picture: parts.length === 1 ? first.picture : pictureOf(parts),
    order: first.order,
    sum: x0 + x1 + y0 + y1 + z0 + z1,
  }
}

/** A puddle or a rug: behind everything that stands, so it needs no comparing. */
function isMark({ box, picture, keepInSight, liesOnGround }: DrawItem): boolean {
  if (box.z0 !== 0 || box.z1 !== 0) return false
  if (liesOnGround) return true
  if (keepInSight) return false
  return picture.y0 >= (box.x0 + box.y0) / 2 - LIES_FLAT
}

/** Do the outlines overlap on the screen? Along a line of sight x - y, x - z and y - z stay the same. */
const outlinesMeet = (a: Box, b: Box) =>
  a.x0 - a.y1 < b.x1 - b.y0 &&
  b.x0 - b.y1 < a.x1 - a.y0 &&
  a.x0 - a.z1 < b.x1 - b.z0 &&
  b.x0 - b.z1 < a.x1 - a.z0 &&
  a.y0 - a.z1 < b.y1 - b.z0 &&
  b.y0 - b.z1 < a.y1 - a.z0
const endsBefore = (a: Box, b: Box) => a.x1 <= b.x0 || a.y1 <= b.y0 || a.z1 <= b.z0

/** 1: a really is behind b. -1: b behind a. 0: neither covers the other, or they share space. */
export function covers(a: Box, b: Box): -1 | 0 | 1 {
  if (!outlinesMeet(a, b)) return 0
  const [ab, ba] = [endsBefore(a, b), endsBefore(b, a)]
  if (ab === ba) return 0
  return ab ? 1 : -1
}

/** Calls `found` once for each two pictures that overlap, the later one first. */
function eachOverlap(pictures: readonly Rect[], found: (later: number, earlier: number) => void): void {
  const cells = new Map<number, number[]>()
  const large: number[] = []
  pictures.forEach((p, i) => {
    for (const j of large) if (meets(p, pictures[j] as Rect)) found(i, j)
    const [c0, c1] = [Math.floor(p.x0 / CELL), Math.floor(p.x1 / CELL)]
    const [r0, r1] = [Math.floor(p.y0 / CELL), Math.floor(p.y1 / CELL)]
    if (!((c1 - c0 + 1) * (r1 - r0 + 1) <= MOST_CELLS)) {
      for (let j = 0; j < i; j++) if (!large.includes(j) && meets(p, pictures[j] as Rect)) found(i, j)
      large.push(i)
      return
    }
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = c * 67108864 + r
        const here = cells.get(key)
        if (!here) {
          cells.set(key, [i])
          continue
        }
        for (const j of here) {
          const q = pictures[j] as Rect
          // Two pictures may share many cells. They are compared in the first of them only.
          if (
            meets(p, q) &&
            Math.floor(Math.max(p.x0, q.x0) / CELL) === c &&
            Math.floor(Math.max(p.y0, q.y0) / CELL) === r
          )
            found(i, j)
        }
        here.push(i)
      }
    }
  })
}

/** The lowest number first. */
function push(heap: number[], value: number): void {
  let i = heap.length
  while (i > 0) {
    const up = (i - 1) >> 1
    const above = heap[up] as number
    if (above <= value) break
    heap[i] = above
    i = up
  }
  heap[i] = value
}
function pop(heap: number[]): number | undefined {
  const top = heap[0]
  const value = heap.pop()
  const size = heap.length
  if (value === undefined || size === 0) return top
  let i = 0
  for (;;) {
    let down = 2 * i + 1
    if (down >= size) break
    if (down + 1 < size && (heap[down + 1] as number) < (heap[down] as number)) down++
    if ((heap[down] as number) >= value) break
    heap[i] = heap[down] as number
    i = down
  }
  heap[i] = value
  return top
}

function sortNodes<T>(nodes: Node<T>[]): Node<T>[] {
  // From here on a node is its place in this order, so "lowest centre sum, then order number" is just the lowest place.
  nodes.sort((a, b) => a.sum - b.sum || a.order - b.order)
  const count = nodes.length
  // How many things behind it are not drawn yet: those it really covers, and those that merely overlap.
  const strong = new Int32Array(count)
  const weak = new Int32Array(count)
  // For each node, a chain of links to what is in front of it. A link holds 2 * place, plus 1 if strong.
  const chain = new Int32Array(count).fill(-1)
  const links: number[] = []
  const next: number[] = []
  eachOverlap(
    nodes.map(({ picture }) => picture),
    (later, earlier) => {
      const real = covers((nodes[earlier] as Node<T>).box, (nodes[later] as Node<T>).box)
      const [back, front] = real < 0 ? [later, earlier] : [earlier, later]
      const waiting = real === 0 ? weak : strong
      waiting[front] = (waiting[front] as number) + 1
      next.push(chain[back] as number)
      chain[back] = links.push(front * 2 + (real === 0 ? 0 : 1)) - 1
    },
  )

  const free: number[] = []
  const unforced: number[] = [] // nothing it covers is left, though pictures may overlap
  for (let i = 0; i < count; i++) {
    if (strong[i] !== 0) continue
    push(unforced, i)
    if (weak[i] === 0) push(free, i)
  }
  const drawn = new Uint8Array(count)
  const out: Node<T>[] = []
  const nextOf = (heap: number[]) => {
    let i = pop(heap)
    while (i !== undefined && drawn[i]) i = pop(heap)
    return i
  }
  let lowest = 0
  while (out.length < count) {
    let i = nextOf(free) ?? nextOf(unforced)
    if (i === undefined) {
      // A true loop: no order is right. Take the lowest, so that it is at least the same every time.
      while (drawn[lowest]) lowest++
      i = lowest
    }
    drawn[i] = 1
    out.push(nodes[i] as Node<T>)
    for (let e = chain[i] as number; e >= 0; e = next[e] as number) {
      const link = links[e] as number
      const front = link >> 1
      const waiting = link & 1 ? strong : weak
      waiting[front] = (waiting[front] as number) - 1
      if (strong[front] !== 0) continue
      if (link & 1) push(unforced, front)
      if (weak[front] === 0) push(free, front)
    }
  }
  return out
}

/**
 * Back to front: ground tiles, marks on the ground, shadows on it, then all that stands. Order numbers must differ. Give one space at a time;
 * if they are mixed all the same, backdrops go behind the ground and fixed layers in front.
 */
export function drawOrder<T extends DrawItem>(items: readonly T[]): T[] {
  const backdrops: T[] = []
  const tiles: T[] = []
  const marks: T[] = []
  const shadows: T[] = []
  const blocks: T[] = []
  const copies: T[] = []
  const fixed: T[] = []
  for (const item of items) {
    if (item.space !== 'ground') (item.space === 'fixed' ? fixed : backdrops).push(item)
    else if (item.kind === 'tile') tiles.push(item)
    else if (isMark(item)) (item.shadow ? shadows : marks).push(item)
    else (item.kind === 'block' ? blocks : copies).push(item)
  }
  const byPlace = (a: T, b: T) => a.box.x0 + a.box.y0 - (b.box.x0 + b.box.y0) || a.order - b.order
  const byLayer = (a: T, b: T) => a.layer - b.layer || byPlace(a, b)
  tiles.sort(byLayer)
  marks.sort(byLayer)
  shadows.sort(byPlace)
  const standing = [...stacksOf(inNumberOrder(blocks)).map(nodeOf), ...copies.map((copy) => nodeOf([copy]))]
  return [
    ...flat.drawOrder(backdrops),
    ...tiles,
    ...marks,
    ...shadows,
    ...sortNodes(standing).flatMap(({ parts }) => parts),
    ...flat.drawOrder(fixed),
  ]
}
