// The service worker. It is built as one file, sw.js, beside the page, and holds the list of files of its release.
// A new one waits until the user restarts, or until all tabs are closed: code never changes under an open game.
import { createKept, type Release } from './kept.ts'

interface Waits extends Event {
  waitUntil(what: Promise<unknown>): void
}
interface Asks extends Waits {
  request: Request
  respondWith(answer: Promise<Response>): void
}
interface Says extends Waits {
  data: unknown
  ports: readonly MessagePort[]
}
interface Tab {
  url: string
  frameType: string
}
interface Worker {
  registration: { scope: string }
  clients: {
    claim(): Promise<void>
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<Tab[]>
  }
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', run: (event: Waits) => void): void
  addEventListener(type: 'fetch', run: (event: Asks) => void): void
  addEventListener(type: 'message', run: (event: Says) => void): void
}
const worker = self as unknown as Worker
const { scope } = worker.registration
const kept = createKept({
  ...{ caches, scope },
  fetch: (...args) => fetch(...args),
  // Put in by the build: offline-plugin.ts.
  release: JSON.parse('@@knockabout-release@@') as Release,
  async sha(bytes) {
    const all = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    return Array.from(all, (n) => n.toString(16).padStart(2, '0')).join('')
  },
})

worker.addEventListener('install', (event) => event.waitUntil(kept.editor()))
worker.addEventListener('activate', (event) =>
  event.waitUntil(kept.forgetOlder().then(() => worker.clients.claim())),
)
worker.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  event.respondWith(
    kept
      .answer(request)
      .catch(() => null)
      .then(async (found) => found ?? (await kept.game(request, request.signal)) ?? fetch(request)),
  )
})
const isAlone = async () => {
  const tabs = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return tabs.filter(({ url, frameType }) => frameType === 'top-level' && url.startsWith(scope)).length <= 1
}
worker.addEventListener('message', (event) => {
  const [port] = event.ports
  const answers: Record<string, () => Promise<unknown>> = {
    rest: kept.rest,
    alone: isAlone,
    async restart() {
      const alone = await isAlone()
      if (alone) await worker.skipWaiting()
      return alone
    },
  }
  const run =
    typeof event.data === 'string' && Object.hasOwn(answers, event.data) ? answers[event.data] : null
  if (run && port) event.waitUntil(run().then((said) => port.postMessage(said)))
})
