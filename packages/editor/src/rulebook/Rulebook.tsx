// The Rulebook: spec 04 section 4. It reads the project through the shell's hooks and changes it through desk.ts.
import type { Id, Rule, RuleId } from '@knockabout/model'
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { walkerOf } from '../looks/walk-section.ts'
import {
  Button,
  ChoiceField,
  Icon,
  isTyping,
  MenuButton,
  type Shortcut,
  useBench,
  useProject,
  useShortcuts,
  useView,
} from '../shell/ui/index.ts'
import { type Clip, standIns } from './clipboard.ts'
import { PaneProvider, type PaneTools, type RulebookProps, useDeskState, usePane } from './context.ts'
import { lastClip, putClip, takeClip } from './copying.ts'
import { createDesk, type Desk, type DeskTools } from './desk.ts'
import { useRowDrag } from './dragging.ts'
import { goneNames, lostIn } from './gone.ts'
import { Head } from './Head.tsx'
import { useMark } from './marks.tsx'
import {
  createFindingLists,
  isFiltering,
  NO_FILTER,
  nobodyThere,
  passes,
  talkProblems,
  tooSoon,
  touchOf,
} from './overview.ts'
import { startFor } from './phrases.ts'
import type { PlayMarks } from './play.ts'
import { NoteRow, RuleRow, SectionHead } from './Row.tsx'
import { bookOf, everyRule, findRow, numbersIn, type Row } from './rule-edits.ts'
import { createReader, groundOf, isCondition, type Reading, type RuleText } from './sentence.ts'
import { writtenOnce } from './stale.ts'
import { takenFirst } from './taken.ts'
import { counted } from './words.ts'
import './rulebook.css'

const EMPTY: readonly Row[] = []

export function Rulebook(props: RulebookProps) {
  const { bench, session, announce, tell } = useBench()
  const project = useProject((state) => state.committed)
  const checked = useProject((state) => state.checked)
  const readOnly = useProject((state) => state.readOnly)
  const scene = useView((view) => view.scene)
  const tools = useRef<DeskTools>({ random: Math.random, announce })
  tools.current = {
    random: props.random ?? Math.random,
    announce,
    ...(props.bringSound ? { bringSound: props.bringSound } : {}),
    ...(props.previewJuice ? { previewJuice: props.previewJuice } : {}),
  }
  const [desk, setDesk] = useState(() => createDesk(bench, () => tools.current))
  // A desk that was put away, as React does when it checks effects in development, is made again.
  const isGone = useRef(false)
  useEffect(() => {
    if (isGone.current) {
      isGone.current = false
      setDesk(createDesk(bench, () => tools.current))
    }
    return () => {
      isGone.current = true
      desk.destroy()
    }
  }, [bench, desk])

  const editShared = useDeskState(desk, (state) => state.editShared)
  const follow = useDeskState(desk, (state) => state.follow)
  const lately = useDeskState(desk, (state) => state.made)
  useFollow(desk, props.play, scene)
  const book = editShared ? 'shared' : (follow ?? scene)
  const { index } = checked
  const names = goneNames(bench.project)
  const gone = useSyncExternalStore(names.subscribe, names.get)
  const reading = useMemo(
    (): Reading => ({ project, index, book, ground: groundOf(project, book), gone }),
    [project, index, book, gone],
  )
  const lists = useMemo(createFindingLists, [])
  const rows = bookOf(project, book)?.items ?? EMPTY
  // What was deleted on another day may still be in a version that the store keeps.
  useEffect(() => {
    if (!session || checked.unfinished.size === 0) return
    const lost = [...everyRule(rows)]
      .filter(({ id }) => checked.unfinished.has(id))
      .flatMap((rule) => lostIn(reading, rule).map(({ id }) => id))
    names.search(lost, session).catch(() => {})
  }, [session, checked, rows, reading, names])
  const numbers = useMemo(() => numbersIn(rows), [rows])
  const { askStage, pointOut, previewSpeech, play, pauseWhen, onValue, onThing, newThing, extra, random } =
    props
  // After Undo there is nothing to show any more.
  const isStill =
    lately && index.things.get(lately.thing)?.traits.some((each) => each.on && each.type === lately.trait)
  const made = isStill ? lately : null
  const pane = useMemo(
    (): PaneTools => ({
      desk,
      reading,
      numbers,
      findings: lists(checked.findings),
      unfinished: checked.unfinished,
      talkProblem: new Map([...talkProblems(index), ...nobodyThere(index)]),
      stale: writtenOnce(index),
      taken: takenFirst(index, rows, (id) => checked.unfinished.has(id)),
      early: tooSoon(index, (name) => startFor(name, 'value.take') ?? 0),
      readOnly,
      ...(askStage ? { askStage } : {}),
      ...(pointOut ? { pointOut } : {}),
      ...(previewSpeech ? { previewSpeech } : {}),
      ...(play ? { play } : {}),
      ...(pauseWhen ? { pauseWhen } : {}),
      ...(onValue ? { onValue } : {}),
      ...(newThing ? { newThing } : {}),
      ...(onThing ? { onThing } : {}),
      ...(random ? { random } : {}),
      extra,
    }),
    [
      desk,
      reading,
      numbers,
      rows,
      lists,
      checked,
      index,
      readOnly,
      askStage,
      pointOut,
      previewSpeech,
      play,
      pauseWhen,
      onValue,
      onThing,
      newThing,
      extra,
      random,
    ],
  )
  const root = useRef<HTMLElement>(null)
  // Each scene's rules are where they were when they were last seen.
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const list = root.current?.querySelector('.rb-rules')
    if (!list) return
    list.scrollTop = tops.current.get(book) ?? 0
    const keep = () => void tops.current.set(book, list.scrollTop)
    list.addEventListener('scroll', keep)
    return () => list.removeEventListener('scroll', keep)
  }, [book])

  // Focus follows the work: a gap takes it by itself, and everything else is found by its name.
  const focus = useDeskState(desk, (state) => state.focus)
  /** Focus is on its way back here, so what is pasted meanwhile is meant for here. */
  const isReturning = useRef(false)
  useLayoutEffect(() => {
    if (!focus) return
    const all = root.current?.querySelectorAll<HTMLElement>('[data-focus]') ?? []
    const named = (name: string) => [...all].find((each) => each.dataset.focus === name)
    const found =
      focus.name === 'first rule'
        ? ([...all].find((each) => each.matches('.rb-rule [data-focus^="row:"]')) ?? named('every rule'))
        : named(focus.name)
    found?.focus()
    found?.closest('[data-row]')?.scrollIntoView({ block: 'nearest' })
    // A list or menu that closes gives focus back to its button, and that may have gone with the change.
    isReturning.current = true
    const again = setTimeout(() => {
      isReturning.current = false
      if (document.activeElement === document.body) found?.focus()
    }, 60)
    return () => {
      isReturning.current = false
      clearTimeout(again)
    }
  }, [focus])

  const { showAbout } = props
  const wanted = showAbout?.id
  const asked = showAbout?.ask
  useEffect(() => {
    if (wanted !== undefined && asked !== undefined) desk.showAbout(wanted)
  }, [desk, wanted, asked])

  // The active gap is seen with its choices: the box if there is room for it, and always the line it belongs to.
  const gapKey = useDeskState(desk, (state) => state.gap?.key)
  useLayoutEffect(() => {
    if (gapKey === undefined) return
    const box = root.current?.querySelector('.rb-rule.open .rb-box')
    box?.scrollIntoView({ block: 'nearest' })
    box?.closest('.rb-line')?.querySelector('.rb-say')?.scrollIntoView({ block: 'nearest' })
  }, [gapKey])

  // The bench's selection and the row that has focus are the same thing.
  const current = useDeskState(desk, (state) => state.current)
  const selection = useView((view) => view.selection)
  const chosen = selection.kind === 'rules' ? (selection.ids[0] ?? null) : null
  useEffect(() => {
    const now = bench.view.get().selection
    if (current === null || (now.kind === 'rules' && now.ids[0] === current)) return
    if (root.current?.contains(document.activeElement))
      bench.view.set({ selection: { kind: 'rules', ids: [current] } })
  }, [current, bench])
  useEffect(() => {
    if (chosen === null || chosen === desk.get().current) return
    if (!findRow(desk.rows(), chosen)) return
    desk.set({ current: chosen })
    root.current?.querySelector(`[data-row="${CSS.escape(chosen)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [chosen, desk])

  /** The row and the part of a rule that a key or a copy is about. */
  const about = (target: EventTarget | null) => {
    const element = target instanceof Element ? target : null
    const part = element?.closest<HTMLElement>('[data-step]')?.dataset
    const row = element?.closest<HTMLElement>('[data-row]')?.dataset.row ?? desk.get().current
    const rule = part?.rule
      ? desk.targetOf({ rule: part.rule, spot: { kind: 'step', id: part.step ?? '' }, param: 'step', key: 0 })
      : null
    return {
      row: row && findRow(desk.rows(), row) ? row : null,
      rule: part?.rule ?? null,
      step: rule?.step ?? null,
    }
  }
  const shortcut = (
    keys: string,
    words: string,
    run: (where: ReturnType<typeof about>) => unknown,
  ): Shortcut => ({
    keys,
    words,
    run(event) {
      if (desk.get().gap && isTyping(event.target)) return false
      return run(about(event.target))
    },
  })
  useShortcuts('rulebook', [
    ...(readOnly
      ? []
      : [
          shortcut('n', 'Add a rule', ({ row }) => desk.addRule(row)),
          shortcut('shift+d', 'Duplicate', ({ row, rule, step }) =>
            rule && step ? desk.part.duplicate(rule, step) : row ? desk.duplicate(row) : false,
          ),
          shortcut('delete', 'Delete', ({ row, rule, step }) =>
            rule && step ? desk.part.remove(rule, step) : row ? desk.removeRow(row) : false,
          ),
          shortcut('o', 'Turn on or off', ({ row, rule, step }) =>
            rule && step ? desk.part.turn(rule, step) : row ? desk.turn(row) : false,
          ),
          shortcut('!', 'Say the opposite', ({ rule, step }) =>
            rule && step && isCondition(step) ? desk.part.negate(rule, step) : false,
          ),
          shortcut('j', 'Add an effect', ({ rule, step }) => {
            if (!rule || !step || isCondition(step) || !step.act) return false
            if (step.juice) desk.openGap(rule, { kind: 'step', id: step.id }, 'juice', false)
            else desk.juice.add(rule, step)
            return true
          }),
          shortcut('alt+up', 'Move up', ({ row, rule, step }) =>
            rule && step ? desk.part.move(rule, step, -1) : row ? desk.moveBy(row, -1) : false,
          ),
          shortcut('alt+down', 'Move down', ({ row, rule, step }) =>
            rule && step ? desk.part.move(rule, step, 1) : row ? desk.moveBy(row, 1) : false,
          ),
        ]),
    shortcut('f', 'Find a rule', () => root.current?.querySelector<HTMLElement>('.rb-search input')?.focus()),
    shortcut('esc', 'Finish the rule', () => {
      const { open, gap, filter } = desk.get()
      if (open !== null)
        return gap
          ? desk.closeGap(gap.param === 'juice' && gap.spot.kind === 'step' ? `juice:${gap.spot.id}` : null)
          : desk.finish()
      if (isFiltering(filter)) return desk.set({ filter: NO_FILTER })
      return false
    }),
  ])

  useEffect(() => {
    const element = root.current
    if (!element) return
    // Firefox sends these to the page, not to the button that has focus. So the page is listened to, and focus decides.
    const focused = () => {
      const at = document.activeElement
      if (at === document.body && isReturning.current) return element
      return at && element.contains(at) && !isTyping(at) ? at : null
    }
    const copy = (event: ClipboardEvent, cut = false) => {
      const at = focused()
      if (!at || window.getSelection()?.toString()) return
      const { row, rule, step } = about(at)
      const id = rule && step ? step.id : row
      const clip = id === null ? null : desk.clipOf(id)
      if (!clip || !id) return
      const says = [...(element.querySelectorAll<HTMLElement>('[data-focus]') ?? [])].find(
        (each) => each.dataset.focus === `row:${id}`,
      )
      putClip(
        event,
        clip,
        says?.getAttribute('aria-label')?.replace(/^Rule \d+\. /, '') ?? says?.textContent ?? '',
      )
      if (!cut) return announce('Copied.')
      if (rule && step) desk.part.remove(rule, step)
      else desk.removeRow(id)
    }
    const onCopy = (event: ClipboardEvent) => copy(event)
    const onCut = (event: ClipboardEvent) => copy(event, !bench.project.get().readOnly)
    const onPaste = (event: ClipboardEvent) => {
      const at = focused()
      if (!at || event.defaultPrevented || bench.project.get().readOnly) return
      const clip = takeClip(event)
      if (!clip) return
      event.preventDefault()
      if (!desk.paste(clip, about(at).row)) tell('That could not be pasted here.', { bad: true })
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCut)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCut)
      document.removeEventListener('paste', onPaste)
    }
  })

  return (
    <PaneProvider value={pane}>
      <section
        ref={root}
        className="rulebook"
        data-pane="rulebook"
        aria-label={editShared ? 'Shared rules' : 'Rulebook'}
      >
        <RuleList rows={rows} />
        <div className="rb-bottom">
          {!readOnly && (
            <Button data-focus="new" data-first-focus onPress={() => desk.addRule()}>
              + Rule
            </Button>
          )}
          <PasteButton />
          {made ? (
            <span className="rb-made push">
              {made.words}
              {onThing && (
                <Button small onPress={() => onThing(made.thing, made.trait)}>
                  Show
                </Button>
              )}
            </span>
          ) : (
            <span className="quiet small push">Rules run from top to bottom</span>
          )}
        </div>
      </section>
    </PaneProvider>
  )
}
const nobody = () => () => {}
/** While the game is in another scene, the Rulebook shows that one's rules, until the maker goes somewhere by hand. */
function useFollow(desk: Desk, play: PlayMarks | undefined, scene: Id) {
  const at = useSyncExternalStore(play?.subscribe ?? nobody, () =>
    play?.phase() ? (play.scene?.() ?? null) : null,
  )
  const isOpen = useDeskState(desk, ({ open }) => open !== null)
  /** Where the bench was when the game began. */
  const from = useRef<Id | null>(null)
  useEffect(() => {
    if (at === null || !desk.hasScene(at)) {
      from.current = null
      desk.follow(null)
      return
    }
    from.current ??= scene
    if (from.current !== scene) desk.follow(null)
    // A rule that is being written is not taken away.
    else if (!isOpen) desk.follow(at === scene ? null : at)
  }, [desk, at, scene, isOpen])
}
function PasteButton() {
  const { desk, readOnly } = usePane()
  // Read again whenever the rows are: after a copy, at the next change.
  useDeskState(desk, ({ focus }) => focus)
  const clip = lastClip()
  if (!clip || readOnly) return null
  return (
    <Button look="bare" onPress={() => desk.paste(clip)}>
      Paste
    </Button>
  )
}

/** The rule above another in the same list, for the words of "otherwise". */
const aboveIn = (rows: readonly Row[], at: number): Rule | null => {
  const row = rows[at - 1]
  return row?.kind === 'rule' ? row : row?.kind === 'note' ? aboveIn(rows, at - 1) : null
}

function RuleList({ rows }: { rows: readonly Row[] }) {
  const pane = usePane()
  const { desk, reading, numbers, play, unfinished, readOnly } = pane
  const { index, project, book } = reading
  const [reader] = useState(createReader)
  const [sharedReader] = useState(createReader)
  const filter = useDeskState(desk, (state) => state.filter)
  const compact = useDeskState(desk, (state) => state.compact)
  const folded = useDeskState(desk, (state) => state.folded)
  const open = useDeskState(desk, (state) => state.open)
  const hint = useDeskState(desk, (state) => state.hint)
  const current = useDeskState(desk, (state) => state.current)
  const [isSharedShown, showShared] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const { drop, handlers } = useRowDrag(list, desk, !readOnly)

  const texts = useMemo(() => {
    const out = new Map<RuleId, RuleText>()
    const visit = (some: readonly Row[]) => {
      some.forEach((row, i) => {
        if (row.kind === 'section') visit(row.items)
        if (row.kind === 'rule') out.set(row.id, reader.read(reading, row, aboveIn(some, i)))
      })
    }
    visit(rows)
    return out
  }, [rows, reading, reader])
  const scene = index.scenes.get(book)
  const sharedRows = scene ? project.sharedRules.items : EMPTY
  const areUsed = scene?.useSharedRules !== false
  const sharedCount = useMemo(() => rulesIn(sharedRows).length, [sharedRows])
  const asShared = useMemo(
    (): Reading => ({ ...reading, book: 'shared', ground: groundOf(project, 'shared') }),
    [reading, project],
  )
  const sharedTexts = useMemo(() => {
    const out = new Map<RuleId, RuleText>()
    const visit = (some: readonly Row[]) => {
      some.forEach((row, i) => {
        if (row.kind === 'section') visit(row.items)
        if (row.kind === 'rule') out.set(row.id, sharedReader.read(asShared, row, aboveIn(some, i)))
      })
    }
    visit(sharedRows)
    return out
  }, [sharedRows, asShared, sharedReader])
  useLayoutEffect(() => desk.meet(rows), [rows, desk])
  // Rules that only came with a Thing are nobody's first rule yet, unless somebody has opened them.
  const isUnwritten = (some: readonly Row[]) =>
    some.every((row) => walkerOf(row) !== null && folded.has(row.id))
  const isFirst =
    isUnwritten(rows) && (!areUsed || sharedCount === 0 || sharedRows.every((row) => walkerOf(row) !== null))
  const own = useMemo(() => rulesIn(rows), [rows])
  // What the chips, the search and Details count: the scene's own rules, and the shared ones if it uses them.
  const all = useMemo(() => (areUsed ? [...rulesIn(sharedRows), ...own] : own), [own, sharedRows, areUsed])
  const visible = useMemo(() => {
    if (!isFiltering(filter)) return null
    const facts = {
      index,
      textOf: (rule: Rule) => {
        const text = texts.get(rule.id) ?? sharedTexts.get(rule.id)
        return `${text?.text ?? ''} ${[...everyRule([rule])].map(({ note }) => note ?? '').join(' ')}`
      },
      isUnfinished: (rule: Rule) => [...everyRule([rule])].some(({ id }) => unfinished.has(id)),
      hasFired: (rule: Rule) => (play?.mark(rule.id)?.times ?? 0) > 0,
    }
    const out = new Set<Id>()
    const visit = (some: readonly Row[], name: string, off: boolean) => {
      for (const row of some) {
        if (row.kind === 'section') visit(row.items, row.name, row.off === true)
        else if (
          row.kind === 'rule'
            ? row.id === open || passes(filter, row, name, off, facts)
            : noteFits(row.text, filter)
        )
          out.add(row.id)
      }
    }
    visit(rows, '', false)
    if (areUsed) visit(sharedRows, '', false)
    return out
  }, [filter, index, texts, sharedTexts, unfinished, play, rows, sharedRows, areUsed, open])
  const shown = visible ? all.filter(({ id }) => visible.has(id)).length : all.length

  // Tab always has a row to come to: the first, until one has had focus.
  const first = rows[0]?.id
  const isStop = (id: Id) => current === null && id === first
  useEffect(() => {
    if (current !== null && !findRow(rows, current)) desk.set({ current: null })
  }, [current, rows, desk])

  const draw = (some: readonly Row[], parent: Id | null) => {
    const out: ReactNode[] = []
    let hidden = 0
    const tellHidden = () => {
      if (hidden > 0)
        out.push(
          <p key={`hidden ${parent} ${out.length}`} className="rb-hidden">
            {counted(hidden, 'rule')} hidden
          </p>,
        )
      hidden = 0
    }
    some.forEach((row, i) => {
      if (row.kind === 'section') {
        const inner = visible ? row.items.some(({ id }) => visible.has(id)) : true
        const count = row.items.filter(({ kind }) => kind === 'rule').length
        if (!inner) {
          hidden += count
          return
        }
        tellHidden()
        const isFolded = folded.has(row.id) && !visible
        out.push(
          <SectionHead
            key={row.id}
            isStop={isStop(row.id)}
            section={row}
            index={i}
            isFolded={isFolded}
            count={count}
          />,
          ...(isFolded ? [] : draw(row.items, row.id)),
        )
        if (!isFolded && row.items.length === 0)
          out.push(
            <p key={`${row.id} empty`} className="rb-hidden">
              Nothing in here yet
            </p>,
          )
        return
      }
      if (visible && !visible.has(row.id)) {
        if (row.kind === 'rule') hidden++
        return
      }
      tellHidden()
      if (row.kind === 'note') {
        out.push(<NoteRow key={row.id} isStop={isStop(row.id)} note={row} parent={parent} index={i} />)
        return
      }
      const text = texts.get(row.id)
      if (!text) return
      out.push(
        <RuleRow
          key={row.id}
          isStop={isStop(row.id)}
          rule={row}
          text={text}
          number={numbers.get(row.id) ?? 0}
          parent={parent}
          index={i}
          isOpen={open === row.id}
          compact={compact}
          isHinted={hint !== null && touchOf(index, row, hint) !== null}
        />,
      )
    })
    tellHidden()
    return out
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (event.altKey || event.ctrlKey || event.metaKey || !target.dataset.focus?.startsWith('row:')) return
    const stops = [...(list.current?.querySelectorAll<HTMLElement>('[data-focus^="row:"]') ?? [])]
    const at = stops.indexOf(target)
    const to = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: stops.length - 1,
      PageDown: Math.min(at + 10, stops.length - 1),
      PageUp: Math.max(at - 10, 0),
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    stops[to]?.focus()
  }
  return (
    <>
      <Head rules={all} shown={shown} />
      <Unmatched />
      <div className="rb-middle">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrows move between the rows inside, which are buttons */}
        <div ref={list} className={`rb-rules${drop ? ' dragging' : ''}`} onKeyDown={onKeyDown} {...handlers}>
          {sharedRows.length > 0 &&
            (!visible || (areUsed && rulesIn(sharedRows).some(({ id }) => visible.has(id)))) && (
              <SharedRules
                texts={sharedTexts}
                visible={visible}
                compact={compact}
                hint={hint}
                isShown={isSharedShown}
                onShow={showShared}
              />
            )}
          {draw(rows, null)}
          {isFirst && (rows.length === 0 || !visible) ? (
            <FirstRule brought={areUsed ? [...sharedRows, ...rows] : rows} />
          ) : (
            rows.length === 0 && (
              <OnlyShared
                count={sharedCount}
                onShow={
                  isSharedShown || visible
                    ? null
                    : () => {
                        showShared(true)
                        // The button goes, and the heading that it opened takes its place.
                        list.current?.querySelector<HTMLElement>('.rb-shared button')?.focus()
                      }
                }
              />
            )
          )}
          {drop && <div className={`rb-drop${drop.inside ? ' inside' : ''}`} style={{ top: drop.top }} />}
        </div>
        {own.length > 0 && <RuleMap rows={rows} hint={hint ?? filter.about[0]?.id ?? null} />}
      </div>
    </>
  )
}
const rulesIn = (rows: readonly Row[]): Rule[] =>
  rows.flatMap((row) => (row.kind === 'section' ? row.items : [row])).filter((row) => row.kind === 'rule')
const noteFits = (
  text: string,
  { about, states, words }: { about: readonly unknown[]; states: readonly unknown[]; words: string },
) =>
  about.length === 0 &&
  states.length === 0 &&
  words
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word))

/** `brought`: rows that came with a picture that walks. Then it is not true that there is no rule. */
function FirstRule({ brought }: { brought: readonly Row[] }) {
  const { desk, readOnly } = usePane()
  const names = useProject(({ project }) =>
    project.things
      .filter(({ id }) => brought.some((row) => walkerOf(row) === id))
      .map(({ name }) => name)
      .join('\n'),
  )
  const walkers = names && new Intl.ListFormat('en-GB').format(names.split('\n'))
  return (
    <div className="rb-first">
      {walkers !== '' && (
        <p>
          The rules above came with {walkers}, and show the walking. Click their heading to see how they are
          made.
        </p>
      )}
      <p>
        Rules make your game do things. Each one says <b className="when">when</b> something happens and what
        to <b className="do">do</b> about it.
      </p>
      {!readOnly && (
        <Button look="main" onPress={() => desk.addRule(null)}>
          {walkers === '' ? 'Write the first rule' : 'Write a rule of your own'}
        </Button>
      )}
    </div>
  )
}

/** Instead of the first rule: the game has rules, but this scene has none of its own. */
function OnlyShared({ count, onShow }: { count: number; onShow: (() => void) | null }) {
  return (
    <div className="rb-first">
      <p>
        This scene has no rules of its own.{' '}
        {count === 1 ? '1 shared rule works here.' : `${count} shared rules work here.`}
      </p>
      {onShow && (
        <Button onPress={onShow}>{count === 1 ? 'Show the shared rule' : 'Show the shared rules'}</Button>
      )}
    </div>
  )
}

/** They run first in every scene, so every scene shows them, to be read. */
function SharedRules(props: {
  texts: ReadonlyMap<RuleId, RuleText>
  visible: ReadonlySet<Id> | null
  compact: boolean
  hint: Id | null
  isShown: boolean
  onShow(shown: boolean): void
}) {
  const { texts, visible, compact, hint, isShown, onShow } = props
  const { desk, reading, readOnly, play } = usePane()
  const { project, index, book } = reading
  const scene = index.scenes.get(book)
  const rows = project.sharedRules.items
  const rules = useMemo(() => rulesIn(rows), [rows])
  const numbers = useMemo(() => numbersIn(rows), [rows])
  const isUsed = scene?.useSharedRules !== false
  // Folded, they still show which of them this Play has run.
  const ran = useSyncExternalStore(play?.subscribe ?? nobody, () =>
    play?.phase() && isUsed && !isShown && !visible
      ? rules.flatMap(({ id }) => (play.mark(id)?.times ? [id] : [])).join(' ')
      : '',
  )
  const ranIds = useMemo(() => new Set(ran.split(' ')), [ran])
  const isOpen = isShown || visible !== null
  const has = (id: Id) => (visible ? visible.has(id) : isShown || ranIds.has(id))
  const draw = (some: readonly Row[]): ReactNode[] =>
    some.map((row, i) => {
      if (row.kind === 'section') {
        if (!row.items.some(({ id }) => has(id)) && !(isShown && !visible)) return null
        return (
          <div key={row.id} className={row.off ? 'off' : undefined}>
            {isOpen && (
              <h4 className="rb-shared-part">
                {row.name || 'A section without a name'}
                {row.off && <span className="rb-off"> Off</span>}
              </h4>
            )}
            {draw(row.items)}
          </div>
        )
      }
      if (!has(row.id)) return null
      if (row.kind === 'note')
        return (
          <p key={row.id} className="rb-comment fixed">
            <span className="unseen">Comment: </span>
            {row.text}
          </p>
        )
      const text = texts.get(row.id)
      return (
        text && (
          <RuleRow
            key={row.id}
            fixed
            isStop={false}
            rule={row}
            text={text}
            number={numbers.get(row.id) ?? 0}
            parent={null}
            index={i}
            isOpen={false}
            compact={compact || !isOpen}
            isHinted={hint !== null && touchOf(index, row, hint) !== null}
          />
        )
      )
    })
  const count = visible ? rules.filter(({ id }) => visible.has(id)).length : rules.length
  return (
    <div className="rb-shared">
      <div className="rb-section">
        <h3>
          <button
            type="button"
            aria-expanded={isOpen}
            disabled={visible !== null}
            onClick={() => onShow(!isShown)}
          >
            <span className={`rb-arrow${isOpen ? ' down' : ''}`}>
              <Icon name="right" />
            </span>
            Shared rules
            {!isUsed && <span className="rb-off"> Not used here</span>}
          </button>
        </h3>
        <span className="rb-count">{counted(count, 'rule')}</span>
        {!readOnly && scene && (
          <MenuButton
            label="More for Shared rules"
            look="bare"
            small
            placement="bottom end"
            list={[
              {
                id: 'edit',
                words: 'Change them',
                run: () => {
                  desk.finish(false)
                  desk.set({ editShared: true, current: null })
                },
              },
              {
                id: 'use',
                words: isUsed ? 'Leave them out of this scene' : 'Use them in this scene',
                run: () => desk.shareRules(scene.id, !isUsed),
              },
            ]}
          />
        )}
      </div>
      {isShown && !visible && <p className="rb-hidden">These run first, in every scene that uses them.</p>}
      {draw(rows)}
    </div>
  )
}

/** "2 names need a match: Gate, Key" */
function Unmatched() {
  const { desk, reading } = usePane()
  const unmatched = useDeskState(desk, (state) => state.unmatched)
  if (!unmatched) return null
  const { names } = unmatched
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser
    <div className="rb-unmatched" role="group" aria-label="Names that need a match">
      <p role="status" data-focus="unmatched" tabIndex={-1}>
        {names.length === 1 ? '1 name needs' : `${names.length} names need`} a match:{' '}
        {names.map(({ name }) => name).join(', ')}
      </p>
      {names.map((name: Clip['names'][number]) => {
        const all = standIns(reading.project, name)
        return (
          <ChoiceField
            key={name.id}
            label={name.name}
            value={null}
            placeholder={all.length > 0 ? 'Use…' : 'Nothing like it here'}
            isDisabled={all.length === 0}
            onChange={(id: string) => desk.match(name.id, id)}
            choices={all.map(({ id, name: words, of }) => ({ id, words: of ? `${of}: ${words}` : words }))}
          />
        )
      })}
      <Button small onPress={() => desk.set({ unmatched: null })}>
        Later
      </Button>
    </div>
  )
}

/** One tick for each rule, beside the scrollbar. The keyboard has search and the arrows, so it is for the mouse only. */
const RuleMap = memo(function RuleMap({ rows, hint }: { rows: readonly Row[]; hint: Id | null }) {
  const { desk, reading, unfinished, play } = usePane()
  const tick = (rule: Rule, off: boolean) => (
    <Tick
      key={rule.id}
      rule={rule}
      off={off}
      isUnfinished={unfinished.has(rule.id)}
      isLong={hint !== null && touchOf(reading.index, rule, hint) !== null}
      play={play}
    />
  )
  return (
    <div
      className="rb-map"
      aria-hidden="true"
      onClick={(event) => {
        const id = (event.target as HTMLElement).dataset.tick
        if (id) desk.goTo(id)
      }}
    >
      {rows.map((row) =>
        row.kind === 'section' ? (
          <div key={row.id} className="rb-map-section">
            {row.items.map(
              (inner) => inner.kind === 'rule' && tick(inner, inner.off === true || row.off === true),
            )}
          </div>
        ) : (
          row.kind === 'rule' && tick(row, row.off === true)
        ),
      )}
    </div>
  )
})
function Tick(props: {
  rule: Rule
  off: boolean
  isUnfinished: boolean
  isLong: boolean
  play: PlayMarks | undefined
}) {
  const mark = useMark(props.play, props.rule.id)
  const lit = mark?.now && props.play?.phase()
  const names = [
    'rb-tick',
    props.off && 'off',
    props.isUnfinished && 'unfinished',
    props.isLong && 'long',
    lit && 'lit',
  ]
  return <i data-tick={props.rule.id} className={names.filter(Boolean).join(' ')} />
}
