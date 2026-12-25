// "Somewhere in the scene": a place by chance that is free. Spec 02 section 10.

import type { Rect } from '../../view/index.ts'
import { roomFor } from '../collision/index.ts'
import { areaOf, chance, isWhollySeen, onGrid, type ReadCopy, seenArea } from '../core/index.ts'
import type { Run } from './run.ts'

/** Enough for the paths of a maze. Each draws two random numbers. The first free place is taken, else the freest. */
const TRIES = 100

/** From where to where its position may be, so that all of it is between the two. In the middle if it is too large. */
function span(from: number, to: number, low: number, high: number): [number, number] {
  if (high - low <= to - from) return [from - low, to - high]
  const middle = (from + to - low - high) / 2
  return [middle, middle]
}
/** A free place on the ground for a Copy, clear of whom the rule has picked. One that moves leaves where it was. */
export function somewhere(run: Run, copy: ReadCopy, where: string, isNew: boolean): { x: number; y: number } {
  const { world } = run
  run.pay('pairsTested', world.copies.length)
  const avoid = new Set(run.pickedSerials())
  if (isNew) avoid.delete(copy.serial)
  else avoid.add(copy.serial)
  const { form, size, crowding } = roomFor(world, copy, avoid)
  let area: Rect = areaOf(world, copy)
  let inView = where === 'theView'
  if (inView) {
    const seen = seenArea(world, copy)
    const both = {
      x0: Math.max(area.x0, seen.x0),
      y0: Math.max(area.y0, seen.y0),
      x1: Math.min(area.x1, seen.x1),
      y1: Math.min(area.y1, seen.y1),
    }
    // With too little of the scene in view, any of the scene will do.
    inView = both.x1 - both.x0 >= form.x1 - form.x0 && both.y1 - both.y0 >= form.y1 - form.y0
    if (inView) area = both
  }
  const [x0, x1] = span(area.x0, area.x1, form.x0, form.x1)
  const [y0, y1] = span(area.y0, area.y1, form.y0, form.y1)
  let best = { x: x0, y: y0 }
  let least = Number.POSITIVE_INFINITY
  for (let i = 0; i < TRIES && least > 0 && (i === 0 || run.looksLeft >= size); i++) {
    run.looksLeft -= size
    const x = onGrid(x0 + chance(world, 'rules') * (x1 - x0))
    const y = onGrid(y0 + chance(world, 'rules') * (y1 - y0))
    const seen = !inView || isWhollySeen(world, copy, { ...form, x, y })
    const crowd = seen ? crowding(x, y, 0) : Number.MAX_VALUE
    if (crowd >= least) continue
    best = { x, y }
    least = crowd
  }
  return best
}
