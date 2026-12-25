// "Only while it moves": a second Look for walking, and the two rules that show one or the other.
import {
  type Id,
  type Look,
  type LookId,
  newId,
  type ProjectDoc,
  type Section,
  type Thing,
} from '@knockabout/model'
import { produce } from 'immer'
import type { Command } from '../state/index.ts'
import { bookFor } from '../things/book.ts'
import { chance } from '../things/make.ts'
import { dropUnused, lookOf, ownerOf } from './commands.ts'
import { saying, walkSection } from './walk-section.ts'

type Book = ProjectDoc['sharedRules']
const booksOf = (project: ProjectDoc): readonly Book[] => [
  project.sharedRules,
  ...project.scenes.map(({ rules }) => rules),
]

export const walkRules = (thing: Pick<Thing, 'id' | 'name'>, stand: Pick<Look, 'id'>, walk: LookId) =>
  walkSection(thing, { stand: stand.id, walk }, (kind) => newId(kind, chance))

export type Walk =
  /** `mayUndo`: its rules are as we wrote them, and nothing else speaks of the walking Look. */
  { stand: LookId; walk: LookId; section: Id; mayUndo: boolean }
/** Does this Look belong to a pair that two rules of ours show in turn? */
export function walkOf(project: ProjectDoc, look: LookId): Walk | null {
  const thing = ownerOf(project, look)
  if (!thing || thing.looks.length < 2) return null
  for (const { items } of booksOf(project))
    for (const row of items) {
      if (row.kind !== 'section') continue
      const shown = row.items.flatMap((each) =>
        each.kind === 'rule' && each.when.some((when) => 'test' in when && when.test === 'copy.isMoving')
          ? each.do.flatMap(({ act, with: { look: id } }) =>
              act === 'look.show' && typeof id === 'string' ? [id] : [],
            )
          : [],
      )
      const [walk, stand] = shown
      if (!walk || !stand || walk === stand || !shown.includes(look)) continue
      if (![walk, stand].every((id) => thing.looks.some((each) => each.id === id))) continue
      const ours = saying(walkRules(thing, { id: stand }, walk)) === saying(row)
      return { stand, walk, section: row.id, mayUndo: ours && !isNamedElsewhere(project, walk, row.id) }
    }
  return null
}
function isNamedElsewhere(project: ProjectDoc, look: LookId, section: Id): boolean {
  const rest = JSON.stringify(project, (_, value) => (value?.id === section ? undefined : value))
  // Once: where the Look itself is.
  return rest.split(`"${look}"`).length > 2
}

/** The Look keeps its id and its first pictures, so that Copies and other rules go on; all the pictures go to the new one. */
export const walkOnly: Command<{ look: LookId; walk: LookId; rules: Section }> = {
  id: 'looks.walkOnly',
  label: (project, { look }) => `let ${ownerOf(project, look)?.name ?? 'it'} walk only while it moves`,
  run: (project, { look, walk, rules }) =>
    produce(project, (draft) => {
      const thing = draft.things.find(({ looks }) => looks.some(({ id }) => id === look))
      const at = thing?.looks.findIndex(({ id }) => id === look) ?? -1
      const stand = thing?.looks[at]
      if (!thing || !stand) return
      const taken = new Set(thing.looks.map(({ name }) => name))
      let name = 'Walk'
      for (let n = 2; taken.has(name); n++) name = `Walk ${n}`
      thing.looks.splice(at + 1, 0, { ...structuredClone(lookOf(project, look) as Look), id: walk, name })
      for (const facing of stand.facings) if (facing && 'frames' in facing) facing.frames.length = 1
      bookFor(draft).items.push(rules)
    }),
  where: (project, { look, walk }) => ({
    selection: { kind: 'look', id: lookOf(project, walk) ? walk : look },
  }),
}
/** Back to one Look, with the walking pictures. */
export const walkAlways: Command<Walk> = {
  id: 'looks.walkAlways',
  label: (project, { stand }) => `let ${ownerOf(project, stand)?.name ?? 'it'} always walk`,
  run(project, { stand, walk, section, mayUndo }) {
    const from = lookOf(project, walk)
    if (!mayUndo || !from) return project
    const gone = (lookOf(project, stand)?.facings ?? []).flatMap((facing) =>
      facing && 'frames' in facing ? facing.frames.map(({ image }) => image) : [],
    )
    const next = produce(project, (draft) => {
      for (const thing of draft.things) {
        const to = thing.looks.find(({ id }) => id === stand)
        if (!to) continue
        Object.assign(to, { ...structuredClone(from), id: stand, name: to.name })
        thing.looks = thing.looks.filter(({ id }) => id !== walk)
      }
      for (const book of [draft.sharedRules, ...draft.scenes.map(({ rules }) => rules)])
        book.items = book.items.filter(({ id }) => id !== section)
    })
    return dropUnused(next, gone)
  },
  where: (project, { stand, walk }) => ({
    selection: { kind: 'look', id: lookOf(project, walk) ? walk : stand },
  }),
}
