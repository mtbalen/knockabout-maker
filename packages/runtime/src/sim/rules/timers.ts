// Timers of the scene and of Copies: spec 02 section 10.
import type { InputFrame, WorldFor } from '../core/index.ts'
import { raise, toSteps } from '../core/index.ts'

type World = WorldFor<'rules'>
type Timers = World['timers']

/** Phase 0. Counts scene timers and Copies' timers down; raises timer.finishes and copy.timerFinishes. */
export function advanceTimers(world: World, _input: InputFrame): void {
  if (world.timers.length > 0) {
    world.timers = countDown(world.timers, (name) => raise(world, 'timer.finishes', null, name))
  }
  for (const copy of world.copies) {
    if (copy.timers.length === 0) continue
    copy.timers = countDown(copy.timers, (name) => raise(world, 'copy.timerFinishes', copy, name))
  }
}
function countDown(timers: Timers, finish: (name: string) => void): Timers {
  for (const timer of timers) {
    timer.left--
    if (timer.left <= 0) finish(timer.name)
  }
  return timers.filter((timer) => timer.left > 0)
}
/** One that is running starts again. It lasts a step at least. */
export function startTimer(holder: { timers: Timers }, name: string, seconds: number): void {
  const left = toSteps(seconds, 1)
  const running = holder.timers.find((timer) => timer.name === name)
  if (running) running.left = left
  else holder.timers.push({ name, left })
}
/** False if it was not running. */
export function stopTimer(holder: { timers: Timers }, name: string): boolean {
  const at = holder.timers.findIndex((timer) => timer.name === name)
  if (at < 0) return false
  holder.timers.splice(at, 1)
  return true
}
