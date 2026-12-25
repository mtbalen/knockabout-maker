// A finished rule out of one sentence, for the rest of the editor: "when the knight touches the coin, remove the coin
// and add 1 to Score". It is read exactly as the Rulebook reads what somebody types, and it changes nothing by itself.
import {
  type Action,
  type Condition,
  type Id,
  indexProject,
  type ProjectDoc,
  type Rule,
  type ValueDef,
} from '@knockabout/model'
import { bothHalves } from './both.ts'
import { swapId } from './commands.ts'
import { certain, NEW_VALUE, type Option, pickContext, type Side } from './phrases.ts'
import { groundOf } from './sentence.ts'

export interface WholeRule {
  /** How the Rulebook says it, and the same in pieces with the ids of the Things, for their pictures. */
  text: string
  pieces: Option['pieces']
  rule: Rule
  /** Values that the rule needs and the game does not have: add them first, in the same undo step. */
  values: ValueDef[]
}
/** Null: the sentence is not certain, says only half a rule, or asks for more than Values (a trait, a timer's words). */
export function wholeRule(
  project: ProjectDoc,
  book: Id,
  sentence: string,
  newId: (prefix: 'r' | 'x' | 'v') => string,
): WholeRule | null {
  let now = project
  let rule = { id: newId('r'), when: [], do: [] } as unknown as Rule
  const values: ValueDef[] = []
  const contextOf = (side: Side) =>
    pickContext({ project: now, index: indexProject(now), book, ground: groundOf(now, book) }, side, rule)
  const both = bothHalves(contextOf('when'), sentence)
  if (both?.chosen.kind !== 'both') return null
  for (const side of ['when', 'do'] as const)
    for (const typed of both.chosen[side]) {
      let chosen = certain(contextOf(side), typed)?.chosen
      if (chosen?.kind === 'makeValue') {
        if (chosen.of) return null
        const id = newId('v')
        const def = {
          ...chosen.def,
          id,
          ...(chosen.ask === undefined ? {} : { start: chosen.ask }),
        } as ValueDef
        values.push(def)
        now = { ...now, values: [...now.values, def] }
        chosen = swapId(chosen.say, NEW_VALUE, id)
      }
      if (chosen?.kind !== 'step' || chosen.need) return null
      const { word, with: params, not } = chosen
      const id = newId('x')
      rule =
        side === 'when'
          ? {
              ...rule,
              when: [...rule.when, { id, test: word, with: params, ...(not ? { not } : {}) } as Condition],
            }
          : { ...rule, do: [...rule.do, { id, act: word, with: params } as Action] }
    }
  return { text: both.text, pieces: both.pieces, rule, values }
}
