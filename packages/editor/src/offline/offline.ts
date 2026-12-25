// The page's side of offline use: starts the worker, knows how far it is, and restarts for an update when asked.
import { createLocal } from '../shell/ui/local.ts'

export type Phase =
  /** This browser, or this window, does not keep anything. */
  | 'cannot'
  | 'coming'
  /** The editor is here; the sample games are on their way. */
  | 'editor'
  | 'all'
  /** The editor is here, but some sample games did not come. */
  | 'some'
  /** Something did not come. It tries again next time. */
  | 'failed'
export const offline = createLocal<{
  phase: Phase
  update: boolean
  /** Nothing answers where Knockabout came from: no internet, or its server is off. */
  away: boolean
}>({ phase: 'cannot', update: false, away: false })

const MINUTE = 60_000
/** Who comes back to the tab wants to know soon; a tab that stays in sight is asked seldom. */
const BACK = MINUTE
const OPEN = 60 * MINUTE
/** After a release that did not come whole, because it was just being published. */
const AGAIN = 5 * MINUTE
let registration: ServiceWorkerRegistration | null = null

const ask = (worker: ServiceWorker, what: 'rest' | 'alone' | 'restart') =>
  new Promise<boolean>((done) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }) => {
      port1.close()
      done(data === true)
    }
    worker.postMessage(what, [port2])
  })

/** Which of these games are not stored in this browser. */
export async function notStored(files: readonly string[]): Promise<ReadonlySet<string>> {
  const missing = await Promise.all(
    files.map(async (file) => {
      const found = await caches.match(new URL(file, document.baseURI).href).catch(() => undefined)
      return found ? null : file
    }),
  )
  return new Set(missing.filter((file) => file !== null))
}

let looked = 0
/** Asks whether there is a new release, and so learns whether anybody answers. */
export async function look(): Promise<void> {
  if (!registration) return
  looked = Date.now()
  // The browser's own question does not say in all browsers that nobody answered.
  const answers = await fetch('./sw.js', { cache: 'no-cache' }).then(
    ({ ok }) => ok,
    () => false,
  )
  const wasAway = offline.get().away
  offline.set({ away: !answers })
  if (!answers) return
  await registration.update().catch(() => {})
  if (wasAway) await rest()
}
async function rest(): Promise<void> {
  const active = registration?.active
  if (active) offline.set({ phase: (await ask(active, 'rest')) ? 'all' : 'some' })
}
function keepLooking(): void {
  const inSight = () => document.visibilityState === 'visible'
  const lookIf = (age: number) => {
    if (inSight() && (offline.get().away || Date.now() - looked >= age)) void look()
  }
  document.addEventListener('visibilitychange', () => lookIf(BACK))
  addEventListener('focus', () => lookIf(BACK))
  addEventListener('online', () => void look())
  addEventListener('offline', () => offline.set({ away: true }))
  setInterval(() => lookIf(OPEN), MINUTE / 2)
}

export async function startOffline(): Promise<void> {
  const { serviceWorker } = navigator
  if (!serviceWorker || !isSecureContext) return
  offline.set({ phase: 'coming' })
  // The first worker takes over by itself, later ones wait.
  const isNew = (worker: ServiceWorker | null) => {
    let came = false
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && registration?.active) offline.set({ update: true, away: false })
      if (worker.state === 'installed') came = true
      if (worker.state !== 'redundant' || came) return
      if (registration?.active) looked = Date.now() - OPEN + AGAIN
      else offline.set({ phase: 'failed' })
    })
  }
  try {
    const found = await serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
    registration = found
    if (found.waiting && found.active) offline.set({ update: true })
    isNew(found.installing)
    found.addEventListener('updatefound', () => isNew(found.installing))
  } catch {
    // Offline, with the worker already here, this still succeeds; so nothing is kept in this window.
    return offline.set({ phase: 'cannot' })
  }
  keepLooking()
  void look()
  const { active } = await serviceWorker.ready
  if (!active) return
  offline.set({ phase: 'editor' })
  await rest()
}

/**
 * Starts the new release. `leave` writes all work and closes the game; false means that the user stays.
 * "others": another tab is open, and its game must not lose the code that it runs on.
 */
export async function restart(leave: () => Promise<boolean>): Promise<'going' | 'others' | 'stays'> {
  const waiting = registration?.waiting
  if (waiting && !(await ask(waiting, 'alone'))) return 'others'
  if (!(await leave())) return 'stays'
  if (!waiting) {
    // It took over meanwhile, because other tabs were closed.
    location.reload()
    return 'going'
  }
  const changed = new Promise<void>((done) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true })
    // If the browser forgets to say it.
    setTimeout(done, 5000)
  })
  await ask(waiting, 'restart')
  await changed
  location.reload()
  return 'going'
}

/** For Settings. */
export const PHASE_WORDS: Record<Phase, string> = {
  cannot: 'This browser window does not keep Knockabout, so it needs the internet.',
  coming: 'Getting ready. Knockabout is being stored in this browser.',
  editor: 'The editor is ready. The sample games are on their way.',
  all: 'Ready. Knockabout works without the internet. A large sample game needs it once, when you first open it.',
  some: 'The editor is ready. Some sample games are missing; they come when you open Knockabout online again.',
  failed: 'Not ready yet. It tries again when you next open Knockabout.',
}
