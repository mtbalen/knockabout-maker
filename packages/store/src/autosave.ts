import type { Time } from './api.ts'

/** Spec 06 section 3: 500 ms after the last change, and at least once a second during changes. */
const QUIET = 500
const LONGEST = 1000
/** After a failure, with no new change to prompt it. */
const RETRY = 5000

export interface Autosave<T> {
  change(value: T): void
  /** Writes what is waiting now. Tries once: afterwards `waiting()` says whether it worked. */
  flush(): Promise<void>
  /** The newest value not known to be written, and when the first such change was made. */
  waiting(): { value: T; since: Time } | null
  /** No more writes, whatever is waiting. */
  stop(): void
}

/** `write` never runs twice at once. If it rejects, the value goes on waiting. `settled` follows each attempt. */
export function createAutosave<T>(
  write: (value: T) => Promise<void>,
  settled: () => void,
  now: () => Time,
): Autosave<T> {
  let next: { value: T; since: Time } | null = null
  let writing: { value: T; since: Time; done: Promise<void> } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let failedAt: Time | null = null

  const arm = (delay: number) => {
    clearTimeout(timer)
    if (!stopped) timer = setTimeout(start, Math.max(0, delay))
  }
  /** While storage is failing, not at every key press. */
  const due = (since: Time) => Math.min(QUIET, Math.max(since, failedAt ?? since) + LONGEST - now())

  function start(): void {
    clearTimeout(timer)
    if (writing || !next || stopped) return
    const { value, since } = next
    next = null
    const done = write(value).then(
      () => {
        writing = null
        failedAt = null
        if (next) arm(due(next.since))
        settled()
      },
      () => {
        writing = null
        failedAt = now()
        next = { value: next ? next.value : value, since }
        arm(RETRY)
        settled()
      },
    )
    writing = { value, since, done }
  }

  return {
    change(value) {
      if (stopped) return
      next = { value, since: next?.since ?? now() }
      if (!writing) arm(due(next.since))
    },
    async flush() {
      await writing?.done
      start()
      await writing?.done
    },
    waiting() {
      if (!next && !writing) return null
      return { value: (next ?? writing)!.value, since: (writing ?? next)!.since }
    },
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
