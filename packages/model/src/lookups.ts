// Answers worked out once for each index, so that checking a project takes time in proportion to its size.
// An index never changes, so they stay right.
import type { Id, Look, Thing, ThingId } from './document.ts'
import { isAnyTrait, isGroupId, isThingId, traitOfAny } from './ids.ts'
import type { ProjectIndex } from './project-index.ts'

interface Lookups {
  order: ReadonlyMap<ThingId, number>
  /** For a Group or any_ and a trait. */
  members: Map<string, { list: readonly Thing[]; ids: ReadonlySet<ThingId> }>
  /** Each Thing's Looks by name, the first of each name. */
  looks: Map<ThingId, ReadonlyMap<string, Look>>
  /** For each name, the Things that have such a Look, in project order. */
  named: ReadonlyMap<string, readonly Thing[]> | null
  /** The numbers in the project of the Groups that hold a Thing. */
  groups: ReadonlyMap<ThingId, readonly number[]> | null
  sharing: Map<string, Sharing>
}
/** The Things in a mention that have a Look of some name. */
export interface Sharing {
  count: number
  first: Thing | null
  /** How many of those Looks are drawn for one kind of scene only. */
  only: { flat: number; isometric: number }
}

const known = new WeakMap<ProjectIndex, Lookups>()
function lookups(index: ProjectIndex): Lookups {
  const found = known.get(index)
  if (found) return found
  const made: Lookups = {
    order: new Map(index.project.things.map((thing, i) => [thing.id, i])),
    members: new Map(),
    looks: new Map(),
    named: null,
    groups: null,
    sharing: new Map(),
  }
  known.set(index, made)
  return made
}

const NOBODY = { list: [], ids: new Set<ThingId>() } as const
function membersOf(index: ProjectIndex, ref: string) {
  const all = lookups(index)
  const found = all.members.get(ref)
  if (found) return found
  let list: Thing[] = []
  if (isThingId(ref)) {
    const thing = index.things.get(ref)
    return thing ? { list: [thing], ids: new Set([ref]) } : NOBODY
  }
  if (isGroupId(ref)) {
    const place = (thing: Thing) => all.order.get(thing.id) ?? 0
    list = [...new Set(index.groups.get(ref)?.things)].flatMap((id) => index.things.get(id) ?? [])
    list.sort((a, b) => place(a) - place(b))
  } else if (isAnyTrait(ref)) {
    const type = traitOfAny(ref)
    list = index.project.things.filter((thing) => thing.traits.some((trait) => trait.type === type))
  } else return NOBODY
  const made = { list, ids: new Set(list.map((thing) => thing.id)) }
  all.members.set(ref, made)
  return made
}
export const memberList = (index: ProjectIndex, ref: string): readonly Thing[] => membersOf(index, ref).list
export const isMember = (index: ProjectIndex, ref: string, thing: ThingId): boolean =>
  membersOf(index, ref).ids.has(thing)

export function lookNamed(index: ProjectIndex, thing: ThingId, name: string): Look | undefined {
  const { looks } = lookups(index)
  let names = looks.get(thing)
  if (!names) {
    // Backwards, so that the first of two with one name is the one that stays.
    names = new Map(
      index.things
        .get(thing)
        ?.looks.toReversed()
        .map((look) => [look.name, look]),
    )
    looks.set(thing, names)
  }
  return names.get(name)
}

/** The places in project.groups of the Groups that hold this Thing. */
export function groupsWith(index: ProjectIndex, thing: ThingId): readonly number[] {
  const all = lookups(index)
  if (!all.groups) {
    const groups = new Map<ThingId, number[]>()
    index.project.groups.forEach(({ things }, i) => {
      for (const id of new Set(things)) {
        const list = groups.get(id)
        if (list) list.push(i)
        else groups.set(id, [i])
      }
    })
    all.groups = groups
  }
  return all.groups.get(thing) ?? []
}

/** Which Things in a mention have a Look with the name of this one. */
export function sharing(index: ProjectIndex, ref: string, look: Look): Sharing {
  const all = lookups(index)
  const key = `${ref} ${look.name}`
  const found = all.sharing.get(key)
  if (found) return found
  if (!all.named) {
    const named = new Map<string, Thing[]>()
    for (const thing of index.project.things) {
      for (const name of new Set(thing.looks.map((each) => each.name))) {
        const list = named.get(name)
        if (list) list.push(thing)
        else named.set(name, [thing])
      }
    }
    all.named = named
  }
  const made: Sharing = { count: 0, first: null, only: { flat: 0, isometric: 0 } }
  for (const thing of all.named.get(look.name) ?? []) {
    if (!isMember(index, ref, thing.id)) continue
    made.count++
    made.first ??= thing
    const { madeFor = 'both' } = lookNamed(index, thing.id, look.name) ?? {}
    if (madeFor !== 'both') made.only[madeFor]++
  }
  all.sharing.set(key, made)
  return made
}

/**
 * How many Copies of each mention there can be: the most placed in one scene, plus 1 for each action that creates one,
 * counting no further than 2.
 */
export function crowds(index: ProjectIndex, makers: readonly string[]): (ref: string) => number {
  const { project } = index
  const placed = new Map<ThingId, Map<Id, number>>()
  for (const scene of project.scenes) {
    for (const { thing } of scene.copies) {
      const here = placed.get(thing) ?? new Map<Id, number>()
      here.set(scene.id, (here.get(scene.id) ?? 0) + 1)
      placed.set(thing, here)
    }
  }
  /** For each Thing, two of the actions that create it. More make no difference. */
  const made = new Map<ThingId, number[]>()
  const times = new Map<string, number[]>()
  makers.forEach((ref, i) => {
    const seen = times.get(ref) ?? []
    if (seen.length >= 2) return
    seen.push(i)
    times.set(ref, seen)
    for (const { id } of isAnyTrait(ref) ? [] : memberList(index, ref)) {
      const list = made.get(id) ?? []
      if (list.length < 2) made.set(id, [...list, i])
    }
  })
  const answers = new Map<string, number>()
  return (ref) => {
    const known = answers.get(ref)
    if (known !== undefined) return known
    const scenes = new Map<Id, number>()
    const actions = new Set<number>()
    let most = 0
    for (const { id } of isAnyTrait(ref) ? [] : memberList(index, ref)) {
      for (const [scene, count] of placed.get(id) ?? []) {
        const total = (scenes.get(scene) ?? 0) + count
        scenes.set(scene, total)
        most = Math.max(most, total)
      }
      for (const action of made.get(id) ?? []) actions.add(action)
      if (most >= 2 || actions.size >= 2) break
    }
    const answer = Math.min(2, most + actions.size)
    answers.set(ref, answer)
    return answer
  }
}
