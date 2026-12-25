// Every edit of paths. Spec 04 section 3.3. Each names the Copy it was made for, so that Undo goes back there.
import {
  type CopyPlacement,
  type Path,
  type PathId,
  type PlacementId,
  type ProjectDoc,
  type SceneId,
  type SettingData,
  type Thing,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { produce } from 'immer'
import type { AnyCommand, Command, Place } from '../state/index.ts'
import { copyNames } from './words.ts'

const TYPE = 'pathFollower'
interface OfCopy {
  scene: SceneId
  copy: PlacementId
}
const nameOf = (project: ProjectDoc, { scene, copy }: OfCopy) => {
  const at = project.scenes.find(({ id }) => id === scene)
  return (at && copyNames(project, at).get(copy)) ?? 'it'
}
const where = (_: ProjectDoc, { scene, copy }: OfCopy): Place => ({
  scene,
  selection: { kind: 'copies', scene, ids: [copy] },
})
const parts = (project: ProjectDoc, { scene, copy: id }: OfCopy) => {
  const copy = project.scenes.find((each) => each.id === scene)?.copies.find((each) => each.id === id)
  const thing = project.things.find((each) => each.id === copy?.thing)
  return copy && thing ? { copy, thing } : null
}
/** The Thing's only Copy speaks for the Thing: those that rules make then follow the same path. */
export const isAlone = (project: ProjectDoc, thing: Thing) =>
  project.scenes.reduce((n, { copies }) => n + copies.filter((copy) => copy.thing === thing.id).length, 0) ===
  1

function ownOf(copy: CopyPlacement, type: TraitType) {
  copy.traits ??= {}
  const own = copy.traits[type] ?? {}
  copy.traits[type] = own
  // Of the draft, so that what is written to it stays.
  return copy.traits[type] ?? own
}
function ownSetting(copy: CopyPlacement, type: TraitType, key: string, value: SettingData | undefined) {
  const own = ownOf(copy, type)
  own.settings ??= {}
  if (value === undefined) delete own.settings[key]
  else own.settings[key] = value
  tidy(copy, type)
}
function ownSwitch(copy: CopyPlacement, type: TraitType, on: boolean | undefined) {
  const own = ownOf(copy, type)
  if (on === undefined) delete own.on
  else own.on = on
  tidy(copy, type)
}
function tidy(copy: CopyPlacement, type: TraitType) {
  const own = copy.traits?.[type]
  if (!copy.traits || !own) return
  if (own.settings && Object.keys(own.settings).length === 0) delete own.settings
  if (Object.keys(own).length === 0) delete copy.traits[type]
  if (Object.keys(copy.traits).length === 0) delete copy.traits
}

/** Gives a Copy a new path, and Path Follower if it has none. What moved it before rests, for this Copy only. */
export const drawPath: Command<OfCopy & { path: Path; own?: boolean }> = {
  id: 'stage.drawPath',
  label: (project, args) =>
    args.own ? `give ${nameOf(project, args)} its own path` : `draw a path for ${nameOf(project, args)}`,
  run: (project, args) =>
    produce(project, (draft) => {
      const found = parts(draft, args)
      if (!found) return
      const { copy, thing } = found
      draft.paths.push(args.path as Path)
      const known = thing.traits.find(({ type }) => type === TYPE)
      const others = thing.traits.filter(({ type }) => type !== TYPE && TRAITS[type]?.mover)
      if (isAlone(draft, thing)) {
        for (const other of others) {
          other.on = false
          ownSwitch(copy, other.type, undefined)
        }
        const trait = known ?? { type: TYPE, on: true, settings: {} }
        if (!known) thing.traits.push(trait)
        trait.on = true
        trait.settings.path = args.path.id
        ownSwitch(copy, TYPE, undefined)
        ownSetting(copy, TYPE, 'path', undefined)
        return
      }
      const rests = others.every(({ on }) => !on)
      const trait = known ?? { type: TYPE, on: rests, settings: {} }
      if (!known) thing.traits.push(trait)
      ownSetting(copy, TYPE, 'path', args.path.id)
      ownSwitch(copy, TYPE, trait.on ? undefined : true)
      for (const other of others) ownSwitch(copy, other.type, other.on ? false : undefined)
    }),
  where,
}
/** The points of a path as they are now. `what`: "move point 3". It holds for every Copy that shares the path. */
export const changePath: Command<
  OfCopy & { path: PathId; points: readonly { x: number; y: number }[]; what: string }
> = {
  id: 'stage.changePath',
  label: (project, args) =>
    `${args.what} ${args.what.startsWith('add') ? 'to' : 'of'} the path of ${nameOf(project, args)}`,
  run: (project, { path, points }) =>
    produce(project, (draft) => {
      const found = draft.paths.find(({ id }) => id === path)
      if (found) found.points = points.map(({ x, y }) => ({ x, y }))
    }),
  where,
}
/** Another path of the game for this Copy, or none. The path itself stays in the game. */
export const usePath: Command<OfCopy & { path: PathId | '' }> = {
  id: 'stage.usePath',
  label: (project, args) =>
    args.path === ''
      ? `take the path off ${nameOf(project, args)}`
      : `change the path of ${nameOf(project, args)}`,
  run: (project, args) =>
    produce(project, (draft) => {
      const found = parts(draft, args)
      const trait = found?.thing.traits.find(({ type }) => type === TYPE)
      if (!found || !trait) return
      const { copy, thing } = found
      if (isAlone(draft, thing)) {
        if (args.path === '') delete trait.settings.path
        else trait.settings.path = args.path
        return ownSetting(copy, TYPE, 'path', undefined)
      }
      ownSetting(copy, TYPE, 'path', (trait.settings.path ?? '') === args.path ? undefined : args.path)
    }),
  where,
}
/** How it goes along: for this Copy if its path is its own, and else for every one. */
export const changeWalk: Command<OfCopy & { key: string; value: SettingData; what: string }> = {
  id: 'stage.changeWalk',
  label: (project, args) => `change ${args.what} of ${nameOf(project, args)}`,
  run: (project, args) =>
    produce(project, (draft) => {
      const found = parts(draft, args)
      const trait = found?.thing.traits.find(({ type }) => type === TYPE)
      if (!found || !trait) return
      const { copy } = found
      const { key, value } = args
      const usual = TRAITS[TYPE].settings[key]?.default
      if (copy.traits?.[TYPE]?.settings?.path !== undefined)
        return ownSetting(copy, TYPE, key, (trait.settings[key] ?? usual) === value ? undefined : value)
      ownSetting(copy, TYPE, key, undefined)
      if (usual === value) delete trait.settings[key]
      else trait.settings[key] = value
    }),
  where,
}
export const namePath: Command<OfCopy & { path: PathId; name: string }> = {
  id: 'stage.namePath',
  label: (_, { name }) => `call a path ${name}`,
  run: (project, { path, name }) =>
    produce(project, (draft) => {
      const found = draft.paths.find(({ id }) => id === path)
      if (found) found.name = name
    }),
  where,
}
export const PATH_COMMANDS: readonly AnyCommand[] = [drawPath, changePath, usePath, changeWalk, namePath]
