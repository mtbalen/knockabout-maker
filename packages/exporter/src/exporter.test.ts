import { LIMITS, sha256 } from '@knockabout/format'
import { type ProjectDoc, validate } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { assetFor, png, pngChunk, wav } from '../../format/src/testing.ts'
import { labelledPng, plainPng, SECRET } from '../../format/src/testing-labels.ts'
import { readDirectory, unpack } from '../../format/src/zip-read.ts'
import moth from '../../model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { HOST, hostProblem, LARGE_BYTES, type PreparedGame, prepareGame } from './index.ts'
import { ALL_HOSTILE, PARTS, withWords } from './testing.ts'
import { sizeWords } from './words.ts'

/** Moth Supper with real pictures, and one more file that nothing uses. */
async function supper() {
  const project = structuredClone(moth) as unknown as ProjectDoc
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [i, { id, name, width = 1, height = 1 }] of project.assets.entries()) {
    const bytes = png(width, height, 50 + i)
    project.assets[i] = await assetFor(id, bytes, 'png', { name, width, height })
    files.set(project.assets[i].file, bytes)
  }
  const unused = await assetFor('a_unused', png(3, 3, 9), 'png')
  project.assets.push(unused)
  files.set(unused.file, png(3, 3, 9))
  // From another project of the maker's: not even in the records.
  files.set(`assets/${'0'.repeat(64)}.png`, png(4, 4, 4))
  return { project, files, parts: PARTS }
}
async function good(game: Parameters<typeof prepareGame>[0]): Promise<PreparedGame> {
  const prepared = await prepareGame(game)
  if (!prepared.ok) throw new Error(prepared.detail)
  return prepared
}
const pageOf = (game: PreparedGame) => game.single().bytes.text()
const filesIn = (page: string) =>
  [...page.matchAll(/<script type="text\/plain" data-file="([^"]*)">([^<]*)<\/script>/g)].map(
    ([, name, text]) => [name, text] as const,
  )
async function zipOf(game: PreparedGame) {
  const zip = game.zip()
  if ('refused' in zip) throw new Error(zip.refused)
  expect(zip.size).toBe(zip.bytes.size)
  const file = new Uint8Array(await zip.bytes.arrayBuffer())
  const entries = readDirectory(file, LIMITS)
  return Object.fromEntries(entries.map((entry) => [entry.name, unpack(file, entry)]))
}
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes)

test('one file holds the project and the files it uses, and no others', async () => {
  const game = await supper()
  const prepared = await good(game)
  expect(prepared.problems).toEqual([])
  const page = await pageOf(prepared)
  const used = game.project.assets.slice(0, -1)
  expect(filesIn(page)).toEqual(
    used.map(({ file }) => [file, Buffer.from(game.files.get(file) ?? []).toString('base64')]),
  )
  const inside = /id="project">([^<]*)</.exec(page)?.[1] ?? ''
  expect(JSON.parse(inside)).toEqual(prepared.project)
  expect(validate(JSON.parse(inside))).toMatchObject({ ok: true })
  expect(prepared.single().size).toBe(Buffer.byteLength(page))
})
test('the zip has the same files, with a plain copy of the credits', async () => {
  const game = await supper()
  const files = await zipOf(await good(game))
  const used = game.project.assets.slice(0, -1)
  expect(Object.keys(files)).toEqual([
    ...['index.html', 'game.js', 'project.json', 'credits.txt'],
    ...used.map(({ file }) => file),
  ])
  for (const { file } of used) expect(files[file]).toEqual(game.files.get(file))
  expect(text(files['game.js'])).toBe(PARTS.script)
  expect(text(files['credits.txt'])).toMatch(/Tiny Moth Supper[\s\S]*Me\n[\s\S]*Its licence/)
  expect(JSON.parse(text(files['project.json']))).toMatchObject({ title: 'Tiny Moth Supper' })
})
test('the same project gives the same bytes', async () => {
  const [a, b] = [await good(await supper()), await good(await supper())]
  expect(await pageOf(a)).toBe(await pageOf(b))
  expect(await zipOf(a)).toEqual(await zipOf(b))
})

test('no game tells where a photo was taken, though the project still does', async () => {
  const game = await supper()
  const [first, second] = game.project.assets as [ProjectDoc['assets'][number], ProjectDoc['assets'][number]]
  // Two photos that differ in their labels alone.
  // What lies after the end of a PNG never gets into a project.
  const [photo, again] = [labelledPng(1), labelledPng(6)].map((each) => each.slice(0, -SECRET.length)) as [
    Uint8Array<ArrayBuffer>,
    Uint8Array<ArrayBuffer>,
  ]
  Object.assign(first, await assetFor(first.id, photo, 'png'))
  Object.assign(second, await assetFor(second.id, again, 'png'))
  game.files.set(first.file, photo).set(second.file, again)
  const before = JSON.stringify(game.project)
  const prepared = await good({ ...game, icon: photo })
  expect(prepared.problems).toEqual([])
  const zip = await zipOf(prepared)
  const page = await pageOf(prepared)
  for (const bytes of [
    ...Object.values(zip),
    ...filesIn(page).map(([, text]) => Buffer.from(text ?? '', 'base64')),
  ])
    expect(Buffer.from(bytes).includes(SECRET)).toBe(false)
  const icon = /rel="icon" href="data:image\/png;base64,([^"]*)"/.exec(page)?.[1] ?? ''
  expect(Buffer.from(icon, 'base64')).toEqual(Buffer.from(plainPng))
  // Each has the name and the size of the bytes that it is now.
  for (const { file, bytes } of prepared.project.assets) {
    expect(zip[file]).toHaveLength(bytes)
    expect(file).toContain(await sha256(zip[file] ?? new Uint8Array()))
  }
  expect(zip[prepared.project.assets[0]?.file ?? '']).toEqual(plainPng)
  // A project keeps its files as they were opened.
  expect(JSON.stringify(game.project)).toBe(before)
  expect(game.files.get(first.file)).toBe(photo)
})

describe('hostile projects', () => {
  test('no word of a project becomes markup', async () => {
    const game = await supper()
    const count = (page: string) => page.match(/<[a-z!/]/gi)?.length
    const plain = await good(game)
    const hostile = await good({ ...game, project: withWords(game.project, ALL_HOSTILE) })
    expect(count(await pageOf(hostile))).toBe(count(await pageOf(plain)))
    const [a, b] = [await zipOf(plain), await zipOf(hostile)]
    expect(count(text(b['index.html']))).toBe(count(text(a['index.html'])))
    expect(Object.keys(b)).toEqual(Object.keys(a))
    expect(JSON.stringify(hostile.credits)).not.toContain('javascript:')
    expect(JSON.stringify(hostile.project)).not.toContain('javascript:')
  })
  test('a file that is not what it says does not go in, under any name', async () => {
    const bad: [string, Uint8Array<ArrayBuffer>][] = [
      ['script', new TextEncoder().encode('<script>hacked()</script>')],
      ['sound', wav(10)],
      ['cut short', png(48, 24).slice(0, 40)],
      ['another picture', png(48, 24, 99)],
    ]
    for (const [what, bytes] of bad) {
      const game = await supper()
      const [first] = game.project.assets as [ProjectDoc['assets'][number]]
      const files = new Map(game.files).set(first.file, bytes)
      const prepared = await good({ ...game, files })
      expect(prepared.problems, what).toEqual([
        'Pictures missing or damaged: Moth. A chequered square shows instead.',
      ])
      expect(filesIn(await pageOf(prepared)).map(([name]) => name)).not.toContain(first.file)
      expect(Object.keys(await zipOf(prepared))).not.toContain(first.file)
    }
    // The hash is right, and the bytes are still no picture.
    const game = await supper()
    const [first] = game.project.assets as [ProjectDoc['assets'][number]]
    const [, script] = bad[0] as (typeof bad)[number]
    Object.assign(first, await assetFor(first.id, script, 'png'))
    const prepared = await good({ ...game, files: game.files.set(first.file, script) })
    expect(filesIn(await pageOf(prepared))).toHaveLength(2)
  })
  test('a name that is a path or markup is never used', async () => {
    for (const file of [
      '../../etc/passwd',
      'assets/"><script>.png',
      '/index.html',
      'game.js',
      'assets/x.svg',
    ]) {
      const game = await supper()
      const [first] = game.project.assets as [ProjectDoc['assets'][number]]
      first.file = file
      const prepared = await prepareGame({ ...game, files: game.files.set(file, png(48, 24)) })
      if (!prepared.ok) continue
      expect(filesIn(await pageOf(prepared))).toHaveLength(2)
      expect(Object.keys(await zipOf(prepared))).toHaveLength(6)
    }
  })
  test('an icon that is no small PNG is left out', async () => {
    const game = await supper()
    const iconOf = async (icon: Uint8Array<ArrayBuffer> | null) =>
      /<link rel="icon" href="([^"]*)"/.exec(await pageOf(await good({ ...game, icon })))?.[1]
    expect(await iconOf(png(8, 8))).toBe(`data:image/png;base64,${Buffer.from(png(8, 8)).toString('base64')}`)
    const ours = await iconOf(null)
    expect(ours).toMatch(/^data:image\/svg\+xml,/)
    expect(await iconOf(png(230, 230, 0, pngChunk('tEXt', new Uint8Array(200_000))))).toBe(ours)
    expect(await iconOf(new TextEncoder().encode('"><script>'))).toBe(ours)
  })
})

describe('what the maker is told', () => {
  test('a project that cannot run gives a plain reason', async () => {
    for (const project of [null, {}, { format: 99 }, { ...(await supper()).project, scenes: 5 }]) {
      const refused = await prepareGame({ project: project as never, files: new Map(), parts: PARTS })
      expect(refused).toMatchObject({
        ok: false,
        message: expect.stringMatching(/^Something in this game is broken/),
      })
    }
  })
  test('unfinished rules and missing files are named, and the game is still made', async () => {
    const game = await supper()
    const [scene] = game.project.scenes as [ProjectDoc['scenes'][number]]
    scene.name = 'Kitchen'
    const gap = { kind: 'rule' as const, when: [{ id: 'x_g', test: null, with: {} }], do: [] }
    scene.rules.items.push({ ...gap, id: 'r_gap' })
    game.files.clear()
    expect((await good(game)).problems).toEqual([
      '1 rule is not finished, in Kitchen. The game leaves it out.',
      'Pictures missing or damaged: Moth, Jumper and Mothball. A chequered square shows instead.',
    ])
    game.project.sharedRules.items.push({
      ...gap,
      id: 'r_gap2',
      when: [{ id: 'x_g2', test: null, with: {} }],
    })
    const prepared = await good(game)
    expect(prepared.problems[0]).toBe(
      '2 rules are not finished, in the shared rules and Kitchen. The game leaves them out.',
    )
    expect(filesIn(await pageOf(prepared))).toEqual([])
  })
  test('a rule that waits for its sound goes along, and is no problem', async () => {
    const game = await supper()
    const [scene] = game.project.scenes as [ProjectDoc['scenes'][number]]
    const silent = { id: 'x_s', act: 'sound.play', with: {} }
    scene.rules.items.push({ kind: 'rule', id: 'r_silent', when: [], do: [silent] })
    const prepared = await good(game)
    expect(prepared.problems).toEqual([])
    expect(await pageOf(prepared)).toContain('r_silent')
  })
  test('files nobody has spoken for are listed, if the game uses them', async () => {
    const game = await supper()
    for (const asset of game.project.assets)
      Object.assign(asset, { licence: 'custom', licenceText: 'Not stated' })
    expect((await good(game)).unstated.map(({ name }) => name)).toEqual(['Moth', 'Jumper', 'Mothball'])
  })
  test('a large file has a warning', async () => {
    const game = await supper()
    const parts = { ...PARTS, script: '/'.repeat(LARGE_BYTES) }
    expect((await good(game)).single().warnings).toEqual([])
    expect((await good({ ...game, parts })).single().warnings).toHaveLength(1)
  })
  test('sizes', () => {
    expect([999, 1000, 999_400, 1_200_000, 25_400_000].map(sizeWords)).toEqual([
      ...['999 bytes', '1 KB', '999 KB', '1.2 MB', '25 MB'],
    ])
  })
})
test('what a web host would refuse is refused here', () => {
  const file = (length: number, name = 'a') => ({ name, bytes: { length } })
  const many = (count: number, length = 1) => Array.from({ length: count }, () => file(length))
  expect(HOST).toEqual({ files: 1000, path: 240, total: 500_000_000, file: 200_000_000 })
  expect(hostProblem(many(1000))).toBeNull()
  expect(hostProblem(many(1001))).toMatch(/1001 files/)
  expect(hostProblem([file(HOST.file)])).toBeNull()
  expect(hostProblem([file(HOST.file + 1)])).toMatch(/too big/)
  expect(hostProblem(many(5, 100_000_000))).toBeNull()
  expect(hostProblem(many(6, 100_000_000))).toMatch(/too big/)
  expect(hostProblem([file(1, 'a'.repeat(240))])).toBeNull()
  expect(hostProblem([file(1, 'a'.repeat(241))])).not.toBeNull()
})
