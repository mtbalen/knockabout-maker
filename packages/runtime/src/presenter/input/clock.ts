// The frame clock: spec 03 section 2. The display decides when we draw. Time decides how many steps there are.

export interface Clock {
  start(): void
  stop(): void
}
export interface ClockHandlers {
  /** Run one step of 1/60 s. */
  step(): void
  /** Draw, this far between the last two steps. */
  draw(alpha: number): void
  /** The page was hidden: pause and let go of everything. */
  hidden(): void
}
/** What the clock needs from the page. Tests give a simulated one. */
export interface FramePage {
  request(frame: (now: number) => void): number
  cancel(id: number): void
  document: EventTarget & { readonly hidden: boolean }
}

/** Milliseconds. */
export const STEP = 1000 / 60
const LONGEST = 250
const MOST_STEPS = 4
/** Timers are noisy. A frame this near to 1/60 or 1/120 s is taken to have been exactly that. */
const NOISE = 0.3

export function makeClock(handlers: ClockHandlers, page: FramePage): Clock {
  let frame: number | null = null
  let last: number | null = null
  let waiting = 0
  /** Real time that rounding to an exact frame has left out. Noise cancels out; a 59.9 Hz display does not. */
  let owed = 0

  const passed = (now: number): number => {
    // The first frame runs one step, so there is something new to draw, and nothing jumps back after a pause.
    if (last === null) return STEP
    const delta = Math.min(LONGEST, Math.max(0, now - last))
    const exact = [STEP, STEP / 2].find((length) => Math.abs(delta - length) <= NOISE)
    if (exact === undefined) return delta
    owed += delta - exact
    // A whole step is owed, or was given too early: once every few seconds at most.
    if (owed >= STEP) {
      owed -= STEP
      return exact + STEP
    }
    if (owed <= -STEP) {
      owed += STEP
      return exact - STEP
    }
    return exact
  }
  const tick = (now: number) => {
    const mine = page.request(tick)
    frame = mine
    waiting += passed(now)
    last = now
    for (let steps = 0; waiting >= STEP && steps < MOST_STEPS; steps++) {
      waiting -= STEP
      handlers.step()
      // The step stopped the clock, and perhaps started it again.
      if (frame !== mine) {
        if (frame === null) handlers.draw(1)
        return
      }
    }
    // The game slows down. It does not run faster later to catch up.
    if (waiting >= STEP) waiting %= STEP
    handlers.draw(Math.max(0, waiting / STEP))
  }
  const onVisibility = () => {
    if (!page.document.hidden) return
    clock.stop()
    handlers.hidden()
  }
  const clock: Clock = {
    start() {
      if (frame !== null) return
      last = null
      waiting = 0
      owed = 0
      page.document.addEventListener('visibilitychange', onVisibility)
      frame = page.request(tick)
    },
    stop() {
      if (frame === null) return
      page.cancel(frame)
      frame = null
      page.document.removeEventListener('visibilitychange', onVisibility)
    },
  }
  return clock
}
