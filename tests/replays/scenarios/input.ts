// Belongs to Cb: packages/runtime/src/presenter/input and audio.

import flatRoom from '../../../packages/model/fixtures/flat-room.json' with { type: 'json' }
import isoYard from '../../../packages/model/fixtures/iso-yard.json' with { type: 'json' }
import { isHeld, moveTo, sceneOf } from '../../../packages/runtime/src/sim/core/index.ts'
import type { Phase } from '../../../packages/runtime/src/sim/core/step.ts'
import { groundPush } from '../../../packages/runtime/src/view/index.ts'
import { corePhases } from '../exerciser.ts'
import { project, type Scenario } from '../scenario.ts'

/** The first Copy goes where the stick, or the keys, point on the screen. The stick wins. Nothing else moves. */
const steer: Phase['run'] = (world) => {
  const [copy] = world.copies
  if (!copy) return
  const held = (role: string) =>
    Number(
      world.game.project.controls.some(
        (control) => control.player === 1 && control.role === role && isHeld(world, control.id),
      ),
    )
  const [x, y] = world.input.axes
  const stick = x !== 0 || y !== 0
  const push = stick
    ? { x: x / 127, y: y / 127 }
    : { x: held('right') - held('left'), y: held('down') - held('up') }
  const ground = groundPush(sceneOf(world).view, push)
  moveTo(world, copy, copy.x + ground.x * 2, copy.y + ground.y * 2)
}
/** Only sim/core's phases and steer, so that these hashes change only when the controls do. */
const steered = () =>
  corePhases().map((phase) => (phase.name === 'moveCopies' ? { ...phase, run: steer } : phase))

export const input: Scenario[] = [
  { name: 'steered in a flat room', project: project(flatRoom), seed: 21, steps: 600, phases: steered },
  { name: 'steered in an isometric yard', project: project(isoYard), seed: 22, steps: 600, phases: steered },
]
