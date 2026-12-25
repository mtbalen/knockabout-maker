// Whole projects with the real phases. Their hashes change whenever a builder's work lands. The integrator owns this.
import flatRoom from '../../../packages/model/fixtures/flat-room.json' with { type: 'json' }
import isoYard from '../../../packages/model/fixtures/iso-yard.json' with { type: 'json' }
import moth from '../../../packages/model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { project, type Scenario } from '../scenario.ts'

export const games: Scenario[] = [
  { name: 'moth', project: project(moth), seed: 1, steps: 600 },
  { name: 'flat room', project: project(flatRoom), seed: 2, steps: 600 },
  { name: 'isometric yard', project: project(isoYard), seed: 3, steps: 600 },
]
