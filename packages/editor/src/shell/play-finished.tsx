// A finished game, played straight from Home. No project is made for it: that is what "Look inside" does.
import type { ProjectDoc } from '@knockabout/model'
import type { AssetFiles, Store } from '@knockabout/store'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { type PlaySession, playAlone } from '../play/index.ts'
import { moments } from './moments.ts'
import { Button, Strip } from './ui/index.ts'

export interface Finished {
  /** As its card says it. */
  name: string
  project: ProjectDoc
  assets: AssetFiles
  /** The name of its file. */
  slug: string
}
export function PlayFinished(props: {
  game: Finished
  savedGames: Store['savedGames']
  onHome(): void
  onLookInside(): void
}) {
  const { game, savedGames, onHome, onLookInside } = props
  const pane = useRef<HTMLElement>(null)
  const place = useRef<HTMLDivElement>(null)
  const [session, setSession] = useState<PlaySession | null>(null)
  const home = useRef(onHome)
  const held = useRef<PlaySession | null>(null)
  /** Where they stopped is told first. */
  const leaveTo = (go: () => void) => () => {
    const playing = held.current
    if (playing) void playing.leave().then(go)
    else go()
  }
  home.current = leaveTo(onHome)
  useEffect(() => {
    if (!place.current) return
    const { project, assets } = game
    const made = playAlone(place.current, {
      project,
      read: async (sha) => assets.get(sha) ?? null,
      // Under the id of the game itself, so a best score is still there the next time.
      saved: {
        read: () => savedGames.read(project.id),
        write: (values) => savedGames.write(project.id, values),
      },
      // The game may say that it is not to be kept.
      ...(project.remembers === false
        ? {}
        : {
            moments: {
              read: () => moments.read(project.id),
              write: (text) => moments.write(project.id, text),
            },
          }),
      key(key) {
        if (key === 'stop') home.current()
        else pane.current?.querySelector('button')?.focus()
      },
    })
    if (project.remembers === false) moments.write(project.id, null)
    held.current = made
    setSession(made)
    return () => {
      held.current = null
      made.stop()
    }
  }, [game, savedGames])
  const { width, height } = game.project.viewSize
  return (
    <section className="play-finished" aria-label={`Playing ${game.name}`} ref={pane}>
      <header className="top-bar">
        <Button onPress={leaveTo(onHome)}>Home</Button>
        <h1>{game.name}</h1>
        {session && <Restart session={session} />}
        <span className="push" />
        <Button onPress={leaveTo(onLookInside)}>Look inside</Button>
      </header>
      <div className="place">
        <div ref={place} style={{ '--wide': width / height } as React.CSSProperties} />
        {session && <Says session={session} onHome={onHome} />}
      </div>
    </section>
  )
}
function Restart({ session }: { session: PlaySession }) {
  const { phase, why } = useSyncExternalStore(session.subscribe, session.get)
  const begun = useRef(false)
  useEffect(() => {
    if ((phase !== 'running' && why !== 'card') || begun.current) return
    begun.current = true
    session.focus()
  }, [phase, why, session])
  return (
    <Button
      isDisabled={phase === 'starting' || phase === 'gone'}
      onPress={() => {
        session.restart()
        session.focus()
      }}
    >
      Restart
    </Button>
  )
}
function Says({ session, onHome }: { session: PlaySession; onHome(): void }) {
  const { phase, why, silent, soundBlocked, missing, step } = useSyncExternalStore(
    session.subscribe,
    session.get,
  )
  const back = { words: 'Back to Home', run: onHome }
  const carryOn = {
    words: 'Carry on',
    run() {
      session.resume()
      session.focus()
    },
  }
  return (
    <div className="says" role="status">
      {phase === 'starting' && <Strip>Starting…</Strip>}
      {phase === 'gone' && (
        <Strip bad actions={[back]}>
          The game had to be stopped. Your own games have not been touched.
        </Strip>
      )}
      {phase === 'paused' && why !== 'card' && (
        <Strip actions={[carryOn]}>
          {why === 'slow' ? 'Paused, because this computer cannot keep up with it.' : 'Paused.'}
        </Strip>
      )}
      {silent && phase !== 'gone' && (
        <Strip bad actions={[back]}>
          The game is not answering.
        </Strip>
      )}
      {missing > 0 && step < 300 && <Strip>Some of its pictures or sounds are missing.</Strip>}
      {soundBlocked && phase === 'running' && <Strip>Click the game for sound.</Strip>}
    </div>
  )
}
