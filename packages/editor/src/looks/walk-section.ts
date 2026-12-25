// The section with the two rules that show who walks and who stands. It comes with a Thing, and nobody has written it.
import type { Action, Condition, Id, LookId, ProjectDoc, Rule, Section, ThingId } from '@knockabout/model'

type Row = ProjectDoc['sharedRules']['items'][number]
const nameFor = (thing: string) => `${thing} walks`
/** Why it is there, for whoever opens it. */
const textFor = (thing: string) =>
  `These two rules came with the walk of ${thing}: its walking pictures show while it moves, and its first picture while it stands still.`

export function walkSection(
  thing: { id: ThingId; name: string },
  { stand, walk }: { stand: LookId; walk: LookId },
  id: (kind: 'rule' | 'step') => Id,
): Section {
  const who = { ref: thing.id }
  const rule = (moves: boolean, look: LookId): Rule => {
    const moving: Condition = { id: id('step'), test: 'copy.isMoving', with: { who } }
    const show: Action = { id: id('step'), act: 'look.show', with: { look, who, start: 'unlessShown' } }
    return {
      ...{ kind: 'rule', id: id('rule') },
      ...{ when: [moves ? moving : { ...moving, not: true }], do: [show] },
    }
  }
  return {
    // Folded, so that the first rule somebody writes has room.
    ...{ kind: 'section', id: id('rule'), name: nameFor(thing.name), collapsed: true },
    items: [
      { kind: 'note', id: id('rule'), text: textFor(thing.name) },
      rule(true, walk),
      rule(false, stand),
    ],
  }
}

/** What the rules say. Ids do not count, nor names, which follow the Thing's no further, nor what is folded. */
export const saying = (section: Section) =>
  JSON.stringify(section, (key, value) =>
    ['id', 'collapsed', 'name', 'text'].includes(key) ? undefined : value,
  )

/**
 * Whose walk this section shows, if it is just as it came: the rules, the heading and the comment. The heading and the
 * comment may still have an earlier name of the Thing.
 */
export function walkerOf(row: Row): ThingId | null {
  if (row.kind !== 'section') return null
  const [note, moving, standing] = row.items
  if (note?.kind !== 'note' || moving?.kind !== 'rule' || standing?.kind !== 'rule') return null
  const [walk, stand] = [moving, standing].map((rule) => rule.do[0]?.with.look)
  const who = moving.do[0]?.with.who
  if (typeof walk !== 'string' || typeof stand !== 'string') return null
  if (!who || typeof who !== 'object' || !('ref' in who) || typeof who.ref !== 'string') return null
  const thing = { id: who.ref, name: row.name.replace(/ walks$/, '') }
  const asItCame = walkSection(thing, { stand, walk }, () => 'x')
  const isSame =
    row.name === asItCame.name && note.text === textFor(thing.name) && saying(row) === saying(asItCame)
  return isSame ? thing.id : null
}
