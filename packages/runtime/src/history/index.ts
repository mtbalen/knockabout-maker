// STAND-IN for rewind: spec 07 section 2. Its own entry point, @knockabout/runtime/history, so that exported games
// leave it out. Agent D builds it on the public Runtime: snapshot(), restore(), step(), readTrace() and the
// 'edited' event.
import type { Runtime } from '../api.ts'

export interface History {
  destroy(): void
}
export function createHistory(_runtime: Runtime): History {
  return { destroy() {} }
}
