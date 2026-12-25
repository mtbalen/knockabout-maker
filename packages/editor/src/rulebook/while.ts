// "The knight hides behind trees": hiding when it touches a Tree hides it for good, which hardly anybody wants. What is
// meant is as long as it touches one, and shown again afterwards.
import { type Condition, isAnyOf, newId, type Rule, type RuleId } from '@knockabout/model'
import { type Option, optionFor, type PickContext } from './phrases.ts'
import { changeRow, decideForEach, isBlankStep, placeOf, type Row } from './rule-edits.ts'
import { isThingRef } from './sentence.ts'

const BACK = { 'copy.hide': 'copy.show', 'copy.show': 'copy.hide' } as const

/** The touch that this rule waits for, if it waits for nothing else and does nothing else yet. */
export function soleTouch({ rule }: PickContext): Condition | null {
  const [touch, ...rest] = rule.when
  const isAlone = rest.length === 0 && !rule.otherwise && !rule.loop && rule.do.every(isBlankStep)
  return isAlone &&
    touch &&
    !isAnyOf(touch) &&
    !touch.not &&
    !touch.off &&
    /^copy\.(?:touches|isTouching)$/.test(touch.test ?? '')
    ? touch
    : null
}
/** The same with "only while they touch" beside it. First for whoever is played, because that one would be lost. */
export function withWhile(context: PickContext, options: readonly Option[]): Option[] {
  const touch = context.side === 'do' ? soleTouch(context) : null
  const at = options.findIndex(({ chosen }) => chosen.kind === 'step' && chosen.word in BACK)
  const plain = options[at]
  if (!touch || at !== 0 || plain?.chosen.kind !== 'step') return [...options]
  const { who } = plain.chosen.with
  if (!isThingRef(who)) return [...options]
  const back = BACK[plain.chosen.word as keyof typeof BACK]
  const thing = context.reading.index.things.get(who.ref)
  const isPlayed =
    thing?.traits.some(({ on, settings }) => on && settings?.controlledBy !== undefined) ?? false
  const lasting = optionFor({ ...context, side: 'when' }, 'copy.isTouching', touch.with ?? {})
  const after = optionFor({ ...context, mentions: [], spoken: [] }, back, { who: { ref: who.ref } })
  const own: Option = {
    key: `while ${plain.key}`,
    text: `${plain.text} while ${lasting.text}, otherwise ${after.text}`,
    pieces: [
      ...plain.pieces,
      { text: ' while ' },
      ...lasting.pieces,
      { text: ', otherwise ' },
      ...after.pieces,
    ],
    hint: back === 'copy.show' ? 'and it comes back afterwards' : 'and it goes away afterwards',
    chosen: { kind: 'while', say: plain.chosen, back, who: who.ref },
  }
  return isPlayed ? [own, ...options] : [plain, own, ...options.slice(1)]
}
/** The touch now lasts, and an "otherwise" straight below undoes what it does. `isMany`: decided for each Copy by itself. */
export function keepWhile(
  rows: readonly Row[],
  id: RuleId,
  { back, who }: { back: string; who: string },
  isMany: boolean,
  random: () => number,
): Row[] {
  const below = {
    kind: 'rule',
    id: newId('rule', random),
    otherwise: true,
    when: [],
    do: [{ id: newId('step', random), act: back, with: { who: { ref: who } } }],
  } as unknown as Rule
  const lasts = (rule: Rule): Rule => ({
    ...rule,
    when: rule.when.map((step) =>
      !isAnyOf(step) && step.test === 'copy.touches' ? { ...step, test: 'copy.isTouching' } : step,
    ),
  })
  if (!placeOf(rows, id)) return [...rows]
  const both = changeRow(rows, id, (row) => [lasts(row as Rule), below])
  // One may touch while another does not.
  return isMany ? decideForEach(both, below.id, { ref: who }, random) : both
}
