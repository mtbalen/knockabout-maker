// When the moment at which somebody stops playing is written down: docs/decisions/go-on.md. Where it goes is the host's.
import { type Runtime, writeMoment } from '@knockabout/runtime'

/** Before this nothing has happened that anybody would miss. Steps. */
const WORTH = 300
/** While the game runs, so that a browser that dies does not take everything, unless the host says otherwise. Steps. */
const EVERY = 3600
/** After a saved Value changed, all that change in the next second are written together. Steps. */
const SOON = 60
/** While the game runs a slower one would be seen, so then only a pause, or leaving, writes it. Milliseconds. */
const QUICK = 4

export interface MomentStore {
  write(text: string): void
  forget(): void
}
export interface Keeper {
  /** A run begins, or goes on from a moment. Until the first call nothing is written. */
  begin(): void
}
/** `page` is the window, whose `pagehide` is the last call. */
export function keepMoments(
  runtime: Runtime,
  store: MomentStore,
  page: Pick<EventTarget, 'addEventListener'>,
  every = EVERY,
): Keeper {
  let isOn = false
  let isRunning = false
  /** Somebody has pressed something: nobody comes back for a title that ran by itself. */
  let hasPressed = false
  let step = 0
  /** The step at which the next is due while running. */
  let due = every
  /** The last time, in ms. The first is a guess: it happens once, and mostly as a scene begins. */
  let took = 0

  const write = () => {
    if (!isOn || !hasPressed || step < WORTH) return
    const from = performance.now()
    store.write(writeMoment(runtime, Date.now()))
    took = performance.now() - from
    due = step + every
  }
  const forget = () => {
    isOn = false
    store.forget()
  }
  /** After the picture, so that it does not make this one late. */
  const later = () => {
    due = step + every
    if (took <= QUICK) setTimeout(() => isRunning && write())
  }
  runtime.on('stepped', ({ step: now, input }) => {
    step = now
    hasPressed ||=
      input.pressed !== 0 || input.reply !== null || input.pointers.some((at) => at.state === 'down')
    if (now >= due) later()
  })
  runtime.on('sceneChanged', () => {
    due = 0
  })
  runtime.on('savedValuesChanged', () => {
    due = Math.min(due, step + SOON)
  })
  runtime.on('state', ({ state }) => {
    isRunning = state === 'running'
    // Also when the page is hidden, which pauses the game.
    if (state === 'paused') write()
  })
  runtime.on('ended', (end) => end && forget())
  runtime.on('diagnostic', ({ code }) => code === 'engineFault' && forget())
  page.addEventListener('pagehide', () => isRunning && write())
  return {
    begin() {
      isOn = true
      hasPressed = false
      step = 0
      due = every
    },
  }
}
