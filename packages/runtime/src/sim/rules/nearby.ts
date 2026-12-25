// Offers pairs of Copies that may be close enough, so that "within 40 of" need not try every pair.
import type { ReadCopy } from '../core/index.ts'

/** Below this many pairs, a grid costs more than it saves. Part of the way of counting, so results depend on it. */
const FEW = 256
const FURTHEST = 33554432

/** Calls `offer` for a's in order, with b's in order for each. `pay` is told how many come next. */
export function offerPairs(
  as: readonly ReadCopy[],
  bs: readonly ReadCopy[],
  reach: number,
  pay: (pairs: number) => void,
  offer: (a: ReadCopy, b: ReadCopy) => void,
): void {
  if (as.length * bs.length <= FEW || !Number.isFinite(reach)) {
    for (const a of as) {
      pay(bs.length)
      for (const b of bs) offer(a, b)
    }
    return
  }
  // Positions within reach of each other are in the same cell or in neighbours.
  const size = Math.max(16, reach)
  const cell = (n: number) => Math.max(-FURTHEST, Math.min(FURTHEST, Math.floor(n / size)))
  const keyOf = (column: number, row: number) => column * 134217728 + row
  const grid = new Map<number, ReadCopy[]>()
  for (const b of bs) {
    const key = keyOf(cell(b.x), cell(b.y))
    const list = grid.get(key)
    if (list) list.push(b)
    else grid.set(key, [b])
  }
  pay(as.length + bs.length)
  for (const a of as) {
    const [column, row] = [cell(a.x), cell(a.y)]
    const near: ReadCopy[] = []
    for (let x = column - 1; x <= column + 1; x++) {
      for (let y = row - 1; y <= row + 1; y++) for (const b of grid.get(keyOf(x, y)) ?? []) near.push(b)
    }
    pay(near.length)
    near.sort((x, y) => x.serial - y.serial)
    for (const b of near) offer(a, b)
  }
}
