// The Shelf: everything we give away, to choose from. One click uses a picture. A sound or a track is heard first.
import type { Scene, Thing } from '@knockabout/model'
import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDrawing } from '../looks/new-drawing.ts'
import { Sheet } from '../shell/sheet.tsx'
import { Button, Icon, OneOf, Search, useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import { arrows } from '../things/ready-pictures.tsx'
import { backdropOf } from './commands.ts'
import {
  BASICS,
  type Entry,
  entriesOf,
  firstOnes,
  musicOf,
  named,
  ORDER,
  plainTitle,
  soundsOf,
} from './entries.ts'
import { useLibrary } from './fetch.ts'
import { HeardList } from './heard.tsx'
import type { Library, LibraryTheme } from './library.ts'
import { mend, originOf } from './make.ts'
import { Missed, useMissed } from './missed.tsx'
import { Moving, usePointed, wordsFor } from './moving.tsx'
import { OfflineList } from './offline.tsx'
import { closeShelf, shelf, type Want } from './open.ts'
import { leaveAt, noteUse, placeIn, usedLast } from './place.ts'
import { search } from './search.ts'
import { useShelf } from './use.ts'
import './shelf.css'

type Show = 'pictures' | 'sounds' | 'music' | 'offline'
const SHOWS = [
  { id: 'pictures', words: 'Pictures' },
  { id: 'sounds', words: 'Sounds' },
  { id: 'music', words: 'Music' },
  { id: 'offline', words: 'Offline' },
] as const
const firstOf = (want: Want): Show =>
  want.for === 'game' ? (want.show ?? 'pictures') : want.for === 'music' ? 'music' : 'pictures'

export function ShelfSheet() {
  const want = useLocal(shelf, (now) => now.want)
  const { bench, session } = useBench()
  useEffect(() => closeShelf, [])
  // A file that could not be fetched when it was chosen.
  useEffect(() => {
    if (!session) return
    const run = () => void mend(bench.project.get().project.assets, session)
    const soon = setTimeout(run, 5000)
    window.addEventListener('online', run)
    return () => {
      clearTimeout(soon)
      window.removeEventListener('online', run)
    }
  }, [bench, session])
  return want && <Open key={JSON.stringify(want)} want={want} />
}

function Open({ want }: { want: Want }) {
  const [show, setShow] = useState<Show>(firstOf(want))
  const [typed, setTyped] = useState(want.for === 'game' ? (want.typed ?? '') : '')
  const library = useLibrary()
  const { bench } = useBench()
  const [themeId, setTheme] = useState<string | null>(() =>
    want.for === 'game' && !want.typed ? placeIn(bench.project.get().project.id).theme : null,
  )
  const theme =
    library.is === 'ready' ? (library.library.themes.find(({ id }) => id === themeId) ?? null) : null
  const name = useProject(({ project }) =>
    want.for === 'picture' ? (project.things.find(({ id }) => id === want.thing)?.name ?? '') : '',
  )
  const title =
    want.for === 'tiles'
      ? 'Shelf: tiles to paint with'
      : want.for === 'ground'
        ? 'Shelf: ground for the scene'
        : want.for === 'backdrop'
          ? 'Shelf: what is behind the scene'
          : want.for === 'music'
            ? 'Shelf: music of the scene'
            : want.for === 'picture'
              ? `Shelf: a picture for ${name}`
              : 'Shelf'
  return (
    <Sheet title={title} wide onClose={closeShelf}>
      <div className="shelf" onKeyDownCapture={arrows}>
        <div className="sh-top">
          {want.for === 'game' && (
            <OneOf<Show> name="What to show" value={show} onChange={setShow} choices={SHOWS} />
          )}
          {show !== 'offline' && (
            <Search
              label={
                show === 'pictures' ? 'Find a picture' : show === 'sounds' ? 'Find a sound' : 'Find music'
              }
              value={typed}
              onChange={setTyped}
              autoFocus
            />
          )}
        </div>
        {library.is === 'missing' && (
          <p className="sh-missing" role="alert">
            Most of the library could not be fetched. It needs the internet the first time.{' '}
            <Button small onPress={library.again}>
              Try again
            </Button>
          </p>
        )}
        {/* Nothing to click before the list is there: what comes would push it away under the finger. */}
        {library.is === 'loading' ? (
          <p role="status">One moment…</p>
        ) : show === 'pictures' ? (
          <Pictures
            want={want}
            typed={typed}
            library={library.is === 'ready' ? library.library : null}
            onShow={want.for === 'game' ? setShow : null}
            theme={theme}
            onTheme={setTheme}
          />
        ) : library.is !== 'ready' ? null : show === 'offline' ? (
          <>
            <OfflineList library={library.library} />
            <Missed />
          </>
        ) : (
          <HeardList key={show} show={show} typed={typed} library={library.library} theme={theme} />
        )}
      </div>
    </Sheet>
  )
}

/** Our first flat drawings look plain beside the others. One that is called just so is what somebody wants. */
function drawingsLast(found: readonly Entry[], typed: string): Entry[] {
  const isLate = ({ from, name }: Entry) =>
    'drawing' in from && name.toLowerCase() !== typed.trim().toLowerCase()
  return [...found.filter((entry) => !isLate(entry)), ...found.filter(isLate)]
}
type Seen = 'side' | 'top' | 'all'
/** From where this game is seen, as far as the way its Things move says it. */
function seenFrom(things: readonly Thing[]): Seen {
  const has = (type: string) =>
    things.some(({ traits }) => traits.some((each) => each.type === type && each.on))
  if (has('platformWalker')) return 'side'
  return has('topDownMover') || has('car') ? 'top' : 'all'
}

function Pictures(props: {
  want: Want
  typed: string
  library: Library | null
  /** To what else is called so. */
  onShow: ((show: Show) => void) | null
  theme: LibraryTheme | null
  onTheme(id: string | null): void
}) {
  const { want, typed, library, onShow, theme, onTheme } = props
  const use = useShelf(want)
  const { bench } = useBench()
  const id = useView((view) => view.scene)
  const scene = useProject(
    ({ project }) => (project.scenes.find((each) => each.id === id) ?? project.scenes[0]) as Scene,
  )
  const isometric = scene.view.kind === 'isometric'
  const [seen, setSeen] = useState(() => seenFrom(bench.project.get().project.things))
  const game = bench.project.get().project.id
  const keepsPlace = want.for === 'game' && !want.typed
  const [group, setGroup] = useState<string | null>(() => (keepsPlace ? placeIn(game).group : null))
  const [now, setNow] = useState<string | null>(null)
  const wanted =
    want.for === 'tiles' || want.for === 'ground' ? 'tiles' : want.for === 'backdrop' ? 'backdrop' : null
  const { drawIt } = useDrawing()
  const [sounds, tracks] = useMemo(
    () =>
      library && onShow && typed.trim() !== ''
        ? [search(soundsOf(library), typed, false).length, search(musicOf(library), typed, false).length]
        : [0, 0],
    [library, onShow, typed],
  ) as [number, number]
  const partsSeen = (from: Seen) => {
    const sets = (library?.sets ?? [])
      .filter(({ view }) =>
        isometric ? view === 'isometric' : view !== 'isometric' && (from === 'all' || view === from),
      )
      // Some sets look the same from the side and from above. Once is enough.
      .filter(({ small }, n, all) => all.findIndex((each) => each.small.sha === small.sha) === n)
    const all = [
      ...sets.map((set) => ({ key: set.id, title: set.title, set, list: entriesOf(set) })),
      { key: 'basics', title: 'Simple drawings', set: null, list: BASICS },
    ]
    const lists = named(
      all.map(({ list }) => list),
      all.map(({ title }) => title),
    )
    return all.map((part, n) => ({
      ...part,
      list: (lists[n] ?? []).filter(({ key, kind }) =>
        want.for === 'ground'
          ? library?.grounds.includes(key)
          : wanted
            ? kind === wanted
            : want.for === 'picture'
              ? kind === 'thing'
              : true,
      ),
    }))
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: partsSeen is made of these
  const parts = useMemo(() => partsSeen(seen), [library, isometric, seen, wanted, want.for])
  const isMixed = seen === 'all' && !isometric
  const everything = useMemo(() => parts.flatMap(({ list }) => list), [parts])
  const ofTheme = theme
    ? parts.flatMap(({ set, list }) =>
        set && theme.sets.includes(set.id) ? list : list.filter(({ key }) => theme.also.includes(key)),
      )
    : null
  const groups = ORDER.filter((each) => (ofTheme ?? everything).some((entry) => entry.group === each))
  const mix = library
    ? firstOnes(library, isometric ? 'isometric' : seen === 'top' ? 'top' : 'side', everything)
    : []
  const [pointed, pointAt] = usePointed()
  /** Of which set somebody wants to know more. */
  const [asked, setAsked] = useState<string | null>(null)
  const isSearching = typed.trim() !== ''
  // A piece for each theme that there is in this view.
  const themes =
    isSearching || theme || group || wanted
      ? []
      : (library?.themes ?? []).flatMap(({ id, name, faces }) => {
          const face = everything.find(({ key }) =>
            isometric ? key === faces.isometric : key === faces.side || key === faces.top,
          )
          return face ? [{ id, name, face }] : []
        })
  const [lastKeys] = useState(usedLast)
  const last =
    isSearching || theme || group || wanted
      ? []
      : lastKeys.flatMap((key) => everything.find((entry) => entry.key === key) ?? [])
  const fits = (list: readonly Entry[]) => (group ? list.filter((entry) => entry.group === group) : list)
  const found = useMemo(
    () => (isSearching ? drawingsLast(search(everything, typed), typed) : []),
    [everything, typed, isSearching],
  )
  const shown = (
    isSearching
      ? [{ key: 'found', title: '', set: null, list: fits(found) }]
      : ofTheme
        ? ORDER.map((each) => ({
            ...{ key: `theme ${each}`, title: each, set: null },
            list: fits(ofTheme.filter((entry) => entry.group === each)),
          }))
        : [
            { key: 'last', title: 'Used last', set: null, list: last },
            { key: 'first', title: 'To begin with', set: null, list: group || wanted ? [] : mix },
            ...parts.map((part) => ({ ...part, list: fits(part.list) })),
          ]
  ).filter(({ list }) => list.length > 0)
  const elsewhere =
    isSearching && shown.length === 0
      ? search(
          partsSeen('all').flatMap(({ list }) => list),
          typed,
        ).length
      : 0
  // Not while the library itself is missing: then the word is not to blame.
  useMissed(
    typed,
    library !== null && isSearching && shown.length === 0 && elsewhere === 0 && sounds + tracks === 0,
  )
  // One may be shown twice: with the first ones, and in its set.
  const keysOf = (parts: typeof shown) =>
    parts.flatMap(({ key, list }) => list.map((entry) => `${key} ${entry.key}`))
  const [onTop, below] = [
    shown.filter(({ key }) => key === 'last'),
    shown.filter(({ key }) => key !== 'last'),
  ]
  const all = [...keysOf(onTop), ...themes.map(({ id }) => `themes ${id}`), ...keysOf(below)]
  const current = now && all.includes(now) ? now : all[0]
  // ---- Taking several
  const [isSeveral, setSeveral] = useState(false)
  const [taken, setTaken] = useState<readonly { key: string; name: string; thing: Thing | null }[]>([])
  const [said, setSaid] = useState('')
  /** One after the other, so that each finds the names and controls of the ones before. */
  const line = useRef<Promise<void>>(Promise.resolve())
  const wantedKeys = useRef(new Set<string>())
  const take = (entry: Entry) => {
    noteUse(entry.key)
    if (!isSeveral) return void use.picture(entry, library)
    const { key, name } = entry
    if (wantedKeys.current.has(key))
      return setSaid(`${name} is in the game already. It can be placed many times.`)
    wantedKeys.current.add(key)
    line.current = line.current.then(async () => {
      const got = await use.collect(entry, library)
      if (got) {
        setTaken((now) => [...now, { key, name, thing: got.thing }])
        return setSaid('')
      }
      wantedKeys.current.delete(key)
      setSaid(`${name} could not be fetched. It needs the internet the first time.`)
    })
  }
  const many = useRef<HTMLElement>(null)
  const place = useRef({ theme: theme?.id ?? null, group })
  place.current = { theme: theme?.id ?? null, group }
  useLayoutEffect(() => {
    const list = many.current
    if (!list || !keepsPlace) return
    list.scrollTop = placeIn(game).top
    return () => leaveAt({ game, ...place.current, top: list.scrollTop })
  }, [game, keepsPlace])
  const partOf = ({ key, title, set, list }: (typeof shown)[number]) => (
    <section key={key} aria-label={title || 'Found'}>
      {title && (
        <h3>
          {isMixed ? title : plainTitle(title)}
          {(set || key === 'basics') && (
            <Button
              look="bare"
              className="sh-about"
              aria-label={`About ${isMixed ? title : plainTitle(title)}`}
              aria-expanded={asked === key}
              onPress={() => setAsked(asked === key ? null : key)}
            >
              <i aria-hidden>i</i>
            </Button>
          )}
        </h3>
      )}
      {asked === key && title && (
        <p className="quiet small">
          {set && library
            ? `${set.about}. ${originOf(library.sources, set)}`
            : 'Made for Knockabout, with AI. Free to use (CC0).'}
        </p>
      )}
      <div className="sh-grid">
        {list.map((entry) => (
          <Button
            key={entry.key}
            look="bare"
            data-picture={entry.name}
            className={`sh-picture ${entry.kind}`}
            excludeFromTabOrder={`${key} ${entry.key}` !== current}
            onFocus={() => {
              setNow(`${key} ${entry.key}`)
              pointAt(entry)
            }}
            onBlur={() => pointAt(null)}
            onHoverStart={() => pointAt(entry)}
            onHoverEnd={() => pointAt(null)}
            {...(pointed?.entry === entry && { 'aria-describedby': 'sh-can' })}
            {...(isSeveral && { 'aria-pressed': taken.some((each) => each.key === entry.key) })}
            onPress={() => {
              // What was taken is said in the same place.
              pointAt(null)
              take(entry)
            }}
          >
            <span className="sh-spot">
              <Small entry={entry} isometric={isometric} />
              {pointed?.entry === entry && pointed.item && 'set' in entry.from && (
                <Moving item={pointed.item} cell={entry.from.set.small.cell} />
              )}
            </span>
            <span>{entry.name}</span>
            {taken.some((each) => each.key === entry.key) && (
              <span className="sh-got">
                <Icon name="tick" />
              </span>
            )}
          </Button>
        ))}
      </div>
    </section>
  )
  const isOld = wanted === 'backdrop' && backdropOf(bench.project.get().project, scene) !== null
  return (
    <div className="sh-pictures">
      {theme && !isSearching && (
        <div className="sh-row sh-theme-now">
          <Button
            small
            onPress={() => {
              setGroup(null)
              onTheme(null)
            }}
          >
            All themes
          </Button>
          <h3>{theme.name}</h3>
          {onShow && (
            <Button small onPress={() => onShow('music')}>
              Music for it
            </Button>
          )}
        </div>
      )}
      {!wanted && (
        <Chips
          label="Kinds of pictures"
          value={group}
          onChange={setGroup}
          choices={[{ id: null, words: 'All' }, ...groups.map((each) => ({ id: each, words: each }))]}
        />
      )}
      {!isometric && (library?.sets.length ?? 0) > 0 && (
        <OneOf<Seen>
          name="Seen from"
          small
          value={seen}
          onChange={setSeen}
          choices={[
            { id: 'side', words: 'From the side' },
            { id: 'top', words: 'From above' },
            { id: 'all', words: 'Both' },
          ]}
        />
      )}
      {isOld && (
        <Button small onPress={use.noBackdrop}>
          Nothing behind this scene
        </Button>
      )}
      {(sounds > 0 || tracks > 0) && (
        <p className="sh-row">
          Also:
          {sounds > 0 && (
            <Button small onPress={() => onShow?.('sounds')}>
              {sounds === 1 ? '1 sound' : `${sounds} sounds`}
            </Button>
          )}
          {tracks > 0 && (
            <Button small onPress={() => onShow?.('music')}>
              {tracks === 1 ? '1 piece of music' : `${tracks} pieces of music`}
            </Button>
          )}
        </p>
      )}
      <p className="unseen" role="status">
        {isSearching ? `${shown[0]?.list.length ?? 0} found.` : ''}
      </p>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keys must reach it */}
      <section className="sh-many" aria-label="Pictures" tabIndex={0} ref={many}>
        {onTop.map(partOf)}
        {themes.length > 0 && (
          <section aria-label="Themes">
            <h3>What is your game about?</h3>
            <div className="sh-themes">
              {themes.map(({ id, name, face }) => (
                <Button
                  key={id}
                  look="bare"
                  data-picture={name}
                  className="sh-theme"
                  excludeFromTabOrder={`themes ${id}` !== current}
                  onFocus={() => setNow(`themes ${id}`)}
                  onPress={() => onTheme(id)}
                >
                  <span className="sh-face">
                    <Small entry={face} isometric={isometric} />
                  </span>
                  {name}
                </Button>
              ))}
            </div>
          </section>
        )}
        {below.map(partOf)}
        {shown.length === 0 && (
          <div className="sh-none">
            <p>
              {elsewhere > 0
                ? `Nothing here, but ${elsewhere} among all pictures.`
                : isSearching
                  ? 'Nothing here is called that. Try another word, or draw it yourself.'
                  : library
                    ? 'There is nothing of this kind for this scene yet.'
                    : 'One moment…'}
            </p>
            {elsewhere > 0 ? (
              <Button
                onPress={() => {
                  setGroup(null)
                  setSeen('all')
                }}
              >
                Show {elsewhere === 1 ? 'it' : 'them'}
              </Button>
            ) : (
              isSearching &&
              want.for === 'game' && (
                <Button
                  onPress={() => {
                    closeShelf()
                    void drawIt()
                  }}
                >
                  <Icon name="brush" /> Draw it
                </Button>
              )
            )}
            {isSearching && <Missed />}
          </div>
        )}
      </section>
      <div className="sh-foot">
        {/* It is one way or the other until the sheet closes: what is taken stays in the game. */}
        {want.for === 'game' && (
          <Button aria-pressed={isSeveral} onPress={() => setSeveral(!isSeveral)}>
            Take several
          </Button>
        )}
        <div className={`sh-line${pointed ? ' pointed' : ''}`}>
          <p className="sh-taken" role="status">
            {said ||
              (taken.length > 0
                ? `${taken.length} taken: ${taken.map(({ name }) => name).join(', ')}.`
                : isSeveral
                  ? 'Click all that you need. They wait under Things.'
                  : 'One click takes one, ready to place.')}
          </p>
          <p className="sh-can" id="sh-can">
            {pointed && wordsFor(pointed)}
          </p>
        </div>
        {isSeveral && (
          <Button
            look="main"
            onPress={() =>
              void line.current.then(() => use.collected(taken.flatMap(({ thing }) => thing ?? [])))
            }
          >
            Done
          </Button>
        )}
      </div>
    </div>
  )
}

function Small({ entry, isometric }: { entry: Entry; isometric: boolean }) {
  const { from } = entry
  if ('drawing' in from) {
    const { svg } = isometric && from.drawing.block ? from.drawing.block : from.drawing
    return <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt="" />
  }
  const { small } = from.set
  const [x, y] = [from.n % small.columns, Math.floor(from.n / small.columns)]
  const rows = Math.ceil(from.set.items.length / small.columns)
  // It comes when it is scrolled to, with all of its set, and stays for offline work.
  return (
    <span className="sh-small">
      <img
        src={`shelf/files/${small.sha}.${small.ext}`}
        alt=""
        loading="lazy"
        // With its height: without one it is 0 high until it comes, lies outside of what is seen, and never comes.
        style={{ width: small.columns * 64, height: rows * 64, left: -x * 64, top: -y * 64 }}
      />
    </span>
  )
}

/** One of several, or none: what the list is narrowed down to. The arrows go along it. */
export function Chips(props: {
  label: string
  value: string | null
  onChange(value: string | null): void
  choices: readonly { id: string | null; words: string }[]
}) {
  const { label, value, onChange, choices } = props
  const box = useRef<HTMLDivElement>(null)
  const onKeyDown = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    event.stopPropagation()
    const at = choices.findIndex(({ id }) => id === value)
    const to = (at + by + choices.length) % choices.length
    onChange(choices[to]?.id ?? null)
    box.current?.querySelectorAll('button')[to]?.focus()
  }
  return (
    <div ref={box} className="sh-chips" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {choices.map(({ id, words }) => (
        // biome-ignore lint/a11y/useSemanticElements: it looks like a button, and the arrows are ours
        <button
          key={words}
          type="button"
          role="radio"
          aria-checked={id === value}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
        >
          {words}
        </button>
      ))}
    </div>
  )
}
