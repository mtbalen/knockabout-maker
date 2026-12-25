// Example commands, for the tests here and in other folders. They show how to write one. Not exported.
import type {
  CopyPlacement,
  PlacementId,
  ProjectDoc,
  Rule,
  RuleId,
  SceneId,
  Thing,
  ThingId,
} from '@knockabout/model'
import { produce } from 'immer'
import type { AnyCommand, Command } from './api.ts'

const sceneOf = (project: ProjectDoc, id: SceneId) => project.scenes.find((scene) => scene.id === id)
const nameOf = (project: ProjectDoc, id: ThingId) =>
  project.things.find((thing) => thing.id === id)?.name ?? id

export const renameProject: Command<{ title: string }> = {
  id: 'shell.renameProject',
  label: (_, { title }) => `call the project ${title}`,
  run: (project, { title }) => ({ ...project, title }),
}

export const moveCopies: Command<{ scene: SceneId; ids: readonly PlacementId[]; dx: number; dy: number }> = {
  id: 'stage.moveCopies',
  label(project, { scene, ids }) {
    const things = sceneOf(project, scene)?.copies.filter(({ id }) => ids.includes(id)) ?? []
    const [first] = things
    return first && things.length === 1
      ? `move ${nameOf(project, first.thing)}`
      : `move ${things.length} Copies`
  },
  run: (project, { scene, ids, dx, dy }) =>
    produce(project, (draft) => {
      for (const copy of sceneOf(draft, scene)?.copies ?? []) {
        if (!ids.includes(copy.id)) continue
        copy.x += dx
        copy.y += dy
      }
    }),
  where: (_, { scene, ids }) => ({ scene, selection: { kind: 'copies', scene, ids } }),
}

/** The new id is in the args, so doing it again gives the same result. */
export const placeCopy: Command<{ scene: SceneId; copy: CopyPlacement }> = {
  id: 'stage.placeCopy',
  label: (project, { copy }) => `place ${nameOf(project, copy.thing)}`,
  run: (project, { scene, copy }) =>
    produce(project, (draft) => {
      sceneOf(draft, scene)?.copies.push({ ...copy })
    }),
  where: (_, { scene, copy }) => ({ scene, selection: { kind: 'copies', scene, ids: [copy.id] } }),
}

export const deleteCopies: Command<{ scene: SceneId; ids: readonly PlacementId[] }> = {
  id: 'stage.deleteCopies',
  label: (_, { ids }) => `delete ${ids.length === 1 ? '1 Copy' : `${ids.length} Copies`}`,
  run: (project, { scene, ids }) =>
    produce(project, (draft) => {
      const from = sceneOf(draft, scene)
      if (from) from.copies = from.copies.filter(({ id }) => !ids.includes(id))
    }),
  where: (_, { scene, ids }) => ({ scene, selection: { kind: 'copies', scene, ids } }),
  finder: {
    words: 'Delete what is selected',
    args: ({ view: { selection } }) =>
      selection.kind === 'copies' ? { scene: selection.scene, ids: selection.ids } : null,
  },
}

export const setThing: Command<{ id: ThingId; change: Partial<Pick<Thing, 'name' | 'plural' | 'note'>> }> = {
  id: 'things.set',
  label: (project, { id, change }) =>
    change.name === undefined
      ? `change ${nameOf(project, id)}`
      : `rename ${nameOf(project, id)} to ${change.name}`,
  run: (project, { id, change }) =>
    produce(project, (draft) => {
      Object.assign(draft.things.find((thing) => thing.id === id) ?? {}, change)
    }),
}

/** Rules that mention it stay, and become unfinished: spec 02 section 2. */
export const deleteThing: Command<{ id: ThingId }> = {
  id: 'things.delete',
  label: (project, { id }) => `delete ${nameOf(project, id)}`,
  run: (project, { id }) => ({ ...project, things: project.things.filter((thing) => thing.id !== id) }),
}

export const putRule: Command<{ scene: SceneId; rule: Rule }> = {
  id: 'rulebook.put',
  label: () => 'change a rule',
  run: (project, { scene, rule }) =>
    produce(project, (draft) => {
      const items = sceneOf(draft, scene)?.rules.items
      const at = items?.findIndex(({ id }) => id === rule.id) ?? -1
      if (at < 0) items?.push(rule)
      else items?.splice(at, 1, rule)
    }),
  where: (_, { scene, rule }) => ({ scene, selection: { kind: 'rules', ids: [rule.id] } }),
}

export const deleteRule: Command<{ scene: SceneId; id: RuleId }> = {
  id: 'rulebook.delete',
  label: () => 'delete a rule',
  run: (project, { scene, id }) =>
    produce(project, (draft) => {
      const book = sceneOf(draft, scene)?.rules
      if (book) book.items = book.items.filter((row) => row.id !== id)
    }),
}

export const EXAMPLES = {
  shell: [renameProject],
  stage: [moveCopies, placeCopy, deleteCopies],
  things: [setThing, deleteThing],
  rulebook: [putRule, deleteRule],
} satisfies Record<string, AnyCommand[]>
