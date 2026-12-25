import type { Asset, ProjectDoc } from '@knockabout/model'
import { LIMITS, newSound, READY_SOUNDS, type ReadySound } from '@knockabout/soundmaker'
import { describe, expect, test } from 'vitest'
import { labelledMp3, plainMp3, plainWav } from '../../../format/src/testing-labels.ts'
import { beach } from '../../../model/src/testing.ts'
import { addSound, withAssets } from './commands.ts'
import { assetOfSound, isSoundFile } from './import.ts'
import { assetOfOwn, assetOfReady, findRows, lengthOf, readyForJuice, recipeOf, rowsOf } from './ready.ts'

/** Keeps files in memory, by a short name for the same bytes. */
function shelf() {
  const files: Uint8Array[] = []
  return {
    files,
    addAsset: async (bytes: Uint8Array) => {
      const same = files.findIndex((each) => Buffer.from(each).equals(Buffer.from(bytes)))
      return `file${same < 0 ? files.push(bytes) - 1 : same}`
    },
  }
}
const ready = (id: string) => READY_SOUNDS.find((each) => each.id === id) as ReadySound
const names = (groups: ReturnType<typeof rowsOf>) =>
  groups.map(({ title, rows }) => [title, rows.map(({ name }) => name)])

describe('the list', () => {
  test('ours are offered until the game has them, or one of that name', async () => {
    expect(names(rowsOf([]))).toEqual([['Ours, ready to use', READY_SOUNDS.map(({ name }) => name)]])
    const jump = assetOfReady(ready('jump'), shelf(), [])
    const [own, more] = rowsOf([{ ...jump, name: 'Hop' }])
    expect(own?.rows.map(({ name }) => name)).toEqual(['Hop'])
    expect(more?.title).toBe('More of ours')
    expect(more?.rows).toHaveLength(READY_SOUNDS.length - 1)
    const changed = assetOfOwn('Jump', newSound('jump', 5), shelf(), 'Ada')
    expect(rowsOf([changed])[1]?.rows.map(({ name }) => name)).not.toContain('Jump')
    // A file that happens to be called Jump hides nothing.
    expect(rowsOf([{ ...changed, origin: 'import', recipe: undefined } as never])[1]?.rows).toHaveLength(
      READY_SOUNDS.length,
    )
  })
  test('music gets no effects of ours, and pictures are never in it', async () => {
    const jump = assetOfReady(ready('jump'), shelf(), [])
    expect(rowsOf([], { kind: 'music' })).toEqual([])
    expect(names(rowsOf([{ ...jump, kind: 'image' }], { kind: 'music' }))).toEqual([])
    expect(names(rowsOf([jump], { kind: 'music' }))).toEqual([['In this game', ['Jump']]])
  })
  test('what was just brought in is first, once', async () => {
    const jump = assetOfReady(ready('jump'), shelf(), [])
    expect(rowsOf([], { brought: [jump] })[0]?.title).toBe('Just brought in')
    expect(rowsOf([jump], { brought: [jump] })[0]?.title).toBe('In this game')
  })
  test('finding goes by the start of words, names first', () => {
    const all = rowsOf([])
    const found = (typed: string) => findRows(all, typed).flatMap(({ rows }) => rows.map(({ name }) => name))
    expect(found('PO')[0]).toBe('Pop')
    expect(found('up pick')).toEqual(['Pick up'])
    expect(found('ick')).toEqual([])
    expect(found('  ')).toHaveLength(READY_SOUNDS.length)
    for (const { name } of READY_SOUNDS) expect(found(name)[0]).toBe(name)
  })
  test('each kind of juice has a sound', () => {
    const of = (['hit', 'pickup', 'jump', 'explosion', 'win'] as const).map((each) => readyForJuice(each).id)
    expect(of).toEqual(['hit', 'pick-up', 'whoosh', 'boom', 'win'])
  })
  test('lengths', () => {
    expect([0.04, 0.7, 12.4].map(lengthOf)).toEqual(['0.0 seconds', '0.7 seconds', '12 seconds'])
  })
})

describe('records', () => {
  test('one of ours is CC0, and the same file is not added twice', async () => {
    const keep = shelf()
    const jump = assetOfReady(ready('jump'), keep, [])
    expect(jump).toMatchObject({
      licence: 'CC0-1.0',
      author: 'Knockabout (made with AI)',
      origin: 'made',
      kind: 'sound',
    })
    expect(jump.bytes).toBe(keep.files[0]?.length)
    expect(assetOfReady(ready('jump'), keep, [jump])).toBe(jump)
  })
  test("the maker's own: a changed one keeps its id, a new one gets its own", async () => {
    const keep = shelf()
    const one = assetOfOwn('Boing', newSound('jump', 1), keep, 'Ada')
    expect(one).toMatchObject({ author: 'Ada', licence: 'custom', licenceText: 'Made for this game' })
    expect(one.loopEnd).toBeUndefined()
    const changed = assetOfOwn('Boing', newSound('jump', 2), keep, 'Ada', one)
    expect(changed.id).toBe(one.id)
    expect(changed.file).not.toBe(one.file)
    expect(assetOfOwn('Boing', newSound('jump', 2), keep, 'Ada').id).not.toBe(one.id)
    const rain = assetOfOwn('Rain', newSound('rain', 1), keep, 'Ada')
    expect(rain).toMatchObject({ loopStart: 0, loopEnd: rain.seconds })
  })
  test('a recipe is read back, and a bad one is none', async () => {
    const recipe = newSound('zap', 3)
    const asset = assetOfOwn('Zap', recipe, shelf(), 'Ada')
    expect(recipeOf(asset)).toEqual(recipe)
    const [, highest] = LIMITS.tweaks.pitch
    const wild = { ...recipe, tweaks: { ...recipe.tweaks, pitch: highest + 1 } }
    for (const bad of ['', '{', 'null', '{}', JSON.stringify(wild)])
      expect(recipeOf({ ...asset, recipe: bad })).toBeNull()
    expect(recipeOf({ ...asset, kind: 'image' })).toBeNull()
  })
  test('adding replaces the one with that id, in its place, and says which it does', async () => {
    const keep = shelf()
    const [a, b] = [assetOfReady(ready('jump'), keep, []), assetOfReady(ready('hit'), keep, [])]
    const project: ProjectDoc = { ...beach([]), assets: [a, b] }
    expect(withAssets(project, [a])).toBe(project)
    const next: Asset = { ...a, name: 'Hop' }
    expect(withAssets(project, [next]).assets).toEqual([next, b])
    const label = (asset: Asset) =>
      (addSound.label as (p: ProjectDoc, a: { asset: Asset }) => string)(project, { asset })
    expect(label(next)).toBe('change the sound Hop')
    expect(label({ ...a, id: 'a_other' as Asset['id'] })).toBe('add the sound Jump')
  })
})

describe('files', () => {
  const read = (name: string, bytes: Uint8Array, known: Asset[] = [], keep = shelf()) =>
    assetOfSound(new File([Buffer.from(bytes)], name), keep, { author: 'Ada', kind: 'sound', known })
  test('is known by its bytes, loses its labels, and does not claim a licence', async () => {
    const keep = shelf()
    const got = await read('big_-_dog.wav', labelledMp3(), [], keep)
    expect(got).toMatchObject({
      ok: true,
      asset: { name: 'big dog', file: 'assets/file0.mp3', licenceText: 'Not stated', origin: 'import' },
    })
    expect(Buffer.from(keep.files[0] as Uint8Array).equals(Buffer.from(plainMp3))).toBe(true)
    // The same one again is the same record.
    if (got.ok) expect(await read('other.mp3', plainMp3, [got.asset], keep)).toEqual(got)
  })
  test('a file without a name of its own is called Sound', async () => {
    expect(await read('.wav', plainWav)).toMatchObject({ asset: { name: 'Sound' } })
  })
  test('refusals keep nothing', async () => {
    const keep = shelf()
    const odd = plainWav.slice()
    odd[20] = 2
    const huge = { name: 'huge.wav', size: 51 * 1024 * 1024 } as File
    expect(await assetOfSound(huge, keep, { author: '', kind: 'sound', known: [] })).toEqual({
      ...{ ok: false, words: 'huge.wav is larger than 50 MB. Try a shorter sound.' },
    })
    for (const [bytes, words] of [
      [odd, 'is a kind of WAV'],
      [plainWav.slice(0, 100), 'is damaged'],
      [new Uint8Array(0), 'could not be read. Try a WAV or MP3 file.'],
    ] as const) {
      const got = await read('it.wav', bytes, [], keep)
      expect(got.ok ? 'taken' : got.words).toContain(words)
    }
    expect(keep.files).toHaveLength(0)
  })
  test('which files are sounds', () => {
    const is = (name: string, type = '') => isSoundFile(new File([], name, { type }))
    expect([is('a.WAV'), is('a.ogg'), is('a', 'audio/mpeg')]).toEqual([true, true, true])
    expect([is('a.png', 'image/png'), is('wav')]).toEqual([false, false])
  })
})
