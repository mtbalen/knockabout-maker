// What opens at the active gap: a list to pick from, a field for sums, a field for words, or a dial. The field stands
// in the sentence, where the words will be; its choices are in a box under the line. Focus stays in the field.
import {
  type Action,
  explainRule,
  type FormulaType,
  indexProject,
  isThingId,
  JUICE_PRESETS,
  newId,
  type Param,
  type Params,
  type Rule,
  type ValueDef,
} from '@knockabout/model'
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button, Icon, NumberField, OneOf, Portrait, TextField } from '../shell/ui/index.ts'
import { SoundPicker } from '../sounds/index.ts'
import { bothHalves } from './both.ts'
import { type PaneTools, usePane } from './context.ts'
import { bestForJuice, type Gap, type How, suggestJuice, type Target } from './desk.ts'
import {
  type Expr,
  formulaToText,
  readFormula,
  readWords,
  type Suggestion,
  suggestions,
  type Verdict,
  wordsToText,
} from './formula-text.ts'
import { Words } from './Pieces.tsx'
import {
  certain,
  exampleFor,
  filterGroups,
  filterOrMend,
  firstGroups,
  type GapType,
  gapGroups,
  gapType,
  isNamed,
  NEW_VALUE,
  nearestPhrases,
  newOwned,
  newValueDef,
  type Option,
  type OptionGroup,
  pickContext,
  searchPhrases,
  startFor,
  startWords,
  subjectOf,
  subjectPhrases,
  valueName,
  whyNear,
  whyNothing,
} from './phrases.ts'
import { becauseWords, entryOf, held, isThingRef, type Reading } from './sentence.ts'
import { likelyCauses, spokenWhole } from './spoken.ts'
import { withWhile } from './while.ts'
import { askWords, DIRECTIONS, directionWords } from './words.ts'

export interface GapEditorProps {
  gap: Gap
  target: Target
  children(field: ReactNode, box: ReactNode): ReactNode
}
/** Clicking in the box leaves focus in the field. */
const keepFocus = (event: { preventDefault(): void }) => event.preventDefault()

export function GapEditor({ gap, target, children }: GapEditorProps) {
  const pane = usePane()
  const { step, side } = target
  const { param } = gap
  if (gap.spot.kind === 'rule') {
    const { pace, loop } = target.rule
    if (param === 'seconds' || param === 'times') {
      const value =
        param === 'seconds'
          ? pace?.kind === 'atMostEvery'
            ? pace.seconds
            : 1
          : loop?.kind === 'repeat'
            ? loop.times
            : 1
      return (
        <SumEditor
          gap={gap}
          target={target}
          value={value}
          wants="number"
          label={param === 'seconds' ? 'At most every how many seconds' : 'How many times'}
        >
          {children}
        </SumEditor>
      )
    }
    return (
      <PickEditor gap={gap} target={target}>
        {children}
      </PickEditor>
    )
  }
  if (param === 'step' || param === 'subject' || param === 'statement')
    return (
      <PickEditor gap={gap} target={target}>
        {children}
      </PickEditor>
    )
  const spec = entryOf(step)?.params[param]
  const type: GapType = gapType(pane.reading, step, param)
  const value = held(step, param) ?? null
  const label = spec ? askWords(spec.kind) : 'what?'
  if (spec?.kind === 'text' || (spec?.kind === 'any' && type === 'text' && entryOf(step)?.id !== 'trait.set'))
    return (
      <WordsEditor gap={gap} target={target} value={value}>
        {children}
      </WordsEditor>
    )
  if (spec?.kind === 'direction')
    return (
      <SumEditor gap={gap} target={target} value={value as Expr | null} wants="number" label={label} dial>
        {children}
      </SumEditor>
    )
  if (spec?.kind === 'sound' || spec?.kind === 'music')
    return (
      <SoundPicker
        kind={spec.kind}
        value={typeof value === 'string' ? value : null}
        fieldClass="rb-field"
        onTry={(asset, files) => pane.desk.type(asset?.id ?? null, files, gap)}
        onUse={(asset, how) => pane.desk.setValue(asset.id, how)}
        onEscape={() => leave(pane, gap)}
      >
        {(field, box) => children(field, <div className="rb-box">{box}</div>)}
      </SoundPicker>
    )
  const isList =
    spec !== undefined &&
    gapGroups(pickContext(pane.reading, side, target.rule, target.parents), step, param) !== null
  if (isList)
    return (
      <PickEditor gap={gap} target={target}>
        {children}
      </PickEditor>
    )
  return (
    <SumEditor
      gap={gap}
      target={target}
      value={value as Expr | null}
      wants={type === 'text' ? 'any' : type}
      label={label}
    >
      {children}
    </SumEditor>
  )
}

// ---- Lists

const ADD_THING: Option = {
  key: 'new thing',
  text: 'Add a new Thing',
  pieces: [{ text: 'Add a new Thing' }],
  chosen: { kind: 'newThing' },
}
/** Above what is shown when nothing fits. */
const NEAREST = 'Did you mean one of these?'
const A_NEW_VALUE: Option = {
  key: 'new value',
  text: 'a new Value…',
  pieces: [{ text: 'a new Value…' }],
  chosen: { kind: 'newValue' },
}
/** "with Pickup effect" */
function juiceOption({ index }: Reading, rule: Rule, act: Action): Option {
  const text = `with ${JUICE_PRESETS[suggestJuice(index, rule, act).preset].name} effect`
  return { key: 'juice', text, pieces: [{ text }], chosen: { kind: 'juice', act: act.id } }
}
const flat = (groups: readonly OptionGroup[]) => groups.flatMap(({ options }) => options)

function PickEditor({ gap, target, children }: GapEditorProps) {
  const pane = usePane()
  const { desk, reading, askStage, pointOut, newThing } = pane
  const { step, rule, parents, side } = target
  const { param } = gap
  const isStep = param === 'step' || param === 'subject' || param === 'statement'
  const spec = isStep || gap.spot.kind === 'rule' ? undefined : entryOf(step)?.params[param]
  const isThing = spec?.kind === 'thing' || spec?.kind === 'thingType'
  /** The Things there were when a new one was asked for. */
  const before = useRef<Set<string> | null>(null)
  const [typed, setTyped] = useState('')
  const [about, setAbout] = useState<Params | null>(() => {
    if (!isStep || param === 'subject') return null
    const subject = subjectOf(step)
    return Object.keys(subject).length > 0 ? subject : null
  })
  const [at, setAt] = useState(-1)
  const [making, setMaking] = useState(false)
  /** What was chosen makes a Value that counts down, so it needs a number to begin with. */
  const [asking, setAsking] = useState<{ option: Option; how: How } | null>(null)
  // After an action, most people want another or are done. The list would push Done out of sight, so it waits too.
  const [isWaiting, setWaiting] = useState(gap.spot.kind === 'add' && gap.spot.waits === true)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const context = useMemo(() => pickContext(reading, side, rule, parents), [reading, side, rule, parents])
  const example = useMemo(() => exampleFor(context, typed), [context, typed])

  const everything = useMemo((): OptionGroup[] => {
    if (!isStep) {
      if (gap.spot.kind === 'rule')
        return (
          gapGroups({ ...context, side: 'when' }, { id: '', test: 'copy.isMoving', with: {} }, 'who') ?? []
        )
      const all = gapGroups(context, step, param) ?? []
      if (spec?.kind === 'value') return [...all, { title: '', options: [A_NEW_VALUE] }]
      return isThing && newThing && all.length === 0 ? [{ title: '', options: [ADD_THING] }] : all
    }
    if (about) return subjectPhrases(context, about)
    const last = side === 'do' && gap.spot.kind === 'add' ? rule.do.at(-1) : undefined
    const suited = last && bestForJuice(rule)?.id === last.id ? last : null
    const juicy = suited ? [{ title: '', options: [juiceOption(reading, rule, suited)] }] : []
    const causes = parents.length > 0 ? [] : likelyCauses(context)
    const likely = causes.length > 0 ? [{ title: 'Perhaps', options: causes }] : []
    return [...likely, ...juicy, ...firstGroups(context, newThing !== undefined)]
  }, [
    isStep,
    gap.spot.kind,
    context,
    step,
    param,
    about,
    newThing,
    spec,
    isThing,
    side,
    gap.spot,
    rule,
    reading,
    parents,
  ])
  const groups = useMemo((): OptionGroup[] => {
    const words = typed.trim()
    if (words === '') return everything.filter(({ options }) => options.length > 0)
    if (!isStep) {
      const exact = filterGroups(everything, words)
      const found = exact.length > 0 ? exact : filterOrMend(everything, words)
      if (spec?.kind === 'value' && !isNamed(reading, words)) {
        const own = newOwned(context, words)
        const name = own?.name ?? valueName(words)
        const text = own ? `Give ${own.thing.name} its own Value ${name}` : `Make a Value called ${name}`
        const word = entryOf(step)?.id ?? ''
        const type = /^value\.(isYes|flip)$/.test(word) ? 'yesNo' : 'number'
        const ask = type === 'number' ? startFor(name, word, step.with) : null
        const make: Option = {
          key: 'make',
          text,
          pieces: [{ text }],
          chosen: {
            kind: 'makeValue',
            def: newValueDef(name, type),
            ...(own ? { of: own.thing.id } : {}),
            say: {
              kind: 'value',
              value: { value: NEW_VALUE, ...(own ? { of: { ref: own.thing.id } } : {}) },
            },
            ...(ask === null ? {} : { ask }),
          },
        }
        return name === '' ? found : [...found, { title: '', options: [make] }]
      }
      if (isThing && exact.length === 0 && newThing) return [...found, { title: '', options: [ADD_THING] }]
      if (spec?.kind !== 'name') return found
      const isKnown = flat(everything).some(({ text }) => text === words)
      const own: Option = {
        key: 'own',
        text: `Call it “${words}”`,
        pieces: [{ text: `Call it “${words}”` }],
        chosen: { kind: 'value', value: words },
      }
      return isKnown ? found : [{ title: '', options: [own] }, ...found]
    }
    const best = about ? searchPhrases(context, words, about) : []
    const juicy = about
      ? []
      : flat(filterGroups(everything, words)).filter(({ chosen }) => chosen.kind === 'juice')
    const both = about || parents.length > 0 || certain(context, words) ? null : bothHalves(context, words)
    // Children say what their game does: "the dragon chases the knight".
    const spoken = about || parents.length > 0 || both ? [] : spokenWhole(context, words)
    // A whole rule says more than what one half of it may also mean.
    const others = both
      ? [both]
      : spoken.length > 0
        ? spoken
        : best.length > 0
          ? []
          : [
              ...juicy,
              ...(parents.length > 0
                ? searchPhrases(context, words)
                : withWhile(context, searchPhrases(context, words))),
            ]
    return best.length + others.length > 0 ? [{ title: '', options: [...best, ...others] }] : []
  }, [typed, everything, isStep, spec, about, context, reading, step, isThing, newThing, parents])
  const found = useMemo(() => flat(groups), [groups])
  const words = typed.trim()
  const why = useMemo(
    () => (isStep && found.length === 0 && words !== '' ? whyNothing(context, words) : null),
    [isStep, found, words, context],
  )
  // Slower than the search, so typing goes first.
  const lately = useDeferredValue(words)
  const near = useMemo(
    () =>
      isStep && found.length === 0 && why === null && lately !== '' ? nearestPhrases(context, lately) : [],
    [isStep, found, why, lately, context],
  )
  const isNear = found.length === 0 && near.length > 0 && lately === words
  const whyNot = useMemo(
    () => (isStep && found.length === 0 && why === null && lately !== '' ? whyNear(context, lately) : null),
    [isStep, found, why, lately, context],
  )
  const options = isNear ? near : found
  // What is only near is never taken by Enter alone: somebody has to go there.
  const active =
    words === '' || isNear ? Math.min(at, options.length - 1) : Math.max(0, Math.min(at, options.length - 1))
  const isFirst = isStep && !about && typed.trim() === ''

  const take = (option: Option | undefined, how: How) => {
    if (!option) return
    if (option.chosen.kind === 'makeValue' && option.chosen.ask !== undefined)
      return setAsking({ option, how })
    if (option.chosen.kind === 'newValue') return setMaking(true)
    if (option.chosen.kind === 'newThing') {
      before.current = new Set(reading.project.things.map(({ id }) => id))
      return newThing?.()
    }
    if (option.chosen.kind === 'already') {
      const { thing, trait } = option.chosen
      desk.putAway()
      return pane.onThing?.(thing, trait)
    }
    desk.choose(option.chosen, how)
  }
  // The Stage can answer when the gap wants a Thing.
  const wantsThing = !asking && !making && (isStep ? !about : isThing || gap.spot.kind === 'rule')
  const latest = useRef<(thing: string) => void>(() => {})
  latest.current = (thing) => {
    if (isStep) return desk.choose({ kind: 'subject', with: { who: { ref: thing } } }, 'click')
    const [plain] = flat(everything).filter(({ chosen }) => {
      if (chosen.kind !== 'value') return false
      return isThingRef(chosen.value) ? chosen.value.ref === thing : chosen.value === thing
    })
    take(plain, 'click')
  }
  // A Thing made for this gap goes into it. A phrase being typed only has to be searched for again.
  const { things } = reading.project
  useEffect(() => {
    const made = before.current && things.find(({ id }) => !before.current?.has(id))
    if (!made) return
    before.current = null
    if (!isStep) latest.current(made.id)
  }, [things, isStep])
  useEffect(() => {
    if (!wantsThing || !askStage) return
    askStage({ kind: 'thing', words: 'Click the Thing you mean', choose: (thing) => latest.current(thing) })
    return () => askStage(null)
  }, [wantsThing, askStage])
  const activeThing = options[active]?.pieces.find(({ thing }) => thing)?.thing
  useEffect(() => {
    if (!pointOut) return
    pointOut(activeThing ? [activeThing] : [])
    return () => pointOut([])
  }, [activeThing, pointOut])
  useLayoutEffect(() => {
    if (!making && !asking) field.current?.focus()
  }, [making, asking])
  useLayoutEffect(() => {
    if (active < 0) {
      if (list.current) list.current.scrollTop = 0
      return
    }
    list.current?.querySelector(`[data-at="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const move = (event: KeyboardEvent, to: number) => {
    event.preventDefault()
    setWaiting(false)
    setAt(options.length === 0 ? -1 : (to + options.length) % options.length)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const empty = event.currentTarget.value === ''
    if (event.key === 'ArrowDown') move(event, active + 1)
    else if (event.key === 'ArrowUp') move(event, active < 0 ? options.length - 1 : active - 1)
    else if (empty && active >= 0 && event.key === 'ArrowRight') move(event, active + 1)
    else if (empty && active > 0 && event.key === 'ArrowLeft') move(event, active - 1)
    else if (event.key === 'PageDown') move(event, Math.min(options.length - 1, active + 8))
    else if (event.key === 'PageUp') move(event, Math.max(0, active - 8))
    else if (event.key === 'Enter') {
      event.preventDefault()
      if (isWaiting) return desk.finish()
      take(options[active], 'enter')
    } else if (event.key === 'Backspace' && empty && about) {
      event.preventDefault()
      setAbout(null)
      setAt(-1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (typed !== '') setTyped('')
      else if (isWaiting) desk.finish()
      else leave(pane, gap)
    }
  }
  const ask = isWaiting
    ? 'what else happens?'
    : isStep
      ? side === 'when'
        ? about
          ? 'does what?'
          : 'what has to happen?'
        : about
          ? 'what happens to it?'
          : 'what happens?'
      : askWords(spec?.kind ?? 'thing')
  const size = Math.max(ask.length, typed.length, 14)

  if (asking) {
    const { chosen, text } = asking.option
    if (chosen.kind === 'makeValue')
      return children(
        <span className="rb-field-text">{isStep ? text : chosen.def.name}</span>,
        <StartQuestion
          name={chosen.def.name}
          owner={reading.index.things.get(chosen.of ?? '')?.name}
          first={chosen.ask ?? 0}
          onCancel={() => setAsking(null)}
          onStart={(start) => {
            const { ask: _, ...rest } = chosen
            desk.choose({ ...rest, def: { ...chosen.def, start } as ValueDef }, asking.how)
          }}
        />,
      )
  }
  if (making)
    return children(
      <span className="rb-field-text">a new Value</span>,
      <NewValue
        side={side}
        onCancel={() => setMaking(false)}
        onMade={(def) => {
          setMaking(false)
          const ref = { value: def.id }
          if (!isStep) return desk.setValue(ref, 'click')
          if (def.type !== 'yesNo') return desk.choose({ kind: 'subject', with: { value: ref } }, 'click')
          desk.choose(
            side === 'when'
              ? { kind: 'step', word: 'value.isYes', with: { value: ref } }
              : { kind: 'step', word: 'value.set', with: { value: ref, to: true } },
            'click',
          )
        }}
      />,
    )

  const nothing =
    typed.trim() === ''
      ? emptyWords(spec?.kind)
      : (why ??
        whyNot ??
        `Nothing matches “${typed.trim()}”.${isNear ? '' : isStep ? ` Try something like “${example}”.` : ' Try fewer letters.'}`)
  let count = 0
  return children(
    <input
      ref={field}
      className="rb-field"
      data-own-focus=""
      role="combobox"
      aria-label={ask}
      aria-expanded={!isWaiting}
      aria-autocomplete="list"
      aria-controls={`${id}list`}
      aria-describedby={`${id}help`}
      {...(options[active] ? { 'aria-activedescendant': `${id}${active}` } : {})}
      placeholder={ask}
      size={size}
      spellCheck={false}
      autoComplete="off"
      value={typed}
      onChange={(event) => {
        setTyped(event.target.value)
        setWaiting(false)
        setAt(-1)
      }}
      onClick={() => setWaiting(false)}
      onKeyDown={onKeyDown}
    />,
    isWaiting ? (
      <p id={`${id}help`} className="rb-else">
        Type or click to add another. Enter or Esc: done.
      </p>
    ) : (
      // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps focus in the field
      <div className="rb-box" onMouseDown={keepFocus}>
        <p id={`${id}help`} className="unseen">
          {isStep
            ? `Type what you mean, such as “${example}”, or choose with the arrow keys.`
            : 'Type to search, or choose with the arrow keys.'}
        </p>
        <p className="unseen" role="status">
          {typed.trim() === ''
            ? ''
            : found.length === 0
              ? `${nothing}${isNear ? ` ${NEAREST} ${options.map(({ text }) => text).join('; ')}.` : ''}`
              : `${options.length} to choose from.`}
        </p>
        {about && (
          <div className="rb-back">
            <Button
              small
              look="bare"
              onPress={() => {
                setAbout(null)
                setTyped('')
                setAt(-1)
              }}
            >
              <span className="rb-turned">
                <Icon name="right" />
              </span>
              Something else
            </Button>
          </div>
        )}
        {!isStep && <PickReason target={target} param={param} />}
        {!isStep && <StartsAt value={step.with[param]} onLeave={() => leave(pane, gap)} />}
        {found.length === 0 && <p className="rb-none">{nothing}</p>}
        <div
          ref={list}
          id={`${id}list`}
          role="listbox"
          aria-label={ask}
          className={`rb-list${isFirst || !isStep ? ' chips' : ''}`}
        >
          {(isNear ? [{ title: NEAREST, options: near }] : groups).map(({ title, options: some }, g) => (
            // biome-ignore lint/a11y/useSemanticElements: a listbox may only hold groups and options
            <div key={title || g} role="group" aria-label={title || 'Choices'}>
              {title && <div className="rb-title">{title}</div>}
              <div className="rb-options">
                {some.map((option) => {
                  const n = count++
                  return (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: the field has the keys
                    <div
                      key={option.key}
                      id={`${id}${n}`}
                      data-at={n}
                      role="option"
                      // Focus stays in the field.
                      tabIndex={-1}
                      aria-selected={n === active}
                      className="rb-option"
                      onClick={() => take(option, 'click')}
                    >
                      <Words index={reading.index} pieces={option.pieces} />
                      {option.hint && <span className="quiet rb-hint"> {option.hint}</span>}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        {found.length === 0 && isStep && newThing && !why && (
          <div className="rb-buttons">
            <Button small onPress={() => take(ADD_THING, 'click')}>
              Add a Thing
            </Button>
          </div>
        )}
      </div>
    ),
  )
}
function emptyWords(kind: string | undefined): string {
  switch (kind) {
    case 'name':
      return 'Type a name.'
    case 'control':
      return 'This game has no controls yet.'
    case 'value':
      return 'This game has no Values that fit.'
    default:
      return 'There is nothing to choose here yet.'
  }
}
/** Esc: a gap that is not in the project yet goes, and a rule being written is finished. */
function leave({ desk }: PaneTools, gap: Gap) {
  if (desk.isBuilding()) return desk.finish()
  if (gap.spot.kind === 'add') return desk.closeGap(`add:${gap.spot.side}:${gap.rule}`)
  desk.closeGap(
    gap.spot.kind === 'rule' ? `rule:${gap.rule}:${gap.param}` : `step:${gap.spot.id}:${gap.param}`,
  )
}

const NUMBER = /^\s*-?\d+(?:[.,]\d+)?\s*$/
/** "How many lives at the start?", asked where the rule is written. */
function StartQuestion(props: {
  name: string
  /** The Thing whose own Value it becomes, if it is not the whole game's. */
  owner: string | undefined
  first: number
  onCancel(): void
  onStart(start: number): void
}) {
  const [text, setText] = useState(String(props.first))
  const [shown, setShown] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  const done = () => {
    if (!NUMBER.test(text)) return setShown(true)
    props.onStart(Number(text.replace(',', '.')))
  }
  return (
    <div className="rb-box rb-form">
      <label className="rb-ask" htmlFor={id}>
        {startWords(props.name)}
      </label>
      <div className="rb-buttons">
        <input
          ref={field}
          id={id}
          className="rb-field sum"
          data-own-focus=""
          inputMode="decimal"
          autoComplete="off"
          size={6}
          value={text}
          aria-invalid={shown}
          aria-describedby={`${id}about`}
          onChange={(event) => {
            setText(event.target.value)
            setShown(false)
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              done()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              props.onCancel()
            }
          }}
        />
        <Button look="main" small onPress={done}>
          OK
        </Button>
        <Button small onPress={props.onCancel}>
          Back
        </Button>
      </div>
      <p id={`${id}about`} role="status" className={shown ? 'rb-wrong' : 'quiet small'}>
        {shown
          ? 'Type a number, such as 3.'
          : props.owner
            ? `Every ${props.owner} gets its own ${props.name}. To find it later, click ${props.owner}: it is in Details, under Values.`
            : `This makes a Value called ${props.name}. To change the number later, click ${props.name} in a rule.`}
      </p>
    </div>
  )
}
/** "Lives starts at 3", to change where the rule speaks of it. */
function StartsAt({ value, onLeave }: { value: Param | undefined; onLeave(): void }) {
  const { reading, desk } = usePane()
  const id =
    typeof value === 'object' && value !== null
      ? 'value' in value
        ? value.value
        : 'f' in value
          ? /^\[(?:[\w~-]+\.)?(v_[\w-]+)\]$/.exec(value.f)?.[1]
          : undefined
      : undefined
  const def = id === undefined ? undefined : reading.index.values.get(id)?.def
  if (def?.type !== 'number') return null
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the box keeps focus in its field, and this has one of its own
    <div
      className="rb-start"
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onLeave()
      }}
    >
      <NumberField
        label={`${def.name} starts at`}
        value={Number(def.start)}
        onChange={(start) => desk.setStart(def.id, start)}
      />
    </div>
  )
}

/** Why it says "those Crabs", and the nearest one instead. Spec 04 section 4.6. */
function PickReason({ target, param }: { target: Target; param: string }) {
  const { reading, desk } = usePane()
  const value = target.step.with[param]
  if (target.side !== 'do' || !isThingRef(value)) return null
  const { rule, step } = target
  const explained = explainRule(reading.project, rule.id, reading.index)
  const mention = explained.mentions.find(
    ({ at, ref }) => at.step === step.id && ref.ref === value.ref && ref.as === value.as,
  )
  if (!mention) return null
  const why = becauseWords(rule, reading, mention.because, explained)
  const name = reading.index.things.get(value.ref)?.name ?? 'one'
  const words: Record<string, string> = {
    those: `Picked by ${why || 'this rule'}.`,
    every: 'Nothing in this rule picks some of them, so it means every one.',
    only: 'There can only be one.',
    other: `The other one in ${why || 'this rule'}.`,
    new: 'The one this rule has just made.',
    nearest: 'The nearest to whoever is acting.',
    first: 'The one that was made first.',
  }
  return (
    <div className="rb-reason">
      <p>{words[mention.word]}</p>
      {(mention.word === 'those' || mention.word === 'every') && !value.as && (
        <Button small onPress={() => desk.part.nearest(rule.id, value)}>
          Only the {name} nearest to…
        </Button>
      )}
    </div>
  )
}

function NewValue(props: { side: 'when' | 'do'; onCancel(): void; onMade(def: ValueDef): void }) {
  const { desk, random = Math.random, reading } = usePane()
  const [type, setType] = useState<ValueDef['type']>('number')
  const [name, setName] = useState('')
  /** Null: nobody has said, so it follows the name. */
  const [own, setOwn] = useState<number | null>(null)
  const typed = name.trim()
  const first = own ?? startFor(typed, '') ?? 0
  const isTaken = [...reading.index.values.values()].some(
    ({ def, owner }) =>
      def.name === typed && !reading.index.things.has(owner) && !reading.index.groups.has(owner),
  )
  const make = () => {
    if (typed === '' || isTaken) return
    const start = type === 'number' ? first : type === 'text' ? '' : false
    const def = { id: newId('value', random), name: typed, type, start } as ValueDef
    desk.makeValue(def)
    props.onMade(def)
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only listens for Esc and Enter from the fields inside
    <div
      className="rb-box rb-form"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) make()
        if (event.key !== 'Escape') return
        event.stopPropagation()
        props.onCancel()
      }}
    >
      <OneOf
        name="Kind of Value"
        small
        value={type}
        onChange={setType}
        choices={[
          { id: 'number', words: 'A number' },
          { id: 'yesNo', words: 'Yes or no' },
          { id: 'text', words: 'Words' },
        ]}
      />
      <TextField
        label={type === 'yesNo' ? 'It is true that' : 'Its name'}
        isName
        value={name}
        onChange={setName}
        autoFocus
        maxLength={60}
        placeholder={type === 'yesNo' ? 'Supper is over' : type === 'number' ? 'Lives' : 'Player’s name'}
      />
      {type === 'number' && <NumberField label="It starts at" value={first} onChange={setOwn} />}
      {isTaken && <p className="rb-wrong">There is a Value called {typed} already.</p>}
      <div className="rb-buttons">
        <Button look="main" small onPress={make} isDisabled={typed === '' || isTaken}>
          Make it
        </Button>
        <Button small onPress={props.onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

// ---- Numbers and sums

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.', '-'] as const

function useTyping(gap: Gap, first: string, readIn: (reading: Reading, text: string) => Verdict) {
  const { desk, reading } = usePane()
  const read = useCallback((text: string) => readIn(reading, text), [readIn, reading])
  const [text, setText] = useState(first)
  const [shown, setShown] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const verdict = useMemo(() => read(text), [read, text])
  const kept = useRef(first)
  /** What makes sense is kept at once; the rest when the field is left, so that nothing is lost. */
  const change = (next: string) => {
    setText(next)
    setShown(false)
    const now = read(next)
    if (!now.ok) return
    kept.current = next
    desk.type(now.value)
  }
  const keep = () => {
    if (kept.current === text) return
    // The gap may have gone, when an undo or a choice closed it.
    if (desk.get().gap?.key !== gap.key) return
    kept.current = text
    desk.type(verdict.value)
  }
  /** With the name of a Value that is made for it. */
  const changeWith = (made: ValueDef, next: string) => {
    const { project } = reading
    const after = { ...project, values: [...project.values, made] }
    setText(next)
    setShown(false)
    kept.current = next
    const { value } = readIn({ ...reading, project: after, index: indexProject(after) }, next)
    desk.type(value, undefined, gap, made)
  }
  useLayoutEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  return { text, change, changeWith, keep, field, verdict, shown, setShown }
}

function SumEditor(
  props: GapEditorProps & { value: Expr | null; wants: FormulaType | 'any'; label: string; dial?: boolean },
) {
  const { gap, target, value, wants, label, dial, children } = props
  const pane = usePane()
  const { desk, reading, askStage } = pane
  // Only what it was when the gap opened.
  const [first] = useState(() =>
    value === null
      ? ''
      : typeof value === 'object'
        ? formulaToText(reading, value.f)
        : typeof value === 'string'
          ? JSON.stringify(value)
          : String(value),
  )
  const read = useCallback((where: Reading, text: string) => readFormula(where, text, wants), [wants])
  const typing = useTyping(gap, first, read)
  const { text, change, keep, field, verdict, shown, setShown } = typing
  const [caret, setCaret] = useState(first.length)
  const [at, setAt] = useState(-1)
  const id = useId()
  const context = useMemo(
    () => pickContext(reading, target.side, target.rule, target.parents),
    [reading, target.side, target.rule, target.parents],
  )
  const offered = useMemo(() => {
    const mentioned = new Set(context.spoken.map(({ ref }) => ref as string))
    const made = new Set(context.spoken.flatMap(({ ref, as }) => (as === 'new' ? [ref as string] : [])))
    const isWhole = /^\s*-?\d*\.?\d*\s*$/.test(text)
    return suggestions(reading, isWhole ? '' : text, isWhole ? 0 : caret, mentioned, wants, {
      other: context.spoken.some(({ as }) => as === 'other'),
      made,
    })
  }, [reading, text, caret, wants, context])
  const { list } = offered

  const done = (how: How) => {
    if (!verdict.ok) {
      setShown(true)
      return
    }
    desk.setValue(verdict.value, how)
  }
  const put = (insert: string, back = 0, from = field.current?.selectionStart ?? text.length) => {
    const input = field.current
    const end = input?.selectionEnd ?? text.length
    const next = text.slice(0, from) + insert + text.slice(end)
    change(next)
    const place = from + insert.length - back
    setCaret(place)
    setAt(-1)
    requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(place, place)
    })
  }
  const use = (suggestion: Suggestion) => {
    const isWhole = /^\s*-?\d*\.?\d*\s*$/.test(text)
    if (!isWhole) return put(suggestion.insert, suggestion.back, offered.from)
    // In place of the number that was there.
    change(suggestion.insert)
    setCaret(suggestion.insert.length - suggestion.back)
    setAt(-1)
    const place = suggestion.insert.length - suggestion.back
    requestAnimationFrame(() => field.current?.setSelectionRange(place, place))
  }

  // A place can be clicked on the Stage: both of its numbers at once.
  const params = entryOf(target.step)?.params
  const isPlace =
    gap.spot.kind === 'step' &&
    (gap.param === 'x' || gap.param === 'y') &&
    params?.x !== undefined &&
    params.y !== undefined
  const pick = useRef<(point: { x: number; y: number }) => void>(() => {})
  pick.current = (point) => desk.setPlace(point)
  useEffect(() => {
    if (!isPlace || !askStage) return
    askStage({ kind: 'point', words: 'Click the place you mean', choose: (point) => pick.current(point) })
    return () => askStage(null)
  }, [isPlace, askStage])
  const degrees = verdict.ok && typeof verdict.value === 'number' ? verdict.value : 0
  const who = target.step.with.who
  const from = isThingRef(who) && isThingId(who.ref) ? who.ref : null
  useEffect(() => {
    if (!dial || !askStage) return
    askStage({
      kind: 'direction',
      words: 'Click the way it should go',
      from,
      degrees,
      choose: (turn) => desk.setValue(turn, 'click'),
    })
    return () => askStage(null)
  }, [dial, askStage, from, degrees, desk])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const move = (to: number) => {
      event.preventDefault()
      setAt(list.length === 0 ? -1 : to >= list.length ? -1 : to < -1 ? list.length - 1 : to)
    }
    if (event.key === 'ArrowDown') move(at + 1)
    else if (event.key === 'ArrowUp') move(at - 1)
    else if (event.key === 'Enter') {
      event.preventDefault()
      const chosen = list[at]
      if (chosen) use(chosen)
      else done('enter')
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      keep()
      leave(pane, gap)
    }
  }
  return children(
    <input
      ref={field}
      className="rb-field sum"
      data-own-focus=""
      role="combobox"
      aria-label={label}
      aria-expanded={list.length > 0}
      aria-autocomplete="list"
      aria-controls={`${id}list`}
      aria-describedby={`${id}message`}
      aria-invalid={shown && !verdict.ok}
      {...(at >= 0 ? { 'aria-activedescendant': `${id}${at}` } : {})}
      placeholder={label}
      size={Math.max(text.length + 1, text === '' ? label.length : 5)}
      spellCheck={false}
      autoComplete="off"
      autoCapitalize="off"
      value={text}
      onChange={(event) => {
        change(event.target.value)
        setCaret(event.target.selectionStart ?? event.target.value.length)
        setAt(-1)
      }}
      onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
      onBlur={keep}
      onKeyDown={onKeyDown}
    />,
    // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps focus in the field
    <div className="rb-box" onMouseDown={keepFocus}>
      <Message id={`${id}message`} verdict={verdict} text={text} show={shown} />
      <StartsAt value={value} onLeave={() => leave(pane, gap)} />
      <div className="rb-sum">
        {dial ? (
          <Dial value={degrees} onChange={(turn) => desk.setValue(turn, 'click')} />
        ) : (
          (wants === 'number' || wants === 'any') && (
            <fieldset className="rb-pad" aria-label="Number pad">
              {PAD.map((key) => (
                <Button
                  key={key}
                  small
                  excludeFromTabOrder
                  onPress={() => put(key)}
                  aria-label={key === '-' ? 'minus' : key === '.' ? 'point' : key}
                >
                  {key === '-' ? '−' : key}
                </Button>
              ))}
            </fieldset>
          )
        )}
        <div className="rb-names">
          <div className="rb-title">
            {text.trim() === '' || /^[\s\d.-]*$/.test(text) ? 'Or use' : 'Names that fit'}
          </div>
          <div id={`${id}list`} role="listbox" aria-label="Names and sums" className="rb-list chips">
            {list.map((each, n) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the field has the keys
              <div
                key={each.words}
                id={`${id}${n}`}
                role="option"
                tabIndex={-1}
                aria-selected={n === at}
                className="rb-option"
                onClick={() => use(each)}
              >
                {each.thing && <ThingPortrait id={each.thing} />}
                {each.words}
                {each.hint && <span className="quiet"> {each.hint}</span>}
              </div>
            ))}
            {list.length === 0 && <div className="rb-none">No name fits what you typed.</div>}
          </div>
          {list.length === 0 && <MakeMissing typing={typing} type={wants === 'text' ? 'text' : 'number'} />}
        </div>
      </div>
      <div className="rb-buttons">
        <Button look="main" small onPress={() => done('click')}>
          Done
        </Button>
        {shown && !verdict.ok && text.trim() !== '' && (
          <Button
            small
            onPress={() => {
              keep()
              leave(pane, gap)
            }}
          >
            Leave it for now
          </Button>
        )}
      </div>
    </div>,
  )
}
/** "Make a Value called Score", for a name in a sum or in words that nothing has yet. */
function MakeMissing({ typing, type }: { typing: ReturnType<typeof useTyping>; type: 'number' | 'text' }) {
  const { reading, random = Math.random } = usePane()
  const { verdict, text, changeWith, field } = typing
  const missing = verdict.ok ? undefined : verdict.missing
  const name = missing ? valueName(missing.name) : ''
  // Half a name of something that is there wants finishing, not making.
  if (!missing || name === '' || isNamed(reading, name)) return null
  return (
    <div className="rb-buttons">
      <Button
        small
        onPress={() => {
          const made = { ...newValueDef(name, type), id: newId('value', random) } as ValueDef
          changeWith(made, text.slice(0, missing.at) + name + text.slice(missing.end))
          field.current?.focus()
        }}
      >
        Make a Value called {name}
      </Button>
    </div>
  )
}
function ThingPortrait({ id }: { id: string }) {
  const thing = usePane().reading.index.things.get(id)
  return thing ? <Portrait thing={thing} size={20} /> : null
}
/** Kind words about a mistake, with the part that is wrong pointed out. Quiet until it matters. */
function Message({ id, verdict, text, show }: { id: string; verdict: Verdict; text: string; show: boolean }) {
  if (verdict.ok || !show) return <p id={id} role="status" className="unseen" />
  const { at, end, message } = verdict
  return (
    <div id={id} role="status" className="rb-wrong">
      <p>{message}</p>
      {end > at && text.length > 0 && !(at === 0 && end >= text.length) && (
        <p className="mono" aria-hidden="true">
          {text.slice(0, at)}
          <mark>{text.slice(at, end)}</mark>
          {text.slice(end)}
        </p>
      )}
    </div>
  )
}

/** Eight ways to go, drawn on the ground of the scene. */
function Dial({ value, onChange }: { value: number; onChange(degrees: number): void }) {
  const { ground } = usePane().reading
  const turn = ((value % 360) + 360) % 360
  // On an isometric floor, east runs down and to the right.
  const point = (degrees: number, reach: number) => {
    const angle = (degrees * Math.PI) / 180
    const [x, y] = [Math.cos(angle) * reach, Math.sin(angle) * reach]
    return ground === 'isometric' ? { x: (x - y) * 0.8, y: (x + y) * 0.4 } : { x, y }
  }
  const tip = point(turn, 34)
  return (
    <fieldset className={`rb-dial ${ground}`} aria-label="Direction">
      <svg viewBox="-66 -66 132 132" aria-hidden="true">
        <polygon
          points={DIRECTIONS.map((each) => point(each, 34))
            .map(({ x, y }) => `${x},${y}`)
            .join(' ')}
        />
        <line x1="0" y1="0" x2={tip.x} y2={tip.y} />
        <circle cx={tip.x} cy={tip.y} r="5" />
      </svg>
      {DIRECTIONS.map((degrees) => {
        const { x, y } = point(degrees, 52)
        return (
          <button
            key={degrees}
            type="button"
            tabIndex={-1}
            aria-label={directionWords(degrees, ground)}
            aria-pressed={turn === degrees}
            style={{ left: `${50 + (x / 66) * 50}%`, top: `${50 + (y / 66) * 50}%` }}
            onClick={() => onChange(degrees)}
          >
            <svg
              viewBox="-8 -8 16 16"
              aria-hidden="true"
              style={{ transform: `rotate(${(Math.atan2(y, x) * 180) / Math.PI}deg)` }}
            >
              <path d="M-4 -5 4 0 -4 5" />
            </svg>
          </button>
        )
      })}
    </fieldset>
  )
}

// ---- Words

function WordsEditor({ gap, target, value, children }: GapEditorProps & { value: Param }) {
  const pane = usePane()
  const { desk, reading, previewSpeech } = pane
  // Only what it was when the gap opened.
  const [first] = useState(() => wordsToText(reading, value))
  const typing = useTyping(gap, first, readWords)
  const { text, change, keep, field, verdict, shown, setShown } = typing
  const [caret, setCaret] = useState<number | null>(null)
  const [fits, setFits] = useState<number | null>(null)
  const id = useId()
  const { step, rule } = target
  const word = entryOf(step)?.id
  const isLine = word === 'speech.say'
  const isTalk = isLine || word === 'speech.ask'
  const isChoice = gap.param.startsWith('choice')

  const done = (how: How) => {
    if (!verdict.ok) return setShown(true)
    if (isLine && 'act' in step) {
      // Nothing written: the talking is over.
      if (text === '' && how === 'enter') return desk.talk.dropLine(rule.id, step)
      desk.type(verdict.value)
      if (how === 'enter') return desk.talk.nextLine(rule.id, step)
    }
    desk.setValue(isChoice && text.trim() === '' ? null : verdict.value, how)
  }
  const context = useMemo(
    () => pickContext(reading, target.side, target.rule, target.parents),
    [reading, target.side, target.rule, target.parents],
  )
  // The name being typed after "[", else a choice of names to put in.
  const place = caret ?? text.length
  const open = text.slice(0, place).lastIndexOf('[')
  const inName = open >= 0 && text[open - 1] !== '[' && !text.slice(open, place).includes(']')
  const list = useMemo(() => {
    const part = inName ? text.slice(open + 1, place) : ''
    const mentioned = new Set(context.spoken.map(({ ref }) => ref as string))
    const found = suggestions(reading, part, part.length, mentioned, 'any', { other: false, made: new Set() })
    return found.list.filter(({ words }) => !words.includes('(')).slice(0, inName ? 12 : 6)
  }, [reading, text, inName, open, place, context])
  const put = (words: string) => {
    const from = inName ? open : (field.current?.selectionStart ?? text.length)
    const end = inName ? place : (field.current?.selectionEnd ?? text.length)
    change(`${text.slice(0, from)}[${words}]${text.slice(end)}`)
    const next = from + words.length + 2
    setCaret(next)
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(next, next)
    })
  }

  const spoken =
    verdict.ok && (typeof verdict.value === 'string' || typeof verdict.value === 'object')
      ? verdict.value
      : null
  useEffect(() => {
    if (!isTalk || !previewSpeech) return
    const who = isThingRef(step.with.who) ? step.with.who : null
    const words = (key: string) => {
      const given = key === gap.param ? spoken : step.with[key]
      return typeof given === 'string' || (typeof given === 'object' && given !== null && 'f' in given)
        ? [given]
        : []
    }
    const [said = ''] = words('text')
    previewSpeech({
      who,
      text: said,
      choices: ['choice1', 'choice2', 'choice3', 'choice4'].flatMap(words),
      onFit: setFits,
    })
  }, [isTalk, previewSpeech, step, gap.param, spoken])
  useEffect(() => () => previewSpeech?.(null), [previewSpeech])

  const label = isChoice
    ? `Choice ${gap.param.slice(6)}`
    : isLine
      ? 'Words to say'
      : word === 'speech.ask'
        ? 'What to ask'
        : 'Which words'
  return children(
    <input
      ref={field}
      className="rb-field words"
      data-own-focus=""
      aria-label={label}
      aria-describedby={`${id}message ${id}hint`}
      aria-invalid={shown && !verdict.ok}
      placeholder={label}
      size={Math.min(60, Math.max(text.length + 2, 22))}
      value={text}
      onChange={(event) => {
        change(event.target.value)
        setCaret(event.target.selectionStart)
      }}
      onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') {
          event.preventDefault()
          if (inName && list[0] && !verdict.ok) put(list[0].words)
          else done('enter')
        }
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (isLine && text === '' && 'act' in step && !desk.isBuilding())
          return desk.talk.dropLine(rule.id, step)
        keep()
        leave(pane, gap)
      }}
    />,
    // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps focus in the field
    <div className="rb-box" onMouseDown={keepFocus}>
      <Message id={`${id}message`} verdict={verdict} text={text} show={shown} />
      {fits !== null && fits < text.length && isTalk && (
        <div className="rb-wrong">
          <p>The box has no room after “…{text.slice(Math.max(0, fits - 14), fits)}”.</p>
          {isLine && 'act' in step && (
            <Button
              small
              onPress={() => {
                const cut = text.lastIndexOf(' ', fits)
                const stop = cut > 0 ? cut : fits
                const rest = readWords(reading, text.slice(stop).trim())
                change(text.slice(0, stop).trim())
                desk.part.insert(
                  rule.id,
                  step.id,
                  [{ ...step, with: { ...step.with, text: rest.value } }],
                  `split a line in ${desk.nameOf(rule.id)}`,
                )
              }}
            >
              Split into two lines
            </Button>
          )}
        </div>
      )}
      <MakeMissing typing={typing} type="number" />
      {list.length > 0 && (
        <div className="rb-names">
          <div className="rb-title">{inName ? 'Names that fit' : 'Put a Value in the words'}</div>
          <div className="rb-options">
            {list.map(({ words, thing }) => (
              <Button key={words} small excludeFromTabOrder onPress={() => put(words)}>
                {thing && <ThingPortrait id={thing} />}
                {words}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="rb-buttons">
        <Button look="main" small onPress={() => done('click')}>
          Done
        </Button>
        <span id={`${id}hint`} className="quiet small">
          {isLine ? 'Enter starts another line. ' : ''}[Score] shows the Value called Score.
        </span>
      </div>
    </div>,
  )
}
