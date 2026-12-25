// Which games stand at the top of Home. The large one changes with each visit, so that none of ours is hidden for ever.
import type { Sample } from './samples.ts'

const KEY = 'knockabout-front'
const TILES = 3
export interface Front {
  big: Sample
  /** Smaller, beside it. */
  more: Sample[]
}
/** After `last`, the name of the large one of the visit before. A build without finished games shows a small one. */
export function frontOf(samples: readonly Sample[], last: string | null): Front | null {
  const whole = samples.filter((each) => each.whole)
  const first = samples.find(({ from }) => 'file' in from) ?? samples[0]
  const at = whole.findIndex(({ name }) => name === last)
  const big = whole[(at + 1) % (whole.length || 1)] ?? first
  if (!big) return null
  // What can be played at once: large ones first.
  const others = samples.filter((each) => each !== big && 'file' in each.from)
  const more = [...others.filter((each) => each.whole), ...others.filter((each) => !each.whole)]
  return { big, more: more.slice(0, TILES) }
}
/** For this visit: whoever comes back from the bench finds the same. */
export function frontNow(samples: readonly Sample[]): Front | null {
  let last: string | null = null
  try {
    last = localStorage.getItem(KEY)
  } catch {
    // Then it is always the first.
  }
  const front = frontOf(samples, last)
  try {
    if (front) localStorage.setItem(KEY, front.big.name)
  } catch {
    // As above.
  }
  return front
}
