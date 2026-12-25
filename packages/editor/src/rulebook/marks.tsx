// What Play says beside a rule and its actions.
import type { Id, RuleId } from '@knockabout/model'
import { useSyncExternalStore } from 'react'
import { usePane } from './context.ts'
import { nobodyWords, type PlayMarks, type RuleMark } from './play.ts'

const quiet = () => () => {}
/** What Play or Rewind says of this rule. Redrawn only when that changes. */
export function useMark(play: PlayMarks | undefined, rule: RuleId): RuleMark | undefined {
  return useSyncExternalStore(play?.subscribe ?? quiet, () => play?.mark(rule))
}
export const capital = (text: string) => text.replace(/^\w/, (letter) => letter.toUpperCase())
/** Beside an action of a rule that ran: "There was no Star". */
export function FoundNobody({ rule, step }: { rule: RuleId; step: Id }) {
  const { play, reading } = usePane()
  const found = useMark(play, rule)?.nobody?.find((each) => each.step === step)
  if (!found || play?.phase() === null) return null
  return <span className="rb-nobody">{capital(nobodyWords(reading, found))}</span>
}
