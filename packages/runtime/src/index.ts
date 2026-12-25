// @knockabout/runtime: spec 03 section 11.
import type { Runtime, RuntimeOptions } from './api.ts'
import { makeRuntime } from './runtime.ts'

export function createRuntime(options: RuntimeOptions = {}): Runtime {
  return makeRuntime(options)
}
export type * from './api.ts'
export { controlsUsed } from './controls-used.ts'
export { recordEdges } from './edge-record.ts'
export { type FillKeys, fillKeys } from './key-names.ts'
export { goToMoment, type Moment, readMoment, writeMoment } from './moment.ts'
export { clearEdges, pictureMemory } from './picture-memory.ts'
export { createSceneView, drawSpeech } from './presenter/render/index.ts'
export { decodeReplay, encodeReplay } from './replay-file.ts'
export { RUNTIME_VERSION } from './runtime.ts'
export {
  controlBits,
  type InputFrame,
  noInput,
  type PointerFrame,
  type SpeechReply,
} from './sim/core/input.ts'
export type { InputChange, Replay } from './sim/core/replay.ts'
export type { StateSnapshot } from './sim/core/snapshot.ts'
export type { SavedValues } from './sim/core/step.ts'
export type { Diagnostic, Gone, Nobody, TraceEntry } from './sim/core/world.ts'
export { checkTraits, type TraitProblem } from './sim/traits/check.ts'
