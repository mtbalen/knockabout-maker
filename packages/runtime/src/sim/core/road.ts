// A road is how a state came about: the start of the run, then every input, live edit and trial move, as one number.
// Two states with the same road are the same state, whichever runtime made them. So a recording can tell whether a
// snapshot lies on it, even one from Rewind's silent second runtime.
import { hashData } from './hash.ts'
import { type InputFrame, noInput } from './input.ts'
import { changed, HASH_EVERY, type InputLog, type ReplayFrames, type ReplayStart } from './replay.ts'

export type Road = string

export const roadFrom = ({ project, seed, scene, saved }: Omit<ReplayStart, 'runtime'>): Road =>
  hashData([project, seed, scene, saved])
export const roadAfter = (road: Road, happened: InputFrame | readonly unknown[]): Road =>
  hashData([road, happened])

/** Where a recording was after this step. Null if it does not reach that far. -1 is before the first. */
export function roadOfLog(log: InputLog, step: number): Road | null {
  if (step < -1 || step >= log.steps) return null
  const mark = Math.floor((step + 1) / HASH_EVERY)
  let road = log.roads[mark] as Road
  let frame = noInput()
  let i = 0
  const readTo = (last: number) => {
    for (; i < log.changes.length; i++) {
      const next = log.changes[i]
      if (!next || next.step > last) return
      frame = changed(frame, next.change)
    }
  }
  for (let at = mark * HASH_EVERY; at <= step; at++) {
    readTo(at)
    road = roadAfter(road, frame)
  }
  return road
}

/** The same for a replay being watched. It is worked out as far as it is asked for, and kept. */
export function roadsOfReplay(start: Road, frames: ReplayFrames): (step: number) => Road | null {
  const marks = [start]
  return (step) => {
    if (step < -1 || step >= frames.steps) return null
    const wanted = Math.floor((step + 1) / HASH_EVERY)
    const from = Math.min(wanted, marks.length - 1)
    let road = marks[from] as Road
    for (let at = from * HASH_EVERY; at <= step; at++) {
      road = roadAfter(road, frames.at(at) ?? noInput())
      if ((at + 1) % HASH_EVERY === 0) marks[(at + 1) / HASH_EVERY] = road
    }
    return road
  }
}
