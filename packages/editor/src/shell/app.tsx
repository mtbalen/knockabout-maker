// The page: Home or one open project, by the address after the #.
import { newId } from '@knockabout/model'
import type { OpenResult, Store } from '@knockabout/store'
import { useCallback, useEffect, useRef, useState } from 'react'
import { beginLesson, lesson as kept, openLesson, ownGame, unfinished } from '../lesson/index.ts'
import { chance } from '../things/index.ts'
import { BenchPage } from './bench-page.tsx'
import { Home } from './home.tsx'
import { type OpenProject, openProject } from './open-project.ts'
import { drawingsKept } from './parts.tsx'
import { type Route, readRoute, writeRoute } from './route.ts'
import { Shortcuts } from './shortcuts.tsx'
import { start, titleFrom } from './starters.ts'
import { Button, Dialog } from './ui/index.ts'

const PROBLEMS: Record<Exclude<OpenResult, { ok: true }>['why'], string> = {
  notHere: 'That game is not in this browser. If you have its file, open the file.',
  damaged:
    'This browser’s copy of that game is damaged and cannot be opened. If you have its file, open the file.',
  newerFormat: 'That game was made with a newer Knockabout. Update, then open it again.',
  unavailable:
    'This browser is not letting Knockabout store anything, so the game cannot be opened from here.',
}

export function App({ store }: { store: Store }) {
  const [open, setOpen] = useState<OpenProject | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [stuck, setStuck] = useState<(() => void) | null>(null)
  const current = useRef<OpenProject | null>(null)
  // One thing at a time: a quick Back and Forward must not leave two projects open.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const show = useCallback((next: OpenProject | null) => {
    current.current = next
    setOpen(next)
  }, [])
  /** False: it could not be written, and the user chose to stay. */
  const leave = useCallback(async (): Promise<boolean> => {
    const now = current.current
    if (!now) return true
    await drawingsKept()
    await now.cover.finish()
    await now.settle()
    const left = await now.session.close()
    if (left.kind === 'notStored' && now.session.get().mode === 'editing') {
      const lose = await new Promise<boolean>((answer) => {
        setStuck(() => () => answer(true))
        stay.current = () => answer(false)
      })
      setStuck(null)
      if (!lose) return false
      await now.session.close({ loseWork: true })
    }
    now.dispose()
    show(null)
    return true
  }, [show])
  const stay = useRef(() => {})

  const enter = useCallback(
    (result: OpenResult, route: Route & { at: 'bench' }) => {
      if (!result.ok) {
        setMessage(PROBLEMS[result.why])
        history.replaceState(null, '', writeRoute({ at: 'home' }))
        return
      }
      setMessage(null)
      show(openProject(result, route, store))
    },
    [show, store],
  )
  const follow = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const route = readRoute(location.hash)
      const now = current.current
      if (route.at === 'bench' && now?.session.id === route.project) {
        const { bench } = now
        const known = bench.project.get().project.scenes.some(({ id }) => id === route.scene)
        if (route.scene && known && route.scene !== bench.view.get().scene)
          bench.view.set({ scene: route.scene, selection: { kind: 'nothing' } })
        if (route.panes && route.panes !== bench.view.get().panes) bench.view.set({ panes: route.panes })
        return
      }
      setBusy(true)
      if (!(await leave())) {
        // The address goes back to where the work still is.
        if (now) history.replaceState(null, '', writeRoute({ at: 'bench', project: now.session.id }))
      } else if (route.at === 'bench') enter(await store.open(route.project), route)
      setBusy(false)
    })
  }, [enter, leave, store])

  /** When what was asked before is done: opening the project of the address, or closing the last one. */
  const ready = useCallback(() => queue.current, [])

  useEffect(() => {
    follow()
    addEventListener('popstate', follow)
    addEventListener('hashchange', follow)
    return () => {
      removeEventListener('popstate', follow)
      removeEventListener('hashchange', follow)
    }
  }, [follow])

  const go = (route: Route) => {
    history.pushState(null, '', writeRoute(route))
    follow()
  }
  const openHere = (id: string) => {
    setNote(null)
    go({ at: 'bench', project: id })
  }
  /** A project the store has just made and opened. */
  const openMade = (result: OpenResult & { ok: true }, words?: string) => {
    setNote(words ?? null)
    const route = { at: 'bench', project: result.session.id } as const
    history.pushState(null, '', writeRoute(route))
    enter(result, route)
  }
  /**
   * The game with the first lesson in it: the one that was begun, or a new one. From the bench, too: then the open game
   * is closed first.
   */
  const lesson = async () => {
    if (!(await leave())) return
    const known = (await store.projects().catch(() => null)) ?? []
    const begun = unfinished(known, kept.get())
    if (begun) {
      openLesson()
      return openHere(begun)
    }
    const { project, files } = await start(
      'lesson',
      known.map(({ title }) => ({ name: title })),
    )
    const made = await store.create(project, files)
    beginLesson(made.session.id)
    openMade(made)
  }
  const own = async (hero: string) => {
    const now = current.current
    if (!now) return
    const known = (await store.projects().catch(() => null)) ?? []
    const project = ownGame(now.bench.project.get().project, hero, {
      id: newId('project', chance),
      title: titleFrom(
        'My own game',
        known.map(({ title }) => ({ name: title })),
      ),
    })
    if (!project) return
    const { files } = await now.session.assets(project)
    if (!(await leave())) return
    const name = project.things[0]?.name
    openMade(
      await store.create(project, files),
      `This game is new: only ${name} is here, and no rules. Choose its ground in Details. The lesson is at Home.`,
    )
  }
  const editHere = async () => {
    const now = current.current
    if (!now) return
    const { id } = now.session
    if (await leave()) enter(await store.open(id, { editHere: true }), { at: 'bench', project: id })
  }
  return (
    <Shortcuts>
      {open ? (
        <BenchPage
          key={open.session.id}
          open={open}
          note={note}
          store={store}
          onHome={() => go({ at: 'home' })}
          onEditHere={() => void editHere()}
          onOpen={openHere}
          onRestart={leave}
          onLesson={() =>
            void lesson().catch(() => setMessage('The lesson could not be started. Try again.'))
          }
          onOwnGame={(hero) =>
            void own(hero).catch(() => setMessage('A new game could not be started. Try again.'))
          }
        />
      ) : (
        <Home
          store={store}
          busy={busy}
          ready={ready}
          message={message}
          onMessage={setMessage}
          onOpen={openHere}
          onMade={openMade}
          onLesson={lesson}
          onRestart={leave}
        />
      )}
      <Dialog
        title="This work is not stored"
        role="alertdialog"
        isOpen={stuck !== null}
        onClose={() => stay.current()}
        actions={
          <>
            <Button look="main" onPress={() => stay.current()}>
              Stay, and save a file
            </Button>
            <Button look="bad" onPress={() => stuck?.()}>
              Close it and lose the changes
            </Button>
          </>
        }
      >
        <p>This browser could not store your newest changes. They are only in this tab. Save a file first.</p>
      </Dialog>
    </Shortcuts>
  )
}
