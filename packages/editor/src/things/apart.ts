// One Copy, or a few, become a Thing of their own: "Only this one", where a change would reach all Copies.
import type {
  CopyPlacement,
  LookId,
  PlacementId,
  ProjectDoc,
  SceneId,
  Thing,
  ThingId,
  ValueId,
} from '@knockabout/model'
import { newId } from '@knockabout/model'
import { produce } from 'immer'
import { createLocal } from '../shell/ui/local.ts'
import type { Command } from '../state/index.ts'
import { chance, freeName } from './make.ts'

export type Words = NonNullable<Thing['text']>['content']
export type NewIds = Readonly<Record<ThingId | LookId | ValueId, string>>
/** Ids stand alone between quotes, or in the brackets of a formula, there also after a dot. */
function withIds<T>(of: T, ids: NewIds): T {
  let text = JSON.stringify(of)
  for (const [old, id] of Object.entries(ids))
    text = text.replace(new RegExp(`(?<=["\\[.])${old}(?=["\\].])`, 'g'), id)
  return JSON.parse(text) as T
}
/** The same Thing again, under a free name. It, its looks and its Values have new ids, also where its words show them. */
export function twinOf(project: ProjectDoc, thing: Thing): { twin: Thing; ids: NewIds } {
  const ids: NewIds = Object.fromEntries([
    [thing.id, newId('thing', chance)],
    ...thing.looks.map(({ id }) => [id, newId('look', chance)]),
    ...thing.values.map(({ id }) => [id, newId('value', chance)]),
  ])
  const twin = { ...withIds(thing, ids), name: freeName(project.things, thing.name) }
  delete twin.plural
  return { twin, ids }
}

export const setApart: Command<{
  scene: SceneId
  copies: readonly PlacementId[]
  from: ThingId
  twin: Thing
  ids: NewIds
  /** What the others said before, if a change that was meant for these has reached them. */
  before?: Words | undefined
}> = {
  id: 'things.setApart',
  label: (project, { from, twin }) =>
    `make ${twin.name} out of ${project.things.find(({ id }) => id === from)?.name ?? 'it'}`,
  run: (project, { scene, copies, from, twin, ids, before }) =>
    produce(project, (draft) => {
      const at = draft.things.findIndex(({ id }) => id === from)
      const [old, place] = [draft.things[at], draft.scenes.find(({ id }) => id === scene)]
      if (!old || !place) return
      if (old.text && before !== undefined) old.text.content = before
      draft.things.splice(at + 1, 0, twin)
      // What rules say to a Group goes for it too.
      for (const { things } of draft.groups) if (things.includes(from)) things.push(twin.id)
      place.copies = place.copies.map((copy) =>
        copies.includes(copy.id) && copy.thing === from ? withIds<CopyPlacement>(copy, ids) : copy,
      )
    }),
  where: (_, { scene, copies }) => ({ scene, selection: { kind: 'copies', scene, ids: [...copies] } }),
}

/** How many Copies a change of the Thing's words reaches: not those with words of their own. */
export const sayingIt = (project: ProjectDoc, thing: ThingId): number =>
  project.scenes.reduce(
    (sum, { copies }) =>
      sum + copies.filter((copy) => copy.thing === thing && copy.text === undefined).length,
    0,
  )
export const allOf = (count: number) => (count === 2 ? 'both Copies' : `all ${count} Copies`)

/** What the Thing said before its words were changed at a chosen Copy. It holds as long as that one stays chosen. */
const before = createLocal<{ copy: string | null; words: Words }>({ copy: null, words: '' })
export function rememberWords(copy: string, words: Words) {
  if (before.get().copy !== copy) before.set({ copy, words })
}
export const forgetWords = () => before.set({ copy: null, words: '' })
export const wordsBefore = (copy: string | undefined): Words | undefined =>
  copy !== undefined && before.get().copy === copy ? before.get().words : undefined
