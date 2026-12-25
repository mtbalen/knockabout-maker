// Where the view starts, and what it follows.
import type { ProjectDoc, SceneId, ThingId, TraitType } from '@knockabout/model'
import { produce } from 'immer'
import type { AnyCommand, Command } from '../state/index.ts'
import { followedIn, placedHere, thingsAmong } from './view-start.ts'

const TYPE: TraitType = 'cameraTarget'
const sceneOf = (project: ProjectDoc, id: SceneId) => project.scenes.find((each) => each.id === id)

export const moveView: Command<{ scene: SceneId; x: number; y: number }> = {
  id: 'stage.moveView',
  label: (project, { scene }) => `move the start of the view in ${sceneOf(project, scene)?.name ?? ''}`,
  run: (project, { scene: id, x, y }) =>
    produce(project, (draft) => {
      const scene = draft.scenes.find((each) => each.id === id)
      if (scene) Object.assign(scene.cameraStart, { x, y })
    }),
  where: (_, { scene }) => ({ scene, selection: { kind: 'nothing' } }),
}
/** One Thing, or nothing: whatever else was followed in this scene is not followed any more. */
export const followWith: Command<{ scene: SceneId; thing: ThingId | null }> = {
  id: 'stage.followWith',
  label: (project, { thing }) =>
    thing === null
      ? 'let the view rest'
      : `follow ${project.things.find(({ id }) => id === thing)?.name ?? ''} with the view`,
  run(project, { scene: id, thing: wanted }) {
    const scene = sceneOf(project, id)
    if (!scene) return project
    const others = new Set(thingsAmong(followedIn(project, scene)).map((thing) => thing.id))
    return produce(project, (draft) => {
      for (const thing of draft.things) {
        const trait = thing.traits.find(({ type }) => type === TYPE)
        if (thing.id === wanted) {
          if (trait) trait.on = true
          else thing.traits.push({ type: TYPE, on: true, settings: {} })
        } else if (trait && others.has(thing.id)) trait.on = false
      }
      // What single Copies here say of their own would go against it.
      const here = draft.scenes.find((each) => each.id === id)
      for (const copy of here?.copies ?? []) {
        const own = copy.traits?.[TYPE]
        if (own?.on === undefined || (copy.thing !== wanted && !others.has(copy.thing))) continue
        delete own.on
        if (Object.keys(own).length === 0) delete copy.traits?.[TYPE]
        if (copy.traits && Object.keys(copy.traits).length === 0) delete copy.traits
      }
    })
  },
  where: (_, { scene }) => ({ scene, selection: { kind: 'nothing' } }),
}
/** What can be chosen: pictures that stand here, and what is followed already. */
export function followable(project: ProjectDoc, scene: SceneId) {
  const at = sceneOf(project, scene)
  if (!at) return { now: [], all: [] }
  const now = thingsAmong(followedIn(project, at))
  const all = thingsAmong(placedHere(project, at)).filter(
    (thing) => thing.kind === 'picture' || now.includes(thing),
  )
  return { now, all }
}
export const VIEW_COMMANDS: readonly AnyCommand[] = [moveView, followWith]
