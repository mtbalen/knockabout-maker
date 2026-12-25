// How finely a running game is drawn, by how fast its pictures follow each other: spec 03 section 4. A browser without
// a graphics card draws every pixel with the processor, so there fewer pixels are what makes a game playable. Pure:
// nobody's clock is read here, and nothing here reaches the game.

/** Parts of the full width and height. */
const LEVELS = [1, 0.75, 0.5]
/** Milliseconds from one picture to the next. Above `slow` something is done; below `fast` there may be room. */
const SLOW = 25
const FAST = 22
/** Each judgement is over this many ms, and this many pictures. */
const WINDOW = { ms: 1000, pictures: 8 }
/** Pictures after a change that say nothing: everything is made anew in them. */
const SETTLING = 4
/** Fewer pixels must shorten the time from one picture to the next to this part of what it was, or they are not why it is slow. */
const WORTH = 0.87
/** Where our script takes more than this part of the time, fewer pixels cannot help enough. The rest is judged by trying. */
const OURS = 0.75
/** Slow windows in a row before less is drawn, and quick ones before more is. */
const PATIENCE = { down: 2, up: 5 }
/** How long to wait before trying again what did not help, in ms. It doubles each time. */
const AGAIN = { down: 60_000, up: 15_000, most: 300_000 }
/** After this many times without help, fewer pixels are not tried again. */
const HOPELESS = 2

export interface Pace {
  /** The part of the full resolution to draw at, never below `least`. */
  part(least: number): number
  /**
   * A picture is about to be drawn at `now`. `work` is how many ms our own script took since the one before. Null: the
   * game is not running, so its pictures say nothing.
   */
  picture(now: number, work: number | null, least: number): void
  /** The canvas has another size, so nothing that was found out still holds. */
  reset(): void
}

export function createPace(): Pace {
  let level = 0
  let last: number | null = null
  let gaps: number[] = []
  let worked = 0
  let settling = 0
  let slow = 0
  let quick = 0
  /** A change that must still prove itself, and how long pictures took before it. */
  let trial: { way: 'down' | 'up'; before: number } | null = null
  let failures = 0
  let noDownBefore = 0
  let noUpBefore = 0
  let upWait = AGAIN.up

  const allowed = (least: number) => LEVELS.filter((part, i) => i === 0 || part >= least).length - 1
  const forget = () => {
    gaps = []
    worked = 0
  }
  const change = (to: number, next: typeof trial) => {
    level = to
    trial = next
    settling = SETTLING
    slow = 0
    quick = 0
  }
  const judge = (now: number, least: number) => {
    const sorted = [...gaps].sort((a, b) => a - b)
    // Without the longest tenth: a hiccup or a scene that loads is not a pace.
    const usual = sorted.slice(0, sorted.length - Math.max(1, Math.floor(sorted.length / 10)))
    const pace = usual.reduce((sum, gap) => sum + gap, 0) / usual.length
    const isOurs = worked > sorted.reduce((sum, gap) => sum + gap, 0) * OURS
    const tried = trial
    trial = null
    if (tried?.way === 'down' && pace > tried.before * WORTH) {
      noDownBefore = ++failures >= HOPELESS ? Number.POSITIVE_INFINITY : now + AGAIN.down * failures
      return change(level - 1, null)
    }
    if (tried?.way === 'up' && pace > SLOW) {
      upWait = Math.min(AGAIN.most, upWait * 2)
      noUpBefore = now + upWait
      return change(Math.min(level + 1, allowed(least)), null)
    }
    slow = pace > SLOW ? slow + 1 : 0
    quick = pace < FAST ? quick + 1 : 0
    if (slow >= PATIENCE.down && !isOurs && level < allowed(least) && now >= noDownBefore) {
      noUpBefore = now + upWait
      change(level + 1, { way: 'down', before: pace })
    } else if (quick >= PATIENCE.up && level > 0 && now >= noUpBefore) {
      change(level - 1, { way: 'up', before: pace })
    }
  }

  return {
    part: (least) => LEVELS[Math.min(level, allowed(least))] as number,
    picture(now, work, least) {
      const gap = last === null ? null : now - last
      last = work === null ? null : now
      if (gap === null || work === null) return forget()
      if (settling > 0) {
        settling--
        return forget()
      }
      gaps.push(gap)
      worked += work
      if (gaps.length < WINDOW.pictures || gaps.reduce((sum, each) => sum + each, 0) < WINDOW.ms) return
      judge(now, least)
      forget()
    },
    reset() {
      change(0, null)
      forget()
      last = null
      failures = 0
      noDownBefore = 0
      noUpBefore = 0
      upWait = AGAIN.up
    },
  }
}
