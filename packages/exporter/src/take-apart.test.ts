import { type ReadKnock, writeKnock, writeZip } from '@knockabout/format'
import type { ProjectDoc } from '@knockabout/model'
import { expect, test } from 'vitest'
import { assetFor, png, wav } from '../../format/src/testing.ts'
import moth from '../../model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { prepareGame, projectOfExport } from './index.ts'
import { ALL_HOSTILE, PARTS, withWords } from './testing.ts'

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())
const encode = (text: string) => new TextEncoder().encode(text)
async function exported(change: (project: ProjectDoc) => ProjectDoc = (project) => project) {
  const project = structuredClone(moth) as unknown as ProjectDoc
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [i, { id, name, width = 1, height = 1 }] of project.assets.entries()) {
    const bytes = png(width, height, 50 + i)
    project.assets[i] = await assetFor(id, bytes, 'png', { name, width, height })
    files.set(project.assets[i].file, bytes)
  }
  const game = await prepareGame({ project: change(project), files, parts: PARTS })
  if (!game.ok) throw new Error(game.detail)
  const zip = game.zip()
  if ('refused' in zip) throw new Error(zip.refused)
  return { game, files, page: await game.single().bytes.text(), zip: await bytesOf(zip.bytes) }
}
const ofPage = (page: string) => projectOfExport(encode(page))
function opened(read: ReadKnock) {
  if (!read.ok) throw new Error(`${read.code}: ${read.detail}`)
  return read
}
const codeOf = (read: ReadKnock) => (read.ok ? 'opened' : read.code)
const firstFile = /(<script type="text\/plain" data-file=")([^"]*)(">)([^<]*)(<\/script>)/

test('both kinds of export give back the project and its files', async () => {
  const { game, files, page, zip } = await exported()
  for (const read of [opened(await ofPage(page)), opened(await projectOfExport(zip))]) {
    expect(read.project).toEqual(game.project)
    expect(Object.fromEntries(read.assets)).toEqual(Object.fromEntries(files))
    expect(read.problems).toEqual([])
    // Our page and script are no part of the project, and would be saved with it for ever.
    expect(read.kept).toEqual({ label: {}, files: new Map() })
  }
})
test('hostile words come back as they were, and nothing in them is taken for the page', async () => {
  const { game, page, zip } = await exported((project) => withWords(project, ALL_HOSTILE))
  expect(opened(await ofPage(page)).project).toEqual(game.project)
  expect(opened(await projectOfExport(zip)).project).toEqual(game.project)
  const fake = '<script type="application/json" id="project">{}</script>'
  const second = await exported((project) => ({ ...project, title: fake, author: fake }))
  expect(opened(await ofPage(second.page)).project.title).toBe(fake)
})
test('a sound of several pieces comes back whole', async () => {
  const sound = wav(100_000)
  const { game, page } = await exported()
  const asset = await assetFor('a_sound', sound, 'wav', { name: 'Hum' })
  const project = JSON.stringify({ ...game.project, assets: [...game.project.assets, asset] })
  const more = `${page.match(firstFile)?.[1]}${asset.file}">${Buffer.from(sound).toString('base64')}</script>`
  expect(sound.length).toBeGreaterThan(3 * 8192 * 2)
  const with_ = page.replace(
    /(id="project">)[^<]*(<\/script>)/,
    (_, a, b) => a + project.replaceAll('<', '\\u003c') + b + more,
  )
  expect(opened(await ofPage(with_)).assets.get(asset.file)).toEqual(sound)
})
test('what is not an export is not ours', async () => {
  for (const page of [
    '',
    'P',
    'hello',
    '<!doctype html><title>A page</title>',
    '<script id="project">{}</script>',
  ])
    expect(codeOf(await ofPage(page))).toBe('not-ours')
  expect(codeOf(await projectOfExport(writeZip([{ name: 'index.html', bytes: encode('x') }])))).toBe(
    'not-ours',
  )
})
test('a page that is cut short is damaged, wherever the cut is', async () => {
  const { page } = await exported()
  const [start, file] = [page.indexOf('id="project">') + 13, page.search(firstFile)]
  for (const at of [start, start + 50, file + 40, file + 140])
    expect(codeOf(await ofPage(page.slice(0, at))), String(at)).toBe('damaged')
  expect(codeOf(await ofPage(page.replace(/(id="project">)./, '$1')))).toBe('damaged')
})
test('one bad file is left out, and the game opens', async () => {
  const { game, page } = await exported()
  const count = game.project.assets.length
  for (const bad of ['', 'abc', '!!!!', 'AAAA', Buffer.from('<svg onload="x()"/>').toString('base64')]) {
    const read = opened(await ofPage(page.replace(firstFile, `$1$2$3${bad}$5`)))
    expect(read.assets.size, bad).toBe(count - 1)
    expect(read.problems).toHaveLength(1)
  }
  // Another picture under the name of the first.
  const other = Buffer.from(png(5, 5, 200)).toString('base64')
  expect(opened(await ofPage(page.replace(firstFile, `$1$2$3${other}$5`))).assets.size).toBe(count - 1)
})
test('unsafe names, and a name twice, are refused', async () => {
  const { page } = await exported()
  for (const name of [
    '../../evil.png',
    '/etc/passwd',
    'C:\\evil.png',
    'assets/é.png',
    'project.json',
    'knock.json',
  ])
    expect(codeOf(await ofPage(page.replace(firstFile, `$1${name}$3$4$5`))), name).toBe('unsafe')
  expect(codeOf(await ofPage(page.replace(firstFile, '$&$&')))).toBe('unsafe')
  const long = page.replace(firstFile, `$1${'a'.repeat(300)}$3$4$5`)
  expect(codeOf(await ofPage(long))).toBe('damaged')
})
test('a project that the model refuses is refused here too', async () => {
  const put = async (json: string) =>
    codeOf(await ofPage((await exported()).page.replace(/(id="project">)[^<]*/, (_, a) => a + json)))
  expect(await put('{}')).toBe('not-ours')
  expect(await put('[1,')).toBe('damaged')
  expect(await put('{"format":999}')).toBe('newer')
  expect(await put('{"format":1,"__proto__":{}}')).toBe('unsafe')
  expect(await put('['.repeat(1000))).toBe('too-big')
})
test('too much is refused before it is unpacked', async () => {
  const { page } = await exported()
  const more = Array.from({ length: 901 }, (_, i) => `<script type="text/plain" data-file="x${i}"></script>`)
  expect(codeOf(await ofPage(page.replace(firstFile, () => more.join(''))))).toBe('too-big')
  const large = encode(page.replace(/(id="project">)[^<]*/, `$1${' '.repeat(21 * 1024 * 1024)}`))
  expect(codeOf(await projectOfExport(large))).toBe('too-big')
  expect(codeOf(await projectOfExport(new Uint8Array(141 * 1024 * 1024)))).toBe('too-big')
})
test('a .knock file with files from a newer Knockabout keeps them all', async () => {
  const { game, files } = await exported()
  const extra = new Map([['credits.txt', encode('Theirs')]])
  const knock = await writeKnock({
    ...{ project: game.project, assets: files, app: '9.0.0' },
    kept: { label: {}, files: extra },
  })
  if (!knock.ok) throw new Error(knock.detail)
  expect(opened(await projectOfExport(knock.file)).kept.files).toEqual(extra)
})
