// Names of what was deleted. The project keeps only the ids that rules still speak of, so the names come from the edits
// made since the Rulebook was first seen, and after that from the versions the store keeps.
import { copiesExist, type Id, type ProjectDoc, type Rule } from '@knockabout/model'
import type { Bench } from '../state/index.ts'
import { stepsOf } from './rule-edits.ts'
import { isValueRef, type Reading, refsIn } from './sentence.ts'

export type Names = ReadonlyMap<Id, string>
export interface GoneNames {
  get(): Names
  subscribe(changed: () => void): () => void
  /** Looks for these in older documents, newest first, until all are found. */
  search(ids: readonly Id[], older: OlderVersions): Promise<void>
}
/** The part of a ProjectSession that is needed. */
export interface OlderVersions {
  versions(): Promise<readonly { id: number }[]>
  readVersion(id: number): Promise<ProjectDoc | null>
}
/** Each version is a whole document, so we do not read them all. */
const VERSIONS_READ = 10

const namesOf = (doc: ProjectDoc): [Id, string][] =>
  [
    ...doc.things.flatMap((thing) => [thing, ...thing.values]),
    ...doc.groups.flatMap((group) => [group, ...group.values]),
    ...doc.values,
    ...doc.scenes.flatMap(({ values }) => values),
  ].map(({ id, name }) => [id, name])

const known = new WeakMap<Bench['project'], GoneNames>()
/** One for each open project. It goes on listening while the Rulebook is hidden, and goes when the project does. */
export function goneNames(project: Bench['project']): GoneNames {
  const found = known.get(project)
  if (found) return found
  const listeners = new Set<() => void>()
  const tried = new Set<Id>()
  let names: Names = new Map()
  const learn = (more: readonly [Id, string][]) => {
    if (more.length === 0) return
    names = new Map([...names, ...more])
    for (const listener of listeners) listener()
  }
  project.onCommit(({ before, project: after }) => {
    const parts = ['things', 'groups', 'values', 'scenes'] as const
    if (parts.every((part) => before[part] === after[part])) return
    const left = new Set(namesOf(after).map(([id]) => id))
    learn(namesOf(before).filter(([id, name]) => !left.has(id) && names.get(id) !== name))
  })
  const made: GoneNames = {
    get: () => names,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    async search(ids, older) {
      let wanted = ids.filter((id) => !names.has(id) && !tried.has(id))
      if (wanted.length === 0) return
      for (const id of wanted) tried.add(id)
      for (const { id } of (await older.versions()).slice(0, VERSIONS_READ)) {
        const doc = await older.readVersion(id)
        const all = new Map(doc ? namesOf(doc) : [])
        learn(
          wanted.flatMap((each): [Id, string][] => (all.has(each) ? [[each, all.get(each) as string]] : [])),
        )
        wanted = wanted.filter((each) => !names.has(each))
        if (wanted.length === 0) return
      }
    },
  }
  known.set(project, made)
  return made
}

/** Things, Groups and Values that a rule's own steps speak of, and that are no longer there. */
export function lostIn({ index }: Reading, rule: Rule): { id: Id; step: Id }[] {
  return stepsOf(rule).flatMap((step) => {
    if (step.off) return []
    const things = refsIn(step).flatMap(({ ref }) => (copiesExist(index, ref) ? [] : [ref]))
    // The Values of a Thing went with it.
    const values = Object.values(step.with).flatMap((value) =>
      things.length === 0 && isValueRef(value) && !index.values.has(value.value) ? [value.value] : [],
    )
    return [...new Set([...things, ...values])].map((id) => ({ id, step: step.id }))
  })
}
const UNKNOWN = 'a Thing that was deleted'
/** "Crab is missing.", or as much as we know. */
export function lostWords({ gone }: Reading, ids: readonly Id[]): string {
  const names = [...new Set(ids)].flatMap((id) => gone?.get(id) ?? [])
  const nameless = [...new Set(ids)].filter((id) => !gone?.has(id))
  const said =
    names.length === 0
      ? ''
      : `${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`} ${names.length === 1 ? 'is' : 'are'} missing.`
  const things = nameless.filter((id) => !id.startsWith('v_'))
  const rest = [
    things.length > 0 && (things.length === 1 ? `It uses ${UNKNOWN}.` : 'It uses Things that were deleted.'),
    nameless.length > things.length && 'It uses a Value that was deleted.',
  ]
  return [said, ...rest].filter(Boolean).join(' ')
}
