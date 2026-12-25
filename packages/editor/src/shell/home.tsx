import { fileWords, type OpenResult, type ProjectSummary, type Received, type Store } from '@knockabout/store'
import { useCallback, useEffect, useRef, useState } from 'react'
import { beginChallenges } from '../challenges/index.ts'
import { lesson as kept, unfinished } from '../lesson/index.ts'
import { look, UpdateStrip, useNotStored } from '../offline/index.ts'
import { warmMeadow } from '../shelf/meadow.ts'
import { freeName } from '../things/index.ts'
import { readFile } from './files.ts'
import { frontNow } from './front.ts'
import { HomeFront } from './home-front.tsx'
import { Logo } from './logo.tsx'
import { type Finished, PlayFinished } from './play-finished.tsx'
import { fetchWords, type SampleFile } from './sample-facts.ts'
import { SAMPLES, type Sample, slugOf } from './samples.ts'
import { SettingsButton } from './settings-button.tsx'
import { type StarterId, start } from './starters.ts'
import { Button, Dialog, MenuButton, Strip, useLocal } from './ui/index.ts'
import './home.css'

/** In the address while a finished game is played. App reads it as Home. */
const PLAYING = '#/playing'
const SAMPLE_FILES = SAMPLES.flatMap(({ from }) => ('file' in from ? [from.file] : []))

/** Once for each visit, so it is the same when somebody comes back from the bench. */
const FRONT = frontNow(SAMPLES)
/**
 * What each start looks like: drawn from the starts themselves, and tests/shell/starters.spec.ts compares them. `at` is
 * the middle of the part that the card shows.
 */
const STARTS: { id: StarterId; name: string; about: string; picture: string; at: string }[] = [
  {
    ...{ id: 'sideOn', name: 'Run and jump', about: 'Arrows run, Space jumps', at: '18% 88%' },
    picture: new URL('./starts/side-on.png', import.meta.url).href,
  },
  {
    ...{ id: 'fromAbove', name: 'Seen from above', about: 'Walk with the arrows', at: '50% 50%' },
    picture: new URL('./starts/from-above.png', import.meta.url).href,
  },
  {
    ...{ id: 'isometric', name: 'Seen from a corner', about: 'Walk round the blocks', at: '50% 50%' },
    picture: new URL('./starts/isometric.png', import.meta.url).href,
  },
  {
    ...{ id: 'empty', name: 'Nothing yet', about: 'A bare floor', at: '50% 50%' },
    picture: new URL('./starts/empty.png', import.meta.url).href,
  },
]
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
/** "today at 14:32", "on Monday 3 March". */
export function whenWords(at: number, now: number): string {
  const same = new Date(at).toDateString() === new Date(now).toDateString()
  return same ? `today at ${clock.format(at)}` : `on ${day.format(at)}`
}
const EXPORTED =
  'This is a copy of a game that was shared to be played. It holds only what the game uses: notes and unused Things are not in it, and its sounds cannot be changed in the sound maker.'
const NO_ROOM = {
  full: 'This browser has no room left, so the file was not brought in. Nothing else has changed.',
  unavailable: 'This browser is not letting Knockabout store anything, so the file was not brought in.',
}

export function Home(props: {
  store: Store
  busy: boolean
  /** Buttons can be pressed while the page is still busy. They act once this is done. */
  ready(): Promise<unknown>
  message: string | null
  onMessage(message: string | null): void
  onOpen(id: string): void
  /** `note` is said on the bench. */
  onMade(made: OpenResult & { ok: true }, note?: string): void
  /** Makes a new game, and shows the first lesson in it. */
  onLesson(): Promise<void>
  onRestart(): Promise<boolean>
}) {
  const { store, busy, ready, message, onMessage, onOpen, onMade, onLesson, onRestart } = props
  const [projects, setProjects] = useState<ProjectSummary[] | null | undefined>(undefined)
  const [working, setWorking] = useState(false)
  // One job at a time. The buttons are never disabled for it: a disabled button loses focus, and ignores keys silently.
  const atWork = useRef(false)
  const here = useRef(false)
  /** A finished game is on its way. */
  const fetching = useRef<AbortController | null>(null)
  const [fetched, setFetched] = useState<{ file: SampleFile; why: 'play' | 'copy' } | null>(null)
  /** A finished game that is being played, over this page. */
  const [playing, setPlaying] = useState<Finished | null>(null)
  const outOfReach = useNotStored(SAMPLE_FILES)
  const begun = useLocal(kept, (now) => unfinished(projects ?? [], now)) !== null
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      fetching.current?.abort()
      fetching.current = null
    }
  }, [])
  const oneJob = useCallback(
    async (job: () => Promise<void>) => {
      if (atWork.current) return
      atWork.current = true
      setWorking(true)
      try {
        await ready()
        // The project of the address may have opened meanwhile.
        if (here.current) await job()
      } finally {
        atWork.current = false
        setWorking(false)
      }
    },
    [ready],
  )
  const [removing, setRemoving] = useState<ProjectSummary | null>(null)
  const [differs, setDiffers] = useState<{
    received: Extract<Received, { kind: 'differs' }>
    title: string
    savedAt: number
  } | null>(null)
  useEffect(() => {
    let here = true
    const look = () =>
      void store
        .projects()
        .catch(() => null)
        .then((found) => {
          if (here) setProjects(found)
        })
    look()
    const stop = store.subscribe(look)
    return () => {
      here = false
      stop()
    }
  }, [store])

  // A new game from the side needs it, and nobody should wait for it after the click.
  useEffect(() => {
    const timer = setTimeout(warmMeadow, 300)
    return () => clearTimeout(timer)
  }, [])
  const begin = (id: StarterId) =>
    oneJob(async () => {
      try {
        const known = (await store.projects().catch(() => null)) ?? []
        const { project, files } = await start(
          id,
          known.map(({ title }) => ({ name: title })),
        )
        const made = await store.create(project, files)
        beginChallenges(made.project, id)
        onMade(made)
      } catch {
        onMessage('That could not be started. Try again.')
      }
    })
  /** A copy of a sample game, beside the others. */
  const takeApart = async (sample: Sample) => {
    if ('start' in sample.from) return begin(sample.from.start)
    const file = await bring(sample, 'copy')
    if (file) await copyOf(file)
  }
  const copyOf = ({ name, project, assets, slug }: Finished) =>
    oneJob(async () => {
      try {
        const known = (await store.projects().catch(() => null)) ?? []
        const title = freeName(
          known.map((each) => ({ name: each.title })),
          project.title,
        )
        const made = await store.create({ ...project, title }, assets)
        beginChallenges(made.project, slug)
        onMade(made)
      } catch {
        onMessage(`${name} could not be opened. Try again.`)
      }
    })
  /** Fetches and reads it. Null: it was given up, or a message says why not. */
  const bring = async ({ name, from }: Sample, why: 'play' | 'copy'): Promise<Finished | null> => {
    if ('start' in from) return null
    // It may take a while, so everything else on this page can be used meanwhile, and the last choice counts.
    fetching.current?.abort()
    const mine = new AbortController()
    fetching.current = mine
    setFetched({ file: from, why })
    onMessage(null)
    const failed = () => {
      // Its card then says what it needs.
      void look()
      onMessage(`${name} could not be opened. Are you offline? Try again.`)
      return null
    }
    const file = await fetch(from.file, { signal: mine.signal })
      .then(async (answer) => (answer.ok ? new File([await answer.blob()], `${name}.knock`) : null))
      .catch(() => null)
    // Reading a large one takes a moment too, and can be given up as well.
    const read = file && (await readFile(file).catch(() => null))
    if (fetching.current !== mine) return null
    stopFetching()
    if (!read?.ok) return failed()
    const { project, assets } = read.file
    return { name, project, assets, slug: slugOf(from) }
  }
  /** Where the keys go when the game is left: the button that began it. */
  const began = useRef<string | null>(null)
  const play = async (sample: Sample, from: 'front' | 'list') => {
    const { name } = sample
    began.current =
      from === 'list' ? `Play ${name}` : name === FRONT?.big.name ? `Play: ${name}` : `${name}: play`
    const file = await bring(sample, 'play')
    if (!file || !here.current) return
    // So that Back comes home. A reload does too, for the file is not kept in the address.
    history.pushState(null, '', PLAYING)
    setPlaying(file)
  }
  useEffect(() => {
    if (!playing) return
    const back = () => setPlaying(null)
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [playing])
  const wasPlaying = useRef(false)
  useEffect(() => {
    if (!playing && wasPlaying.current)
      document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(began.current ?? '')}"]`)?.focus()
    wasPlaying.current = playing !== null
  }, [playing])
  const stopFetching = () => {
    fetching.current?.abort()
    fetching.current = null
    setFetched(null)
  }
  const lesson = () =>
    oneJob(async () => {
      try {
        await onLesson()
      } catch {
        onMessage('That could not be started. Try again.')
      }
    })
  const settle = (result: { ok: true; id: string } | { ok: false; why: keyof typeof NO_ROOM }) => {
    if (result.ok) onOpen(result.id)
    else onMessage(NO_ROOM[result.why])
  }
  const receive = useCallback(
    (file: File, handle?: FileSystemFileHandle) =>
      oneJob(async () => {
        onMessage(null)
        const read = await readFile(file, handle)
        if (!read.ok) return onMessage(read.words)
        if (read.exported) {
          // It may be somebody else's, and it is less than the project was. So it never takes the place of one.
          const { project, assets } = read.file
          const known = (await store.projects().catch(() => null)) ?? []
          const title = freeName(
            known.map((each) => ({ name: each.title })),
            project.title,
          )
          return onMade(await store.create({ ...project, title }, assets), EXPORTED)
        }
        const received = await store.receive(read.file)
        if (received.kind === 'ready') onOpen(received.id)
        else if (received.kind === 'failed') onMessage(NO_ROOM[received.why])
        else setDiffers({ received, title: read.file.project.title, savedAt: file.lastModified })
      }),
    [store, onMessage, onOpen, onMade, oneJob],
  )
  // The cards appear in their final places, and nothing that the browser answers later may move them: a card that moves
  // between press and release loses the click. So they wait for the list, but not for ever.
  const [places, setPlaces] = useState<'waiting' | 'mineFirst' | 'mineLast' | 'mineLast late'>('waiting')
  const mine = projects === undefined ? undefined : Boolean(projects?.length)
  useEffect(() => {
    if (places !== 'waiting') return
    if (mine !== undefined) return setPlaces(mine ? 'mineFirst' : 'mineLast')
    const enough = setTimeout(() => setPlaces('mineLast late'), 2000)
    return () => clearTimeout(enough)
  }, [places, mine])
  const card = (sample: Sample) => (
    <SampleCard
      key={sample.name}
      sample={sample}
      fetching={fetched && fetched.file === sample.from ? fetched.why : null}
      outOfReach={'file' in sample.from && outOfReach.has(sample.from.file)}
      onOpen={() => void takeApart(sample)}
      onPlay={() => void play(sample, 'list')}
      onStop={stopFetching}
    />
  )
  const all = useRef<HTMLHeadingElement>(null)
  const front = FRONT && (
    <HomeFront
      front={FRONT}
      fetched={fetched}
      outOfReach={({ from }) => 'file' in from && outOfReach.has(from.file)}
      onPlay={(sample) => void play(sample, 'front')}
      onOpen={(sample) => void takeApart(sample)}
      onStop={stopFetching}
      onAll={() => {
        all.current?.focus({ preventScroll: true })
        all.current?.scrollIntoView({ block: 'start' })
      }}
      onLesson={places === 'mineFirst' ? null : () => void lesson()}
    />
  )
  const waits = useSlow(busy || working || places === 'waiting')
  if (playing)
    return (
      <PlayFinished
        game={playing}
        savedGames={store.savedGames}
        onHome={() => history.back()}
        onLookInside={() => {
          // Back from the copy then comes Home, and not to an address without a game.
          history.replaceState(null, '', '#/')
          setPlaying(null)
          void copyOf(playing)
        }}
      />
    )
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a file may be dropped anywhere; "Open a file" does the same
    <div
      className="home"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        const [file] = event.dataTransfer.files
        if (file) void receive(file)
      }}
    >
      <header className="top-bar">
        <h1>
          <Logo />
        </h1>
        <span className="push" />
        <OpenFile onFile={(file, handle) => void receive(file, handle)} />
        <SettingsButton />
      </header>
      <div role="status">
        {message && <Strip onClose={() => onMessage(null)}>{message}</Strip>}
        <UpdateStrip leave={onRestart} />
      </div>
      <p className="waits" role="status">
        {waits && (places === 'waiting' ? 'Looking for your games…' : 'Opening…')}
      </p>
      <main aria-busy={busy || working || places === 'waiting'}>
        <div className={`in ${places}`}>
          {places !== 'mineFirst' && front}
          {projects === null && (
            <div className="no-store">
              <Strip bad>
                This browser is not letting Knockabout store anything. You can still make a game. Save it as a
                file before you close the tab.
              </Strip>
            </div>
          )}
          {projects && projects.length > 0 && (
            <section className="mine">
              <h2>Carry on</h2>
              <ul className="cards">
                {projects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onOpen={onOpen}
                    onRemove={() => setRemoving(project)}
                  />
                ))}
              </ul>
              <p className="quiet small where">
                These are in this browser, which may delete them. A file is the only copy that lasts.
              </p>
            </section>
          )}
          <section>
            <h2>Start your own</h2>
            <ul className="starts">
              {STARTS.map(({ id, name, about, picture, at }) => (
                <li key={id}>
                  <Button onPress={() => void begin(id)}>
                    <span className="picture">
                      <img src={picture} alt="" style={{ transformOrigin: at }} />
                    </span>
                    <span className="says">
                      <strong>{name}</strong>
                      <small>{about}</small>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
            {places === 'mineFirst' && (
              <p className="lesson-line">
                {begun ? 'The first lesson is not finished.' : 'New here?'}{' '}
                <Button small look="bare" className="link" onPress={() => void lesson()}>
                  {begun ? 'Go on with it' : 'Make your first game, in six small steps'}
                </Button>
              </p>
            )}
          </section>
          {places === 'mineFirst' && front}
          <section className="sample-place">
            <h2 ref={all} tabIndex={-1}>
              Take one apart
            </h2>
            <ul className="cards">{SAMPLES.filter(({ whole }) => !whole).map(card)}</ul>
          </section>
          {SAMPLES.some(({ whole }) => whole) && (
            <section className="finished-games">
              <h2>Finished games</h2>
              <ul className="cards">{SAMPLES.filter(({ whole }) => whole).map(card)}</ul>
            </section>
          )}
        </div>
        <Court />
      </main>
      <Dialog
        title={`Delete ${removing?.title ?? ''}?`}
        role="alertdialog"
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        actions={
          <>
            <Button onPress={() => setRemoving(null)}>Keep it</Button>
            <Button
              look="bad"
              onPress={async () => {
                const gone = removing
                setRemoving(null)
                if (!gone) return
                const result = await store.remove(gone.id)
                if (result === 'open')
                  onMessage(`${gone.title} is open in another tab. Close it there first.`)
                if (result === 'failed') onMessage(`${gone.title} could not be deleted. Try again.`)
              }}
            >
              Delete it for ever
            </Button>
          </>
        }
      >
        <p>
          It goes from this browser, with its versions. This cannot be undone.{' '}
          {removing?.file.kind === 'none' ? 'You have no file of it.' : 'A file you saved stays where it is.'}
        </p>
      </Dialog>
      <Dialog
        title={`You already have ${differs?.title ?? 'this game'} here`}
        isOpen={differs !== null}
        onClose={() => setDiffers(null)}
        actions={
          <>
            <Button
              look="main"
              onPress={async () => {
                const { received } = differs as NonNullable<typeof differs>
                setDiffers(null)
                settle(await received.openAsCopy())
              }}
            >
              Open as a copy
            </Button>
            <Button
              onPress={async () => {
                const { received } = differs as NonNullable<typeof differs>
                setDiffers(null)
                settle(await received.replaceMine())
              }}
            >
              Replace mine
            </Button>
            <Button onPress={() => setDiffers(null)}>Cancel</Button>
          </>
        }
      >
        {differs && (
          <p>
            Yours was changed {whenWords(differs.received.mine.changedAt, Date.now())}. This file was saved{' '}
            {whenWords(differs.savedAt, Date.now())}. “Replace mine” keeps yours as a version.
          </p>
        )}
      </Dialog>
    </div>
  )
}

/** To learn from: "Open". To play: "Play" first, then "Look inside". */
function SampleCard(props: {
  sample: Sample
  fetching: 'play' | 'copy' | null
  outOfReach: boolean
  onOpen(): void
  onPlay(): void
  onStop(): void
}) {
  const { sample, fetching, outOfReach, onOpen, onPlay, onStop } = props
  const { name, about, picture, size, from, whole } = sample
  /** One button for both, so that it keeps the keys, and no card moves. */
  const button = (why: 'play' | 'copy', words: string, label: string, run: () => void) => (
    <Button
      small
      {...(why === 'play' ? { look: 'main' as const } : {})}
      aria-label={fetching === why ? `Stop fetching ${name}` : label}
      onPress={() => (fetching === why ? onStop() : run())}
    >
      {fetching === why ? 'Stop' : words}
    </Button>
  )
  return (
    <li className="card sample">
      <span className="picture">{picture && <img src={picture} alt="" />}</span>
      <div>
        <h3>{name}</h3>
        <p className="quiet">{about}</p>
        <div className="row">
          {whole && button('play', 'Play', `Play ${name}`, onPlay)}
          {whole
            ? button('copy', 'Look inside', `Look inside ${name}`, onOpen)
            : button('copy', 'Open', `Open the sample ${name}`, onOpen)}
          {size && (
            <p className="size" role="status">
              {fetching && 'file' in from
                ? fetchWords(from)
                : outOfReach
                  ? 'Needs the internet the first time'
                  : size}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}

/** True once `busy` has lasted half a second: quick things need no word. */
function useSlow(busy: boolean): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) return setSlow(false)
    const timer = setTimeout(() => setSlow(true), 500)
    return () => clearTimeout(timer)
  }, [busy])
  return slow && busy
}

function ProjectCard(props: { project: ProjectSummary; onOpen(id: string): void; onRemove(): void }) {
  const { project, onOpen, onRemove } = props
  const { id, title, picture, file, changedAt } = project
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!picture) return
    const made = URL.createObjectURL(new Blob([picture], { type: 'image/png' }))
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [picture])
  return (
    <li className="card">
      <span className="picture">{url && <img src={url} alt="" />}</span>
      <div>
        <h3>{title}</h3>
        <p className="quiet">{fileWords(file, Date.now(), (at) => clock.format(at))}</p>
        <p className="quiet small">Changed {whenWords(changedAt, Date.now())}</p>
        <div className="row">
          <Button small onPress={() => onOpen(id)} aria-label={`Open ${title}`}>
            Open
          </Button>
          <MenuButton
            small
            look="bare"
            label={`Menu of ${title}`}
            list={[{ id: 'delete', words: 'Delete…', bad: true, run: onRemove }]}
          />
        </div>
      </div>
    </li>
  )
}

type Picker = (options: object) => Promise<FileSystemFileHandle[]>
/** With the browser's own picker where there is one, so that Save can write back to the file. */
export function OpenFile(props: { onFile(file: File, handle?: FileSystemFileHandle): void }) {
  const { onFile } = props
  const input = useRef<HTMLInputElement>(null)
  const press = async () => {
    const picker = (window as { showOpenFilePicker?: Picker }).showOpenFilePicker
    if (!picker) return input.current?.click()
    try {
      const [handle] = await picker({
        types: [
          {
            description: 'Knockabout game',
            accept: {
              'application/x-knockabout': ['.knock'],
              'text/html': ['.html'],
              'application/zip': ['.zip'],
            },
          },
        ],
      })
      if (handle) onFile(await handle.getFile(), handle)
    } catch (error) {
      if ((error as Error).name !== 'AbortError') input.current?.click()
    }
  }
  return (
    <>
      <Button onPress={() => void press()}>Open a file</Button>
      <input
        ref={input}
        type="file"
        className="unseen"
        tabIndex={-1}
        aria-label="Knockabout file"
        accept=".knock,.html,.zip"
        onChange={({ target }) => {
          const [file] = target.files ?? []
          target.value = ''
          if (file) onFile(file)
        }}
      />
    </>
  )
}

/** The lines of a sports hall, on the floor that the cards leave free. Decoration. */
function Court() {
  return (
    <svg className="court" aria-hidden="true" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1280 300">
      <g fill="none" strokeWidth="6">
        <path d="M-600 292H1880M640 60V292" stroke="var(--court-1)" />
        <path d="M468 292a172 172 0 0 1 344 0" stroke="var(--court-1)" />
        <path d="M-600 60H1880" stroke="var(--court-3)" />
        <path d="M96 60V230H300V60M980 60V230H1184V60" stroke="var(--court-2)" />
      </g>
    </svg>
  )
}
