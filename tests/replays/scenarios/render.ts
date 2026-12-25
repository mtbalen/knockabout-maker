// Belongs to Ca: packages/runtime/src/presenter/render.
import type { Scenario } from '../scenario.ts'

// None: drawing reads the world and never changes it, so it cannot move a hash. That it changes nothing is tested in
// packages/runtime/browser/render.
export const render: Scenario[] = []
