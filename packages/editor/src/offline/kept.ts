// The files that this browser keeps, so that Knockabout works without the internet: 06 section 10. Only decisions are
// here; worker.ts joins them to the browser.

export interface OfflineFile {
  /** From the folder of the page: "assets/index-CCvqdSUh.js". */
  path: string
  sha: string
  bytes: number
  /** `first`: the editor cannot begin without it. `soon`: when all that is here. `asked`: when somebody opens it. */
  when: 'first' | 'soon' | 'asked'
}
export interface Release {
  version: string
  files: readonly OfflineFile[]
}
export interface Around {
  caches: CacheStorage
  fetch: typeof fetch
  /** The folder of the page, with a slash at its end. */
  scope: string
  release: Release
  sha(bytes: ArrayBuffer): Promise<string>
}
const SHA = 'x-knockabout-sha'
export const PAGE = 'index.html'

/**
 * Nobody asked for a large game on a first visit, so it does not come before it is opened. Of the library, the list
 * comes, the small pictures of a set when somebody scrolls to them, and each file when somebody first uses it.
 */
const LARGE = 2_000_000
export const whenOf = (path: string, bytes: number): OfflineFile['when'] =>
  path.startsWith('samples/')
    ? bytes > LARGE
      ? 'asked'
      : 'soon'
    : path.startsWith('shelf/')
      ? path.startsWith('shelf/now/')
        ? 'soon'
        : 'asked'
      : 'first'

export function createKept({ caches, fetch, scope, release, sha }: Around) {
  // One account may have several copies of Knockabout in folders, and other pages of its own.
  const ours = `knockabout-app ${scope} `
  const name = ours + release.version
  const urlOf = (path: string) => new URL(path, scope).href
  const others = async () => (await caches.keys()).filter((key) => key.startsWith(ours) && key !== name)

  /** What earlier releases have under this address. */
  async function before(url: string): Promise<Response[]> {
    const found = await Promise.all((await others()).map(async (key) => (await caches.open(key)).match(url)))
    return found.filter((each) => each !== undefined)
  }
  const isSame = (answer: Response, { sha }: OfflineFile) => answer.headers.get(SHA) === sha
  /** Beside a game that was stored and has changed since: it comes again with the rest. */
  const markOf = (url: string) => `${url}?wanted`
  const ask = (file: OfflineFile, signal?: AbortSignal) =>
    fetch(urlOf(file.path), {
      ...{ cache: 'no-cache', credentials: 'same-origin' },
      ...(signal && { signal }),
    })
  /** False if it is not the file of this release: then it is not kept. */
  async function put(file: OfflineFile, bytes: ArrayBuffer, type: string | null): Promise<boolean> {
    // While a release is being published, some files may still be the old ones. Such a mixture must never be kept.
    if ((await sha(bytes)) !== file.sha) return false
    const headers = { 'content-type': type ?? 'application/octet-stream', [SHA]: file.sha }
    await (await caches.open(name)).put(urlOf(file.path), new Response(bytes, { headers }))
    return true
  }
  async function keep(file: OfflineFile): Promise<void> {
    const cache = await caches.open(name)
    const url = urlOf(file.path)
    if (await cache.match(url)) return
    const same = (await before(url)).find((each) => isSame(each, file))
    if (same) return cache.put(url, same)
    const answer = await ask(file)
    if (!answer.ok) throw new Error(`${file.path}: ${answer.status}`)
    if (!(await put(file, await answer.arrayBuffer(), answer.headers.get('content-type'))))
      throw new Error(`${file.path} is of another release.`)
  }
  const early = release.files.filter(({ when }) => when === 'first')
  const games = release.files.filter(({ when }) => when !== 'first').toSorted((a, b) => a.bytes - b.bytes)
  /** Games that are stored already stay so, whatever their size. */
  async function carryOver(): Promise<void> {
    const cache = await caches.open(name)
    // The library has a thousand files, and most were never here, so the old caches are asked for their lists once.
    const older = await Promise.all((await others()).map(async (key) => (await caches.open(key)).keys()))
    const there = new Set(older.flat().map(({ url }) => url))
    for (const file of games) {
      const url = urlOf(file.path)
      if (!there.has(url)) continue
      const had = await before(url)
      const same = had.find((each) => isSame(each, file))
      if (await cache.match(url)) continue
      if (same) await cache.put(url, same)
      else if (had.length > 0) await cache.put(markOf(url), new Response(''))
    }
  }
  return {
    /** All that the editor needs, or an error. What has come so far stays for the next try. */
    async editor(): Promise<void> {
      for (let i = 0; i < early.length; i += 6) await Promise.all(early.slice(i, i + 6).map(keep))
    },
    /** The small games, and the large ones that were here before, one by one. False if some did not come. */
    async rest(): Promise<boolean> {
      const cache = await caches.open(name)
      let all = true
      for (const file of games) {
        if (file.when === 'asked' && !(await cache.match(markOf(urlOf(file.path))))) continue
        await keep(file).catch(() => {
          all = false
        })
      }
      return all
    },
    async forgetOlder(): Promise<void> {
      // If there is no room for it, the new release must still begin.
      await carryOver().catch(() => {})
      await Promise.all((await others()).map((key) => caches.delete(key)))
    },
    /** What to answer from here, or null for the network. */
    async answer({ method, url }: Pick<Request, 'method' | 'url'>): Promise<Response | null> {
      if (method !== 'GET' || !url.startsWith(scope)) return null
      const { origin, pathname } = new URL(url)
      const asked = origin + pathname
      const found = await (await caches.open(name)).match(asked === scope ? urlOf(PAGE) : asked)
      return found ?? null
    },
    /** From the network, for a game or a file of the library that is not here yet. From now on it is. Null for all else. */
    async game(
      { method, url }: Pick<Request, 'method' | 'url'>,
      signal?: AbortSignal,
    ): Promise<Response | null> {
      const file = method === 'GET' && games.find(({ path }) => urlOf(path) === url)
      if (!file) return null
      const answer = await ask(file, signal)
      if (!answer.ok) return answer
      const type = answer.headers.get('content-type')
      const bytes = await answer.arrayBuffer()
      // Without room for it, or if it is of a newer release, one can still open it.
      await put(file, bytes, type).catch(() => false)
      return new Response(bytes, { headers: type ? { 'content-type': type } : {} })
    },
  }
}
