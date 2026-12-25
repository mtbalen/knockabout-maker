// What of the game a finger can press. One that lands on such a thing belongs to it, though it could steer there:
// spec 03 section 8.
import type { ProjectIndex, SceneId } from '@knockabout/model'
import { conditionsOf, rulesOf } from './scene-uses.ts'
import { copiesUnder } from './sim/core/geometry.ts'
import { type ReadWorld, sceneOf } from './sim/core/world.ts'
import { isOf } from './sim/traits/common.ts'
import { pressable } from './sim/traits/highlight.ts'
import type { ScreenPoint } from './view/index.ts'

const PRESSES = new Set(['pointer.pressed', 'pointer.held', 'pointer.released'])
const known = new WeakMap<ProjectIndex, Map<SceneId, readonly string[]>>()
/** The Things, Groups and traits that rules of a scene listen to: "the pointer presses [who]", or a press while it is over them. */
function pressedByRules(index: ProjectIndex, scene: SceneId): readonly string[] {
  const all = known.get(index) ?? new Map<SceneId, readonly string[]>()
  known.set(index, all)
  const before = all.get(scene)
  if (before) return before
  const now = index.scenes.get(scene)
  const asked = (now ? rulesOf(index, now) : []).flatMap((rule) => {
    const conditions = conditionsOf(rule)
    const press = conditions.some(({ test }) => test !== null && PRESSES.has(test))
    return conditions
      .filter(({ test }) => test === 'pointer.presses' || (press && test === 'pointer.isOver'))
      .flatMap(({ with: { who } }) => (who && typeof who === 'object' && 'ref' in who ? [who.ref] : []))
  })
  const found = [...new Set(asked)]
  all.set(scene, found)
  return found
}

/** Is a press at this point of the view, in pixels, meant for something in the game? */
export function takesPress(world: ReadWorld, point: ScreenPoint): boolean {
  const { width, height } = world.game.project.viewSize
  if (world.ended || world.frozen) return false
  // In the bars nothing of the game can be seen.
  if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return false
  // As the simulation gets it.
  const under = copiesUnder(world, { x: Math.round(point.x * 16) / 16, y: Math.round(point.y * 16) / 16 })
  if (under.some((copy) => pressable(world, copy))) return true
  const [front] = under
  return (
    front !== undefined &&
    pressedByRules(world.game.index, sceneOf(world).id).some((who) => isOf(world, front, who))
  )
}
