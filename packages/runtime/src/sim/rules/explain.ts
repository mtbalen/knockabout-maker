// The live facts behind "why not?", for one condition that has just failed. Spec 03 section 11, "Trace".
import type { ValueData } from '@knockabout/model'
import { bodyOf, type ReadCopy } from '../core/index.ts'
import type { TestStep, WhenStep } from './compile.ts'
import { footprintGap, hasHeight, isOut, squareApart } from './conditions.ts'
import type { Run } from './run.ts'
import { distinctOf, findColumn, type Picked } from './tables.ts'

/** Beyond this many pairs, only the numbers of Copies are told. */
const PAIRS = 10_000

/**
 * For each Thing it mentions, by slot: how many living Copies it had to choose from. For two Things, also the pair that
 * came nearest: their serials as `a` and `b`, and
 * - for near and facing, `apart`: the distance between them;
 * - for contacts, over and beneath, `missed` ('footprints', 'heights' or 'nothing') and `by`, in pixels;
 * - `outside` ('a', 'b' or 'both'), only if one is wholly outside, as "is outside the scene" means it.
 */
export function explain(run: Run, step: WhenStep, picked: Picked): Record<string, ValueData> {
  const out: Record<string, ValueData> = {}
  if (step.kind === 'any') return out
  const lists = step.mentions.map(({ ref, slot, only }): readonly ReadCopy[] => {
    const found = slot === null ? null : findColumn(picked, slot)
    if (!found) return run.living(ref.ref)
    return distinctOf(found.table, found.col).filter(
      (copy) => copy !== null && !copy.removed && (only === undefined || copy.thing === only),
    ) as ReadCopy[]
  })
  step.mentions.forEach(({ ref }, i) => {
    out[ref.as ? `${ref.ref}~${ref.as}` : ref.ref] = lists[i]?.length ?? 0
  })
  const timer = step.entry.id.startsWith('timer.') ? step.raw.name : undefined
  if (timer !== undefined) {
    out.seconds = (run.world.timers.find(({ name }) => name === timer)?.left ?? 0) / 60
  }
  const [as, bs] = lists
  const isPair = step.def.kind === 'pair' || step.def.kind === 'contact'
  if (isPair && !step.not && as && bs && lists.length === 2 && as.length * bs.length <= PAIRS) {
    Object.assign(out, nearest(run, step, as, bs))
  }
  return out
}
function nearest(
  run: Run,
  step: TestStep,
  as: readonly ReadCopy[],
  bs: readonly ReadCopy[],
): Record<string, ValueData> {
  const byShape = step.entry.id !== 'copy.isNear' && step.entry.id !== 'copy.isFacingCopy'
  let best: Record<string, ValueData> = {}
  let pair: [ReadCopy, ReadCopy] | null = null
  let least = Number.POSITIVE_INFINITY
  for (const a of as) {
    for (const b of bs) {
      if (a === b || !run.together(a, b)) continue
      const apart = byShape ? missOf(run, a, b) : { by: Math.sqrt(squareApart(a, b)), missed: '' }
      if (!apart || apart.by >= least) continue
      least = apart.by
      pair = [a, b]
      best = { a: a.serial, b: b.serial, ...(byShape ? apart : { apart: apart.by }) }
    }
  }
  const [a, b] = pair ? pair.map((copy) => isOut(run, copy)) : []
  return a || b ? { ...best, outside: a && b ? 'both' : a ? 'a' : 'b' } : best
}
/** What kept two Copies from touching, and by how many pixels. Null if one of them has no shape. */
function missOf(run: Run, a: ReadCopy, b: ReadCopy): { missed: string; by: number } | null {
  const [x, y] = [bodyOf(run.world, a), bodyOf(run.world, b)]
  if (!x || !y) return null
  const gap = footprintGap(x, y)
  if (gap >= 0) return { missed: 'footprints', by: gap }
  const above = hasHeight(run, a) ? Math.max(x.z0 - y.z1, y.z0 - x.z1) : -1
  return above >= 0 ? { missed: 'heights', by: above } : { missed: 'nothing', by: 0 }
}
