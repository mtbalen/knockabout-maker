// Every edit of Things: what they are, what they do, and where one Copy differs.
import {
  type Asset,
  type Control,
  type Group,
  type GroupId,
  type Id,
  type Look,
  type LookId,
  type PlacementId,
  type ProjectDoc,
  type SceneId,
  type Section,
  type SettingData,
  type Thing,
  type ThingId,
  TRAITS,
  type TraitAttachment,
  type TraitType,
  type ValueData,
  type ValueDef,
} from '@knockabout/model'
import { produce } from 'immer'
import { walkerOf } from '../looks/walk-section.ts'
import type { AnyCommand, Command, Place } from '../state/index.ts'
import { setApart } from './apart.ts'
import { bookFor } from './book.ts'
import { GENTLE } from './gentle.ts'
import { goOwnWay, goStraight, type Straight, straightOf } from './straight.ts'

const nameOf = (project: ProjectDoc, id: ThingId) =>
  project.things.find((thing) => thing.id === id)?.name ?? 'it'
const thingAt = (_: ProjectDoc, { id }: { id: ThingId }): Place => ({
  selection: { kind: 'things', ids: [id] },
})
const edit = (project: ProjectDoc, id: ThingId, run: (thing: Thing) => void) =>
  produce(project, (draft) => {
    const thing = draft.things.find((each) => each.id === id)
    if (thing) run(thing)
  })
/** Clears what is given as undefined: the model refuses a field that holds it. */
function assign<T extends object>(to: T, set: { [K in keyof T]?: T[K] | undefined }) {
  for (const [key, value] of Object.entries(set) as [keyof T, never][]) {
    if (value === undefined) delete to[key]
    else to[key] = value
  }
}

export const addThing: Command<{
  thing: Thing
  assets?: readonly Asset[]
  controls?: readonly Control[]
  /** Of the whole game: what a counter shows. */
  values?: readonly ValueDef[]
  /** What it needs to walk. */
  rules?: Section | undefined
}> = {
  id: 'things.add',
  label: (_, { thing }) => `add ${thing.name}`,
  run: (project, { thing, assets = [], controls = [], values = [], rules }) =>
    produce(project, (draft) => {
      const known = new Set(draft.assets.map(({ id }) => id))
      draft.assets.push(...assets.filter(({ id }) => !known.has(id)))
      draft.controls.push(...controls)
      draft.values.push(...values)
      draft.things.push(thing)
      if (rules) bookFor(draft).items.push(rules)
    }),
  where: (project, { thing }) => thingAt(project, thing),
}

type Changeable = Pick<Thing, 'name' | 'plural' | 'note' | 'neverFades' | 'shadow'>
export type ThingChange = { [K in keyof Changeable]?: Changeable[K] | undefined }
export const changeThing: Command<{ id: ThingId; set: ThingChange }> = {
  id: 'things.change',
  label: (project, { id, set }) =>
    set.name === undefined ? `change ${nameOf(project, id)}` : `rename ${nameOf(project, id)} to ${set.name}`,
  run: (project, { id, set }) => edit(project, id, (thing) => assign<Changeable>(thing, set)),
  where: thingAt,
}
export const changeText: Command<{ id: ThingId; set: Partial<NonNullable<Thing['text']>> }> = {
  id: 'things.changeText',
  label: (project, { id }) => `change the words of ${nameOf(project, id)}`,
  run: (project, { id, set }) =>
    edit(project, id, (thing) => {
      if (thing.text) Object.assign(thing.text, set)
    }),
  where: thingAt,
}
export const changeLook: Command<{
  id: ThingId
  look: LookId
  set: Partial<Pick<Look, 'name' | 'shape' | 'solidHeight' | 'fillFrom' | 'fps' | 'repeats'>>
}> = {
  id: 'things.changeLook',
  label: (project, { id }) => `change how ${nameOf(project, id)} looks`,
  run: (project, { id, look, set }) =>
    edit(project, id, (thing) => {
      const found = thing.looks.find((each) => each.id === look)
      if (found) Object.assign(found, set)
    }),
  where: thingAt,
}

/** Its Copies go with it, and the walk that came with it, if nobody has changed that. Other rules that mention it stay and are unfinished: spec 02 section 2. */
export const deleteThing: Command<{ id: ThingId }> = {
  id: 'things.delete',
  label: (project, { id }) => `delete ${nameOf(project, id)}`,
  run: (project, { id }) =>
    produce(project, (draft) => {
      draft.things = draft.things.filter((thing) => thing.id !== id)
      for (const scene of draft.scenes) {
        if (scene.copies.some(({ thing }) => thing === id))
          scene.copies = scene.copies.filter(({ thing }) => thing !== id)
      }
      for (const group of draft.groups) {
        if (group.things.includes(id)) group.things = group.things.filter((thing) => thing !== id)
      }
      for (const book of [draft.sharedRules, ...draft.scenes.map(({ rules }) => rules)])
        if (book.items.some((row) => walkerOf(row) === id))
          book.items = book.items.filter((row) => walkerOf(row) !== id)
    }),
  where: thingAt,
}
export const moveThing: Command<{ id: ThingId; to: number }> = {
  id: 'things.move',
  label: (project, { id }) => `move ${nameOf(project, id)} in the list`,
  run: (project, { id, to }) =>
    produce(project, (draft) => {
      const from = draft.things.findIndex((thing) => thing.id === id)
      const [thing] = from < 0 ? [] : draft.things.splice(from, 1)
      if (thing) draft.things.splice(Math.min(draft.things.length, Math.max(0, to)), 0, thing)
    }),
  where: thingAt,
}

// ---- Traits

const traitName = (type: TraitType) => TRAITS[type].name
/** The first mover added is on. One added later starts off, unless `use` says to change over. */
export const addTrait: Command<{
  id: ThingId
  type: TraitType
  use?: boolean
  controls?: readonly Control[]
  settings?: TraitAttachment['settings']
}> = {
  id: 'things.addTrait',
  label: (project, { id, type }) => `give ${nameOf(project, id)} ${traitName(type)}`,
  run: (project, { id, type, use = false, controls = [], settings = {} }) =>
    produce(project, (draft) => {
      const thing = draft.things.find((each) => each.id === id)
      if (!thing || thing.traits.some((trait) => trait.type === type)) return
      const others = TRAITS[type].mover
        ? thing.traits.filter((trait) => TRAITS[trait.type]?.mover && trait.on)
        : []
      if (use) for (const other of others) other.on = false
      thing.traits.push({ type, on: use || others.length === 0, settings: { ...GENTLE[type], ...settings } })
      draft.controls.push(...controls)
    }),
  where: thingAt,
}
/** Only one movement trait is on at a time. */
export const switchTrait: Command<{ id: ThingId; type: TraitType; on: boolean }> = {
  id: 'things.switchTrait',
  label: (project, { id, type, on }) =>
    `turn ${traitName(type)} ${on ? 'on' : 'off'} for ${nameOf(project, id)}`,
  run: (project, { id, type, on }) =>
    edit(project, id, (thing) => {
      for (const trait of thing.traits) {
        if (trait.type === type) trait.on = on
        else if (on && TRAITS[type].mover && TRAITS[trait.type]?.mover) trait.on = false
      }
    }),
  where: thingAt,
}
export const removeTrait: Command<{ id: ThingId; type: TraitType }> = {
  id: 'things.removeTrait',
  label: (project, { id, type }) => `take ${traitName(type)} from ${nameOf(project, id)}`,
  run: (project, { id, type }) =>
    produce(project, (draft) => {
      const thing = draft.things.find((each) => each.id === id)
      if (thing) thing.traits = thing.traits.filter((trait) => trait.type !== type)
      for (const copy of draft.scenes.flatMap(({ copies }) => copies)) {
        if (copy.thing !== id || !copy.traits?.[type]) continue
        delete copy.traits[type]
        if (Object.keys(copy.traits).length === 0) delete copy.traits
      }
    }),
  where: thingAt,
}
/** A setting back at its usual value is left out of the file. */
export const setTrait: Command<{
  id: ThingId
  type: TraitType
  key: string
  value: SettingData
  controls?: readonly Control[]
}> = {
  id: 'things.setTrait',
  label: (project, { id, type }) => `change ${traitName(type)} of ${nameOf(project, id)}`,
  run: (project, { id, type, key, value, controls = [] }) =>
    produce(project, (draft) => {
      const settings = draft.things
        .find((each) => each.id === id)
        ?.traits.find((trait) => trait.type === type)?.settings
      if (!settings) return
      if (TRAITS[type].settings[key]?.default === value) delete settings[key]
      else settings[key] = value
      draft.controls.push(...controls)
    }),
  where: thingAt,
}

/** "Straight on": one or two traits that are shown as one. */
export const setStraight: Command<{ id: ThingId; set: Partial<Straight> }> = {
  id: 'things.setStraight',
  label: (project, { id }) => {
    const thing = project.things.find((each) => each.id === id)
    return thing && straightOf(thing)
      ? `change how ${thing.name} goes straight on`
      : `let ${nameOf(project, id)} go straight on`
  },
  run: (project, { id, set }) => produce(project, (draft) => goStraight(project, draft, id, set)),
  where: thingAt,
}
export const setCopyStraight: Command<{
  id: ThingId
  scene: SceneId
  ids: readonly PlacementId[]
  set: Partial<Pick<Straight, 'direction' | 'speed'>>
}> = {
  id: 'things.setCopyStraight',
  label: (_, { ids }) =>
    `change where ${ids.length === 1 ? 'one Copy goes' : `${ids.length} Copies go`} straight on`,
  run: (project, { id, set, ...which }) =>
    produce(project, (draft) => goOwnWay(project, theseCopies(draft, which), id, set)),
  where: (project, which) => copiesAt(project, which),
}
export const dropStraight: Command<{ id: ThingId; types: readonly TraitType[] }> = {
  id: 'things.dropStraight',
  label: (project, { id }) => `let ${nameOf(project, id)} no longer go straight on`,
  run: (project, { id, types }) => types.reduce((now, type) => removeTrait.run(now, { id, type }), project),
  where: thingAt,
}

interface OfCopies {
  scene: SceneId
  ids: readonly PlacementId[]
  type: TraitType
}
const theseCopies = (project: ProjectDoc, { scene, ids }: Omit<OfCopies, 'type'>) => {
  const wanted = new Set(ids)
  return project.scenes.find(({ id }) => id === scene)?.copies.filter(({ id }) => wanted.has(id)) ?? []
}
const copiesAt = (_: ProjectDoc, { scene, ids }: Omit<OfCopies, 'type'>): Place => ({
  scene,
  selection: { kind: 'copies', scene, ids },
})
/** Where these Copies differ from their Thing. `put back` clears it: undefined. */
export const setCopyTrait: Command<
  OfCopies & { on?: boolean | undefined; key?: string; value?: SettingData | undefined }
> = {
  id: 'things.setCopyTrait',
  label: (_, { ids, type }) =>
    `change ${traitName(type)} of ${ids.length === 1 ? 'one Copy' : `${ids.length} Copies`}`,
  run: (project, args) =>
    produce(project, (draft) => {
      for (const copy of theseCopies(draft, args)) {
        copy.traits ??= {}
        copy.traits[args.type] ??= {}
        const own = copy.traits[args.type] as NonNullable<(typeof copy.traits)[TraitType]>
        if (args.key === undefined) assign(own, { on: args.on })
        else {
          own.settings ??= {}
          assign(own.settings, { [args.key]: args.value } as Record<string, SettingData | undefined> as never)
          if (Object.keys(own.settings).length === 0) delete own.settings
        }
        if (Object.keys(own).length === 0) delete copy.traits[args.type]
        if (Object.keys(copy.traits).length === 0) delete copy.traits
      }
    }),
  where: copiesAt,
}

// ---- Values and Groups

export type ValueOwner = { thing: ThingId } | { group: GroupId } | { scene: SceneId } | { project: true }
const valuesAt = (project: ProjectDoc, of: ValueOwner): ValueDef[] | undefined => {
  if ('thing' in of) return project.things.find(({ id }) => id === of.thing)?.values
  if ('group' in of) return project.groups.find(({ id }) => id === of.group)?.values
  if ('scene' in of) return project.scenes.find(({ id }) => id === of.scene)?.values
  return project.values
}
const valueName = (project: ProjectDoc, of: ValueOwner, id: Id) =>
  valuesAt(project, of)?.find((value) => value.id === id)?.name ?? 'the Value'
const ownerAt = (_: ProjectDoc, { of }: { of: ValueOwner }): Place =>
  'thing' in of
    ? { selection: { kind: 'things', ids: [of.thing] } }
    : 'group' in of
      ? { selection: { kind: 'groups', ids: [of.group] } }
      : 'scene' in of
        ? { scene: of.scene }
        : {}
export const addValue: Command<{ of: ValueOwner; value: ValueDef }> = {
  id: 'things.addValue',
  label: (_, { value }) => `add the Value ${value.name}`,
  run: (project, { of, value }) =>
    produce(project, (draft) => {
      valuesAt(draft, of)?.push(value)
    }),
  where: ownerAt,
}
export const changeValue: Command<{ of: ValueOwner; id: Id; set: Partial<Omit<ValueDef, 'id'>> }> = {
  id: 'things.changeValue',
  label: (project, { of, id }) => `change the Value ${valueName(project, of, id)}`,
  run: (project, { of, id, set }) =>
    produce(project, (draft) => {
      const value = valuesAt(draft, of)?.find((each) => each.id === id)
      if (!value) return
      const { type } = value
      Object.assign(value, set)
      // What Copies hold is of the old type.
      if (set.type !== undefined && set.type !== type)
        for (const copy of draft.scenes.flatMap(({ copies }) => copies)) clearValue(copy, id)
    }),
  where: ownerAt,
}
export const deleteValue: Command<{ of: ValueOwner; id: Id }> = {
  id: 'things.deleteValue',
  label: (project, { of, id }) => `delete the Value ${valueName(project, of, id)}`,
  run: (project, { of, id }) =>
    produce(project, (draft) => {
      const values = valuesAt(draft, of)
      const at = values?.findIndex((value) => value.id === id) ?? -1
      if (at >= 0) values?.splice(at, 1)
      for (const copy of draft.scenes.flatMap(({ copies }) => copies)) clearValue(copy, id)
    }),
  where: ownerAt,
}
function clearValue(copy: { values?: Record<Id, ValueData> }, id: Id) {
  if (!copy.values || !(id in copy.values)) return
  delete copy.values[id]
  if (Object.keys(copy.values).length === 0) delete copy.values
}
/** What these Copies start with. Undefined: as their Thing says. */
export const setCopyValue: Command<Omit<OfCopies, 'type'> & { value: Id; start: ValueData | undefined }> = {
  id: 'things.setCopyValue',
  label: (_, { ids }) => `change a Value of ${ids.length === 1 ? 'one Copy' : `${ids.length} Copies`}`,
  run: (project, args) =>
    produce(project, (draft) => {
      for (const copy of theseCopies(draft, args)) {
        if (args.start === undefined) clearValue(copy, args.value)
        else copy.values = { ...copy.values, [args.value]: args.start }
      }
    }),
  where: copiesAt,
}

const groupName = (project: ProjectDoc, id: GroupId) =>
  project.groups.find((group) => group.id === id)?.name ?? 'it'
const groupAt = (_: ProjectDoc, { id }: { id: GroupId }): Place => ({
  selection: { kind: 'groups', ids: [id] },
})
export const addGroup: Command<{ group: Group }> = {
  id: 'things.addGroup',
  label: (_, { group }) => `make the Group ${group.name}`,
  run: (project, { group }) => ({ ...project, groups: [...project.groups, group] }),
  where: (project, { group }) => groupAt(project, group),
}
export const changeGroup: Command<{ id: GroupId; set: Partial<Pick<Group, 'name' | 'things'>> }> = {
  id: 'things.changeGroup',
  label: (project, { id }) => `change the Group ${groupName(project, id)}`,
  run: (project, { id, set }) =>
    produce(project, (draft) => {
      const group = draft.groups.find((each) => each.id === id)
      if (group) Object.assign(group, set)
    }),
  where: groupAt,
}
export const deleteGroup: Command<{ id: GroupId }> = {
  id: 'things.deleteGroup',
  label: (project, { id }) => `delete the Group ${groupName(project, id)}`,
  run: (project, { id }) => ({ ...project, groups: project.groups.filter((group) => group.id !== id) }),
  where: groupAt,
}

export const THINGS_COMMANDS: readonly AnyCommand[] = [
  ...[addThing, changeThing, changeText, changeLook, deleteThing, moveThing, setApart],
  ...[setStraight, setCopyStraight, dropStraight],
  ...[addTrait, switchTrait, removeTrait, setTrait, setCopyTrait],
  ...[addValue, changeValue, deleteValue, setCopyValue, addGroup, changeGroup, deleteGroup],
]
