import { type ControlId, indexProject, type ProjectDoc, type SceneId, TRAITS } from '@knockabout/model'
import { conditionsOf, rulesOf, thingsUsed } from './scene-uses.ts'

/** Movers listen to roles. */
const LISTENS: Readonly<Record<string, readonly string[]>> = {
  platformWalker: ['left', 'right', 'down', 'action1'],
  topDownMover: ['left', 'right', 'up', 'down'],
  car: ['left', 'right', 'up', 'down'],
}

/** The controls that a scene's rules and movers really use, in project order. Touch controls show only these. */
export function controlsUsed(project: ProjectDoc, sceneId: SceneId): ControlId[] {
  const index = indexProject(project)
  const scene = index.scenes.get(sceneId)
  if (!scene) return []
  const used = new Set<string>()
  for (const { with: params } of rulesOf(index, scene).flatMap(conditionsOf)) {
    if (typeof params.control === 'string') used.add(params.control)
  }
  for (const id of thingsUsed(index, scene)) {
    for (const { type, settings } of index.things.get(id)?.traits ?? []) {
      const roles = Object.hasOwn(LISTENS, type) ? LISTENS[type] : undefined // A file may name any trait.
      if (!roles) continue
      const by = settings.controlledBy ?? TRAITS[type].settings.controlledBy?.default
      // A control's id, or for a Car the role of a button.
      const extra = type === 'car' ? (settings.slideControl ?? 'action1') : settings.hopControl
      for (const { id: control, player, role } of project.controls) {
        const listening = by === `player${player}` && role && (roles.includes(role) || role === extra)
        if (listening || control === extra) used.add(control)
      }
    }
  }
  return [...index.controls.keys()].filter((id) => used.has(id))
}
