// Joins the store, the bench and the pictures of one open project.
import type { OpenResult, ProjectSession, Recovery, Store } from '@knockabout/store'
import { createPlayLink, type PlayLink } from '../play/index.ts'
import { createMarks } from '../rulebook/index.ts'
import { SHELF_COMMANDS } from '../shelf/index.ts'
import { STAGE_COMMANDS, ZOOM } from '../stage/index.ts'
import { type Bench, connect, createBench, type ViewState } from '../state/index.ts'
import { THINGS_COMMANDS } from '../things/index.ts'
import { SHELL_COMMANDS } from './commands.ts'
import { type Cover, createCover, drawCover } from './cover.ts'
import { createKeptNote, type KeptNote } from './kept-note.ts'
import { LOOK_COMMANDS, RULEBOOK_COMMANDS, SHARE_COMMANDS, SOUNDS_COMMANDS } from './parts.tsx'
import type { Route } from './route.ts'
import { createPictures, type Pictures } from './ui/index.ts'

export interface OpenProject {
  bench: Bench
  session: ProjectSession
  pictures: Pictures
  recovery: Recovery | null
  /** The picture on Home. */
  cover: Cover
  /** "Kept in this browser as you work." */
  kept: KeptNote
  /** What stays when a game stops: the marks in the Rulebook, and saved Values. */
  play: PlayLink<ReturnType<typeof createMarks>>
  /** Stores at once what waits: call it before the session closes. */
  settle(): Promise<void>
  /** Lets go of listeners and pictures. Close the session first. */
  dispose(): void
}
type Cameras = ViewState['cameras']
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
/** Where one was in each scene. What was stored may be of an older editor. */
export function camerasIn(stored: unknown): Cameras {
  let value: unknown = null
  try {
    value = JSON.parse(text(stored) ?? 'null')
  } catch {}
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([scene, each]) => {
      const { zoom, x, y } = (each ?? {}) as Partial<Record<'zoom' | 'x' | 'y', unknown>>
      return isNumber(zoom) && zoom > 0 && zoom <= ZOOM.most && isNumber(x) && isNumber(y)
        ? [[scene, { zoom, x, y }]]
        : []
    }),
  )
}
const text = (value: unknown) => (typeof value === 'string' ? value : null)

export function openProject(
  opened: OpenResult & { ok: true },
  route: Route & { at: 'bench' },
  store: Store,
): OpenProject {
  const { session, project, remembered, recovery } = opened
  const panes = route.panes ?? (text(remembered.panes) as ViewState['panes'] | null) ?? 'both'
  const bench = createBench({
    project,
    commands: {
      ...{ shell: SHELL_COMMANDS, stage: STAGE_COMMANDS, things: THINGS_COMMANDS },
      rulebook: RULEBOOK_COMMANDS,
      share: SHARE_COMMANDS,
      looks: LOOK_COMMANDS,
      sounds: SOUNDS_COMMANDS,
      shelf: SHELF_COMMANDS,
    },
    readOnly: session.get().mode !== 'editing',
    view: {
      scene: route.scene ?? text(remembered.scene) ?? project.firstScene,
      thingsOpen: remembered.thingsOpen === true,
      cameras: camerasIn(remembered.cameras),
      panes: ['stage', 'both', 'rulebook'].includes(panes) ? panes : 'both',
    },
  })
  const part = connect(bench.project, session)
  const pictures = createPictures((sha) => session.asset(sha))
  const marks = createMarks(() => {
    const { committed, checked } = bench.project.get()
    const { scene: book } = bench.view.get()
    const ground = committed.scenes.find(({ id }) => id === book)?.view.kind ?? 'flat'
    return { project: committed, index: checked.index, book, ground }
  })
  const { savedGames } = store
  const play = createPlayLink(bench, marks, {
    read: () => savedGames.read(session.id),
    write: (values) => savedGames.write(session.id, values),
  })
  // Whether the card has a picture, and of the game as it is: the session does not say.
  let covered = remembered.covered === true
  const cover = createCover({
    project: () => bench.project.get().committed,
    subscribe: (changed) => bench.project.subscribe(changed),
    draw: async (now) => (session.get().mode === 'editing' ? drawCover(now, pictures.blob) : null),
    async keep(picture) {
      await session.setPicture(picture)
      covered = true
      void remember()
    },
    outdated() {
      covered = false
      void remember()
    },
    drawn: covered ? bench.project.get().committed : null,
  })
  let toldKept = remembered.toldKept === true
  const kept = createKeptNote({
    steps: () => bench.project.steps().length,
    onCommit: (listener) => bench.project.onCommit(listener),
    said: toldKept,
    say() {
      toldKept = true
      void remember()
    },
  })
  let last = ''
  let waiting: ReturnType<typeof setTimeout> | undefined
  // `remember` writes to the browser, so only when one of these has changed.
  const remember = async () => {
    clearTimeout(waiting)
    const { scene, panes: shown, thingsOpen, cameras } = bench.view.get()
    const now = { scene, panes: shown, thingsOpen, cameras: JSON.stringify(cameras), covered, toldKept }
    if (JSON.stringify(now) === last) return
    last = JSON.stringify(now)
    await session.remember({ ...remembered, ...now }).catch(() => {})
  }
  // The camera changes with every turn of the wheel.
  let { cameras } = bench.view.get()
  const stop = bench.view.subscribe(() => {
    const { cameras: next } = bench.view.get()
    if (next === cameras) return void remember()
    cameras = next
    clearTimeout(waiting)
    waiting = setTimeout(() => void remember(), 400)
  })
  return {
    ...{ bench, session, pictures, recovery, cover, play, kept },
    settle: remember,
    dispose() {
      clearTimeout(waiting)
      stop()
      cover.dispose()
      kept.stop()
      play.dispose()
      part()
      pictures.destroy()
    },
  }
}
