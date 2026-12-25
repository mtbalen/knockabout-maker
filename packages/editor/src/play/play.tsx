// The Play pane: spec 04 section 5. It stands where the Stage was, at the same size.
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  Button,
  keyWords,
  MenuButton,
  Strip,
  useBench,
  useProject,
  useShortcuts,
  useView,
} from '../shell/ui/index.ts'
import { followWith } from '../stage/view-commands.ts'
import { setTrait } from '../things/commands.ts'
import { aimlessIn, onlyHero } from '../things/fitting.ts'
import { createFrameHost, newSeed } from './frame-host.ts'
import type { PlayLink } from './link.ts'
import { isThere, type PlaySession, startPlay } from './session.ts'
import { pauseWords, timeWords, valuesShown } from './words.ts'
import './play.css'

/** How long the line about keys is shown. Steps. */
const HINT = 300

export interface Still {
  picture: HTMLCanvasElement | null
  colour: string
}
export interface PlayProps {
  onStop(): void
  /** What the shell adds to the header: the switch between panes. */
  extra?: ReactNode
  link: PlayLink
  /** What stands in the frame until the game has drawn: the scene as it starts, or at least its colour. */
  still?: Still | undefined
  /** Another page in place of the player. For tests. */
  player?: string
}
export function Play({ onStop, extra, link, still, player }: PlayProps) {
  const { bench, pictures, focusPane } = useBench()
  const pane = useRef<HTMLElement>(null)
  const home = useRef<HTMLDivElement>(null)
  const wide = useProject(({ committed: { viewSize } }) => viewSize.width / viewSize.height)
  const [session, setSession] = useState<PlaySession | null>(null)
  const stop = () => {
    onStop()
    focusPane('stage')
  }
  const latest = useRef(stop)
  latest.current = stop
  // Before the browser shows anything: the bar above the game comes with the session, and the picture must not jump.
  useLayoutEffect(() => {
    if (!home.current) return
    const at = home.current
    const made = startPlay({
      ...{ bench, link, newSeed },
      blob: (asset) => pictures.blob(asset),
      open: (told) => createFrameHost(at, told, player),
      key(key) {
        if (key === 'stop') latest.current()
        else pane.current?.querySelector('button')?.focus()
      },
    })
    setSession(made)
    return () => made.stop()
  }, [bench, link, pictures, player])
  return (
    <section className="play-pane" data-pane="play" aria-label="Play" ref={pane}>
      {session && <Head session={session} onStop={stop} extra={extra} />}
      <div className="play-game">
        <div className="play-home" ref={home} style={{ '--wide': wide } as CSSProperties}>
          {still && <StillPicture still={still} session={session} />}
        </div>
        {session && <Over session={session} onStop={stop} />}
      </div>
    </section>
  )
}
/** Over the frame, which is black at first. It lets every click through, and goes with the game's first picture. */
function StillPicture({ still, session }: { still: Still; session: PlaySession | null }) {
  const place = useRef<HTMLDivElement>(null)
  const isDrawn = useSyncExternalStore(session?.subscribe ?? nothing, () => {
    const now = session?.get()
    return now !== undefined && isThere(now)
  })
  const [isOver, setOver] = useState(false)
  useLayoutEffect(() => {
    if (still.picture) place.current?.replaceChildren(still.picture)
  }, [still])
  useEffect(() => {
    if (!isDrawn) return
    // One more picture of the page, so that what the game drew is there when this goes.
    const frame = requestAnimationFrame(() => setOver(true))
    return () => cancelAnimationFrame(frame)
  }, [isDrawn])
  if (isOver) return null
  return <div className="play-still" ref={place} style={{ background: still.colour }} aria-hidden="true" />
}
const nothing = () => () => {}
const usePlay = <T,>(session: PlaySession, select: (state: ReturnType<PlaySession['get']>) => T): T =>
  useSyncExternalStore(session.subscribe, () => select(session.get()))

function Head({ session, onStop, extra }: { session: PlaySession; onStop(): void; extra: ReactNode }) {
  const phase = usePlay(session, (now) => now.phase)
  const seed = usePlay(session, (now) => now.seed)
  const restartFor = usePlay(session, (now) => now.restartFor)
  const ended = usePlay(session, (now) => now.ended !== null)
  const started = useRef(false)
  useEffect(() => {
    if (phase !== 'running' || started.current) return
    started.current = true
    session.focus()
  }, [phase, session])
  const paused = phase === 'paused'
  const there = paused || phase === 'running'
  /** After the end there are no more steps, only a restart. */
  const goes = there && !ended
  /** Whoever carries on wants to play, so the keys go to the game again. A menu that closes has to let go first. */
  const intoGame = () => requestAnimationFrame(() => session.focus())
  const toggle = () => {
    if (!goes) return
    if (paused) {
      session.resume()
      intoGame()
    } else session.pause()
  }
  const step = () => {
    if (paused && goes) session.step()
  }
  useShortcuts('play', [
    { keys: 'p', words: 'Pause, or carry on', run: toggle },
    { keys: '.', words: 'One step', run: step },
  ])
  const words =
    there && ended
      ? 'Ended'
      : { starting: 'Starting', running: 'Playing', paused: 'Paused', gone: 'Stopped' }[phase]
  return (
    <header className="pane-head">
      <h2 className={`play-phase ${there && ended ? 'ended' : phase}`}>{words}</h2>
      <Button small onPress={onStop} aria-keyshortcuts="Control+Enter Meta+Enter">
        Stop
      </Button>
      <Button small isDisabled={!goes} onPress={toggle} aria-keyshortcuts="P">
        {paused ? 'Resume' : 'Pause'}
      </Button>
      <Button small isDisabled={!paused || !goes} onPress={step} aria-label="One step" aria-keyshortcuts=".">
        Step
      </Button>
      <Button
        small
        isDisabled={!there}
        onPress={() => {
          session.restart()
          if (!paused) intoGame()
        }}
        {...(restartFor > 0 ? { look: 'main' as const } : {})}
      >
        {restartFor > 0 ? `Restart to see ${counted(restartFor)}` : 'Restart'}
      </Button>
      <MenuButton
        small
        label="More about this run"
        isDisabled={!there}
        list={[
          {
            heading: `Seed ${seed}`,
            entries: [
              {
                ...{ id: 'seed', words: 'Restart with a new seed' },
                run: () => {
                  session.restart({ newSeed: true })
                  if (!paused) intoGame()
                },
              },
            ],
          },
        ]}
      />
      <Figures session={session} />
      {extra}
    </header>
  )
}
const counted = (changes: number) => `${changes} ${changes === 1 ? 'change' : 'changes'}`

/** What lies over the game: messages at the top, and one line at the foot. */
function Over({ session, onStop }: { session: PlaySession; onStop(): void }) {
  const { bench, goTo } = useBench()
  const state = usePlay(session, (now) => now)
  const project = useProject((now) => now.committed)
  const why = pauseWords(state, project)
  const { rule, lost } = state
  // Said once in a run of Play. Whoever closes it wants it so.
  const [isKnown, setKnown] = useState(false)
  const scene = useView((view) => view.scene)
  const [isHeard, setHeard] = useState(false)
  const at = project.scenes.find(({ id }) => id === scene)
  const idle = !isHeard && state.phase === 'running' && at ? aimlessIn(project, at) : null
  const prey = idle && at ? onlyHero(project, at, idle) : null
  const hero = !isKnown && state.phase === 'running' && project.things.find(({ id }) => id === lost?.thing)
  const over = { words: 'Back to the Stage', run: onStop }
  return (
    <>
      <div className="play-says" role="status">
        {why && (
          <Strip
            bad={state.why !== 'rule'}
            actions={
              state.phase === 'gone'
                ? [over]
                : [
                    ...(rule === null
                      ? []
                      : [
                          {
                            words: 'Show the rule',
                            run: () => goTo({ selection: { kind: 'rules', ids: [rule] } }),
                          },
                        ]),
                    {
                      words: 'Carry on',
                      run: () => {
                        session.resume()
                        session.focus()
                      },
                    },
                  ]
            }
          >
            {why}
          </Strip>
        )}
        {state.silent && (
          <Strip bad actions={[{ words: 'Stop the game', run: onStop }]}>
            The game is not answering.
          </Strip>
        )}
        {idle && (
          <Strip
            actions={[
              prey
                ? {
                    words: `Let it follow ${prey.name}, and restart`,
                    run: () => {
                      const value = prey.id
                      bench.project.run(setTrait, { id: idle.id, type: 'chaser', key: 'target', value })
                      session.restart()
                      session.focus()
                    },
                  }
                : {
                    words: 'Choose whom',
                    run: () => goTo({ selection: { kind: 'things', ids: [idle.id] } }),
                  },
            ]}
            onClose={() => setHeard(true)}
          >
            {idle.name} is a Chaser with nobody to follow, so it stands still.
          </Strip>
        )}
        {hero && lost && (
          <Strip
            actions={[
              {
                words: `Let the view follow ${hero.name}, and restart`,
                run: () => {
                  bench.project.run(followWith, lost)
                  // Copies that are playing already keep the traits that they began with.
                  session.restart()
                  session.focus()
                },
              },
            ]}
            onClose={() => setKnown(true)}
          >
            {hero.name} is out of sight.
          </Strip>
        )}
        {state.waiting > 0 && <Strip>{counted(state.waiting)} waiting for the next step.</Strip>}
        {state.missing > 0 && state.step < HINT && (
          <Strip>
            {state.missing === 1 ? 'A picture or sound is' : `${state.missing} pictures or sounds are`}{' '}
            missing.
          </Strip>
        )}
        {state.soundBlocked && state.phase === 'running' && <Strip>Click the game for sound.</Strip>}
      </div>
      {state.phase === 'running' && state.step < HINT && (
        <p className="play-under">Esc leaves the game. {keyWords('mod+enter')} stops it.</p>
      )}
    </>
  )
}
/** Time, the first Values and Copies, beside the buttons, where there is room for text of a good size. */
function Figures({ session }: { session: PlaySession }) {
  const state = usePlay(session, (now) => now)
  const project = useProject((now) => now.committed)
  return (
    <p className="play-figures">
      <span className="mono">{timeWords(state.step)}</span>
      {valuesShown(project, state.values).map(({ id, name, value }) => (
        <span key={id} data-value={id}>
          {name} <span className="mono">{value}</span>
        </span>
      ))}
      <span>
        Copies <span className="mono">{state.copies}</span>
      </span>
    </p>
  )
}
