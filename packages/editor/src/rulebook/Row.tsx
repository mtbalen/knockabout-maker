// A closed rule, a comment and a section heading. A row draws itself again only when something of its own changes.
import type { Id, Note, Rule, RuleId, Section } from '@knockabout/model'
import { type MouseEvent, memo, type ReactNode } from 'react'
import { Icon, MenuButton, type MenuList, Tape, TextField } from '../shell/ui/index.ts'
import { type PaneTools, useDeskState, usePane } from './context.ts'
import { copyClip, lastClip } from './copying.ts'
import { lostIn, lostWords } from './gone.ts'
import { capital, FoundNobody, useMark } from './marks.tsx'
import { Burst, Off, OpenFooter, Problems, RuleBody } from './OpenRule.tsx'
import type { Touches } from './overview.ts'
import { mergeTouches, touchesOf, touchWords } from './overview.ts'
import { MarkedPortrait, phraseClass, Words } from './Pieces.tsx'
import { nobodyIn, nobodyWords, type PlayMarks, type RuleMark, ranWords } from './play.ts'
import { everyRule } from './rule-edits.ts'
import { actionWords, isBlock, type Phrase, type RuleText, type StepText, whenWords } from './sentence.ts'
import { takenWords } from './taken.ts'
import { counted } from './words.ts'

/** A sentence to look at. Clicking a phrase opens the rule at it; the keyboard goes through the rule's number. */
function Say({ step, rule }: { step: StepText; rule: RuleId }) {
  const { index } = usePane().reading
  const phrase = (each: Phrase, i: number) => (
    <span
      key={`${each.gap}${i}`}
      className={`${phraseClass(each)}${each.joined ? ' joined' : ''}`}
      {...(each.gap === null ? {} : { 'data-rule': rule, 'data-part': step.id, 'data-gap': each.gap })}
    >
      <Words index={index} pieces={each.pieces} />
    </span>
  )
  return (
    <>
      {step.phrases.map(phrase)}
      {step.choices && step.choices.length > 0 && (
        <span className="rb-phrase fixed quiet">
          {step.choices.map(({ number, text }) => `${number} ${text}`).join(' · ')}
        </span>
      )}
      {step.off && <Off />}
      {step.silent && <span className="rb-off">{step.silent}</span>}
      {step.juice && (
        <span className="rb-juice-tag" data-rule={rule} data-part={step.id} data-gap="juice">
          <Burst /> {step.juice.preset}
        </span>
      )}
    </>
  )
}
function ShutLine({
  lead,
  step,
  rule,
  className,
  tells = false,
}: {
  lead: ReactNode
  step: StepText
  rule: RuleId
  className?: string
  /** Says in Play that it found nobody. */
  tells?: boolean
}) {
  return (
    <div className={`rb-line${step.off ? ' off' : ''}${className ? ` ${className}` : ''}`}>
      <span className="rb-lead">{lead}</span>
      <div className="rb-say">
        <Say step={step} rule={rule} />
        {tells && <FoundNobody rule={rule} step={step.id} />}
      </div>
      {step.often && <span className={`rb-often${step.often.many ? ' many' : ''}`}>{step.often.text}</span>}
    </div>
  )
}
export function ShutRule({
  text,
  depth = 0,
  tells = false,
}: {
  text: RuleText
  depth?: number
  tells?: boolean
}) {
  let isFirst = true
  const lead = () => {
    if (!isFirst) return 'and'
    isFirst = false
    return depth === 0 && !text.opening ? <Tape side="when" /> : ''
  }
  return (
    <>
      {text.opening && (
        <p className="rb-opening">{text.opening.replace(/^\w/, (letter) => letter.toUpperCase())}</p>
      )}
      {text.when.length === 0 && !text.opening && (
        <div className="rb-line">
          <span className="rb-lead">{lead()}</span>
          <div className="rb-say">always</div>
        </div>
      )}
      {text.when.map((part) =>
        isBlock(part) ? (
          <div key={part.id} className={part.off ? 'off' : undefined}>
            <div className="rb-line">
              <span className="rb-lead">{lead()}</span>
              <div className="rb-say">any of these{part.off && <Off />}</div>
            </div>
            <div className="rb-any">
              {part.branches.map((all, i) =>
                all.map((step, j) => (
                  <ShutLine
                    key={step.id}
                    lead={j > 0 ? 'and' : i > 0 ? 'or' : ''}
                    step={step}
                    rule={text.id}
                  />
                )),
              )}
            </div>
          </div>
        ) : (
          <ShutLine key={part.id} lead={lead()} step={part} rule={text.id} />
        ),
      )}
      {(text.pace || text.loop) && (
        <div className="rb-line">
          <span className="rb-lead">{text.pace ? 'but' : ''}</span>
          <div className="rb-say">{[text.pace, text.loop].filter(Boolean).join(', ')}</div>
        </div>
      )}
      {text.do.map((step, i) => (
        <ShutLine
          key={step.id}
          lead={i > 0 ? 'then' : depth === 0 ? <Tape side="do" /> : 'do'}
          step={step}
          rule={text.id}
          tells={tells}
        />
      ))}
      {text.rules.map((inner) => (
        <div key={inner.id} className={`rb-nested${inner.off ? ' off' : ''}`}>
          <ShutRule text={inner} depth={depth + 1} tells={tells} />
        </div>
      ))}
    </>
  )
}

function Marks({ touches }: { touches: Touches }) {
  const { index } = usePane().reading
  const list = [...touches].filter(([id]) => index.things.has(id) || index.values.has(id))
  return (
    <span className="rb-marks" title={touchWords(index, touches)}>
      {list.slice(0, 5).map(([id, touch]) => (
        <MarkedPortrait key={id} index={index} id={id} touch={touch} />
      ))}
      {list.length > 5 && <span className="quiet small">+{list.length - 5}</span>}
    </span>
  )
}

export interface RuleRowProps {
  rule: Rule
  text: RuleText
  number: number
  parent: Id | null
  index: number
  isOpen: boolean
  compact: boolean
  /** For a rule of the shared part, which is only to be read here. */
  fixed?: boolean
  isHinted: boolean
  /** Tab comes to it, because no row has had focus yet. */
  isStop: boolean
}
export const RuleRow = memo(function RuleRow(props: RuleRowProps) {
  const { rule, text, number, parent, index, isOpen, compact, fixed, isHinted, isStop } = props
  const pane = usePane()
  const { desk, play, unfinished, findings, readOnly } = pane
  const mark = useMark(play, rule.id)
  const isCurrent = useDeskState(desk, ({ current }) => current === rule.id)
  const phase = play?.phase() ?? null
  const isLit = mark?.now === true && phase !== null
  const says = nameOfRow(pane, rule, text, number, mark, isCurrent && phase !== null)
  const canOpen = !fixed && !readOnly
  const label = fixed ? undefined : says

  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (isOpen || !canOpen || window.getSelection()?.toString()) return
    const phrase = (event.target as Element).closest<HTMLElement>('[data-gap]')
    const { rule: of, part, gap } = phrase?.dataset ?? {}
    if (of && part && gap) {
      desk.openRule(rule.id, null)
      desk.openGap(of, { kind: 'step', id: part }, gap === 'op' ? 'step' : gap, false)
    } else desk.openRule(rule.id)
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the number is the way in for the keyboard
    // biome-ignore lint/a11y/useKeyWithClickEvents: the number is the way in for the keyboard
    <div
      className={[
        'rb-rule',
        isOpen && 'open',
        compact && !isOpen && 'compact',
        rule.off && 'off',
        isLit && 'lit',
        isHinted && 'hinted',
        unfinished.has(rule.id) && 'unfinished',
      ]
        .filter(Boolean)
        .join(' ')}
      data-row={fixed ? undefined : rule.id}
      data-parent={parent ?? ''}
      data-index={index}
      onClick={onClick}
    >
      {fixed ? (
        <span className="rb-number" aria-hidden="true">
          {number}
        </span>
      ) : (
        <button
          type="button"
          className="rb-number"
          data-grip=""
          data-focus={`row:${rule.id}`}
          tabIndex={isCurrent || isStop ? 0 : -1}
          data-first-focus={isCurrent || isStop || undefined}
          aria-expanded={isOpen}
          aria-label={label}
          onClick={(event) => {
            event.stopPropagation()
            if (isOpen) desk.finish()
            else if (canOpen) desk.openRule(rule.id)
          }}
          onFocus={() => {
            if (desk.get().current !== rule.id) desk.set({ current: rule.id })
            play?.ask(rule.id)
          }}
        >
          {number}
        </button>
      )}
      {isOpen ? (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser
        <div className="rb-body" role="group" aria-label={`Rule ${number}, open`}>
          <RuleBody rule={rule} text={text} depth={0} />
          <Problems rule={rule} open />
          <WhyLine rule={rule.id} mark={mark} phase={phase} />
          <OpenFooter rule={rule} text={text} />
        </div>
      ) : (
        <div className="rb-body">
          {fixed && <p className="unseen">{says}</p>}
          <div aria-hidden="true">
            {compact ? (
              <div className="rb-short">
                <span>
                  <b className="when">{/^when\b/i.test(whenWords(text)) ? 'When' : ''}</b>{' '}
                  {whenWords(text).replace(/^When /, '')}
                  {text.do.length > 0 && <b className="do"> do </b>}
                  {text.do.map(actionWords).join('; then ')}
                </span>
                {rule.off && <Off />}
                <Marks touches={touchesOf(rule)} />
              </div>
            ) : (
              <ShutRule text={text} tells={isCurrent && !fixed} />
            )}
            {!compact && rule.note && <p className="rb-note">{rule.note}</p>}
            {!compact && rule.off && <Off />}
          </div>
          {!compact &&
            !fixed &&
            (findings.has(rule.id) ||
              pane.talkProblem.has(rule.id) ||
              pane.early.has(rule.id) ||
              pane.taken.has(rule.id) ||
              isStale(pane, rule)) && <Problems rule={rule} open={false} />}
          {isCurrent && <WhyLine rule={rule.id} mark={mark} phase={phase} />}
        </div>
      )}
    </div>
  )
})
const isStale = ({ stale }: PaneTools, rule: Rule) =>
  stale.size > 0 && [...everyRule([rule])].some((each) => each.do.some(({ id }) => stale.has(id)))
function nameOfRow(
  { unfinished, reading, taken, desk }: PaneTools,
  rule: Rule,
  text: RuleText,
  number: number,
  mark: RuleMark | undefined,
  tells: boolean,
): string {
  const late = taken.get(rule.id)
  const extra = [
    rule.off && 'Off.',
    unfinished.has(rule.id) && 'Unfinished: skipped in Play.',
    unfinished.has(rule.id) &&
      lostWords(
        reading,
        lostIn(reading, rule).map(({ id }) => id),
      ),
    late && takenWords(reading.index, desk.rows(), late),
    rule.note && `Note: ${rule.note}.`,
    mark && mark.times > 0 && (mark.times === 1 ? 'Ran once.' : `Ran ${mark.times} times.`),
    ...(tells && mark ? nobodyIn(reading, text, mark) : []),
  ].filter(Boolean)
  return `Rule ${number}. ${text.text}.${extra.length > 0 ? ` ${extra.join(' ')}` : ''}`
}
/** In Play: when it last ran, or why it did not. */
function WhyLine({
  rule,
  mark,
  phase,
}: {
  rule: RuleId
  mark: RuleMark | undefined
  phase: ReturnType<PlayMarks['phase']>
}) {
  const { reading } = usePane()
  if (phase === null || !mark) return null
  // "For each Star", and there was none.
  const loop = mark.nobody?.find(({ step }) => step === rule)
  const hasRun = mark.times > 0
  // What a rule did comes first: one that worked has not failed because it is over.
  const words = hasRun
    ? [ranWords(mark), loop && `${capital(nobodyWords(reading, loop))}.`, !mark.now && mark.why]
    : [mark.why ?? ranWords(mark)]
  return (
    <p className={`rb-why-not${hasRun ? ' ran' : ''}`}>
      {[mark.waiting && `${mark.waiting}.`, ...words].filter(Boolean).join(' ')}
    </p>
  )
}

export const NoteRow = memo(function NoteRow({
  note,
  parent,
  index,
  isStop,
}: {
  isStop: boolean
  note: Note
  parent: Id | null
  index: number
}) {
  const { desk, readOnly } = usePane()
  const isCurrent = useDeskState(desk, ({ current }) => current === note.id)
  const isEditing = useDeskState(desk, ({ renaming }) => renaming === note.id)
  const done = () => {
    desk.closeGap(null)
    if (desk.get().renaming !== note.id) return
    desk.set({ renaming: null })
    // An empty comment says nothing, so it goes.
    const row = desk
      .rows()
      .flatMap((each) => (each.kind === 'section' ? each.items : [each]))
      .find(({ id }) => id === note.id)
    if (row?.kind === 'note' && row.text.trim() === '') desk.removeRow(note.id)
  }
  return (
    <div className="rb-comment" data-row={note.id} data-parent={parent ?? ''} data-index={index}>
      {isEditing ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: it only listens for Esc from the field inside
        <div
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            done()
            desk.focus(`row:${note.id}`)
          }}
        >
          <TextField
            label="Comment"
            unseenLabel
            value={note.text}
            onChange={(text) => desk.whole.note(note.id, text)}
            onDone={done}
            lines={2}
            autoFocus
          />
        </div>
      ) : (
        <button
          type="button"
          data-grip=""
          data-focus={`row:${note.id}`}
          tabIndex={isCurrent || isStop ? 0 : -1}
          data-first-focus={isCurrent || isStop || undefined}
          onFocus={() => desk.set({ current: note.id })}
          onClick={() => {
            if (!readOnly) desk.set({ renaming: note.id })
          }}
        >
          <span className="unseen">Comment: </span>
          {note.text || 'An empty comment'}
        </button>
      )}
    </div>
  )
})

export const SectionHead = memo(function SectionHead(props: {
  section: Section
  index: number
  isFolded: boolean
  isStop: boolean
  count: number
}) {
  const { section, index, isFolded, isStop, count } = props
  const { desk, readOnly } = usePane()
  const isCurrent = useDeskState(desk, ({ current }) => current === section.id)
  const isRenaming = useDeskState(desk, ({ renaming }) => renaming === section.id)
  const name = section.name || 'A section without a name'
  const clip = lastClip()
  const list: MenuList = [
    { id: 'rule', words: 'Add a rule here', keys: 'n', run: () => desk.addRule(section.id) },
    ...(clip
      ? [{ id: 'paste', words: 'Paste here', keys: 'mod+v', run: () => void desk.paste(clip, section.id) }]
      : []),
    { id: 'name', words: 'Change its name', run: () => desk.set({ renaming: section.id }) },
    {
      id: 'off',
      words: section.off ? 'Turn it on' : 'Turn it off',
      keys: 'o',
      run: () => desk.turn(section.id),
    },
    { id: 'copy', words: 'Copy', keys: 'mod+c', run: () => copyClip(desk.clipOf(section.id), name) },
    { id: 'twin', words: 'Duplicate', keys: 'shift+d', run: () => desk.duplicate(section.id) },
    { id: 'up', words: 'Move up', keys: 'alt+up', run: () => desk.moveBy(section.id, -1) },
    { id: 'down', words: 'Move down', keys: 'alt+down', run: () => desk.moveBy(section.id, 1) },
    'line',
    { id: 'open', words: 'Take the heading away, keep its rules', run: () => desk.openSection(section.id) },
    {
      id: 'delete',
      words: `Delete it and its ${counted(count, 'rule')}`,
      bad: true,
      run: () => desk.removeRow(section.id),
    },
  ]
  const toggle = () => {
    const folded = new Set(desk.get().folded)
    if (!folded.delete(section.id)) folded.add(section.id)
    desk.set({ folded })
  }
  return (
    <div
      className={`rb-section${section.off ? ' off' : ''}`}
      data-row={section.id}
      data-parent=""
      data-index={index}
    >
      {isRenaming ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: it only listens for Esc from the field inside
        <div
          className="rb-naming"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' && event.key !== 'Enter') return
            event.stopPropagation()
            desk.closeGap(`row:${section.id}`)
            desk.set({ renaming: null })
          }}
        >
          <TextField
            label="Name of the section"
            isName
            unseenLabel
            placeholder="Name of the section"
            value={section.name}
            onChange={(next) => desk.nameSection(section.id, next)}
            onDone={() => {
              desk.closeGap(null)
              if (desk.get().renaming === section.id) desk.set({ renaming: null })
            }}
            autoFocus
            maxLength={60}
          />
        </div>
      ) : (
        <h3>
          <button
            type="button"
            data-grip=""
            data-focus={`row:${section.id}`}
            aria-expanded={!isFolded}
            tabIndex={isCurrent || isStop ? 0 : -1}
            data-first-focus={isCurrent || isStop || undefined}
            onClick={toggle}
            onFocus={() => {
              if (desk.get().current !== section.id) desk.set({ current: section.id })
            }}
          >
            <span className={`rb-arrow${isFolded ? '' : ' down'}`}>
              <Icon name="right" />
            </span>
            {name}
            {section.off && <Off />}
            <span className="unseen">, {counted(count, 'rule')}</span>
          </button>
        </h3>
      )}
      {isFolded && <Marks touches={mergeTouches([...everyRule(section.items)])} />}
      <span className="rb-count" aria-hidden="true">
        {counted(count, 'rule')}
      </span>
      {!readOnly && (
        <MenuButton label={`More for ${name}`} list={list} look="bare" small placement="bottom end" />
      )}
    </div>
  )
})
