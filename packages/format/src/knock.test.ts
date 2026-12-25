import type { Asset, ProjectDoc } from '@knockabout/model'
import flatRoom from '@knockabout/model/fixtures/flat-room.json' with { type: 'json' }
import isoYard from '@knockabout/model/fixtures/iso-yard.json' with { type: 'json' }
import moths from '@knockabout/model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import * as fc from 'fast-check'
import { beforeAll, describe, expect, test } from 'vitest'
import { MAX_VALUES, stringify } from './json.ts'
import { type KnockToWrite, type OpenedKnock, readKnock, writeKnock } from './knock.ts'
import { LIMITS } from './limits.ts'
import { sha256 } from './platform.ts'
import { assetFor, font, join, lie, mp3, png, projectWith, type Raw, vp8l, wav, zipOf } from './testing.ts'
import { BY_FINDER, BY_ZIP } from './testing-zips.ts'
import { readDirectory, unpack } from './zip-read.ts'

/**
 * For every fc.assert here. fast-check names the seed and path of a failure, but if Vitest stops a slow test,
 * nothing does. So fast-check stops first, and names the seed.
 */
const RANDOM = { plugins: [fc.interruptAfterTimeLimit(50_000, { failOnInterrupt: true })] }
const RANDOM_TEST_TIME = 60_000

const base64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const LABEL = '{"app":"0.0.0","format":1,"minimumReader":1}'
const PICTURE = png(2, 2, 200)
const SOUND = wav(4000)

/** Opens it, or fails the test with the reason. */
async function opened(file: Uint8Array): Promise<OpenedKnock> {
  const seen = await readKnock(file)
  if (!seen.ok) throw new Error(`refused: ${seen.code}: ${seen.detail}`)
  return seen
}
async function saved(input: Partial<KnockToWrite> & { project: ProjectDoc }) {
  const seen = await writeKnock({ assets: new Map(), app: '0.0.0', ...input })
  if (!seen.ok) throw new Error(`refused: ${seen.code}: ${seen.detail}`)
  return seen
}
/** 'opens', or the code of the refusal. Nothing may fail in a way we did not foresee. */
async function answer(file: Uint8Array): Promise<string> {
  const seen = await readKnock(file)
  if (seen.ok) return 'opens'
  expect(seen.detail).not.toMatch(/^unexpected/)
  return seen.code
}
/** A zip with a good project and label, and these entries as well or instead. */
const withEntries = (more: Raw, project: unknown = projectWith([])) =>
  zipOf({ 'knock.json': LABEL, 'project.json': JSON.stringify(project), ...more })

let picture: Asset
let sound: Asset
/** A project with a picture and a sound. */
let small: Uint8Array
beforeAll(async () => {
  picture = await assetFor('a_dot', PICTURE, 'png', { name: 'Dot', width: 2, height: 2 })
  sound = await assetFor('a_hum', SOUND, 'wav', { name: 'Hum', seconds: 0.5 })
  small = withEntries({ [picture.file]: PICTURE, [sound.file]: SOUND }, projectWith([picture, sound]))
})

describe('saving and opening', () => {
  test('the example projects lose nothing', async () => {
    for (const example of [flatRoom, isoYard, moths]) {
      const project = example as unknown as ProjectDoc
      const seen = await opened((await saved({ project })).file)
      expect(seen.project).toEqual(project)
      expect(JSON.parse(seen.original)).toEqual(project)
    }
  })
  test('pictures, sounds, fonts and the thumbnail come back byte for byte', async () => {
    const all: [Uint8Array, string][] = [
      [PICTURE, 'png'],
      [SOUND, 'wav'],
      [mp3(5), 'mp3'],
      [font(), 'ttf'],
      [vp8l(3, 3), 'webp'],
    ]
    const records = await Promise.all(
      all.map(([bytes, extension], i) => assetFor(`a_${i}`, bytes, extension)),
    )
    const assets = new Map(records.map((record, i) => [record.file, all[i]![0]]))
    const { file, problems } = await saved({ project: projectWith(records), assets, thumbnail: PICTURE })
    expect(problems).toEqual([])
    const seen = await opened(file)
    expect(seen.problems).toEqual([])
    expect([...seen.assets].sort()).toEqual([...assets].sort())
    expect(seen.thumbnail).toEqual(PICTURE)
    expect(seen.media.get(records[0]!.file)).toEqual({ type: 'image', width: 2, height: 2 })
  })
  test(
    'any project of odd words and numbers, in any order, comes back the same and always as the same bytes',
    async () => {
      const word = fc.string({ unit: 'binary', maxLength: 12 })
      const setting = fc.oneof(word, fc.boolean(), fc.double({ noNaN: true, noDefaultInfinity: true }))
      const settings = fc.dictionary(fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,8}$/), setting)
      const extraName = fc.stringMatching(/^[a-z0-9]{1,8}\/[a-z0-9]{1,8}\.[a-z]{1,4}$/)
      await fc.assert(
        fc.asyncProperty(
          word,
          settings,
          fc.dictionary(extraName, fc.uint8Array({ maxLength: 60 }), { maxKeys: 4 }),
          fc.dictionary(fc.stringMatching(/^new[a-z]{1,6}$/), fc.jsonValue({ maxDepth: 3 }), { maxKeys: 3 }),
          fc.boolean(),
          async (title, unknownSettings, extras, label, flip) => {
            const names = Object.keys(extras).map((name) => name.toLowerCase())
            fc.pre(!names.some((name) => name.endsWith('.svg') || name.endsWith('.svgz')))
            fc.pre(!/__proto__|constructor|prototype/.test(JSON.stringify([label, unknownSettings])))
            // A trait, an action and settings that this version does not know: 02 says they are kept.
            const project = projectWith([picture], {
              title,
              things: [
                {
                  id: 't_one',
                  name: title,
                  kind: 'picture',
                  looks: [],
                  traits: [{ type: 'teleporter' as never, on: true, settings: unknownSettings }],
                  values: [],
                },
              ],
              sharedRules: {
                items: [
                  {
                    kind: 'rule',
                    id: 'r_one',
                    when: [],
                    do: [{ id: 'x_one', act: 'time.bend', with: { by: title } }],
                  },
                ],
              },
            })
            const kept = { label, files: new Map(Object.entries(extras)) }
            const input = { project, assets: new Map([[picture.file, PICTURE]]), kept, thumbnail: PICTURE }
            const { file } = await saved(input)
            const seen = await opened(file)
            expect(seen.project).toEqual(project)
            expect(seen.kept.label).toEqual(label)
            expect(new Map([...seen.kept.files].sort())).toEqual(new Map([...kept.files].sort()))
            // Again from what was read, and from the same things put together the other way round.
            expect((await saved(seen)).file).toEqual(file)
            const turned = {
              ...input,
              project: flip ? reversed(project) : project,
              kept: { label: reversed(label), files: new Map([...kept.files].reverse()) },
            }
            expect((await saved(turned)).file).toEqual(file)
          },
        ),
        { ...RANDOM, numRuns: 150 },
      )
    },
    RANDOM_TEST_TIME,
  )
  test('the bytes are the same in every browser, and stay so', async () => {
    const words = Array.from({ length: 5000 }, (_, i) => (Math.imul(i, 2654435761) >>> 20).toString(36))
    // Large and uneven enough that another level of squeezing would show.
    const files = new Map([['later/thing.txt', join(words.join(' '))]])
    const { file } = await saved({
      project: projectWith([sound, picture], { title: 'Cr\u00e8me \u{1f980}' }),
      assets: new Map([
        [sound.file, SOUND],
        [picture.file, PICTURE],
      ]),
      thumbnail: PICTURE,
      kept: { label: { later: [1, 2] }, files },
      app: '1.2.3',
    })
    const names = readDirectory(file, LIMITS).map(({ name }) => name)
    const [first = '', second = ''] = [picture.file, sound.file].sort()
    expect(names).toEqual(['knock.json', 'project.json', first, second, 'thumbnail.png', 'later/thing.txt'])
    // If this changes, every saved file changes. Do it on purpose or not at all.
    expect(await sha256(file)).toBe('374c779b4c2099e07122171b3076fdfbc001ae68241c2fce42aa584e44aa55d8')
  })
  test('files are in order of name, whichever the project lists first', async () => {
    const assets = new Map([
      [picture.file, PICTURE],
      [sound.file, SOUND],
    ])
    for (const list of [
      [picture, sound],
      [sound, picture],
    ]) {
      const { file } = await saved({ project: projectWith(list), assets })
      const names = readDirectory(file, LIMITS).map(({ name }) => name)
      expect(names.slice(2)).toEqual([picture.file, sound.file].sort())
    }
  })
  test('the label says who wrote it, and drops nothing it does not know', async () => {
    const kept = { label: { later: 1, app: 'old', format: 99, minimumReader: 99 }, files: new Map() }
    const zip = (await saved({ project: projectWith([]), kept, app: '1.2.3' })).file
    const [entry] = readDirectory(zip, LIMITS)
    expect(entry?.name).toBe('knock.json')
    expect(text(unpack(zip, entry!))).toBe('{"app":"1.2.3","format":1,"later":1,"minimumReader":1}')
    expect((await opened(zip)).kept.label).toEqual({ later: 1 })
  })
  test('files zipped again by other programs still open', async () => {
    for (const source of [BY_ZIP, BY_FINDER]) {
      const seen = await opened(base64(source))
      expect(seen.assets.size).toBe(1)
      expect(seen.problems).toEqual([])
      expect(seen.kept.files.size).toBe(0)
    }
  })
  test('the file given is never changed', async () => {
    const before = small.slice()
    await opened(small)
    expect(small).toEqual(before)
  })
})
/** The same value with every object's fields in the opposite order. */
function reversed<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reversed) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, inner]) => [key, reversed(inner)]),
  ) as T
}

describe('things a newer version added', () => {
  test('other files are kept, even pictures of a type we do not know, and reported to nobody', async () => {
    const hash = 'a'.repeat(64)
    const avif: Asset = { ...picture, id: 'a_new', file: `assets/${hash}.avif` }
    const orphan = `assets/${await sha256(SOUND)}.wav`
    const more = { [avif.file]: 'new picture', 'replays/one.bin': 'replay', [orphan]: SOUND }
    const seen = await opened(withEntries(more, projectWith([avif])))
    expect([...seen.kept.files.keys()].sort()).toEqual([avif.file, orphan, 'replays/one.bin'].sort())
    expect(seen.assets.size).toBe(0)
    expect(seen.problems).toEqual([])
    const again = await opened((await saved(seen)).file)
    expect(again.kept).toEqual(seen.kept)
    expect(again.project).toEqual(seen.project)
  })
  test('a kept file is used once the project lists it, and is written once', async () => {
    const kept = { label: {}, files: new Map([[picture.file, PICTURE]]) }
    const { file, problems } = await saved({ project: projectWith([picture]), kept })
    expect(problems).toEqual([])
    const seen = await opened(file)
    expect(seen.assets.size).toBe(1)
    expect(seen.kept.files.size).toBe(0)
  })
  test('a newer format, reader or unknown field is refused as newer', async () => {
    const newer = 'This game was made with a newer Knockabout. Update, then open it again.'
    const label = (json: string) =>
      zipOf({ 'knock.json': json, 'project.json': JSON.stringify(projectWith([])) })
    for (const file of [
      withEntries({}, { ...projectWith([]), format: 2 }),
      withEntries({}, { ...projectWith([]), weather: 'rain' }),
      label('{"format":2,"minimumReader":2}'),
    ]) {
      const seen = await readKnock(file)
      expect(!seen.ok && seen.message).toBe(newer)
    }
    expect(await answer(label('{"format":2,"minimumReader":1}'))).toBe('opens')
  })
})

describe('refused whole', () => {
  test('files that are not games', async () => {
    expect(await answer(join('hello'))).toBe('not-ours')
    expect(await answer(new Uint8Array(0))).toBe('not-ours')
    expect(await answer(zipOf({}))).toBe('not-ours')
    expect(await answer(zipOf({ 'game/project.json': '{}' }))).toBe('not-ours')
    expect(await answer(withEntries({}, { title: 'x' }))).toBe('not-ours')
  })
  test('malformed JSON', async () => {
    const project = (content: string | Uint8Array) =>
      answer(zipOf({ 'knock.json': LABEL, 'project.json': content }))
    for (const content of [
      '',
      '{',
      '{"format":1',
      'null',
      '[]',
      '"x"',
      '{"format":1,}',
      "{'format':1}",
      '\0',
    ])
      expect([content, await project(content)]).toEqual([content, 'damaged'])
    expect(await project(join('{"format":1,"title":"\xff"}'))).toBe('damaged')
    expect(await project('{"format":1}')).toBe('damaged')
  })
  test('JSON nested too deep, before it is parsed', async () => {
    const good = JSON.stringify(projectWith([]))
    const nested = (levels: number) => `${good.slice(0, -1)},"x":${'['.repeat(levels)}${']'.repeat(levels)}}`
    expect(await answer(withEntries({ 'project.json': nested(64) }))).toBe('too-big')
    expect(await answer(withEntries({ 'project.json': nested(63) }))).toBe('newer') // an unknown field
    expect(await answer(withEntries({ 'project.json': '['.repeat(5_000_000) }))).toBe('too-big')
    // Brackets inside words do not count, nor do quotes that are part of a word.
    const title = `\\"${'[{'.repeat(100)}`
    expect(await answer(withEntries({}, projectWith([], { title })))).toBe('opens')
    expect(await answer(withEntries({}, projectWith([], { title: `${title}\\` })))).toBe('opens')
  })
  test('JSON with more values than any game has, before it is parsed', async () => {
    const project = (values: number, title = '') =>
      answer(
        withEntries({ 'project.json': `{"title":"${title}","format":1,"assets":[${'0,'.repeat(values)}0]}` }),
      )
    // One bracket for the project, two commas in it and one bracket for the list.
    expect(await project(MAX_VALUES - 4)).toBe('damaged')
    expect(await project(MAX_VALUES - 3)).toBe('too-big')
    expect(await project(9_000_000)).toBe('too-big')
    expect(await answer(withEntries({}, projectWith([], { title: '[,'.repeat(MAX_VALUES) })))).toBe('opens')
    const palette = Array.from({ length: MAX_VALUES }, () => '#000000')
    const seen = await writeKnock({ project: projectWith([], { palette }), assets: new Map(), app: '' })
    expect(!seen.ok && seen.code).toBe('too-big-to-save')
  })
  test('names that could change how objects work', async () => {
    const good = JSON.stringify(projectWith([]))
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      const file = withEntries({ 'project.json': `${good.slice(0, -1)},"${key}":{"ok":true}}` })
      expect(await answer(file)).toBe('unsafe')
    }
  })
  test('a zip that is unsafe, locked, cut short or too big', async () => {
    expect(await answer(withEntries({ '../../evil.sh': 'x' }))).toBe('unsafe')
    expect(await answer(lie(small, 'knock.json', 'flags', 1))).toBe('locked')
    expect(await answer(small.subarray(0, small.length - 1))).toBe('damaged')
    expect(await answer(lie(small, picture.file, 'attributes', 0xa1ff0000))).toBe('unsafe')
    expect(await answer(new Uint8Array(LIMITS.zipBytes + 1))).toBe('too-big')
    const many = Object.fromEntries(Array.from({ length: 999 }, (_, i) => [`later/${i}`, '']))
    expect(await answer(withEntries(many))).toBe('too-big')
    expect(await answer(lie(small, 'project.json', 'crc', 1))).toBe('damaged')
  })
  test('claims beyond the limits, without unpacking', async () => {
    const claim = (size: number) => answer(lie(small, 'project.json', 'size', size))
    expect(await claim(LIMITS.projectBytes + 1)).toBe('too-big')
    expect(await claim(LIMITS.projectBytes)).toBe('damaged')
    let zip = withEntries({
      a: 'aaaaaaaaa',
      b: 'aaaaaaaaa',
      c: 'aaaaaaaaa',
      d: 'aaaaaaaaa',
      e: 'aaaaaaaaa',
      f: 'aaaaaaaaa',
    })
    for (const name of 'abcdef') zip = lie(zip, name, 'size', LIMITS.fileBytes)
    expect(await answer(zip)).toBe('too-big')
  })
  test('more than 900 pictures and sounds', async () => {
    const files = (count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, i) => [`assets/${i.toString(16).padStart(64, '0')}.png`, '']),
      )
    expect(await answer(withEntries(files(900)))).toBe('opens')
    expect(await answer(withEntries(files(901)))).toBe('too-big')
  })
  test('small files that decode to more picture than a computer can hold', async () => {
    // 16 pictures of the largest size fit. One dot more does not.
    const big = Array.from({ length: 16 }, (_, i) => png(4, 4, i, undefined, [4096, 4096]))
    const extra = png(1, 1, 99)
    const build = async (all: Uint8Array[]) => {
      const records = await Promise.all(all.map((bytes, i) => assetFor(`a_${i}`, bytes, 'png')))
      const assets = new Map(records.map((record, i) => [record.file, all[i]!]))
      return { project: projectWith(records), assets }
    }
    const fits = await build(big)
    const over = await build([...big, extra])
    expect(await answer((await saved(fits)).file)).toBe('opens')
    expect(await answer(withEntries(Object.fromEntries(over.assets), over.project))).toBe('too-big')
    const seen = await writeKnock({ ...over, app: '' })
    expect(!seen.ok && seen.code).toBe('too-big-to-save')
  })
  test('every sentence is short and plain', async () => {
    const seen = await readKnock(join('hello'))
    expect(!seen.ok && seen.message).toBe('This is not a Knockabout game.')
    const cut = await readKnock(small.subarray(0, 100))
    expect(!cut.ok && cut.message).toBe(
      'This file is damaged and cannot be opened. Nothing else has changed.',
    )
  })
})

describe('opened without the faulty part', () => {
  /** What is wrong with the one file of a project, and the sentence for it. */
  const problem = async (name: string, content: Uint8Array | null, more: Partial<Asset> = {}) => {
    const record = { ...picture, name: 'Crab', file: name, ...more }
    const file = withEntries(content ? { [name]: content } : {}, projectWith([record, sound]))
    const seen = await opened(file)
    // The record stays, for the maker to mend. The file is given to nobody, not even as "kept".
    expect(seen.project.assets.length).toBe(2)
    if (seen.problems[0]?.code !== 'differs')
      expect([...seen.assets.keys(), ...seen.kept.files.keys()]).toEqual([])
    expect(seen.problems[1]?.code).toBe('missing') // the sound, left out in every case
    return seen.problems[0]
  }
  const named = async (bytes: Uint8Array, extension = 'png') => `assets/${await sha256(bytes)}.${extension}`

  test('a picture that is not there', async () => {
    expect(await problem(picture.file, null)).toEqual({
      code: 'missing',
      message: '“Crab” is not in this file. Add it again.',
      file: picture.file,
      asset: 'a_dot',
    })
  })
  test('a picture whose name is not its hash', async () => {
    expect((await problem(picture.file, png(2, 2, 7)))?.code).toBe('damaged')
  })
  test('a picture that is really something else', async () => {
    const svg = join('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    expect((await problem(await named(svg), svg))?.code).toBe('wrong-type')
    expect((await problem(await named(SOUND), SOUND))?.code).toBe('wrong-type')
    expect((await problem(await named(PICTURE, 'wav'), PICTURE, { kind: 'sound' }))?.code).toBe('wrong-type')
  })
  test('SVG, whatever is in it', async () => {
    const svg = join('<svg><image href="https://example.org/a.png"/></svg>')
    expect((await problem(await named(svg, 'svg'), svg))?.code).toBe('not-allowed')
    const seen = await opened(withEntries({ 'art/crab.SVG': svg, 'art/crab.svgz': svg }))
    expect(seen.kept.files.size).toBe(0)
    expect(seen.problems.map(({ code }) => code)).toEqual(['not-allowed', 'not-allowed'])
  })
  test('pictures and sounds beyond the limits', async () => {
    const wide = png(2, 2, 0, undefined, [4097, 2])
    const seen = await problem(await named(wide), wide)
    expect(seen?.code).toBe('too-large')
    expect(seen?.message).toMatch(/wider or taller than 4096 pixels/)
    const long = wav(8000 * 600 + 1)
    const { problems } = await opened(
      withEntries(
        { [await named(long, 'wav')]: long },
        projectWith([{ ...sound, file: await named(long, 'wav') }]),
      ),
    )
    expect(problems[0]?.code).toBe('too-long')
    expect(problems[0]?.message).toMatch(/longer than 10 minutes/)
  })
  test('one file with a false size, a wrong checksum or a claim of more than 50 MB', async () => {
    for (const [zip, code] of [
      [lie(small, picture.file, 'crc', 1), 'damaged'],
      [lie(small, sound.file, 'size', 3000), 'damaged'],
      [lie(small, sound.file, 'size', LIMITS.fileBytes), 'damaged'],
      [lie(small, sound.file, 'size', LIMITS.fileBytes + 1), 'too-big'],
    ] as const) {
      const seen = await opened(zip)
      expect(seen.assets.size).toBe(1)
      expect(seen.problems.map((one) => one.code)).toEqual([code])
    }
  })
  test('a record that does not tell the truth is reported, and changed by nobody', async () => {
    for (const lied of [
      { bytes: 1 },
      { width: 3 },
      { height: 3 },
      { kind: 'sound' },
      { kind: 'font' },
    ] as const)
      expect((await problem(picture.file, PICTURE, lied))?.code).toBe('differs')
    const both = async (seconds: number) =>
      (
        await opened(
          withEntries(
            { [picture.file]: PICTURE, [sound.file]: SOUND },
            projectWith([picture, { ...sound, seconds }]),
          ),
        )
      ).problems.length
    expect(await both(0.7)).toBe(0)
    expect(await both(0.8)).toBe(1)
    expect(await both(0.2)).toBe(1)
  })
  test('a bad thumbnail', async () => {
    const seen = await opened(withEntries({ 'thumbnail.png': 'GIF89a' }))
    expect(seen.thumbnail).toBe(undefined)
    expect(seen.problems.map(({ code }) => code)).toEqual(['wrong-type'])
    const wrong = lie(withEntries({ 'thumbnail.png': PICTURE }), 'thumbnail.png', 'crc', 1)
    expect((await opened(wrong)).problems.map(({ code }) => code)).toEqual(['damaged'])
  })
  test('a missing or damaged label', async () => {
    const project = JSON.stringify(projectWith([]))
    for (const label of ['', '[]', '{"a":', '{"__proto__":{}}', `{"a":"${'x'.repeat(1024 * 1024)}"}`]) {
      const seen = await opened(zipOf({ 'knock.json': label, 'project.json': project }))
      expect(seen.problems.map(({ code }) => code)).toEqual(['label-damaged'])
      expect(seen.kept.label).toEqual({})
    }
    expect((await opened(zipOf({ 'project.json': project }))).problems.length).toBe(1)
  })
  test('an unknown file that is damaged', async () => {
    const seen = await opened(lie(withEntries({ 'later/a': 'x', 'later/b': 'y' }), 'later/a', 'crc', 1))
    expect([...seen.kept.files.keys()]).toEqual(['later/b'])
    expect(seen.problems[0]?.file).toBe('later/a')
  })
  test('two records may share a file, and each is told', async () => {
    const twin = { ...picture, id: 'a_twin', name: 'Twin' }
    const good = await opened(withEntries({ [picture.file]: PICTURE }, projectWith([picture, twin])))
    expect(good.problems).toEqual([])
    const bad = await opened(withEntries({}, projectWith([picture, twin])))
    expect(bad.problems.map(({ asset }) => asset)).toEqual(['a_dot', 'a_twin'])
  })
  test('names from strangers cannot garble a sentence', async () => {
    const name = `A\n\u202eB${'c'.repeat(1000)}`
    const seen = await problem(picture.file, null, { name })
    expect(seen?.message).toBe(`“A B${'c'.repeat(36)}…” is not in this file. Add it again.`)
    expect((await problem(picture.file, null, { name: ' \n' }))?.message).toMatch(
      /^“Something without a name”/,
    )
  })
})

describe('saving', () => {
  test('leaves out a file the reader would refuse, and says so', async () => {
    const project = projectWith([picture, sound])
    const assets = new Map([
      [picture.file, png(2, 2, 7)],
      [sound.file, SOUND],
    ])
    const { file, problems } = await saved({ project, assets, thumbnail: SOUND })
    expect(problems.map(({ code, asset }) => [code, asset])).toEqual([
      ['damaged', 'a_dot'],
      ['wrong-type', undefined],
    ])
    const seen = await opened(file)
    expect([...seen.assets.keys()]).toEqual([sound.file])
    expect(seen.project).toEqual(project)
  })
  test('does not write files the project no longer lists', async () => {
    const { file } = await saved({ project: projectWith([]), assets: new Map([[picture.file, PICTURE]]) })
    const seen = await opened(file)
    expect(seen.assets.size + seen.kept.files.size).toBe(0)
  })
  test('refuses, in one sentence, a project that would not open again', async () => {
    const circle: Record<string, unknown> = {}
    circle.self = circle
    const good = projectWith([])
    const bad: unknown[] = [
      { ...good, weather: 'rain' },
      { ...good, title: undefined },
      { ...good, viewSize: { width: Number.NaN, height: 1 } },
      { ...good, viewSize: { width: Number.POSITIVE_INFINITY, height: 1 } },
      { ...good, title: () => 1 },
      { ...good, things: [circle] },
      null,
    ]
    for (const project of bad) {
      const seen = await writeKnock({ project: project as ProjectDoc, assets: new Map(), app: '' })
      expect(!seen.ok && seen.code).toBe('cannot-save')
      expect(!seen.ok && seen.message).toMatch(/could not be saved/)
      expect(!seen.ok && seen.detail).not.toMatch(/^unexpected/)
    }
  })
  test('refuses what is too big, as the reader would', async () => {
    const refusal = async (input: Partial<KnockToWrite>) => {
      const seen = await writeKnock({ project: projectWith([]), assets: new Map(), app: '', ...input })
      return seen.ok ? 'saved' : seen.code
    }
    const files = (count: number, bytes: Uint8Array, name = (i: number) => `later/${i}`) => ({
      kept: { label: {}, files: new Map(Array.from({ length: count }, (_, i) => [name(i), bytes])) },
    })
    const empty = new Uint8Array(0)
    expect(await refusal(files(998, empty))).toBe('saved')
    expect(await refusal(files(999, empty))).toBe('too-big-to-save')
    const asset = (i: number) => `assets/${i.toString(16).padStart(64, '0')}.png`
    expect(await refusal(files(900, empty, asset))).toBe('saved')
    expect(await refusal(files(901, empty, asset))).toBe('too-big-to-save')
    expect(await refusal({ project: projectWith([], { title: 'x'.repeat(LIMITS.projectBytes) }) })).toBe(
      'too-big-to-save',
    )
    // Fewer letters than the limit, but more bytes.
    expect(await refusal({ project: projectWith([], { title: '\u00e9'.repeat(11_000_000) }) })).toBe(
      'too-big-to-save',
    )
    const zeros = new Uint8Array(LIMITS.fileBytes)
    expect(await refusal(files(6, zeros))).toBe('too-big-to-save') // 300 MB inside
    expect(await refusal(files(3, zeros, (i) => `later/${i}.png`))).toBe('too-big-to-save') // a 150 MB zip
  })
  test('leaves out a file of more than 50 MB', async () => {
    const assets = new Map([[picture.file, new Uint8Array(LIMITS.fileBytes + 1)]])
    const { problems } = await saved({ project: projectWith([picture]), assets })
    expect(problems.map(({ code }) => code)).toEqual(['too-big'])
  })
  test('refuses names the reader would', async () => {
    const kept = { label: {}, files: new Map([['../a', PICTURE]]) }
    const seen = await writeKnock({ project: projectWith([]), assets: new Map(), app: '', kept })
    expect(!seen.ok && seen.code).toBe('cannot-save')
  })
})

describe('damage of any kind', () => {
  test(
    'never crashes the reader, and never lets a wrong file through',
    async () => {
      const pieces = fc.array(
        fc.record({
          at: fc.nat(),
          value: fc.integer({ min: 0, max: 255 }),
          how: fc.constantFrom('set', 'cut', 'copy'),
        }),
        { minLength: 1, maxLength: 4 },
      )
      await fc.assert(
        fc.asyncProperty(pieces, async (changes) => {
          let file = small.slice()
          for (const { at, value, how } of changes) {
            // Favour the headers at the end, where most of the decisions are made.
            const place = file.length - 1 - (at % Math.min(file.length, at % 2 ? 600 : file.length))
            if (how === 'set') file[place] = value
            else if (how === 'cut')
              file = join(file.subarray(0, place), file.subarray(place + 1 + (value % 8)))
            else file = join(file.subarray(0, place), file.subarray(Math.max(0, place - value)))
          }
          await opensWellOrNotAtAll(file)
        }),
        { ...RANDOM, numRuns: 600 },
      )
    },
    RANDOM_TEST_TIME,
  )
  // Few random files open: from 3 to 30 in 600. So this looks at some that must, and leaves nothing to chance.
  test('in a picture or sound never stops the rest from opening', async () => {
    for (const [name, other] of [
      [picture.file, sound.file],
      [sound.file, picture.file],
    ] as const) {
      const { start, end } = readDirectory(small, LIMITS).find((entry) => entry.name === name)!
      for (let at = start; at < end; at++) {
        const file = small.slice()
        file[at]! ^= 0xff
        const seen = await opensWellOrNotAtAll(file)
        expect(seen && [...seen.assets.keys()]).toEqual([other])
      }
    }
  })
})
/** Null if it was refused in a way we foresaw. */
async function opensWellOrNotAtAll(file: Uint8Array): Promise<OpenedKnock | null> {
  const seen = await readKnock(file)
  if (!seen.ok) {
    expect(seen.detail).not.toMatch(/^unexpected/)
    return null
  }
  for (const [name, bytes] of seen.assets) expect(name).toMatch(new RegExp(`^assets/${await sha256(bytes)}`))
  // Whatever opens can be saved, and opens again with the same project.
  expect((await opened((await saved(seen)).file)).project).toEqual(seen.project)
  return seen
}

test('stringify keeps every number and orders every key', () => {
  let stopped = ''
  try {
    stringify([Number.POSITIVE_INFINITY])
  } catch (error) {
    stopped = String(error)
  }
  expect(stopped).toMatch(/the number Infinity/)
  expect(stringify({ b: -0, a: [1e21, 5e-324, 0.1], 10: null, 9: 'é"\n', c: undefined })).toBe(
    '{"10":null,"9":"é\\"\\n","a":[1e+21,5e-324,0.1],"b":-0}',
  )
})
