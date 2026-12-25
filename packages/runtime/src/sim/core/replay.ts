// The input log, and the replay made from it: spec 03 section 3.
import { type InputDeviceName, type InputFrame, noInput, tidyFrame } from './input.ts'
import type { SavedValues } from './step.ts'

export type InputChange = Partial<Omit<InputFrame, 'unseen' | 'device'>> & {
  unseen?: boolean
  device?: InputDeviceName
}
/** Plain JSON. Promised only within one version of the runtime. */
export interface Replay {
  format: 1
  runtime: string
  /** The hash of the project it was recorded with. */
  project: string
  seed: number
  scene: string
  saved: SavedValues
  /** [steps since the last change, what changed]. The first counts from step 0. */
  changes: [number, InputChange][]
  /** The hash after every 60th step. */
  hashes: string[]
  /** How many steps there are. */
  steps: number
  finalHash: string
}
export type ReplayStart = Pick<Replay, 'runtime' | 'project' | 'seed' | 'scene' | 'saved'>

/** A recording being made. */
export interface InputLog {
  start: ReplayStart
  changes: { step: number; change: InputChange }[]
  hashes: string[]
  steps: number
  last: InputFrame
  /** The road (road.ts) before every 60th step, the first included. */
  roads: string[]
}
export const HASH_EVERY = 60
export const newLog = (start: ReplayStart, road: string): InputLog => ({
  start,
  changes: [],
  hashes: [],
  steps: 0,
  last: noInput(),
  roads: [road],
})

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const KEYS = ['held', 'pressed', 'axes', 'pointers', 'reply'] as const
/** A frame with what changed in the next one. */
export const changed = (frame: InputFrame, change: InputChange): InputFrame =>
  tidyFrame({ ...frame, ...change } as InputFrame)
/** `road` is the one with this frame on it. */
export function addFrame(log: InputLog, frame: InputFrame, road: string): void {
  const change: Record<string, unknown> = {}
  for (const key of KEYS) if (!same(frame[key], log.last[key])) change[key] = frame[key]
  // JSON has no word for "no longer there".
  if (!!frame.unseen !== !!log.last.unseen) change.unseen = !!frame.unseen
  if (frame.device !== log.last.device) change.device = frame.device ?? 'keyboard'
  if (Object.keys(change).length > 0) log.changes.push({ step: log.steps, change: change as InputChange })
  log.last = frame
  log.steps++
  if (log.steps % HASH_EVERY === 0) log.roads.push(road)
}
/** Forgets everything after the first `steps` steps, as if it had never happened. */
export function cutLog(log: InputLog, steps: number): void {
  if (steps >= log.steps) return
  log.changes = log.changes.filter(({ step }) => step < steps)
  log.hashes = log.hashes.slice(0, Math.floor(steps / HASH_EVERY))
  log.roads = log.roads.slice(0, Math.floor(steps / HASH_EVERY) + 1)
  log.steps = steps
  log.last = log.changes.reduce((frame, { change }) => changed(frame, change), noInput())
}
export function toReplay(log: InputLog, finalHash: string): Replay {
  let last = 0
  const changes = log.changes.map(({ step, change }): [number, InputChange] => {
    const since = step - last
    last = step
    return [since, change]
  })
  const { hashes, steps, start } = log
  return { format: 1, ...start, changes, hashes: [...hashes], steps, finalHash }
}
/** A day of play. A longer one is damaged or hostile. */
const MAX_STEPS = 24 * 60 * 60 * 60

/** The input of each step, found when asked for, so that a long replay takes no more memory than its changes. */
export interface ReplayFrames {
  steps: number
  /** Null beyond the end. */
  at(step: number): InputFrame | null
}
/** Reads a replay that may come from anywhere. Throws if it is not one. */
export function framesOf({ changes, steps }: Pick<Replay, 'changes' | 'steps'>): ReplayFrames {
  const wrong = () => new Error('This replay is damaged.')
  const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0
  if (!count(steps) || steps > MAX_STEPS || !Array.isArray(changes)) throw wrong()
  const starts: number[] = []
  const frames: InputFrame[] = []
  let step = 0
  let frame = noInput()
  for (const entry of changes as unknown[]) {
    const [since, change] = Array.isArray(entry) ? entry : []
    if (!count(since) || (since === 0 && starts.length > 0) || typeof change !== 'object' || !change)
      throw wrong()
    step += since
    if (step >= steps) throw wrong()
    try {
      frame = changed(frame, change as InputChange)
    } catch {
      throw wrong()
    }
    starts.push(step)
    frames.push(frame)
  }
  return {
    steps,
    at(wanted) {
      if (wanted < 0 || wanted >= steps) return null
      let low = 0
      let high = starts.length
      while (low < high) {
        const middle = (low + high) >> 1
        if ((starts[middle] as number) <= wanted) low = middle + 1
        else high = middle
      }
      return frames[low - 1] ?? noInput()
    },
  }
}
