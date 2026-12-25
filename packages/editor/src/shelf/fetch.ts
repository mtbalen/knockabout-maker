// Gets the list and the files of the library from our own site, and says what this browser keeps for offline work. The
// service worker keeps each file that was asked for once: offline/kept.ts.
import { sha256 } from '@knockabout/format'
import { useEffect, useState } from 'react'
import {
  contentsPath,
  LIBRARY_FORMAT,
  LIST,
  type Library,
  type LibraryFile,
  pathOf,
  type SetContents,
} from './library.ts'

const urlOf = (path: string) => new URL(path, document.baseURI).href
async function get(path: string, signal: AbortSignal | null = null): Promise<Response> {
  const answer = await fetch(urlOf(path), { credentials: 'same-origin', signal })
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`)
  return answer
}
/** Asks once. If that fails, the next one asks again. */
function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let asked: Promise<T> | null = null
  return () => {
    asked ??= ask().catch((error) => {
      asked = null
      throw error
    })
    return asked
  }
}

/** After so long, somebody is told that it does not come, and can use what is here. */
const PATIENCE = 20_000
let here: Library | null = null
export const libraryNow = (): Library | null => here
export const loadLibrary = once(async () => {
  const library = (await (await get(LIST, AbortSignal.timeout(PATIENCE))).json()) as Library
  if (library.format !== LIBRARY_FORMAT) throw new Error('The library is of another release.')
  here = library
  return library
})
const sets = new Map<string, () => Promise<SetContents>>()
export function contentsOf(set: string): Promise<SetContents> {
  let ask = sets.get(set)
  if (!ask) {
    ask = once(async () => (await (await get(contentsPath(set))).json()) as SetContents)
    sets.set(set, ask)
  }
  return ask()
}

/** The last few, so that what was just heard can be used without asking again. */
const recent = new Map<string, Uint8Array<ArrayBuffer>>()
const RECENT = 12
/** A file, checked against its name. Throws if it cannot be had, or is another. */
export async function bytesOf(file: LibraryFile): Promise<Uint8Array<ArrayBuffer>> {
  const known = recent.get(file.sha)
  if (known) return known
  const bytes = new Uint8Array(await (await get(pathOf(file))).arrayBuffer())
  if ((await sha256(bytes)) !== file.sha) throw new Error(`${pathOf(file)} is not what the list says.`)
  recent.set(file.sha, bytes)
  for (const key of recent.keys()) if (recent.size > RECENT) recent.delete(key)
  return bytes
}

/** The same, but a game that has the file already needs nobody for it: not the internet, and not what is kept. */
export async function bytesFor(
  file: LibraryFile,
  session: { asset?(sha: string): Promise<Uint8Array<ArrayBuffer> | null> } | null | undefined,
): Promise<Uint8Array<ArrayBuffer>> {
  return (await session?.asset?.(file.sha).catch(() => null)) ?? bytesOf(file)
}

export type LibraryState =
  { is: 'loading' } | { is: 'ready'; library: Library } | { is: 'missing'; again(): void }
export function useLibrary(): LibraryState {
  const [library, setLibrary] = useState(here)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: another try is what it is for
  useEffect(() => {
    let isOn = true
    setFailed(false)
    loadLibrary().then(
      (got) => isOn && setLibrary(got),
      () => isOn && setFailed(true),
    )
    return () => {
      isOn = false
    }
  }, [tries])
  if (library) return { is: 'ready', library }
  return failed ? { is: 'missing', again: () => setTries(tries + 1) } : { is: 'loading' }
}

// ---- What is kept for offline work
/** False while the page runs without its service worker: then nothing is kept, and nothing is promised. */
export const canKeep = () => navigator.serviceWorker?.controller != null && 'caches' in globalThis
/** The caches of this copy of the editor. The name is kept.ts's. */
async function ours(): Promise<Cache[]> {
  const scope = new URL('./', document.baseURI).href
  const names = (await caches.keys()).filter((name) => name.startsWith(`knockabout-app ${scope} `))
  return Promise.all(names.map((name) => caches.open(name)))
}
export async function keptFiles(): Promise<ReadonlySet<string>> {
  const urls = await Promise.all(
    (await ours()).map(async (cache) => (await cache.keys()).map(({ url }) => url)),
  )
  return new Set(urls.flat())
}
export const isKept = (kept: ReadonlySet<string>, file: LibraryFile) => kept.has(urlOf(pathOf(file)))
/** Gets those that are missing, a few at a time. The service worker keeps them as they pass. Stops when `signal` says so. */
export async function keep(
  files: readonly LibraryFile[],
  { signal, onBytes }: { signal: AbortSignal; onBytes(bytes: number): void },
): Promise<void> {
  const left = [...files]
  const work = async () => {
    for (let file = left.pop(); file; file = left.pop()) {
      signal.throwIfAborted()
      const answer = await fetch(urlOf(pathOf(file)), { signal })
      if (!answer.ok) throw new Error(`${pathOf(file)}: ${answer.status}`)
      await answer.arrayBuffer()
      onBytes(file.bytes)
    }
  }
  await Promise.all(Array.from({ length: 4 }, work))
}
/** Frees the room. Games have their own copies, so no game changes. */
export async function forget(files: readonly LibraryFile[]): Promise<void> {
  for (const cache of await ours())
    await Promise.all(files.map((file) => (file.now ? false : cache.delete(urlOf(pathOf(file))))))
}
