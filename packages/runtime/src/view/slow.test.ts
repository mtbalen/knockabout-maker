// Slow but obvious versions of what view/ does, written from the text of spec 03 section 7 and sharing no code with it.
// The other tests compare the two.
import { expect, it } from 'vitest'
import type { DrawItem, Rect, ScreenPoint } from './types.ts'

type Item = DrawItem
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(a0, b0) < Math.min(a1, b1)
export const rectsMeet = (a: Rect, b: Rect) =>
  overlap(a.x0, a.x1, b.x0, b.x1) && overlap(a.y0, a.y1, b.y0, b.y1)

/** When the line of sight through a point of the picture enters and leaves a box. It runs along (1, 1, 1), towards the eye. */
export function through({ box: b }: Item, s: ScreenPoint): { enters: number; leaves: number } {
  const [x, y] = [s.y + s.x / 2, s.y - s.x / 2]
  return {
    enters: Math.max(b.x0 - x, b.y0 - y, b.z0),
    leaves: Math.min(b.x1 - x, b.y1 - y, b.z1),
  }
}
export const inside = (item: Item, s: ScreenPoint) => {
  const { enters, leaves } = through(item, s)
  return enters < leaves
}

interface Pile {
  parts: Item[]
  sum: number
  order: number
  picture: Rect
  box: Item['box']
}
function pileOf(parts: Item[]): Pile {
  const boxes = parts.map(({ box }) => box)
  const pictures = parts.map(({ picture }) => picture)
  const low = (of: number[]) => Math.min(...of)
  const high = (of: number[]) => Math.max(...of)
  const box = {
    x0: low(boxes.map((b) => b.x0)),
    y0: low(boxes.map((b) => b.y0)),
    z0: low(boxes.map((b) => b.z0)),
    x1: high(boxes.map((b) => b.x1)),
    y1: high(boxes.map((b) => b.y1)),
    z1: high(boxes.map((b) => b.z1)),
  }
  return {
    parts,
    box,
    sum: box.x0 + box.x1 + box.y0 + box.y1 + box.z0 + box.z1,
    order: low(parts.map(({ order }) => order)),
    picture: {
      x0: low(pictures.map((p) => p.x0)),
      y0: low(pictures.map((p) => p.y0)),
      x1: high(pictures.map((p) => p.x1)),
      y1: high(pictures.map((p) => p.y1)),
    },
  }
}
/** p ends before q begins on some axis, and they cover each other on the screen. */
export function hides(p: Item['box'], q: Item['box']): boolean {
  const outlines =
    overlap(p.x0 - p.y1, p.x1 - p.y0, q.x0 - q.y1, q.x1 - q.y0) &&
    overlap(p.x0 - p.z1, p.x1 - p.z0, q.x0 - q.z1, q.x1 - q.z0) &&
    overlap(p.y0 - p.z1, p.y1 - p.z0, q.y0 - q.z1, q.y1 - q.z0)
  return outlines && (p.x1 <= q.x0 || p.y1 <= q.y0 || p.z1 <= q.z0)
}
export interface Slow {
  drawn: Item[]
  /** How often it had to ignore a weak link, and a strong one. */
  weakBreaks: number
  loops: number
}
/** Ground space only. */
export function slowOrder(items: readonly Item[]): Slow {
  const lying = (i: Item) =>
    i.box.z0 === 0 &&
    i.box.z1 === 0 &&
    (i.liesOnGround === true || (!i.keepInSight && !((i.box.x0 + i.box.y0) / 2 - i.picture.y0 > 4)))
  const place = (i: Item) => i.box.x0 + i.box.y0
  const tiles = items
    .filter(({ kind }) => kind === 'tile')
    .sort((a, b) => a.layer - b.layer || place(a) - place(b) || a.order - b.order)
  const rest = items.filter(({ kind }) => kind !== 'tile')
  const flat = rest.filter(lying)
  const shadows = flat.filter((i) => i.shadow).sort((a, b) => place(a) - place(b) || a.order - b.order)
  const marks = flat
    .filter((i) => !i.shadow)
    .sort((a, b) => a.layer - b.layer || place(a) - place(b) || a.order - b.order)
  const standing = rest.filter((item) => !lying(item))
  const piles: Pile[] = []
  const blocks = standing
    .filter(({ kind }) => kind === 'block')
    .sort((a, b) => a.box.z0 - b.box.z0 || a.order - b.order)
  const open: Item[][] = []
  for (const block of blocks) {
    const under = open.find((parts) => {
      const top = parts.at(-1) as Item
      const same = (['x0', 'x1', 'y0', 'y1'] as const).every((edge) => top.box[edge] === block.box[edge])
      return same && top.layer === block.layer && top.box.z1 === block.box.z0
    })
    if (under) under.push(block)
    else open.push([block])
  }
  piles.push(...open.map(pileOf))
  piles.push(...standing.filter(({ kind }) => kind === 'copy').map((copy) => pileOf([copy])))

  const lower = (a: Pile, b: Pile) => a.sum - b.sum || a.order - b.order
  const behind = new Map<Pile, { strong: Set<Pile>; weak: Set<Pile> }>()
  for (const pile of piles) behind.set(pile, { strong: new Set(), weak: new Set() })
  for (const a of piles) {
    for (const b of piles) {
      if (a === b || !rectsMeet(a.picture, b.picture)) continue
      const [ab, ba] = [hides(a.box, b.box), hides(b.box, a.box)]
      if (ab && !ba) behind.get(b)?.strong.add(a)
      else if (ab === ba && lower(a, b) < 0) behind.get(b)?.weak.add(a)
    }
  }
  const drawn: Item[] = [...tiles, ...marks, ...shadows]
  let [weakBreaks, loops] = [0, 0]
  while (behind.size > 0) {
    const all = [...behind.keys()].sort(lower)
    let next = all.find((p) => behind.get(p)?.strong.size === 0 && behind.get(p)?.weak.size === 0)
    if (!next) {
      next = all.find((p) => behind.get(p)?.strong.size === 0)
      if (next) weakBreaks++
      else loops++
    }
    next ??= all[0] as Pile
    drawn.push(...next.parts)
    behind.delete(next)
    for (const { strong, weak } of behind.values()) {
      strong.delete(next)
      weak.delete(next)
    }
  }
  return { drawn, weakBreaks, loops }
}

it('the slow order finds the three-box loop', () => {
  const box = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    order: number,
  ): Item => ({
    kind: 'copy',
    order,
    layer: 0,
    space: 'ground',
    z: 0,
    shape: 'box',
    box: { x0, x1, y0, y1, z0, z1 },
    picture: { x0: x0 - y1, y0: (x0 + y0) / 2 - z1, x1: x1 - y0, y1: (x1 + y1) / 2 - z0 },
  })
  const { loops } = slowOrder([
    box(0, 96, 32, 64, 0, 32, 1),
    box(64, 96, 0, 32, 0, 96, 2),
    box(32, 64, 0, 96, 32, 64, 3),
  ])
  expect(loops).toBe(1)
})
