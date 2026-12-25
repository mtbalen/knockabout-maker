// A steadied line: what a hand draws, without its trembling. Pure.
import type { Point } from './raster.ts'

export type Place = Point & { thick: number }
export interface Step {
  from: Place
  to: Place
}
const mid = (a: Place, b: Place): Place => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  thick: (a.thick + b.thick) / 2,
})

/**
 * Give it the places of the pointer; it gives the pieces of line to draw. It depends on the way travelled and not on
 * the clock, so a slow computer draws the same line. `calm`: over what distance trembling is evened out; 0 for none.
 */
export function steady(first: Place, calm: number) {
  let [last, half, drawn] = [first, first, first]
  const walk = (a: Place, bend: Place, b: Place): Step[] => {
    const far = Math.hypot(bend.x - a.x, bend.y - a.y) + Math.hypot(b.x - bend.x, b.y - bend.y)
    const count = Math.max(1, Math.ceil(far / 2))
    const pull = calm > 0 ? 1 - Math.exp(-far / count / calm) : 1
    const steps: Step[] = []
    for (let i = 1; i <= count; i++) {
      const t = i / count
      const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t]
      const on = (key: 'x' | 'y' | 'thick') => p * a[key] + q * bend[key] + r * b[key]
      const to = {
        x: drawn.x + (on('x') - drawn.x) * pull,
        y: drawn.y + (on('y') - drawn.y) * pull,
        thick: drawn.thick + (on('thick') - drawn.thick) * pull,
      }
      steps.push({ from: drawn, to })
      drawn = to
    }
    return steps
  }
  return {
    move(to: Place): Step[] {
      if (to.x === last.x && to.y === last.y) return []
      const next = mid(last, to)
      const steps = walk(half, last, next)
      half = next
      last = to
      return steps
    },
    /** The line ends where the hand did. */
    end(): Step[] {
      const steps = walk(half, mid(half, last), last)
      steps.push({ from: drawn, to: last })
      drawn = last
      return steps
    },
  }
}
