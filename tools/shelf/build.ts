// node tools/shelf/build.ts          builds shelf/built/ from shelf/ and the raw material
// node tools/shelf/build.ts --check  only checks what is built: hashes, licences, sizes. It needs no raw material
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Source, SourceRecord } from '@knockabout/format'
import type { Recipe } from '@knockabout/soundmaker'
import {
  contentsPath,
  LIBRARY_FORMAT,
  type Library,
  type LibraryFile,
  type LibrarySet,
  type LibraryTheme,
  pathOf,
  type SetContents,
} from '../../packages/editor/src/shelf/library.ts'
import { gate, publicOf } from './src/gate.ts'
import { readSet } from './src/sets.ts'
import { buildSet } from './src/ship.ts'
import { buildMusic, buildSounds, type Heard, kept, type ToldMusic, type ToldSound } from './src/sounds.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const shelf = join(root, 'shelf')
const target = join(shelf, 'built')
const raw = process.env.KNOCKABOUT_ASSETS ?? join(root, '../Knockabout/assets-src')
const MOST = { all: 250_000_000, set: 20_000_000 }
const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
const stop = (problems: readonly string[]) => {
  if (problems.length === 0) return
  console.error(problems.map((each) => `  ${each}`).join('\n'))
  console.error(`${problems.length} to put right. Nothing was written.`)
  process.exit(1)
}

const records = new Map(
  readdirSync(join(shelf, 'sources')).map((name) => {
    const record = read<SourceRecord>(join(shelf, 'sources', name))
    return [name.replace(/\.json$/, ''), record] as const
  }),
)
stop([...records].flatMap(([id, record]) => gate(id, record)))

/** Everything that a list names is there, is what its name says, and nothing else is. */
function checkBuilt(): string[] {
  const wrong: string[] = []
  const list = read<Library>(join(target, 'now/library.json'))
  const known = new Set(['now/library.json'])
  const hasFile = (file: LibraryFile) => {
    const path = pathOf(file).slice('shelf/'.length)
    known.add(path)
    if (!existsSync(join(target, path))) return void wrong.push(`${path} is missing`)
    const bytes = readFileSync(join(target, path))
    if (hash(bytes) !== file.sha || bytes.length !== file.bytes)
      wrong.push(`${path} is not what the list says`)
  }
  const allowed = (id: string, source: string) => {
    const record = records.get(source)
    if (record?.status !== 'active') wrong.push(`${id} comes from ${source}, which has no good record`)
    if (!list.sources.some((each) => each.id === source))
      wrong.push(`${id}: the list does not name ${source}`)
  }
  for (const each of [...list.sounds, ...list.music]) {
    allowed(each.id, each.source)
    if ('file' in each) hasFile(each.file)
  }
  for (const set of list.sets) {
    allowed(set.id, set.source)
    hasFile(set.small)
    known.add(contentsPath(set.id).slice('shelf/'.length))
    const { items } = read<SetContents>(join(target, contentsPath(set.id).slice('shelf/'.length)))
    if (items.map(({ id }) => id).join() !== set.items.map(({ id }) => id).join())
      wrong.push(`${set.id}: its two lists differ`)
    for (const { id, source, from = [], stored } of items) {
      for (const each of [source, ...from]) allowed(id, each)
      stored.forEach(hasFile)
    }
    if (set.bytes > MOST.set) wrong.push(`${set.id} takes ${set.bytes} bytes, and ${MOST.set} is the most`)
  }
  const all = readdirSync(target, { recursive: true, withFileTypes: true }).filter((each) => each.isFile())
  let total = 0
  for (const { parentPath, name } of all) {
    const path = join(parentPath, name)
    total += readFileSync(path).length
    if (!known.has(path.slice(target.length + 1).replaceAll('\\', '/'))) wrong.push(`${path} is in no list`)
  }
  if (total > MOST.all) wrong.push(`All together it is ${total} bytes, and ${MOST.all} is the most`)
  console.log(
    `${list.sets.length} sets with ${list.sets.reduce((sum, { items }) => sum + items.length, 0)} pictures, ${list.sounds.length} sounds, ${list.music.length} tracks, ${(total / 1e6).toFixed(1)} MB`,
  )
  return wrong
}
if (process.argv.includes('--check')) {
  stop(checkBuilt())
  process.exit(0)
}

const hashes = new Map<string, Map<string, string>>()
const hashOf = (source: string, path: string) => {
  if (!records.has(source)) throw new Error(`shelf/sources/${source}.json is missing`)
  let of = hashes.get(source)
  if (!of) {
    const { files } = read<{ files: { path: string; sha256: string }[] }>(join(raw, source, 'SOURCE.json'))
    of = new Map(files.map((file) => [file.path, file.sha256]))
    hashes.set(source, of)
  }
  return of.get(`files/${path}`)
}
const recipes = new Map(
  read<{ id: string; take: number; recipe: Recipe }[]>(
    join(root, 'packages/soundmaker/game-sounds/recipes.json'),
  )
    .filter(({ take }) => take === 1)
    .map(({ id, recipe }) => [id, recipe]),
)
const art = join(shelf, 'art')
interface ToldTheme {
  id: string
  name: string
  face: string[]
  sets: string[]
  /** By name, in whatever set and view they are. */
  also?: string[]
  music: string[]
}
const { starter, leftOut, first, themes } = read<{
  starter: string[]
  /** Names of pieces that are drawn, and stay out of the library in every view. */
  leftOut: string[]
  first: Library['first']
  themes: ToldTheme[]
}>(join(shelf, 'packs.json'))
const setNames = existsSync(art)
  ? readdirSync(art).filter((name) => existsSync(join(art, name, 'set.json')))
  : []
const order = (name: string) => (starter.indexOf(name) + 1 || 1000) - 1
setNames.sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1))
const heard = read<Heard>(join(shelf, 'heard.json'))
const [sounds, music] = await Promise.all([
  buildSounds(
    kept('sound', read<{ sounds: ToldSound[] }>(join(shelf, 'sounds.json')).sounds, heard),
    recipes,
    { folder: raw, hashOf },
    new Set([...heard.no, ...heard.waiting.filter((id) => !heard.yes.includes(id))]),
  ),
  buildMusic(
    kept('music', read<{ music: ToldMusic[] }>(join(shelf, 'music.json')).music, heard),
    {
      folder: raw,
      hashOf,
    },
    heard,
  ),
])
const wrong = [...sounds.wrong, ...music.wrong]
const files = new Map<string, Uint8Array>()
const put = (file: LibraryFile, bytes: Uint8Array) =>
  void files.set(pathOf(file).slice('shelf/'.length), bytes)
for (const { item, bytes } of [...sounds.built, ...music.built])
  if (bytes && 'file' in item) put(item.file, bytes)
const sets: LibrarySet[] = []
/** Tiles that begin with one to walk on. */
const grounds: string[] = []
/** As the editor says it: packages/editor/src/stage/ground.ts. */
const isFloor = (tile?: { shape: string; height: number }) => tile?.shape === 'open' && tile.height === 0
const asJson = (value: unknown) => new TextEncoder().encode(`${JSON.stringify(value)}\n`)
// All sets are read first: what is wrong with one is said before the long work on the pictures begins.
const readSets = await Promise.all(
  setNames.map(async (name) => ({ name, ...(await readSet(join(art, name))) })),
)
for (const { name, wrong: said } of readSets) wrong.push(...said.map((each) => `${name}: ${each}`))
for (const name of leftOut)
  if (!readSets.some(({ set }) => set?.items.some((item) => item.name === name)))
    wrong.push(`shelf/packs.json: it leaves out ${name}, which no set has`)
for (const { set } of readSets) if (set) set.items = set.items.filter((item) => !leftOut.includes(item.name))
stop(wrong)
for (const { name, set } of readSets) {
  if (!set) continue
  const built = await buildSet(set, records, starter.includes(name))
  wrong.push(...built.wrong)
  for (const [file, bytes] of built.files) put(file, bytes)
  files.set(contentsPath(name).slice('shelf/'.length), asJson(built.contents))
  sets.push(built.listing)
  for (const { id, tileset, first: tile = 1 } of built.contents.items)
    if (isFloor(tileset?.tiles[tile - 1])) grounds.push(id)
}
const builtThemes = themes.map(({ id, name, face, sets: starts, also = [], music: tracks }): LibraryTheme => {
  const own = sets.filter((set) => starts.includes(set.id.replace(/-(side|top|iso)$/, '')))
  const faces: LibraryTheme['faces'] = {}
  for (const view of ['side', 'top', 'isometric'] as const) {
    const items = own.filter((set) => set.view === view).flatMap((set) => set.items)
    if (items.length === 0) continue
    const found = face.flatMap((each) => items.find((item) => item.name === each) ?? [])[0]
    if (found) faces[view] = found.id
    else wrong.push(`shelf/packs.json: ${id} has none of ${face.join(', ')} to show, seen ${view}`)
  }
  for (const each of starts)
    if (!own.some((set) => set.id.replace(/-(side|top|iso)$/, '') === each))
      wrong.push(`shelf/packs.json: ${id} names the set ${each}, which is not there`)
  const others = sets.filter((set) => !own.includes(set)).flatMap((set) => set.items)
  for (const each of also)
    if (!others.some((item) => item.name === each))
      wrong.push(`shelf/packs.json: ${id} borrows ${each}, which no other set has`)
  const borrowed = others.filter((item) => also.includes(item.name)).map((item) => item.id)
  // One that somebody has said no to is not there, and that is no fault.
  const there = tracks.filter((track) => music.built.some(({ item }) => item.id === track))
  if (there.length === 0) wrong.push(`shelf/packs.json: ${id} has no music`)
  return { id, name, faces, sets: own.map((set) => set.id), also: borrowed, music: there }
})
for (const [view, ids] of Object.entries(first))
  for (const id of ids)
    if (!sets.some((set) => set.view === view && set.items.some((item) => item.id === id)))
      wrong.push(`shelf/packs.json: there is no ${id} to show first, seen ${view}`)
stop(wrong)
const used = new Set(
  [
    ...[...sounds.built, ...music.built].map(({ item }) => item.source),
    ...sets.map(({ source }) => source),
    ...sets.flatMap(({ id }) => {
      const contents = files.get(contentsPath(id).slice('shelf/'.length))
      const { items } = JSON.parse(new TextDecoder().decode(contents)) as SetContents
      return items.flatMap(({ from = [] }) => from)
    }),
  ].sort(),
)
const sources = [...used].map((id): Source => publicOf(records.get(id) as SourceRecord))
const library: Library = {
  format: LIBRARY_FORMAT,
  ...{ sources, sets, first, themes: builtThemes, grounds },
  sounds: sounds.built.map(({ item }) => item),
  music: music.built.map(({ item }) => item),
}
files.set('now/library.json', asJson(library))
rmSync(target, { recursive: true, force: true })
for (const [path, bytes] of files) {
  mkdirSync(dirname(join(target, path)), { recursive: true })
  writeFileSync(join(target, path), bytes)
}
if (process.argv.includes('--measures')) {
  console.log('Most alike:')
  for (const { one, other, far } of sounds.near) console.log(` ${far.toFixed(1)} ${one.id} ${other.id}`)
  console.log('Joins of the music, 0 is best:')
  for (const { item, rough, seam } of music.built)
    console.log(` ${rough.toFixed(1)} ${item.mood} ${item.id} ${JSON.stringify(seam)}`)
}
stop(checkBuilt())
