// The bench: it puts every pane together, and is the only file that knows them all. Spec 04 section 2.
import { TRAITS, type TraitType } from '@knockabout/model'
import type { Store } from '@knockabout/store'
import { browserWords, fileWords, type SessionState, saveWords } from '@knockabout/store'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Challenges, changeGame, hasChallenges } from '../challenges/index.ts'
import { isLesson, LessonCard, openLesson } from '../lesson/index.ts'
import { UpdateStrip } from '../offline/index.ts'
import type { Still } from '../play/index.ts'
import { openShelf, ShelfSheet } from '../shelf/index.ts'
import { SoundsSheet, useJuiceSounds } from '../sounds/index.ts'
import { forRulebook, PlacementList, pointing, Stage, takeStill } from '../stage/index.ts'
import type { Place } from '../state/index.ts'
import { Details, openNewThing, ruleCounts, ThingsPane, useNewThing } from '../things/index.ts'
import { canWriteFiles, type SaveWay, saveProject } from './files.ts'
import { Finder } from './finder.tsx'
import { whenWords } from './home.tsx'
import { keptWords } from './kept-note.ts'
import { Logo } from './logo.tsx'
import type { OpenProject } from './open-project.ts'
import { drawingsKept, parts } from './parts.tsx'
import { ProjectSheet } from './project-sheet.tsx'
import { writeRoute } from './route.ts'
import { SceneDetails } from './scene-details.tsx'
import { ScenesSheet } from './scenes-sheet.tsx'
import { SettingsButton } from './settings-button.tsx'
import { paneOf } from './shortcuts.tsx'
import {
  BenchProvider,
  Button,
  Dialog,
  Icon,
  IconButton,
  keyWords,
  OneOf,
  type OpenBench,
  type Pane,
  PlayingProvider,
  PopoverButton,
  Strip,
  useBench,
  useLocal,
  useProject,
  useShortcuts,
  useView,
} from './ui/index.ts'
import './bench.css'

type Message = { words: ReactNode; bad: boolean; actions: readonly { words: string; run(): void }[] }
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const LONG = 20_000
const SHORT_WINDOW = 640
const isSafari = () => /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent)

export interface BenchPageProps {
  open: OpenProject
  /** Something to say at first. */
  note?: string | null
  store: Store
  onHome(): void
  onEditHere(): void
  onOpen(id: string): void
  /** Before an update: writes all work and closes the game. */
  onRestart(): Promise<boolean>
  /** The first lesson, in a new game. */
  onLesson(): void
  /** A new game with this Thing of the open one, and nothing else of it. */
  onOwnGame(hero: string): void
}
export function BenchPage(props: BenchPageProps) {
  const { open, note } = props
  const { bench, session, pictures } = open
  const [said, setSaid] = useState('')
  const [message, setMessage] = useState<Message | null>(
    note ? { words: note, bad: false, actions: [] } : null,
  )
  const page = useRef<HTMLDivElement>(null)
  const announce = useCallback((words: string) => {
    // The same words twice are read twice only if the text changes.
    setSaid((last) => (last === words ? `${words}\u00a0` : words))
  }, [])
  const context = useMemo<OpenBench>(
    () => ({
      ...{ bench, session, pictures, announce },
      tell: (words, { bad = false, actions = [] } = {}) => setMessage({ words, bad, actions }),
      goTo({ scene, selection }: Place) {
        const now = bench.view.get()
        // A step that was undone may have made the very scene it was in.
        const isThere = bench.project.get().project.scenes.some(({ id }) => id === scene)
        bench.view.set({
          ...(scene && isThere && scene !== now.scene ? { scene, layer: null } : {}),
          ...(selection ? { selection } : {}),
        })
      },
      focusPane(pane) {
        const { panes } = bench.view.get()
        const hidden =
          (pane === 'rulebook' && panes === 'stage') ||
          (pane !== 'rulebook' && pane !== 'things' && panes === 'rulebook')
        if (hidden) bench.view.set({ panes: 'both' })
        whenDrawn(() => {
          const box = page.current?.querySelector<HTMLElement>(`[data-pane="${pane}"]`)
          const target =
            box?.querySelector<HTMLElement>(
              '[role="application"], [data-thing][tabindex="0"], [data-first-focus]',
            ) ??
            (box?.tabIndex === -1 && box.hasAttribute('tabindex') ? box : null) ??
            box?.querySelector<HTMLElement>('button:not([disabled]), input')
          target?.focus()
        })
      },
    }),
    [bench, session, pictures, announce],
  )
  // It goes away at the next edit, or after a while. One that must be answered stays.
  useEffect(() => {
    if (!message || message.bad) return
    const timer = setTimeout(() => setMessage(null), LONG)
    const stop = bench.project.onCommit(() => setMessage(null))
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [message, bench])
  return (
    <BenchProvider value={context}>
      <div className="bench-page" ref={page}>
        <BenchBody {...props} message={message} onMessage={setMessage} />
      </div>
      <div role="status" aria-live="polite" className="unseen" data-announced>
        {said}
      </div>
    </BenchProvider>
  )
}

function BenchBody(
  props: BenchPageProps & { message: Message | null; onMessage(message: Message | null): void },
) {
  const { open, onHome, onEditHere, onOpen, onLesson, onRestart, store, message, onMessage } = props
  const { bench, session, recovery, cover, kept } = open
  const { tell, focusPane, goTo, announce } = useBench()
  const chosenPanes = useView((view) => view.panes)
  const narrow = useNarrow()
  // Below 1024 px there is room for one pane at a time.
  const panes = narrow && chosenPanes === 'both' ? 'stage' : chosenPanes
  const sheet = useView((view) => view.sheet)
  const scene = useView((view) => view.scene)
  const docked = useView((view) => view.thingsOpen)
  const look = useView((view) => (view.selection.kind === 'look' ? view.selection.id : null))
  const state = useSyncExternalStore(
    (changed) => session.subscribe(changed),
    () => session.get(),
  )
  const [playing, setPlaying] = useState(false)
  const [still, setStill] = useState<Still>()
  const [folded, setFolded] = useState(() => innerHeight < SHORT_WINDOW)
  const [list, setList] = useState(false)
  const [changedOutside, setChangedOutside] = useState<string | null>(null)
  const from = useRef<Pane | null>(null)
  useEffect(() => cover.rest(playing), [cover, playing])
  const setSheet = (next: typeof sheet) => bench.view.set({ sheet: next })
  const newThing = useNewThing()
  const { bringSound, hearJuice } = useJuiceSounds()

  // The address follows the scene and the panes, so Back works.
  useEffect(() => {
    const address = writeRoute({ at: 'bench', project: session.id, scene, panes: chosenPanes })
    if (location.hash === address) return
    const [, , before] = location.hash.split('/')
    if (before && before !== scene) history.pushState(null, '', address)
    else history.replaceState(null, '', address)
  }, [session, scene, chosenPanes])
  useEffect(() => {
    if (!recovery) return
    const at = clock.format(recovery.upTo)
    tell(
      recovery.why === 'closedUnexpectedly'
        ? `Knockabout closed unexpectedly. Your work up to ${at} is here.`
        : `This browser’s newest copy was damaged, so this is the one from ${at}.`,
    )
  }, [recovery, tell])
  // The browser's own "Leave site?".
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (session.get().file.kind !== 'upToDate' && session.get().mode === 'editing') event.preventDefault()
    }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [session])

  // Ten steps, no file, and nothing worse to say.
  const isKeptDue = useLocal(kept, ({ due }) => due)
  const isNoteShown =
    isKeptDue &&
    !playing &&
    state.file.kind === 'none' &&
    state.mode === 'editing' &&
    state.browser.kind !== 'notStored' &&
    !state.reminder
  useEffect(() => {
    if (state.file.kind !== 'none') kept.done()
  }, [kept, state.file.kind])

  const saves = useRef(0)
  const save = useCallback(
    async (way: SaveWay = {}) => {
      saves.current += 1
      const mine = saves.current
      const { file } = session.get()
      // Whoever has a download gets the next one too, unless they choose a place.
      const again = file.kind !== 'none' && file.how === 'sentToDownloads' && !way.elsewhere && !way.overwrite
      const downloads = way.downloads === true || again || !canWriteFiles()
      const instead = { words: 'Save to downloads instead', run: () => void save({ downloads: true }) }
      const actions = downloads ? [] : [instead]
      bench.project.seal()
      await drawingsKept()
      // The browser's own window takes the focus. Where the page still has it, there may be none to be seen.
      const unseen = setTimeout(() => {
        if (!downloads && mine === saves.current && document.hasFocus())
          tell('Not saved yet: your browser should be asking where to put the file.', { actions })
      }, 2000)
      const { result, problems } = await saveProject(session, () => bench.project.get().committed, {
        ...way,
        downloads,
        onChosen: () => clearTimeout(unseen),
      })
      clearTimeout(unseen)
      if (result.kind === 'changedOutside') return setChangedOutside(result.name)
      const isWritten = result.kind === 'written' || result.kind === 'sentToDownloads'
      // Something newer has been asked for, and it speaks for itself.
      if (!isWritten && mine !== saves.current) return
      if (result.kind === 'cancelled') return tell('Not saved: no file was written.', { actions })
      session.reminded()
      void cover.refresh()
      tell([saveWords(result), ...problems].join(' '), isWritten ? {} : { bad: true, actions })
    },
    [bench, session, cover, tell],
  )
  const undo = () => {
    const place = bench.project.undo()
    if (place) {
      goTo(place)
      announce(`Undone: ${bench.project.get().redo ?? ''}`)
    }
  }
  const redo = () => {
    const place = bench.project.redo()
    if (place) {
      goTo(place)
      announce(`Done again: ${bench.project.get().undo ?? ''}`)
    }
  }
  /** The drawing is done: its Thing is in hand, so a click on the Stage places it. */
  const showThing = (id: string) => {
    const { things } = bench.project.get().project
    const owner = things.find(({ looks }) => looks.some((each) => each.id === id))
    bench.view.set({ selection: owner ? { kind: 'things', ids: [owner.id] } : { kind: 'nothing' } })
    focusPane('stage')
  }
  const stop = () => {
    // "Nothing is in this scene yet" is about the game that was playing.
    if (message && !message.bad) onMessage(null)
    setPlaying(false)
  }
  const play = async () => {
    if (playing) return stop()
    await drawingsKept()
    await session.flush()
    const from = bench.project.get().project.scenes.find(({ id }) => id === bench.view.get().scene)
    setStill({ picture: await takeStill(), colour: from?.background ?? '#000000' })
    // It would lie over the game.
    if (!message?.bad) onMessage(null)
    setPlaying(true)
    const { project } = bench.project.get()
    const scene = project.scenes.find(({ id }) => id === bench.view.get().scene)
    if (scene?.copies.length === 0)
      tell(`Nothing is in ${scene.name} yet. Add a Thing, then click the Stage to place it.`, {
        actions: [
          {
            words: 'Stop, and add a Thing',
            run: () => {
              onMessage(null)
              setPlaying(false)
              requestAnimationFrame(openNewThing)
            },
          },
        ],
      })
  }
  const find = () => setSheet('finder')
  useShortcuts(null, [
    { keys: 'mod+enter', words: 'Play or stop', run: () => void play() },
    { keys: 'mod+z', words: 'Undo', run: undo },
    { keys: 'mod+shift+z', words: 'Redo', run: redo },
    { keys: 'mod+s', words: 'Save a file', run: () => void save() },
    { keys: 'g t', words: 'Go to Things', run: () => focusPane('things') },
    { keys: 'g s', words: 'Go to the Stage', run: () => focusPane('stage') },
    { keys: 'g r', words: 'Go to the Rulebook', run: () => focusPane('rulebook') },
    {
      ...{ keys: 'mod+/', words: 'Point at the Stage, when a rule asks' },
      run: () => {
        const { question, aside } = pointing.get()
        if (!question && !aside) return false
        focusPane('stage')
        requestAnimationFrame(() => pointing.set({ byKeys: pointing.get().byKeys + 1 }))
        return true
      },
    },
    { keys: 'g d', words: 'Go to Details', run: () => focusPane('details') },
    { keys: 'g l', words: 'Shelf: pictures, sounds and music', run: () => openShelf() },
    {
      ...{ keys: 'l', words: 'Show or hide the Placement list' },
      run: () => {
        setList(!list)
        setFolded(false)
        focusPane('details')
      },
    },
    { keys: '?', words: 'Finder', run: find },
  ])
  useKeepPane(from, sheet)
  // Details asks for the rules about a Thing. Once the Rulebook has it, the question goes, or it would come back later.
  const [about, setAbout] = useState<{ id: string; ask: number } | null>(null)
  const asks = useRef(0)
  const showRules = (id: string) => {
    if (bench.view.get().panes === 'stage' || narrow) bench.view.set({ panes: narrow ? 'rulebook' : 'both' })
    setAbout({ id, ask: ++asks.current })
  }
  /** Where a Value starts, to change it: in Details of its scene. Always the same function, for the Rulebook's rows. */
  const showValue = useCallback(
    (id: string) => {
      const { project } = bench.project.get()
      const owner = project.scenes.find(({ values }) => values.some((each) => each.id === id))
      goTo({ ...(owner ? { scene: owner.id } : {}), selection: { kind: 'nothing' } })
      if (bench.view.get().panes === 'rulebook' || innerWidth < 1024)
        bench.view.set({ panes: innerWidth < 1024 ? 'stage' : 'both' })
      setFolded(false)
      setList(false)
      requestAnimationFrame(() => {
        const box = document.querySelector<HTMLElement>(`.details [data-value="${id}"]`)
        box?.scrollIntoView({ block: 'nearest' })
        box?.querySelector<HTMLElement>('input')?.focus()
      })
    },
    [bench, goTo],
  )
  /** A Thing's traits, in Details. */
  const showSettings = useCallback(
    (id: string, trait: TraitType) => {
      goTo({ selection: { kind: 'things', ids: [id] } })
      if (bench.view.get().panes === 'rulebook' || innerWidth < 1024)
        bench.view.set({ panes: innerWidth < 1024 ? 'stage' : 'both' })
      setFolded(false)
      setList(false)
      requestAnimationFrame(() => {
        const box = document.querySelector<HTMLElement>(`.details .trait[aria-label="${TRAITS[trait].name}"]`)
        box?.scrollIntoView({ block: 'nearest' })
        box?.querySelector<HTMLElement>('button[aria-label^="Settings"], button')?.focus()
      })
    },
    [bench, goTo],
  )
  useEffect(() => {
    if (about) setAbout(null)
  }, [about])

  const paneSwitch = (
    <OneOf
      name="Panes"
      small
      value={panes}
      onChange={(next) => bench.view.set({ panes: next })}
      choices={[
        { id: 'stage', words: 'Stage only', drawing: <PaneIcon kind="stage" /> },
        ...(narrow
          ? []
          : [{ id: 'both' as const, words: 'Stage and Rulebook', drawing: <PaneIcon kind="both" /> }]),
        { id: 'rulebook', words: 'Rulebook only', drawing: <PaneIcon kind="rulebook" /> },
      ]}
    />
  )
  const { Rulebook, Play, LookEditor, Share } = parts
  const extra = panes === 'rulebook' ? null : paneSwitch
  const closeSheet = () => setSheet(null)
  return (
    <>
      <TopBar
        state={state}
        onHome={onHome}
        onSave={save}
        onPlay={() => void play()}
        playing={playing}
        onUndo={undo}
        onRedo={redo}
        onFind={find}
        onOpen={onOpen}
        store={store}
        note={
          isNoteShown ? (
            <KeptLine persistent={state.persistent} onSave={() => void save()} onClose={kept.done} />
          ) : null
        }
      />
      <div role="status" className="messages">
        {state.mode === 'readOnly' && (
          <Strip actions={[{ words: 'Edit here instead', run: onEditHere }]}>
            This game is open in another tab, so you can only look at it here.
          </Strip>
        )}
        {state.browser.kind === 'notStored' && state.mode === 'editing' && (
          <Strip bad actions={[{ words: 'Save a file', run: () => void save() }]}>
            {browserWords(state.browser, (at) => clock.format(at))}
          </Strip>
        )}
        {state.missing.length > 0 && (
          <Strip bad>
            {state.missing.length === 1
              ? 'One picture or sound is'
              : `${state.missing.length} pictures or sounds are`}{' '}
            missing. The browser may have deleted them. If you have a file of this game, open it.
          </Strip>
        )}
        {state.reminder && !playing && state.browser.kind !== 'notStored' && (
          <Strip
            actions={[
              { words: 'Save a file', run: () => void save() },
              { words: 'Later', run: () => session.reminded() },
            ]}
          >
            {isSafari()
              ? 'This game is only in this browser. Safari can delete it after seven days without a visit. Save a file to keep it.'
              : 'This game is only in this browser, which may delete it. Save a file to keep it.'}
          </Strip>
        )}
        <div className="floating">
          {message && (
            <Strip bad={message.bad} actions={message.actions} onClose={() => onMessage(null)}>
              {message.words}
            </Strip>
          )}
          {!playing && <UpdateStrip leave={onRestart} />}
        </div>
      </div>
      <main
        className={`bench panes-${panes}${docked ? ' docked' : ''}${folded && !list ? ' folded' : ''}`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          const files = [...event.dataTransfer.files]
          const pictures = files.filter(({ name }) => !/\.(knock|html|zip)$/i.test(name))
          if (pictures.length < files.length) tell('To open a game, go Home first. Then drop its file there.')
          if (pictures.length > 0) void newThing.files(pictures)
        }}
      >
        <ThingsPane />
        <div className={`middle${look && LookEditor && !playing ? ' drawing' : ''}`}>
          {playing ? (
            <Play
              link={open.play}
              still={still}
              onStop={stop}
              extra={panes === 'stage' ? paneSwitch : null}
            />
          ) : look && LookEditor ? (
            <LookEditor id={look} onDone={() => showThing(look)} />
          ) : (
            <Stage extra={panes === 'stage' ? paneSwitch : null} />
          )}
          {list ? (
            <PlacementList
              onClose={() => {
                setList(false)
                focusPane('stage')
              }}
            />
          ) : (
            <PlayingProvider value={playing}>
              <Details
                folded={folded}
                onFold={setFolded}
                onList={() => setList(true)}
                onRules={showRules}
                scene={<SceneDetails />}
              />
            </PlayingProvider>
          )}
        </div>
        <Divider onRest={(next) => bench.view.set({ panes: next })} />
        <Rulebook
          {...forRulebook}
          bringSound={bringSound}
          previewJuice={(juice, on) => {
            forRulebook.previewJuice(juice, on)
            hearJuice(juice)
          }}
          {...open.play.rulebook}
          showAbout={about}
          onValue={showValue}
          onThing={showSettings}
          newThing={openNewThing}
          extra={panes === 'rulebook' ? paneSwitch : extra}
        />
        <LessonCard
          playing={playing}
          marks={open.play.marks}
          onShare={() => setSheet('share')}
          onOwnGame={props.onOwnGame}
        />
        <Challenges />
      </main>
      {sheet === 'scenes' && <ScenesSheet onClose={closeSheet} />}
      {sheet === 'project' && <ProjectSheet onClose={closeSheet} />}
      {sheet === 'sounds' && <SoundsSheet onClose={closeSheet} />}
      <ShelfSheet />
      {sheet === 'share' && <Share onClose={closeSheet} onSaveFile={() => void save()} />}
      {sheet === 'finder' && (
        <Finder
          pane={from.current}
          onClose={closeSheet}
          onValue={(id) => {
            const { here } = ruleCounts(bench.project.get().checked.index, bench.view.get().scene, id)
            if (here > 0) showRules(id)
            else showValue(id)
          }}
          places={[
            { words: 'Sounds: hear and add them', about: 'Sheet', run: () => setSheet('sounds') },
            { words: 'Scenes', about: 'Sheet', run: () => setSheet('scenes') },
            { words: 'Project', about: 'Sheet', run: () => setSheet('project') },
            { words: 'Share', about: 'Sheet', run: () => setSheet('share') },
            isLesson(session.id)
              ? { words: 'First lesson: go on with it', about: '', run: openLesson }
              : { words: 'First lesson: make your first game', about: 'A new game', run: onLesson },
            ...(hasChallenges(session.id)
              ? [
                  {
                    ...{ words: 'Something to try in this game', about: '' },
                    run() {
                      changeGame(session.id, { open: true, folded: false })
                      if (panes === 'stage') bench.view.set({ panes: narrow ? 'rulebook' : 'both' })
                    },
                  },
                ]
              : []),
            { words: 'Home', about: '', run: onHome },
          ]}
        />
      )}
      <Dialog
        title="The file has been changed"
        isOpen={changedOutside !== null}
        onClose={() => setChangedOutside(null)}
        actions={
          <>
            <Button
              look="main"
              onPress={() => {
                setChangedOutside(null)
                void save({ elsewhere: true })
              }}
            >
              Save another file
            </Button>
            <Button
              onPress={() => {
                setChangedOutside(null)
                void save({ overwrite: true })
              }}
            >
              Write over it
            </Button>
            <Button onPress={() => setChangedOutside(null)}>Cancel</Button>
          </>
        }
      >
        <p>Something else has changed {changedOutside}. Nothing has been written over it.</p>
      </Dialog>
    </>
  )
}
/** Beside the button of the file, where there is room, so nothing moves and nothing is covered. */
function KeptLine(props: { persistent: boolean | null; onSave(): void; onClose(): void }) {
  const { persistent, onSave, onClose } = props
  const { announce } = useBench()
  const { first, before, after } = keptWords(persistent)
  // Heard once, when it comes. The browser may answer later, and then the words change.
  const heard = useRef(false)
  useEffect(() => {
    if (!heard.current) announce(`${first} ${before}Save a file${after}`)
    heard.current = true
  }, [announce, first, before, after])
  return (
    <div className="kept-note" role="note">
      <p>
        {first} <br />
        {before}
        <Button look="bare" className="link" onPress={onSave}>
          Save a file
        </Button>
        {after}
      </p>
      <IconButton icon="close" name="Close this note" small look="bare" onPress={onClose} />
    </div>
  )
}
function useNarrow(): boolean {
  const query = useMemo(() => matchMedia('(max-width: 1023px)'), [])
  return useSyncExternalStore(
    (changed) => {
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => query.matches,
  )
}
let move: AbortController | null = null
/**
 * Moves focus once the page has been drawn. A computer that is busy draws late: the first key makes the move at once, so
 * that the keys after it go to the right place, and after a click somewhere else nothing is taken away from there.
 */
function whenDrawn(run: () => void) {
  move?.abort()
  const mine = new AbortController()
  move = mine
  const now = () => {
    if (mine.signal.aborted) return
    mine.abort()
    run()
  }
  requestAnimationFrame(now)
  const early = { capture: true, signal: mine.signal }
  addEventListener('keydown', now, early)
  addEventListener('pointerdown', () => mine.abort(), early)
}
/** What had focus when a sheet opened: the Finder lists the keys of that pane, and focus goes back there. */
function useKeepPane(from: React.RefObject<Pane | null>, sheet: string | null) {
  const last = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (sheet) return
    const look = ({ target }: FocusEvent) => {
      const pane = paneOf(target as Element)
      if (!pane) return
      from.current = pane
      last.current = target as HTMLElement
    }
    document.addEventListener('focusin', look)
    // A button that was pressed may be gone, and focus with it. The next key goes on from there.
    const regain = ({ target }: KeyboardEvent) => {
      if (target !== document.body || !from.current) return
      if (last.current?.isConnected) last.current.focus()
      if (document.activeElement !== document.body) return
      const box = document.querySelector(`[data-pane="${from.current}"]`)
      // Not a field: it would take the key as a letter.
      box?.querySelector<HTMLElement>('[role="application"], button')?.focus()
    }
    document.addEventListener('keydown', regain, true)
    return () => {
      document.removeEventListener('keydown', regain, true)
      document.removeEventListener('focusin', look)
    }
  }, [from, sheet])
}
function TopBar(props: {
  state: SessionState
  playing: boolean
  store: Store
  onHome(): void
  onSave(way?: SaveWay): void
  onPlay(): void
  onUndo(): void
  onRedo(): void
  onFind(): void
  onOpen(id: string): void
  note: ReactNode
}) {
  const { state, playing, onHome, onSave, onPlay, onUndo, onRedo, onFind, note } = props
  const { bench } = useBench()
  const title = useProject(({ project }) => project.title)
  const undoes = useProject((now) => now.undo)
  const redoes = useProject((now) => now.redo)
  const id = useView((view) => view.scene)
  const scene = useProject(({ project }) => project.scenes.find((each) => each.id === id)?.name ?? '')
  // "25 min old" grows older by itself.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const file = fileWords(state.file, now, (at) => clock.format(at))
  const isDownload = state.file.kind !== 'none' && state.file.how === 'sentToDownloads'
  return (
    <header className="top-bar">
      <Logo />
      <nav className="crumbs" aria-label="Where you are">
        <Button look="bare" onPress={onHome}>
          Home
        </Button>
        <span aria-hidden="true">/</span>
        <Button
          look="bare"
          onPress={() => bench.view.set({ sheet: 'project' })}
          aria-label={`Project: ${title}`}
        >
          <span className="cut">{title}</span>
        </Button>
        <span aria-hidden="true">/</span>
        <Button
          look="bare"
          onPress={() => bench.view.set({ sheet: 'scenes' })}
          aria-label={`Scene: ${scene}. All scenes`}
        >
          <span className="cut">{scene}</span> <Icon name="down" />
        </Button>
      </nav>
      <IconButton
        icon="undo"
        name={undoes ? `Undo: ${undoes}` : 'Nothing to undo'}
        keys="mod+z"
        isDisabled={!undoes}
        onPress={onUndo}
      />
      <IconButton
        icon="redo"
        name={redoes ? `Redo: ${redoes}` : 'Nothing to redo'}
        keys="mod+shift+z"
        isDisabled={!redoes}
        onPress={onRedo}
      />
      <span className="push" />
      {note}
      <Button onPress={onFind} className="find" aria-label="Find">
        <Icon name="search" /> <span>Find</span> <kbd>?</kbd>
      </Button>
      <div className="joined">
        <Button
          onPress={() => onSave()}
          aria-label={`${file}. ${isDownload ? 'Download again' : 'Save a file'}`}
        >
          {file}
        </Button>
        <PopoverButton
          label="Where this game is"
          placement="bottom end"
          button={
            <Button className="square" aria-label="Where this game is">
              <Icon name="down" />
            </Button>
          }
        >
          {(close) => (
            <div className="where">
              <h3>File</h3>
              <p>
                {state.file.kind === 'none'
                  ? 'You have no file of this game yet. A file is the only copy that lasts.'
                  : isDownload
                    ? `${state.file.name}, sent to your downloads ${whenWords(state.file.at, now)}. Look there whether it has arrived.`
                    : `${state.file.name}, ${state.file.how === 'opened' ? 'opened' : 'saved'} ${whenWords(state.file.at, now)}.`}
              </p>
              <h3>This browser</h3>
              <p>{browserWords(state.browser, (at) => clock.format(at))}</p>
              <div className="row">
                <Button
                  small
                  look="main"
                  onPress={() => {
                    close()
                    onSave()
                  }}
                >
                  {isDownload ? 'Download again' : 'Save a file'}
                </Button>
                {state.file.kind !== 'none' && canWriteFiles() && (
                  <Button
                    small
                    onPress={() => {
                      close()
                      onSave({ elsewhere: true })
                    }}
                  >
                    {isDownload ? 'Save a file' : 'Save somewhere else'}
                  </Button>
                )}
              </div>
            </div>
          )}
        </PopoverButton>
      </div>
      <Button onPress={() => bench.view.set({ sheet: 'share' })}>Share</Button>
      <SettingsButton />
      <Button look="play" onPress={onPlay} aria-keyshortcuts="Control+Enter Meta+Enter">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="9.5" fill="#14231e" />
          <path d={playing ? 'M6.5 6.5h7v7h-7Z' : 'M8 5.5l6.5 4.5L8 14.5Z'} fill="#ffd23f" />
        </svg>
        {playing ? 'Stop' : 'Play'}
        <span className="unseen"> ({keyWords('mod+enter')})</span>
      </Button>
    </header>
  )
}

function PaneIcon({ kind }: { kind: 'stage' | 'both' | 'rulebook' }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      {kind === 'stage' && <path d="M3 4h14v12H3Z" fill="currentColor" />}
      {kind === 'both' && <path d="M3 4h14v12H3ZM10 4v12" />}
      {kind === 'rulebook' && <path d="M3 5h14M3 10h14M3 15h14" />}
    </svg>
  )
}
/** It has three resting places. The switch does the same without dragging. */
function Divider({ onRest }: { onRest(panes: 'stage' | 'both' | 'rulebook'): void }) {
  const from = useRef<number | null>(null)
  return (
    <div
      className="divider"
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        from.current = event.clientX
      }}
      onPointerUp={({ clientX }) => {
        const start = from.current
        from.current = null
        if (start === null || Math.abs(clientX - start) < 40) return
        const place = clientX / innerWidth
        onRest(place > 0.8 ? 'stage' : place < 0.3 ? 'rulebook' : 'both')
      }}
    />
  )
}
