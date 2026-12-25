// sim/core alone. The exerciser takes the place of every other folder's phases.
import flatRoom from '../../../packages/model/fixtures/flat-room.json' with { type: 'json' }
import isoYard from '../../../packages/model/fixtures/iso-yard.json' with { type: 'json' }
import { exercisePhases } from '../exerciser.ts'
import { project, type Scenario } from '../scenario.ts'

export const core: Scenario[] = [
  { name: 'flat room, exercised', project: project(flatRoom), seed: 4, steps: 1200, phases: exercisePhases },
  {
    name: 'isometric yard, exercised',
    project: project(isoYard),
    seed: 5,
    steps: 1200,
    phases: exercisePhases,
  },
]
