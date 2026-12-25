// Above the rules: search, filters, and one portrait for each Thing with its number of rules. Spec 04 section 4.2.
import { type Id, isThingId, type Rule, type ValueDef } from '@knockabout/model'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, MenuButton, type MenuList, Portrait, Search } from '../shell/ui/index.ts'
import { useDeskState, usePane } from './context.ts'
import { copiesName } from './names.ts'
import { isFiltering, NO_FILTER, type RuleState, touchOf } from './overview.ts'
import { counted } from './words.ts'

const STATES: readonly [RuleState, string][] = [
  ['off', 'Off'],
  ['unfinished', 'Unfinished'],
  ['fired', 'Ran in the last Play'],
]

export function Head({ rules, shown }: { rules: readonly Rule[]; shown: number }) {
  const { desk, reading, extra, readOnly, onValue } = usePane()
  const { index, book, project } = reading
  const filter = useDeskState(desk, (state) => state.filter)
  const compact = useDeskState(desk, (state) => state.compact)
  const editShared = useDeskState(desk, (state) => state.editShared)
  const follow = useDeskState(desk, (state) => state.follow)
  const scene = index.scenes.get(book)
  const values = [...project.values, ...(scene?.values ?? [])].filter(({ id }) =>
    filter.about.some((each) => each.id === id),
  )
  const value = values.length === 1 ? values[0] : undefined
  const flip = (state: RuleState) =>
    desk.set({
      filter: {
        ...filter,
        states: filter.states.includes(state)
          ? filter.states.filter((each) => each !== state)
          : [...filter.states, state],
      },
    })
  const show = (shared: boolean) => {
    desk.finish(false)
    desk.set({ editShared: shared, current: null })
  }
  const list: MenuList = [
    { id: 'compact', words: 'Compact', isChosen: compact, run: () => desk.set({ compact: !compact }) },
    'line',
    {
      heading: 'Show only rules that are',
      entries: STATES.map(([id, words]) => ({
        id,
        words,
        isChosen: filter.states.includes(id),
        run: () => flip(id),
      })),
    },
    ...(filter.about.length > 0
      ? [
          {
            heading: 'Show only rules that',
            entries: filter.about.map(({ id, changes }) => {
              const name = copiesName(index, id) ?? index.values.get(id)?.def.name ?? 'it'
              return {
                id: `changes ${id}`,
                words: `change ${name}`,
                isChosen: changes,
                run: () =>
                  desk.set({
                    filter: {
                      ...filter,
                      about: filter.about.map((each) => (each.id === id ? { id, changes: !changes } : each)),
                    },
                  }),
              }
            }),
          },
        ]
      : []),
    ...(isFiltering(filter)
      ? ([
          'line',
          { id: 'all', words: 'Show every rule', run: () => desk.set({ filter: NO_FILTER }) },
        ] as const)
      : []),
    'line',
    ...(readOnly
      ? []
      : [
          { id: 'section', words: 'Add a section', run: () => desk.addSection() },
          { id: 'comment', words: 'Add a comment', run: () => desk.addNote() },
        ]),
    editShared
      ? { id: 'back', words: 'Back to this scene’s rules', run: () => show(false) }
      : { id: 'shared', words: 'Change the shared rules', run: () => show(true) },
  ]
  return (
    <>
      <div className="pane-head rb-head">
        <h2>{editShared ? 'Shared rules' : 'Rulebook'}</h2>
        <span className="push rb-search">
          <Search
            label="Find a rule"
            value={filter.words}
            onChange={(words) => desk.set({ filter: { ...filter, words } })}
          />
        </span>
        <MenuButton label="Filters and more" list={list} placement="bottom end" />
        {extra}
      </div>
      <Chips rules={rules} />
      {follow !== null && !editShared && (
        <p className="rb-follow" role="status">
          The game is in {scene?.name ?? 'another scene'}. These are its rules.
        </p>
      )}
      {isFiltering(filter) && (
        <div className="rb-filtering">
          <p role="status">
            {shown === rules.length ? 'Every rule fits.' : `${counted(shown, 'rule')} of ${rules.length}`}
          </p>
          {value && onValue && (
            <Button small onPress={() => onValue(value.id)}>
              {startsAt(value)}
            </Button>
          )}
          <Button small data-focus="every rule" onPress={() => desk.set({ filter: NO_FILTER })}>
            Show every rule
          </Button>
        </div>
      )}
    </>
  )
}

/** "Lives starts at 3" */
function startsAt({ name, start }: ValueDef): string {
  if (typeof start === 'number') return `${name} starts at ${start}`
  if (typeof start === 'boolean') return `${name} starts at ${start ? 'yes' : 'no'}`
  return start ? `${name} starts at “${start}”` : `${name} starts empty`
}

/** More than this never fit. */
const FEW = 8
/** One for each Thing and Value that rules speak of. If there are many, one row of those with the most rules. */
function Chips({ rules }: { rules: readonly Rule[] }) {
  const { desk, reading } = usePane()
  const { project, index, book } = reading
  const about = useDeskState(desk, (state) => state.filter.about)
  const [isWhole, setWhole] = useState(false)
  const [fit, setFit] = useState(Number.POSITIVE_INFINITY)
  const list = useRef<HTMLDivElement>(null)
  const has = (id: Id) => about.some((each) => each.id === id)
  const toggle = (id: Id) => {
    const { filter } = desk.get()
    desk.set({
      filter: {
        ...filter,
        about: has(id) ? about.filter((each) => each.id !== id) : [...about, { id, changes: false }],
      },
    })
  }
  const counts = useMemo(() => {
    const values = [...project.values, ...(index.scenes.get(book)?.values ?? [])]
    return [...project.things, ...project.groups, ...values].map((each) => ({
      each,
      count: rules.filter((rule) => touchOf(index, rule, each.id)).length,
    }))
  }, [project, index, book, rules])
  const chips = counts.filter(
    ({ each: { id }, count }) => has(id) || isThingId(id) || (count > 0 && !index.groups.has(id)),
  )
  // The width at which they needed a second row, and which ones they were.
  const [tight, setTight] = useState<{ width: number; names: string } | null>(null)
  const all = chips.map(({ each }) => each.id).join()
  const isMany = chips.length > FEW || tight?.names === all
  if (isMany) {
    chips.sort((a, b) => b.count - a.count)
    // What is pressed stays in sight.
    const far = isWhole ? [] : chips.slice(FEW / 2).filter(({ each }) => has(each.id))
    if (far.length > 0) chips.splice(0, chips.length, ...far, ...chips.filter((chip) => !far.includes(chip)))
  }
  const names = chips.map(({ each }) => each.id).join()
  // One row has space for names only: it begins with those in the most rules.
  const isShort = isMany && !isWhole
  const ruled = (count: number) => (count === 0 ? 'no rules' : counted(count, 'rule'))
  // biome-ignore lint/correctness/useExhaustiveDependencies: other chips fill the row differently
  useLayoutEffect(() => {
    const box = list.current
    if (!box || isWhole) return setFit(Number.POSITIVE_INFINITY)
    const measure = () => {
      const each = [...box.children] as HTMLElement[]
      const next = each.findIndex(({ offsetTop }) => offsetTop > (each[0]?.offsetTop ?? 0) + 4)
      setFit(isMany && next >= 0 ? next : Number.POSITIVE_INFINITY)
      const { clientWidth: width } = box.parentElement ?? box
      if (!isMany && next >= 0) setTight({ width, names: all })
      // With more room they may all fit again, with their numbers.
      else if (tight && width > tight.width) setTight(null)
    }
    measure()
    const observer = new ResizeObserver(() => requestAnimationFrame(measure))
    observer.observe(box)
    return () => observer.disconnect()
  }, [isMany, isWhole, names, tight])
  return (
    <div className={`rb-seen${isShort ? ' one' : ''}`} role="toolbar" aria-label="Rules about">
      <div ref={list}>
        {chips.map(({ each, count }, i) => (
          <button
            key={each.id}
            type="button"
            className={[count === 0 && 'none', i >= fit && 'beyond'].filter(Boolean).join(' ') || undefined}
            aria-pressed={has(each.id)}
            aria-label={`${each.name}, in ${ruled(count)}`}
            title={isShort ? `${each.name}, in ${ruled(count)}` : undefined}
            onClick={() => toggle(each.id)}
            onPointerEnter={() => desk.set({ hint: each.id })}
            onPointerLeave={() => desk.set({ hint: null })}
          >
            {'looks' in each ? (
              <Portrait thing={each} size={24} />
            ) : (
              <span className="rb-value-mark">{each.name.slice(0, 1)}</span>
            )}
            {each.name}
            {/* In words: beside a portrait, a bare number reads as how many there are on the Stage. */}
            {!isShort && count > 0 && <span className="rb-seen-count">{ruled(count)}</span>}
          </button>
        ))}
      </div>
      {isMany && (isWhole || fit < chips.length) && (
        <Button small look="bare" aria-expanded={isWhole} onPress={() => setWhole(!isWhole)}>
          {isWhole ? 'Fewer' : `${chips.length - fit} more`}
        </Button>
      )}
    </div>
  )
}
