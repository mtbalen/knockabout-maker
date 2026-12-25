import type { ProjectDoc } from '../../packages/model/src/index.ts'
import type { Phase } from '../../packages/runtime/src/sim/core/step.ts'

export interface Scenario {
  /** Different from every other name in its file. */
  name: string
  project: ProjectDoc
  seed: number
  steps: number
  /** In place of the real ones. */
  phases?: () => Phase[]
}
export const project = (json: unknown) => json as ProjectDoc
