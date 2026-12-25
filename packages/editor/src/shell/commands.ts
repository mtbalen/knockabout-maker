// Edits of the project as a whole and of its scenes.
import type { Asset, Control, ProjectDoc, Scene, SceneId, SceneView, Tileset } from '@knockabout/model'
import { produce } from 'immer'
import { lessonHelp } from '../lesson/help.ts'
import { backdropFitted } from '../shelf/commands.ts'
import { gridOf } from '../stage/commands.ts'
import { isGround } from '../stage/geometry.ts'
import { changeGround } from '../stage/ground.ts'
import { followHero } from '../stage/steered.ts'
import { floorGrown } from '../stage/tiles.ts'
import type { AnyCommand, Command, Place } from '../state/index.ts'

const nameOf = (project: ProjectDoc, id: SceneId) =>
  project.scenes.find((scene) => scene.id === id)?.name ?? 'the scene'
const at = (_: ProjectDoc, { id }: { id: SceneId }): Place => ({ scene: id })

export const changeProject: Command<{
  what: string
  set: Partial<Pick<ProjectDoc, 'title' | 'author' | 'viewSize' | 'picture' | 'barColour' | 'remembers'>>
}> = {
  id: 'shell.changeProject',
  label: (_, { what, set }) =>
    set.title === undefined ? `change the ${what}` : `call the project ${set.title}`,
  run: (project, { set }) => ({ ...project, ...set }),
}
export const addScene: Command<{ scene: Scene; after?: SceneId }> = {
  id: 'shell.addScene',
  label: (_, { scene }) => `add the scene ${scene.name}`,
  run: (project, { scene, after }) =>
    produce(project, (draft) => {
      const place = draft.scenes.findIndex(({ id }) => id === after)
      draft.scenes.splice(place < 0 ? draft.scenes.length : place + 1, 0, scene)
    }),
  where: (_, { scene }) => ({ scene: scene.id }),
}
export const changeScene: Command<{
  id: SceneId
  what: string
  set: Partial<
    Pick<Scene, 'name' | 'width' | 'height' | 'background' | 'cameraStart' | 'useSharedRules' | 'fadeFor'>
  >
}> = {
  id: 'shell.changeScene',
  label: (project, { id, what, set }) =>
    set.name === undefined
      ? `change the ${what} of ${nameOf(project, id)}`
      : `rename ${nameOf(project, id)} to ${set.name}`,
  run: (project, { id, set }) => {
    const next = produce(project, (draft) => {
      const scene = draft.scenes.find((each) => each.id === id)
      if (!scene) return
      const was = gridOf(scene)
      Object.assign(scene, set)
      const now = gridOf(scene)
      for (const layer of scene.layers)
        if (layer.tiles && isGround(layer)) {
          const grown = floorGrown(layer.tiles, was, now)
          if (grown !== layer.tiles) layer.tiles = grown
        }
    })
    return backdropFitted(followHero(project, next, id), id)
  },
  where: at,
}
export const moveScene: Command<{ id: SceneId; to: number }> = {
  id: 'shell.moveScene',
  label: (project, { id }) => `move the scene ${nameOf(project, id)}`,
  run: (project, { id, to }) =>
    produce(project, (draft) => {
      const from = draft.scenes.findIndex((scene) => scene.id === id)
      const [scene] = from < 0 ? [] : draft.scenes.splice(from, 1)
      if (scene) draft.scenes.splice(Math.min(draft.scenes.length, Math.max(0, to)), 0, scene)
    }),
  where: at,
}
export const setFirstScene: Command<{ id: SceneId }> = {
  id: 'shell.setFirstScene',
  label: (project, { id }) => `start the game with ${nameOf(project, id)}`,
  run: (project, { id }) => ({ ...project, firstScene: id }),
  where: at,
}
/** The last scene stays. */
export const deleteScene: Command<{ id: SceneId }> = {
  id: 'shell.deleteScene',
  label: (project, { id }) => `delete the scene ${nameOf(project, id)}`,
  run(project, { id }) {
    const scenes = project.scenes.filter((scene) => scene.id !== id)
    const [first] = scenes
    if (!first) return project
    return { ...project, scenes, firstScene: project.firstScene === id ? first.id : project.firstScene }
  },
  where: at,
}
/**
 * Positions, sizes and rules stay as they are: spec 04 section 3.1. Square tiles do not fit diamonds, so a map keeps
 * its cells and is told apart by its tileset's view; `tilesets` are plain ones made for the new view.
 */
export const changeView: Command<{
  id: SceneId
  view: SceneView
  swap: readonly { from: string; to: Tileset; asset: Asset }[]
}> = {
  id: 'shell.changeView',
  label: (project, { id, view }) => `make ${nameOf(project, id)} ${view.kind}`,
  run: (project, { id, view, swap }) => {
    const next = produce(project, (draft) => {
      const scene = draft.scenes.find((each) => each.id === id)
      if (!scene) return
      scene.view = view
      for (const { from, to, asset } of swap) {
        if (!draft.assets.some(({ id }) => id === asset.id)) draft.assets.push(asset)
        if (!draft.tilesets.some((tileset) => tileset.id === to.id)) draft.tilesets.push(to)
        // What does not move with the scene is flat in both views.
        for (const layer of scene.layers)
          if (isGround(layer) && layer.tiles?.tileset === from) layer.tiles.tileset = to.id
      }
    })
    return followHero(project, next, id)
  },
  where: at,
}
export const addControls: Command<{ controls: readonly Control[] }> = {
  id: 'shell.addControls',
  label: () => 'add controls',
  run: (project, { controls }) => ({ ...project, controls: [...project.controls, ...controls] }),
}
export const changeControl: Command<{ id: string; set: Partial<Pick<Control, 'name' | 'keys' | 'touch'>> }> =
  {
    id: 'shell.changeControl',
    label: (project, { id }) =>
      `change the control ${project.controls.find((each) => each.id === id)?.name ?? ''}`,
    run: (project, { id, set }) =>
      produce(project, (draft) => {
        const control = draft.controls.find((each) => each.id === id)
        if (control) Object.assign(control, set)
      }),
  }
/** Going back to a kept version. Its id is the same, because it is the same project. */
export const useVersion: Command<{ project: ProjectDoc; from: string }> = {
  id: 'shell.useVersion',
  label: (_, { from }) => `go back to ${from}`,
  run: (now, { project }) => ({ ...project, id: now.id }),
}

export const SHELL_COMMANDS: readonly AnyCommand[] = [
  ...[changeProject, addScene, changeScene, moveScene, setFirstScene, deleteScene, changeView, changeGround],
  ...[addControls, changeControl, useVersion, lessonHelp],
]
