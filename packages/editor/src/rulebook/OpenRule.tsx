// The open rule: the same sentence, where every part is a button. Spec 04 sections 4.3 to 4.9.
import {
  type Action,
  type Condition,
  type Id,
  isAnyOf,
  JUICE_PRESETS,
  type Rule,
  type ThingRef,
} from '@knockabout/model'
import { type ReactNode, useState } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  Dialog,
  Icon,
  MenuButton,
  type MenuList,
  NumberField,
  PopoverButton,
  Tape,
  TextField,
  useBench,
} from '../shell/ui/index.ts'
import { unseenTimer } from './clock.ts'
import { useDeskState, usePane } from './context.ts'
import { copyClip } from './copying.ts'
import { bestForJuice, type Gap, suggestJuice } from './desk.ts'
import { GapEditor } from './Editors.tsx'
import { lostIn, lostWords } from './gone.ts'
import { JuiceStrip } from './Juice.tsx'
import { FoundNobody } from './marks.tsx'
import { phraseClass, Words } from './Pieces.tsx'
import { emptyGap } from './phrases.ts'
import { everyRule, opposite } from './rule-edits.ts'
import {
  type BlockText,
  entryOf,
  firstPicked,
  isBlock,
  isCondition,
  type Phrase,
  type RuleText,
  type Step,
  type StepText,
} from './sentence.ts'
import { nameOfTaker, takenWords } from './taken.ts'

/** Is the active gap this part's own? */
function useGap(rule: Id, step?: Id): Gap | null {
  const { desk } = usePane()
  return useDeskState(desk, ({ gap }) => {
    if (gap?.rule !== rule) return null
    if (step === undefined) return gap.spot.kind === 'rule' ? gap : null
    return gap.spot.kind === 'step' && gap.spot.id === step ? gap : null
  })
}
const isAt = (gap: Gap, phrase: Phrase, step: Step): boolean =>
  phrase.gap === gap.param ||
  (gap.param === 'step' &&
    (phrase.gap === 'statement' || (phrase.gap === 'op' && entryOf(step)?.id === 'value.compare'))) ||
  (gap.param === 'statement' && phrase.gap === 'step')

export function RuleBody({ rule, text, depth }: { rule: Rule; text: RuleText; depth: number }) {
  const pane = usePane()
  const { desk } = pane
  const adding = useDeskState(desk, ({ gap }) =>
    gap?.rule === rule.id && gap.spot.kind === 'add' ? gap : null,
  )
  const spot = adding?.spot.kind === 'add' ? adding.spot : null
  const lead = (i: number): ReactNode => {
    if (i > 0) return 'and'
    if (depth === 0 && !rule.otherwise) return <Tape side="when" />
    return null
  }
  const opens = depth > 0 || rule.otherwise
  const line = (step: Step, words: StepText, leading: ReactNode, block?: Id) => (
    <StepLine
      key={step.id}
      rule={rule}
      step={step}
      text={words}
      lead={leading}
      inBlock={block !== undefined}
    />
  )
  return (
    <>
      {opens && (
        <p className="rb-opening">
          {(text.opening ?? 'then, when').replace(/^\w/, (letter) => letter.toUpperCase())}
          {pane.readOnly ? null : <NestedMenu rule={rule} depth={depth} />}
        </p>
      )}
      <div className="rb-side" data-side="when">
        {rule.when.map((part, i) => {
          const words = text.when[i]
          if (!words) return null
          if (isAnyOf(part) && isBlock(words))
            return <Block key={part.id} rule={rule} part={part} text={words} lead={lead(i)} adding={adding} />
          if (isAnyOf(part) || isBlock(words)) return null
          return (
            <div key={part.id} className="rb-part">
              {line(part, words, lead(i))}
              {adding && spot?.block === part.id && <AddLine gap={adding} lead="or" />}
            </div>
          )
        })}
        {rule.when.length === 0 && !rule.otherwise && depth === 0 && (
          <Line lead={<Tape side="when" />}>
            <span className="quiet">always, 60 times a second</span>
          </Line>
        )}
        {adding && spot?.side === 'when' && spot.block === undefined ? (
          <AddLine gap={adding} lead={rule.when.length > 0 ? 'and' : ''} />
        ) : (
          <Line lead="">
            <Button
              small
              className="rb-add"
              data-focus={`add:when:${rule.id}`}
              onPress={() => desk.openAdd(rule.id, 'when')}
            >
              + and
            </Button>
          </Line>
        )}
        {rule.pace && <PaceLine rule={rule} text={text} />}
        {rule.loop && <LoopLine rule={rule} text={text} />}
      </div>
      {(rule.do.length > 0 || adding) && (
        <div className="rb-side" data-side="do">
          {rule.do.map((act, i) => {
            const words = text.do[i]
            return words && line(act, words, i === 0 ? depth === 0 ? <Tape side="do" /> : 'do' : 'then')
          })}
          {adding && spot?.side === 'do' && (
            <AddLine gap={adding} lead={rule.do.length === 0 ? <Tape side="do" /> : 'then'} />
          )}
          {spot?.side !== 'do' && (
            <Line lead="">
              <Button
                small
                className="rb-add"
                data-focus={`add:do:${rule.id}`}
                onPress={() => desk.openAdd(rule.id, 'do')}
              >
                + then
              </Button>
            </Line>
          )}
        </div>
      )}
      {rule.rules?.map((inner, i) => {
        const words = text.rules[i]
        return (
          words && (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser
            <div
              key={inner.id}
              className={`rb-nested${inner.off ? ' off' : ''}`}
              role="group"
              aria-label={`Inside it: ${words.text}`}
            >
              <RuleBody rule={inner} text={words} depth={depth + 1} />
              <Problems rule={inner} open />
            </div>
          )
        )
      })}
    </>
  )
}

function Line(props: {
  lead: ReactNode
  children: ReactNode
  end?: ReactNode
  under?: ReactNode
  className?: string
  data?: Record<string, string>
}) {
  return (
    <div className={`rb-line${props.className ? ` ${props.className}` : ''}`} {...props.data}>
      <span className="rb-lead">{props.lead}</span>
      <div className="rb-say">{props.children}</div>
      {props.end && <div className="rb-end">{props.end}</div>}
      {props.under && <div className="rb-under">{props.under}</div>}
    </div>
  )
}
function AddLine({ gap, lead }: { gap: Gap; lead: ReactNode }) {
  const { desk } = usePane()
  const target = desk.targetOf(gap)
  if (!target) return null
  return (
    <GapEditor key={gap.key} gap={gap} target={target}>
      {(field, box) => (
        <Line lead={lead} under={box}>
          {field}
        </Line>
      )}
    </GapEditor>
  )
}

function Block(props: {
  rule: Rule
  part: Extract<Rule['when'][number], { any: unknown }>
  text: BlockText
  lead: ReactNode
  adding: Gap | null
}) {
  const { rule, part, text, lead, adding } = props
  const { desk } = usePane()
  const spot = adding?.spot.kind === 'add' && adding.spot.block === part.id ? adding.spot : null
  const list: MenuList = [
    {
      id: 'off',
      words: part.off ? 'Turn them on' : 'Turn them off',
      run: () => desk.part.turnBlock(rule.id, part.id),
    },
  ]
  return (
    <div className={`rb-block${part.off ? ' off' : ''}`}>
      <Line lead={lead} end={<MenuButton label="Any of these" list={list} look="bare" small />}>
        any of these{part.off && <Off />}
      </Line>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser */}
      <div className="rb-any" role="group" aria-label="Any of these">
        {part.any.map((branch, i) => (
          <div key={branch[0]?.id ?? i} className="rb-branch">
            {branch.map((step, j) => {
              const words = text.branches[i]?.[j]
              return (
                words && (
                  <StepLine
                    key={step.id}
                    rule={rule}
                    step={step}
                    text={words}
                    lead={j > 0 ? 'and' : i > 0 ? 'or' : ''}
                    inBlock
                  />
                )
              )
            })}
            {adding && spot?.branch === i && <AddLine gap={adding} lead="and" />}
          </div>
        ))}
        {adding && spot && spot.branch === undefined ? (
          <AddLine gap={adding} lead="or" />
        ) : (
          <Line lead="">
            <Button
              small
              className="rb-add"
              onPress={() => desk.openAdd(rule.id, 'when', { block: part.id })}
            >
              + or
            </Button>
            <Button
              small
              className="rb-add"
              aria-label="+ and, to the last of these"
              onPress={() => desk.openAdd(rule.id, 'when', { block: part.id, branch: part.any.length - 1 })}
            >
              + and
            </Button>
          </Line>
        )}
      </div>
    </div>
  )
}
export const Off = () => <span className="rb-off"> Off</span>

function StepLine(props: { rule: Rule; step: Step; text: StepText; lead: ReactNode; inBlock: boolean }) {
  const { rule, step, text, lead, inBlock } = props
  const { desk, reading } = usePane()
  const gap = useGap(rule.id, step.id)
  const target = gap && desk.targetOf(gap)
  const [tail, setTail] = useState(false)
  const inTail = gap !== null && text.tail.some((phrase) => phrase.gap === gap.param)
  const phrases = [...text.phrases, ...(tail || inTail ? text.tail : [])]
  const isTalk = !isCondition(step) && step.act === 'speech.ask'
  const shown = isTalk ? text.phrases : phrases
  const isEditing =
    gap !== null && gap.param !== 'juice' && !gap.param.startsWith('choice') && !(isTalk && inTail)

  const open = (param: string) => {
    // The words of a comparison are chosen together: "is at least" is another thing to say.
    const to = param === 'op' && entryOf(step)?.id === 'value.compare' ? 'step' : param
    desk.openGap(rule.id, { kind: 'step', id: step.id }, to, emptyGap(step) !== null)
  }
  const phrase = (each: Phrase, i: number) => (
    <PhraseButton
      key={`${each.gap}${i}`}
      phrase={each}
      focus={each.gap === null ? null : `step:${step.id}:${each.gap}`}
      onPress={open}
    />
  )
  const sentence = (field: ReactNode) => {
    let isPlaced = field === null
    const out = shown.map((each, i) => {
      if (!isPlaced && gap && isAt(gap, each, step)) {
        isPlaced = true
        return (
          <span key="field" className="rb-gap">
            {field}
          </span>
        )
      }
      return phrase(each, i)
    })
    return isPlaced
      ? out
      : [
          ...out,
          <span key="field" className="rb-gap">
            {field}
          </span>,
        ]
  }
  const juice = !isCondition(step) && step.juice
  const end = (
    <>
      {text.often && <Often rule={rule} step={step} often={text.often} />}
      <StepMenu
        rule={rule}
        step={step}
        text={text}
        inBlock={inBlock}
        onMore={text.tail.length > 0 && !isTalk ? () => setTail(!tail) : null}
      />
    </>
  )
  const tag = juice && text.juice && (
    <button
      type="button"
      className={`rb-juice-tag${juice.off ? ' off' : ''}`}
      data-focus={`juice:${step.id}`}
      aria-label={text.juice.text.replace(/^with /, '').replace(/^\w/, (letter) => letter.toUpperCase())}
      onClick={() => desk.openGap(rule.id, { kind: 'step', id: step.id }, 'juice', false)}
    >
      <Burst /> {text.juice.preset}
    </button>
  )
  const suits = !isCondition(step) && bestForJuice(rule)?.id === step.id
  const add = !isCondition(step) && !juice && step.act !== null && emptyGap(step) === null && (
    <Button
      small
      className={`rb-add rb-juice-add${suits ? ' suits' : ''}`}
      data-focus={`juice:${step.id}`}
      onPress={() => desk.juice.add(rule.id, step)}
    >
      + Effect{suits && `: ${JUICE_PRESETS[suggestJuice(reading.index, rule, step).preset].name}`}
    </Button>
  )
  const under = (box: ReactNode) => (
    <>
      {box}
      {gap?.param === 'juice' && !isCondition(step) && <JuiceStrip rule={rule.id} act={step} />}
      {isTalk && <Choices rule={rule} act={step} text={text} />}
      {!isCondition(step) && gap === null && <Stale step={step.id} />}
    </>
  )
  const line = (field: ReactNode, box: ReactNode) => (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser
    <div
      role="group"
      aria-label={text.text}
      data-step={step.id}
      data-rule={rule.id}
      className={step.off ? 'off' : undefined}
    >
      <Line lead={lead} end={end} under={under(box)}>
        {sentence(field)}
        {step.off && <Off />}
        {text.silent && gap === null && <span className="rb-off">{text.silent}</span>}
        {tag || add || null}
        {!isCondition(step) && gap === null && <FoundNobody rule={rule.id} step={step.id} />}
      </Line>
    </div>
  )
  if (!gap || !target || !isEditing) return line(null, null)
  return (
    <GapEditor key={gap.key} gap={gap} target={target}>
      {line}
    </GapEditor>
  )
}
export const Burst = () => (
  <svg className="rb-burst" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 1v3M8 12v3M1 8h3M12 8h3M3 3l2 2M11 11l2 2M13 3l-2 2M5 11l-2 2" />
  </svg>
)

function PhraseButton({
  phrase,
  focus,
  onPress,
}: {
  phrase: Phrase
  focus: string | null
  onPress(param: string): void
}) {
  const { reading, readOnly } = usePane()
  const words = <Words index={reading.index} pieces={phrase.pieces} />
  const { gap } = phrase
  if (gap === null || readOnly)
    return <span className={`${phraseClass(phrase)}${phrase.joined ? ' joined' : ''}`}>{words}</span>
  return (
    <button
      type="button"
      className={`${phraseClass(phrase)}${phrase.joined ? ' joined' : ''}`}
      {...(focus ? { 'data-focus': focus } : {})}
      onClick={() => onPress(gap)}
    >
      {words}
      {phrase.state === 'empty' && <span className="unseen">, still empty</span>}
    </button>
  )
}

/** "for each Crab": the reason, and a way to do all of it one at a time. */
function Often({ rule, step, often }: { rule: Rule; step: Step; often: NonNullable<StepText['often']> }) {
  const { desk } = usePane()
  const ref = often.many ? eachOfStep(rule, step) : null
  return (
    <PopoverButton
      label="How often"
      placement="bottom end"
      button={
        <Button look="bare" small className={`rb-often${often.many ? ' many' : ''}`}>
          {often.text}
        </Button>
      }
    >
      {(close) => (
        <div className="rb-why">
          <p>{often.because}</p>
          {ref && !rule.loop && (
            <Button
              small
              onPress={() => {
                close()
                desk.whole.loop(rule.id, { kind: 'each', of: ref })
              }}
            >
              Do the whole rule one at a time
            </Button>
          )}
        </div>
      )}
    </PopoverButton>
  )
}
function eachOfStep(rule: Rule, step: Step): ThingRef | null {
  for (const value of Object.values(step.with))
    if (value && typeof value === 'object' && 'ref' in value && value.as !== 'new') return value
  return firstPicked(rule)
}

function StepMenu(props: {
  rule: Rule
  step: Step
  text: StepText
  inBlock: boolean
  onMore: (() => void) | null
}) {
  const { rule, step, text, inBlock, onMore } = props
  const { desk, readOnly } = usePane()
  if (readOnly) return null
  const condition: Condition | null = isCondition(step) ? step : null
  const action: Action | null = isCondition(step) ? null : step
  const hasOpposite =
    condition &&
    opposite(condition, entryOf(condition)?.sentenceNot !== undefined || condition.test === 'value.isYes')
  const list: MenuList = [
    ...(hasOpposite
      ? [{ id: 'not', words: 'Say the opposite', keys: '!', run: () => desk.part.negate(rule.id, condition) }]
      : []),
    ...(condition && !inBlock ? [{ id: 'or', words: 'Or…', run: () => desk.part.or(rule.id, step.id) }] : []),
    ...(action?.act
      ? [
          action.juice
            ? {
                id: 'juice',
                words: 'Change its effect',
                keys: 'j',
                run: () => desk.openGap(rule.id, { kind: 'step', id: step.id }, 'juice', false),
              }
            : { id: 'juice', words: 'Add an effect', keys: 'j', run: () => desk.juice.add(rule.id, action) },
        ]
      : []),
    ...(onMore ? [{ id: 'more', words: 'More settings', run: onMore }] : []),
    {
      id: 'off',
      words: step.off ? 'Turn it on' : 'Turn it off',
      keys: 'o',
      run: () => desk.part.turn(rule.id, step),
    },
    'line',
    { id: 'up', words: 'Move up', keys: 'alt+up', run: () => desk.part.move(rule.id, step, -1) },
    { id: 'down', words: 'Move down', keys: 'alt+down', run: () => desk.part.move(rule.id, step, 1) },
    { id: 'twin', words: 'Duplicate', keys: 'shift+d', run: () => desk.part.duplicate(rule.id, step) },
    { id: 'copy', words: 'Copy', keys: 'mod+c', run: () => copyClip(desk.clipOf(step.id), text.text) },
    'line',
    {
      id: 'delete',
      words: condition ? 'Delete this condition' : 'Delete this action',
      keys: 'delete',
      bad: true,
      run: () => desk.part.remove(rule.id, step),
    },
  ]
  return (
    <MenuButton
      label={`More for: ${text.text}`}
      list={list}
      look="bare"
      small
      placement="bottom end"
      data-focus={`part:${step.id}`}
    />
  )
}

// ---- Questions

function Choices({ rule, act, text }: { rule: Rule; act: Action; text: StepText }) {
  const { desk, numbers } = usePane()
  const gap = useGap(rule.id, act.id)
  const target = gap && desk.targetOf(gap)
  const shown = text.choices ?? []
  const editing = gap?.param.startsWith('choice') ? Number(gap.param.slice(6)) : null
  const lines = [...shown.map(({ number }) => number as number)]
  if (editing !== null && !lines.includes(editing)) lines.push(editing)
  const [name, freeze] = [
    text.tail.filter(({ gap: param }) => param === 'name' || param === null || param === 'step'),
    text.tail.find(({ gap: param }) => param === 'freeze'),
  ]
  const nameGap = gap?.param === 'name' || gap?.param === 'freeze' ? gap : null
  const end = (field: ReactNode, box: ReactNode) => (
    <>
      <div className="rb-called">
        {lines.length < 4 && (
          <Button
            small
            className="rb-add"
            data-focus={`choices:${act.id}`}
            onPress={() => desk.talk.addChoice(rule.id, act)}
          >
            + Choice
          </Button>
        )}
        <span>
          <span className="quiet">called </span>
          {nameGap?.param === 'name'
            ? field
            : name
                .filter(({ gap: param }) => param === 'name')
                .map((phrase) => (
                  <PhraseButton
                    key="name"
                    phrase={phrase}
                    focus={`step:${act.id}:name`}
                    onPress={() => desk.openGap(rule.id, { kind: 'step', id: act.id }, 'name', false)}
                  />
                ))}
        </span>
        {nameGap?.param === 'freeze'
          ? field
          : freeze && (
              <PhraseButton
                phrase={freeze}
                focus={`step:${act.id}:freeze`}
                onPress={() => desk.openGap(rule.id, { kind: 'step', id: act.id }, 'freeze', false)}
              />
            )}
      </div>
      {box}
    </>
  )
  return (
    <div className="rb-choices">
      <ol>
        {lines.map((number) => {
          const words = shown.find((each) => each.number === number)
          const param = `choice${number}`
          const [known] = desk.talk.rulesFor(act.with.name, number)
          const row = (field: ReactNode, box: ReactNode) => (
            <li key={number}>
              <span className="rb-choice-number">{number}</span>
              {field ?? (
                <button
                  type="button"
                  className="rb-phrase"
                  data-focus={`step:${act.id}:${param}`}
                  onClick={() => desk.openGap(rule.id, { kind: 'step', id: act.id }, param, false)}
                >
                  {words?.text}
                </button>
              )}
              {words && !field && (
                <span className="rb-choice-end">
                  <Button small onPress={() => desk.talk.whatHappens(rule.id, act, number)}>
                    {known ? `Go to rule ${numbers.get(known.id) ?? 'inside another'}` : '+ What happens'}
                  </Button>
                  <Button
                    small
                    look="bare"
                    aria-label={`Delete choice ${number}`}
                    onPress={() => desk.talk.removeChoice(rule.id, act, number)}
                  >
                    <Icon name="close" />
                  </Button>
                </span>
              )}
              {box}
            </li>
          )
          return gap && target && editing === number ? (
            <GapEditor key={gap.key} gap={gap} target={target}>
              {row}
            </GapEditor>
          ) : (
            row(null, null)
          )
        })}
      </ol>
      {nameGap && target ? (
        <GapEditor key={nameGap.key} gap={nameGap} target={target}>
          {end}
        </GapEditor>
      ) : (
        end(null, null)
      )}
    </div>
  )
}

// ---- How often

function PaceLine({ rule, text }: { rule: Rule; text: RuleText }) {
  const { desk } = usePane()
  const gap = useGap(rule.id)
  const target = gap?.param === 'seconds' ? desk.targetOf(gap) : null
  const end = (
    <Button
      small
      look="bare"
      aria-label="Run it every time instead"
      onPress={() => desk.whole.pace(rule.id, 'none')}
    >
      <Icon name="close" />
    </Button>
  )
  if (rule.pace?.kind === 'once')
    return (
      <Line lead="but" end={end}>
        only when it starts
      </Line>
    )
  if (gap && target)
    return (
      <GapEditor key={gap.key} gap={gap} target={target}>
        {(field, box) => (
          <Line lead="but" end={end} under={box}>
            at most every {field} seconds
          </Line>
        )}
      </GapEditor>
    )
  return (
    <Line lead="but" end={end}>
      <button
        type="button"
        className="rb-phrase"
        data-focus={`rule:${rule.id}:seconds`}
        onClick={() => desk.openGap(rule.id, { kind: 'rule' }, 'seconds', false)}
      >
        {text.pace}
      </button>
    </Line>
  )
}
function LoopLine({ rule, text }: { rule: Rule; text: RuleText }) {
  const { desk } = usePane()
  const gap = useGap(rule.id)
  const param = rule.loop?.kind === 'each' ? 'of' : 'times'
  const target = gap?.param === param ? desk.targetOf(gap) : null
  const end = (
    <Button small look="bare" aria-label="Do it only once" onPress={() => desk.whole.loop(rule.id, null)}>
      <Icon name="close" />
    </Button>
  )
  if (gap && target)
    return (
      <GapEditor key={gap.key} gap={gap} target={target}>
        {(field, box) => (
          <Line lead="" end={end} under={box}>
            {param === 'of' ? <>for each of {field}, one at a time</> : <>repeat {field} times</>}
          </Line>
        )}
      </GapEditor>
    )
  return (
    <Line lead="" end={end}>
      <button
        type="button"
        className="rb-phrase"
        data-focus={`rule:${rule.id}:${param}`}
        onClick={() => desk.openGap(rule.id, { kind: 'rule' }, param, false)}
      >
        {text.loop}
      </button>
    </Line>
  )
}

// ---- Problems

/** What is wrong with a rule, and what would put it right. */
export function Problems({ rule, open }: { rule: Rule; open: boolean }) {
  const { findings, talkProblem, early, stale, taken, desk, reading, readOnly } = usePane()
  // Nobody needs telling that a rule is unfinished while they are writing it.
  const isWriting = useDeskState(desk, ({ flow, gap }) => flow && gap !== null)
  const list = (findings.get(rule.id) ?? []).filter(({ level }) => level !== 'unfinished' || !isWriting)
  const lost = lostIn(reading, rule)
  const isLost = (id: string | undefined) => lost.some(({ step }) => step === id)
  const others = list.filter(
    ({ level, code, step }) => level === 'unfinished' && !(code === 'missing-reference' && isLost(step)),
  )
  // The names of what is gone say more than "This Thing is missing."
  const gaps = [
    ...(lost.length > 0 && !isWriting
      ? [
          lostWords(
            reading,
            lost.map(({ id }) => id),
          ),
        ]
      : []),
    ...new Set(others.map(({ message }) => message)),
  ]
  // Without a sound the line says so itself.
  const warnings = list.filter(({ level, code }) => level === 'warn' && code !== 'no-sound')
  const talk = talkProblem.get(rule.id)
  const soon = isWriting ? undefined : early.get(rule.id)
  const tooLate = taken.get(rule.id)
  const noClock = useDeskState(desk, (state) => state.noClock)
  const { pictures } = useBench()
  const unseen = open && !isWriting && !readOnly ? unseenTimer(reading.project, rule) : null
  const clock = unseen !== null && !noClock.has(unseen) ? unseen : null
  // An open rule says it beside the line.
  const late = open ? [] : [...everyRule([rule])].flatMap((each) => each.do.filter(({ id }) => stale.has(id)))
  if (gaps.length + warnings.length + late.length === 0 && !talk && !soon && !tooLate && !clock) return null
  const once = (id: string) => warnings.findIndex(({ code }) => code === id)
  const picked = once('otherwise-whole-rule') >= 0 ? aboveOf(desk.rows(), rule.id) : null
  const name = picked && reading.index.things.get(picked.ref)?.name
  return (
    <div className="rb-problems">
      {gaps.length > 0 && !rule.off && (
        <p className="rb-unfinished">
          <b>Unfinished: skipped in Play.</b> {gaps[0]}
          {gaps.length > 1 && ` And ${gaps.length - 1} more.`}
        </p>
      )}
      {(open ? warnings : warnings.slice(0, 1)).map(({ code, message, step }, i) => (
        <div key={`${code}${step ?? ''}`} className="rb-warning">
          <p>{message}</p>
          {code === 'no-pace' && once('no-pace') === i && (
            <>
              <Button small onPress={() => desk.whole.pace(rule.id, 'once')}>
                Only when it starts
              </Button>
              <Button small onPress={() => desk.whole.pace(rule.id, 'atMostEvery')}>
                At most every…
              </Button>
            </>
          )}
          {code === 'otherwise-whole-rule' && name && (
            <Button small onPress={() => desk.whole.decideForEach(rule.id)}>
              Decide for each {name}
            </Button>
          )}
        </div>
      ))}
      {tooLate && (
        <div className="rb-warning rb-taken">
          <p>{takenWords(reading.index, desk.rows(), tooLate)}</p>
          {!readOnly && tooLate.canMove && (
            <Button small onPress={() => desk.whole.beforeTaker(tooLate, 'move')}>
              Put it before {nameOfTaker(desk.rows(), tooLate)}
            </Button>
          )}
          {!readOnly && tooLate.canJoin && (
            <Button small onPress={() => desk.whole.beforeTaker(tooLate, 'join')}>
              Add this to {nameOfTaker(desk.rows(), tooLate)}
            </Button>
          )}
        </div>
      )}
      {soon && (
        <div className="rb-warning">
          <p>{soon.words}</p>
          {!readOnly && (
            <Button small onPress={() => desk.setStart(soon.value, soon.start)}>
              Let {soon.name} start at {soon.start}
            </Button>
          )}
        </div>
      )}
      {late.map(({ id }) => (
        <Stale key={id} step={id} />
      ))}
      {talk && (
        <div className="rb-warning">
          <p>{talk}</p>
        </div>
      )}
      {clock !== null && (
        <div className="rb-buttons rb-clock">
          <span className="quiet">Nobody can see the timer {clock} in the game.</span>
          <Button small onPress={() => void desk.whole.showTime(rule.id, clock, pictures)}>
            Show the time on the screen
          </Button>
          <Button small look="bare" onPress={() => desk.whole.hideTime(rule.id, clock)}>
            No, thanks
          </Button>
        </div>
      )}
    </div>
  )
}
/** "This is written only once, so Sign will not change when Score does." */
function Stale({ step }: { step: Id }) {
  const { stale, desk, readOnly } = usePane()
  const isWriting = useDeskState(desk, ({ flow, gap }) => flow && gap !== null)
  const found = stale.get(step)
  if (!found || isWriting) return null
  return (
    <div className="rb-warning rb-stale">
      <p>{found.words}</p>
      {!readOnly && (
        <Button small onPress={() => desk.whole.keepUpToDate(found.rule, step)}>
          Keep it up to date
        </Button>
      )}
    </div>
  )
}
function aboveOf(rows: readonly { kind: string; id: Id }[], id: Id): ThingRef | null {
  let above: Rule | null = null
  for (const row of rows as (Rule | { kind: 'section'; id: Id; items: Rule[] })[]) {
    if (row.id === id) return above && firstPicked(above)
    if (row.kind === 'section') {
      const inner = aboveOf(row.items, id)
      if (inner) return inner
      above = null
    } else {
      const inner = row.kind === 'rule' ? aboveOf(row.rules ?? [], id) : null
      if (inner) return inner
      if (row.kind === 'rule') above = row
    }
  }
  return null
}

// ---- Menus and dialogs of a rule

function howOften(desk: ReturnType<typeof usePane>['desk'], rule: Rule): MenuList {
  const of = firstPicked(rule)
  const { pace, loop } = rule
  return [
    {
      heading: 'How often',
      entries: [
        {
          id: 'every',
          words: 'Every time it is true',
          isChosen: !pace,
          run: () => desk.whole.pace(rule.id, 'none'),
        },
        {
          id: 'once',
          words: 'Only when it starts',
          isChosen: pace?.kind === 'once',
          run: () => desk.whole.pace(rule.id, 'once'),
        },
        {
          id: 'pace',
          words: 'At most every…',
          isChosen: pace?.kind === 'atMostEvery',
          run: () => desk.whole.pace(rule.id, 'atMostEvery'),
        },
        ...(loop
          ? [{ id: 'noloop', words: 'Do it all at once', run: () => desk.whole.loop(rule.id, null) }]
          : [
              {
                id: 'each',
                words: 'One at a time, for each…',
                run: () => desk.whole.loop(rule.id, of ? { kind: 'each', of } : null),
                isDisabled: !of,
              },
              {
                id: 'repeat',
                words: 'Repeat…',
                run: () => desk.whole.loop(rule.id, { kind: 'repeat', times: 3 }, true),
              },
            ]),
      ],
    },
  ]
}
function NestedMenu({ rule, depth }: { rule: Rule; depth: number }) {
  const { desk } = usePane()
  const list: MenuList = [
    ...(depth < 2
      ? [{ id: 'nested', words: 'Add a rule inside', run: () => desk.addNested(rule.id, false) }]
      : []),
    { id: 'off', words: rule.off ? 'Turn it on' : 'Turn it off', run: () => desk.turn(rule.id) },
    ...howOften(desk, rule),
    'line',
    { id: 'delete', words: 'Delete this part', bad: true, run: () => desk.removeRow(rule.id) },
  ]
  if (depth === 0) return null
  return <MenuButton label="More for the rule inside" list={list} look="bare" small placement="bottom end" />
}
export function OpenFooter({ rule, text }: { rule: Rule; text: RuleText }) {
  const { desk, pauseWhen } = usePane()
  const [moving, setMoving] = useState(false)
  const [noting, setNoting] = useState(false)
  const isShared = desk.book() === 'shared'
  const list: MenuList = [
    { id: 'nested', words: 'Then, when… (a rule inside)', run: () => desk.addNested(rule.id, false) },
    ...(rule.rules?.length
      ? [{ id: 'innerElse', words: 'Otherwise, inside it', run: () => desk.addNested(rule.id, true) }]
      : []),
    { id: 'otherwise', words: 'Otherwise… (when this does not run)', run: () => desk.addOtherwise(rule.id) },
    ...howOften(desk, rule),
    'line',
    { id: 'note', words: rule.note ? 'Change its note' : 'Write a note', run: () => setNoting(true) },
    { id: 'twin', words: 'Duplicate', keys: 'shift+d', run: () => desk.duplicate(rule.id) },
    { id: 'copy', words: 'Copy', keys: 'mod+c', run: () => copyClip(desk.clipOf(rule.id), text.text) },
    { id: 'up', words: 'Move up', keys: 'alt+up', run: () => desk.moveBy(rule.id, -1) },
    { id: 'down', words: 'Move down', keys: 'alt+down', run: () => desk.moveBy(rule.id, 1) },
    { id: 'move', words: 'Move to…', run: () => setMoving(true) },
    {
      id: 'shared',
      words: isShared ? 'Move to this scene' : 'Move to the shared rules',
      run: () => desk.toShared(rule.id),
    },
    ...(pauseWhen
      ? [{ id: 'pause', words: 'Pause Play when this fires', run: () => pauseWhen(rule.id) }]
      : []),
    'line',
    { id: 'delete', words: 'Delete the rule', keys: 'delete', bad: true, run: () => desk.removeRow(rule.id) },
  ]
  return (
    <>
      {(noting || rule.note !== undefined) && (
        <NoteField rule={rule} onDone={() => setNoting(false)} autoFocus={noting} />
      )}
      <div className="rb-foot">
        <Button look="main" onPress={() => desk.finish()}>
          Done
        </Button>
        <Button onPress={() => desk.turn(rule.id)}>{rule.off ? 'Turn on' : 'Turn off'}</Button>
        <MenuButton label="More for this rule" list={list} placement="top start">
          More
        </MenuButton>
      </div>
      <MoveDialog id={rule.id} isOpen={moving} onClose={() => setMoving(false)} />
    </>
  )
}
function NoteField({ rule, onDone, autoFocus }: { rule: Rule; onDone(): void; autoFocus: boolean }) {
  const { desk } = usePane()
  return (
    <div className="rb-note-field">
      <TextField
        label="Note"
        value={rule.note ?? ''}
        onChange={(text) => desk.whole.note(rule.id, text)}
        onDone={() => {
          desk.closeGap(null)
          onDone()
        }}
        autoFocus={autoFocus}
        lines={2}
      />
    </div>
  )
}
/** The same as dragging, for people who would rather choose. */
export function MoveDialog({ id, isOpen, onClose }: { id: Id; isOpen: boolean; onClose(): void }) {
  return isOpen ? <MoveForm id={id} onClose={onClose} /> : null
}
const TOP = 'top'
function MoveForm({ id, onClose }: { id: Id; onClose(): void }) {
  const { desk } = usePane()
  const rows = desk.rows()
  const sections = rows.flatMap((row) => (row.kind === 'section' ? [row] : []))
  const now = sections.find(({ items }) => items.some((row) => row.id === id))
  const [parent, setParent] = useState<string>(now?.id ?? TOP)
  const list = parent === TOP ? rows : (sections.find((each) => each.id === parent)?.items ?? [])
  const others = list.filter((row) => row.id !== id)
  const at = list.findIndex((row) => row.id === id)
  const [place, setPlace] = useState(at < 0 ? others.length + 1 : at + 1)
  const [last, setLast] = useState(false)
  const go = () => {
    const position = last ? others.length : Math.min(place - 1, others.length)
    // `to` counts places as they are before the move.
    const index = at >= 0 && position >= at ? position + 1 : position
    onClose()
    desk.moveTo(id, { parent: parent === TOP ? null : parent, index })
  }
  return (
    <Dialog
      title={`Move ${desk.nameOf(id)}`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button look="main" onPress={go}>
            Move it
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="rb-form">
        <ChoiceField
          label="Section"
          value={parent}
          onChange={setParent}
          choices={[
            { id: TOP, words: 'In no section' },
            ...sections.map((each) => ({ id: each.id, words: each.name || 'A section without a name' })),
          ]}
        />
        <NumberField
          label="Place"
          min={1}
          max={others.length + 1}
          value={place}
          onChange={setPlace}
          isDisabled={last}
        />
        <Check isSelected={last} onChange={setLast}>
          At the end
        </Check>
      </div>
    </Dialog>
  )
}
