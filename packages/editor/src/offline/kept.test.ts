import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { createKept, type OfflineFile, whenOf } from './kept.ts'

const SCOPE = 'https://a.test/Knockabout/'
const shaOf = (words: string) => createHash('sha256').update(words).digest('hex')

/** As much of a browser's caches as we use. */
function fakeCaches() {
  const all = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    const held = all.get(name) ?? new Map<string, Response>()
    all.set(name, held)
    return {
      match: async (url: string) => held.get(url)?.clone(),
      put: async (url: string, answer: Response) => void held.set(url, answer),
      keys: async () => [...held.keys()].map((url) => ({ url })),
    }
  }
  const caches = { open, keys: async () => [...all.keys()], delete: async (key: string) => all.delete(key) }
  return { all, caches: caches as unknown as CacheStorage }
}
type Files = Record<string, string>
function site(files: Files, { caches } = fakeCaches(), served: Files = files, scope = SCOPE) {
  const asked: string[] = []
  const list = Object.entries(files).map(
    ([path, words]): OfflineFile => ({
      ...{ path, sha: shaOf(words), bytes: words.length },
      when: path.startsWith('samples/huge') ? 'asked' : whenOf(path, words.length),
    }),
  )
  const kept = createKept({
    ...{ caches, scope, release: { version: shaOf(JSON.stringify(list)), files: list } },
    fetch: (async (url: string) => {
      const path = url.slice(scope.length)
      asked.push(path)
      const words = served[path]
      return words === undefined
        ? new Response('', { status: 404 })
        : new Response(words, { headers: { 'content-type': 'text/x-test' } })
    }) as typeof fetch,
    sha: async (bytes) => createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),
  })
  const read = async (url: string, method = 'GET') => (await kept.answer({ url, method }))?.text()
  return { kept, asked, read }
}
const FILES = {
  'index.html': 'page',
  'assets/a-1.js': 'code',
  'samples/large.knock': 'larger',
  'samples/small.knock': 's',
}

test('first the editor, then the samples, the smallest first', async () => {
  const { kept, asked, read } = site(FILES)
  await kept.editor()
  expect(asked.toSorted()).toEqual(['assets/a-1.js', 'index.html'])
  expect(await read(`${SCOPE}samples/small.knock`)).toBeUndefined()
  expect(await kept.rest()).toBe(true)
  expect(asked.slice(2)).toEqual(['samples/small.knock', 'samples/large.knock'])
  expect(await read(`${SCOPE}samples/small.knock`)).toBe('s')
})
test('the page answers for its folder, whatever stands behind the address, and nothing else is answered', async () => {
  const { kept, read } = site(FILES)
  await kept.editor()
  for (const url of [SCOPE, `${SCOPE}?a=1`, `${SCOPE}#/p_1`, `${SCOPE}index.html`])
    expect(await read(url)).toBe('page')
  expect(
    (await kept.answer({ url: `${SCOPE}assets/a-1.js`, method: 'GET' }))?.headers.get('content-type'),
  ).toBe('text/x-test')
  expect(await read(SCOPE, 'POST')).toBeUndefined()
  expect(await read('https://a.test/other/index.html')).toBeUndefined()
  expect(await read(`${SCOPE}nothing.js`)).toBeUndefined()
})
test('a file that is missing, or of another release, stops it; the next try goes on from there', async () => {
  const shared = fakeCaches()
  const { 'assets/a-1.js': _, ...rest } = FILES
  await expect(site(FILES, shared, rest).kept.editor()).rejects.toThrow('assets/a-1.js: 404')
  await expect(site(FILES, shared, { ...FILES, 'assets/a-1.js': 'new' }).kept.editor()).rejects.toThrow(
    'another release',
  )
  const again = site(FILES, shared)
  await again.kept.editor()
  expect(again.asked).toEqual(['assets/a-1.js'])
  expect(await again.read(`${SCOPE}assets/a-1.js`)).toBe('code')
})
test('a sample that does not come leaves the others alone', async () => {
  const { 'samples/small.knock': _, ...served } = FILES
  const { kept, read } = site(FILES, fakeCaches(), served)
  expect(await kept.rest()).toBe(false)
  expect(await read(`${SCOPE}samples/large.knock`)).toBe('larger')
})
test('a new release fetches only what has changed, and forgets the old one alone', async () => {
  const shared = fakeCaches()
  const first = site(FILES, shared)
  await first.kept.editor()
  await first.kept.rest()
  const beside = site(FILES, shared, FILES, `${SCOPE}next/`)
  await beside.kept.editor()
  await shared.caches.open('something-else')
  const second = site({ ...FILES, 'index.html': 'new page' }, shared)
  await second.kept.editor()
  // Until it takes over, the old one is whole.
  expect(await first.read(SCOPE)).toBe('page')
  // As in the browser: the page asks for the rest when the old release is gone.
  await second.kept.forgetOlder()
  await second.kept.rest()
  expect(second.asked).toEqual(['index.html'])
  expect(await second.read(SCOPE)).toBe('new page')
  expect(await second.read(`${SCOPE}samples/large.knock`)).toBe('larger')
  expect(await first.read(SCOPE)).toBeUndefined()
  expect(await beside.read(`${SCOPE}next/`)).toBe('page')
  expect(shared.all.has('something-else')).toBe(true)
})

const HUGE = 'samples/huge.knock'
const WITH_HUGE = { ...FILES, [HUGE]: 'huge' }
const open = async ({ kept }: ReturnType<typeof site>, path = HUGE) =>
  (await kept.game({ url: SCOPE + path, method: 'GET' }))?.text()

test('a game of more than 2 MB is one to ask for', () => {
  expect(whenOf('samples/a.knock', 2_000_000)).toBe('soon')
  expect(whenOf('samples/a.knock', 2_000_001)).toBe('asked')
  expect(whenOf('assets/a.js', 5_000_000)).toBe('first')
})
test('a large game does not come before it is opened, and is here from then on', async () => {
  const now = site(WITH_HUGE)
  await now.kept.editor()
  expect(await now.kept.rest()).toBe(true)
  expect(now.asked).not.toContain(HUGE)
  expect(await open(now)).toBe('huge')
  expect(await now.read(SCOPE + HUGE)).toBe('huge')
  // Nothing else is stored on the way.
  expect(await open(now, 'assets/a-1.js')).toBeUndefined()
  expect(await now.kept.game({ url: SCOPE + HUGE, method: 'POST' })).toBeNull()
})
test('a game of another release opens, but is not kept; one that is gone says so', async () => {
  const now = site(WITH_HUGE, fakeCaches(), { ...WITH_HUGE, [HUGE]: 'newer' })
  expect(await open(now)).toBe('newer')
  expect(await now.read(SCOPE + HUGE)).toBeUndefined()
  const gone = await site(WITH_HUGE, fakeCaches(), FILES).kept.game({ url: SCOPE + HUGE, method: 'GET' })
  expect(gone?.status).toBe(404)
})
test('without room a game opens all the same', async () => {
  const shared = fakeCaches()
  const full = { ...shared.caches, open: async () => Promise.reject(new Error('full')) }
  expect(await open(site(WITH_HUGE, { ...shared, caches: full as unknown as CacheStorage }))).toBe('huge')
})
test('without room to carry a game over, the new release begins all the same', async () => {
  const shared = fakeCaches()
  await open(site(WITH_HUGE, shared))
  const full = {
    ...shared.caches,
    open: async (name: string) => ({
      ...(await shared.caches.open(name)),
      put: async () => Promise.reject(new Error('full')),
    }),
  }
  const next = site(
    { ...WITH_HUGE, 'index.html': 'new' },
    { ...shared, caches: full as unknown as CacheStorage },
  )
  await next.kept.forgetOlder()
  expect(shared.all.size).toBe(1)
})
test('a new release keeps a large game that is stored, and fetches it again only if it has changed', async () => {
  const shared = fakeCaches()
  const first = site(WITH_HUGE, shared)
  await first.kept.editor()
  await open(first)
  const update = async (files: Files, served = files) => {
    const next = site(files, shared, served)
    await next.kept.editor()
    await next.kept.forgetOlder()
    return { ...next, all: await next.kept.rest() }
  }
  const second = await update({ ...WITH_HUGE, 'index.html': 'second' })
  expect(second.asked).not.toContain(HUGE)
  expect(await second.read(SCOPE + HUGE)).toBe('huge')
  const files = { ...WITH_HUGE, [HUGE]: 'huge and new' }
  // It does not come at once: it is still wanted the next time.
  const third = await update(files, { ...files, [HUGE]: 'half' })
  expect(third.all).toBe(false)
  expect(await third.read(SCOPE + HUGE)).toBeUndefined()
  const later = site(files, shared)
  expect(await later.kept.rest()).toBe(true)
  expect(await later.read(SCOPE + HUGE)).toBe('huge and new')
  await later.kept.rest()
  expect(later.asked).toEqual([HUGE])
})
test('one who never opened a large game does not get it with an update either', async () => {
  const shared = fakeCaches()
  await site(WITH_HUGE, shared).kept.editor()
  const second = site({ ...WITH_HUGE, [HUGE]: 'huge and new' }, shared)
  await second.kept.editor()
  await second.kept.forgetOlder()
  expect(await second.kept.rest()).toBe(true)
  expect(second.asked).not.toContain(HUGE)
})

test('the list of the library comes by itself, and a file of it when somebody uses it; then it stays', async () => {
  const [LIST, USED, OTHER] = ['shelf/now/library.json', 'shelf/files/a.mp3', 'shelf/files/b.mp3']
  const files = { 'index.html': 'page', [LIST]: 'list', [USED]: 'music', [OTHER]: 'more music' }
  const shared = fakeCaches()
  const first = site(files, shared)
  await first.kept.editor()
  expect(await first.kept.rest()).toBe(true)
  expect(first.asked).toEqual(['index.html', LIST])
  await first.kept.game({ url: SCOPE + USED, method: 'GET' })
  expect(await first.read(SCOPE + USED)).toBe('music')
  // It is still here after an update, and nobody asks for it again.
  const second = site({ ...files, 'index.html': 'new page' }, shared)
  await second.kept.editor()
  await second.kept.forgetOlder()
  await second.kept.rest()
  expect(second.asked).toEqual(['index.html'])
  expect(await second.read(SCOPE + USED)).toBe('music')
  expect(await second.read(SCOPE + OTHER)).toBeUndefined()
})
