import { type ProjectDoc, readProject } from '../../../packages/model/src/index.ts'
import { beach } from '../../../packages/model/src/testing.ts'
import type { OpenResult, ProjectSession, SessionState } from '../../../packages/store/src/index.ts'
import { createStore } from '../../../packages/store/src/index.ts'

type Bytes = Uint8Array<ArrayBuffer>
type StoreName = 'projects' | 'documents' | 'assets' | 'versions' | 'savedValues' | 'fileHandles'

const kit = {
  /** Added to the clock, to pass time without waiting. */
  skew: 0,
  /** Writes to browser storage fail with this name. */
  failing: null as string | null,
  /** The page ends without a word, as in a crash. */
  dying: false,
}
/**
 * Time stands still in the page unless a test moves it, so no test depends on how fast the computer is. Autosave and
 * the wait for another tab happen only on `pass`, or in a page that is `live`.
 */
const realTimeout = window.setTimeout.bind(window)
const started = Date.now()
let live = false
let passed = 0
let timers: { id: number; at: number; ms: number; run: () => void }[] = []
let lastTimer = 1_000_000_000
const now = () => (live ? Date.now() : started) + passed + kit.skew
const realClear = window.clearTimeout.bind(window)
Object.assign(window, {
  setTimeout(run: () => void, ms = 0) {
    if (live) return realTimeout(run, ms)
    timers.push({ id: ++lastTimer, at: passed + ms, ms, run })
    return lastTimer
  },
  clearTimeout(id?: number) {
    timers = timers.filter((timer) => timer.id !== id)
    realClear(id)
  },
})
AbortSignal.timeout = (ms) => {
  const control = new AbortController()
  setTimeout(() => control.abort(new DOMException('Time is up', 'TimeoutError')), ms)
  return control.signal
}
/** Moves the page's clock on, and runs what falls due. */
function pass(ms: number) {
  passed += ms
  const due = timers.filter(({ at }) => at <= passed)
  timers = timers.filter(({ at }) => at > passed)
  for (const { run } of due) run()
}
for (const [target, type] of [
  [window, 'beforeunload'],
  [window, 'pagehide'],
  [document, 'visibilitychange'],
] as const)
  target.addEventListener(type, (event) => {
    if (kit.dying) event.stopImmediatePropagation()
  })
for (const method of ['put', 'add'] as const) {
  const real = IDBObjectStore.prototype[method]
  IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: [unknown]) {
    if (kit.failing) throw new DOMException('No', kit.failing)
    return real.apply(this, args)
  }
}

const store = createStore({ now })

/** The database as it is, past the store. */
function raw(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('knockabout')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function all<T = Record<string, unknown>>(name: StoreName): Promise<T[]> {
  const db = await raw()
  return new Promise((resolve, reject) => {
    const request = db.transaction(name).objectStore(name).getAll()
    request.onsuccess = () => {
      db.close()
      resolve(request.result as T[])
    }
    request.onerror = () => reject(request.error)
  })
}
/** Changes the database behind the store's back. */
async function meddle(name: StoreName, change: (records: IDBObjectStore) => void): Promise<void> {
  const db = await raw()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite')
    change(tx.objectStore(name))
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
  db.close()
}

const session = () => {
  if (!opened?.ok) throw new Error('Nothing is open')
  return opened.session
}
const project = (title = 'Tide'): ProjectDoc => ({ ...beach(), title, assets: [] })
let opened: OpenResult | null = null
const state = (): SessionState => session().get()
/** What the page sees of a result, as plain data. */
const seen = (result: OpenResult | null) =>
  result?.ok
    ? { ok: true, title: result.project.title, recovery: result.recovery, state: result.session.get() }
    : { ok: false, why: result?.why }
const tools = {
  kit,
  now,
  pass,
  /** The waits that something has asked for and that are not over. */
  waits: () => timers.map(({ ms }) => ms),
  /** From now on, the real clock. */
  goLive() {
    live = true
  },
  /** Really waits. Only to mix things up, never to give something time to finish. */
  sleep: (ms: number) => new Promise<void>((done) => realTimeout(done, ms)),
  store,
  /** An app one format ahead of the model's. */
  later: () =>
    createStore({
      now,
      format: 2,
      read(text) {
        const result = readProject(text)
        return result.ok ? { ...result, project: { ...result.project, author: 'updated' }, from: 1 } : result
      },
    }),
  all,
  meddle,
  raw,
  get opened() {
    return opened
  },
  project,
  bytes: (...values: number[]): Bytes => new Uint8Array(values),
  /** A project with a record for each file. */
  using: (project: ProjectDoc, ...files: string[]): ProjectDoc => ({
    ...project,
    assets: files.map((sha, i) => ({
      ...(beach().assets[0] as ProjectDoc['assets'][number]),
      id: `a_${i}`,
      file: `assets/${sha}.png`,
    })),
  }),
  session,
  seen,
  async create(start = project(), assets?: Map<string, Bytes>) {
    const result = await store.create(start, assets)
    opened = result
    return result.session.id
  },
  async open(id: string, editHere = false) {
    const result = await store.open(id, { editHere })
    opened = result
    return seen(result)
  },
  title(title: string) {
    if (!opened?.ok) throw new Error('Nothing is open')
    opened.project = { ...opened.project, title }
    opened.session.changed(opened.project)
  },
  state,
  until: (wanted: (state: SessionState) => boolean, of: ProjectSession = session()) =>
    new Promise<SessionState>((resolve) => {
      const look = () => {
        if (!wanted(of.get())) return
        stop()
        resolve(of.get())
      }
      const stop = of.subscribe(look)
      queueMicrotask(look)
    }),
  /** Titles in the slots, newest first. */
  async stored(id: string) {
    const slots = await all<{ project: string; slot: unknown; revision: number; text: string }>('documents')
    return slots
      .filter((each) => each.project === id && each.slot !== 'leaving')
      .sort((a, b) => b.revision - a.revision)
      .map(({ text }) => (text.startsWith('{"') ? (JSON.parse(text) as ProjectDoc).title : 'damaged'))
  },
  async versionTitles(of: ProjectSession = session()) {
    const out: [string, string | null, string | undefined][] = []
    for (const { id, why, name } of await of.versions())
      out.push([why, name, (await of.readVersion(id))?.title])
    return out
  },
  file: (project: ProjectDoc, assets = new Map<string, Bytes>(), more = {}) => ({
    project,
    assets,
    name: 'tide.knock',
    modifiedAt: 1000,
    ...more,
  }),
}
declare global {
  interface Window {
    t: typeof tools
  }
}
window.t = tools
