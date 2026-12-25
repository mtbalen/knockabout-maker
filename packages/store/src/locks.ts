// One tab may edit a project. Spec 06 section 4, "Two tabs". The database checks the owner again at each write, so
// these locks are for good manners; they are not what keeps the work whole.
import type { ProjectId } from '@knockabout/model'
import { PREFIX } from './db.ts'

/** How long another tab has to write and let go. */
export const ASK_MS = 3000

const anyOpen = `${PREFIX}-any-open`
const lockOf = (id: ProjectId) => `${PREFIX}-project:${id}`

/** The browser frees a lock a moment later. Await it before anything that may ask for the same lock. */
type Release = () => Promise<void>
export interface Hold {
  release: Release
  /** Another tab had it, and let go or was made to. */
  taken: boolean
}

/** Null if it is not available and `options` say not to wait. `onLost`: another tab took it by force. */
function request(name: string, options: LockOptions, onLost?: () => void): Promise<Release | null> {
  return new Promise((resolve, reject) => {
    let held = false
    const over = navigator.locks
      .request(name, options, (lock) => {
        if (!lock) return resolve(null)
        held = true
        return new Promise<void>((letGo) => {
          resolve(async () => {
            letGo()
            await over
            // WebKit says it is over before other tabs can have the lock. An answer about locks comes only after that.
            await navigator.locks.query()
          })
        })
      })
      .then(
        () => {},
        (error: unknown) => {
          if (held) onLost?.()
          else reject(error)
        },
      )
  })
}

/** Held by every open project, so that nothing is tidied away under one. */
export async function holdAnyOpen(): Promise<Release> {
  return (await request(anyOpen, { mode: 'shared' })) as Release
}
/** Runs `job` only if no project is open in any tab. */
export async function whileNoneOpen<T>(job: () => Promise<T>): Promise<T | null> {
  const release = await request(anyOpen, { ifAvailable: true })
  if (!release) return null
  try {
    return await job()
  } finally {
    await release()
  }
}

export async function holdProject(
  id: ProjectId,
  take: boolean,
  ask: () => void,
  onLost?: () => void,
): Promise<Hold | null> {
  const name = lockOf(id)
  const free = await request(name, { ifAvailable: true }, onLost)
  if (free) return { release: free, taken: false }
  if (!take) return null
  ask()
  let release: Release | null
  try {
    release = await request(name, { signal: AbortSignal.timeout(ASK_MS) }, onLost)
  } catch {
    release = await request(name, { steal: true }, onLost)
  }
  return release && { release, taken: true }
}

export type Message = { kind: 'letGo'; id: ProjectId } | { kind: 'changed' }
/** Tabs of this origin only. Others may share the origin, so nothing in a message is trusted. */
export function openChannel(hear: (message: Message) => void): {
  send(message: Message): void
  close(): void
} {
  const channel = new BroadcastChannel(`${PREFIX}-projects`)
  channel.onmessage = ({ data }: MessageEvent<Partial<Message> | null>) => {
    if (data?.kind === 'changed') hear({ kind: 'changed' })
    if (data?.kind === 'letGo' && typeof data.id === 'string') hear({ kind: 'letGo', id: data.id })
  }
  return {
    send: (message) => channel.postMessage(message),
    close: () => channel.close(),
  }
}
