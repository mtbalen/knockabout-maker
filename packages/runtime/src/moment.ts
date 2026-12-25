// The moment at which somebody stopped playing, as text that a host can keep: docs/decisions/go-on.md.
import type { Runtime } from './api.ts'
import { RUNTIME_VERSION } from './runtime.ts'
import type { StateSnapshot } from './sim/core/snapshot.ts'
import type { SavedValues } from './sim/core/step.ts'

export interface Moment {
  /** Date.now() when it was written. */
  readonly at: number
  /** Steps played until then. */
  readonly steps: number
  readonly scene: string
  readonly runtime: string
  readonly hash: string
  readonly snapshot: StateSnapshot
}

/** Between steps, running or paused. */
export function writeMoment(runtime: Runtime, at: number): string {
  const snapshot = runtime.snapshot()
  const { step, scene } = snapshot
  const moment: Moment = {
    ...{ at, steps: step + 1, scene, runtime: RUNTIME_VERSION, hash: runtime.hash(), snapshot },
  }
  return JSON.stringify(moment)
}

const isObject = (from: unknown): from is Record<string, unknown> =>
  typeof from === 'object' && from !== null && !Array.isArray(from)
/** Null: it is no such text. Whether it fits a game is found out by goToMoment(). */
export function readMoment(text: string | null): Moment | null {
  try {
    const from: unknown = JSON.parse(text ?? '')
    if (!isObject(from) || !isObject(from.snapshot) || !isObject(from.snapshot.state)) return null
    const { at, steps, scene, runtime, hash } = from
    const isTold = [scene, runtime, hash].every((each) => typeof each === 'string')
    return isTold && Number.isFinite(at) && Number.isFinite(steps) ? (from as unknown as Moment) : null
  } catch {
    return null
  }
}

/**
 * Only while paused, in a run that has just been started. Puts the game where it was, and what it has saved on purpose
 * since over it. False: it belongs to another version, or is damaged, and the run has to be started again.
 */
export function goToMoment(runtime: Runtime, moment: Moment, saved: SavedValues): boolean {
  if (moment.runtime !== RUNTIME_VERSION) return false
  try {
    runtime.restore(moment.snapshot)
    if (runtime.hash() !== moment.hash) return false
    const state = moment.snapshot.state as { projectValues: SavedValues }
    const isNews = Object.keys(saved).some((id) => saved[id] !== state.projectValues[id])
    if (isNews) {
      const projectValues = { ...state.projectValues, ...saved }
      runtime.restore({ ...moment.snapshot, state: { ...state, projectValues } })
    }
    return true
  } catch {
    return false
  }
}
