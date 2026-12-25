import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { openPack } from './parts.ts'

const here = mkdtempSync(join(tmpdir(), 'pack-'))
afterAll(() => rmSync(here, { recursive: true }))
/** Writes a file, and gives back its hash. */
const put = (path: string, content: string) => {
  mkdirSync(join(here, path, '..'), { recursive: true })
  writeFileSync(join(here, path), content)
  return createHash('sha256').update(content).digest('hex')
}
const from = (name: string) => ({
  author: { name },
  sourceUrl: `https://${name}.example`,
  licence: 'CC0-1.0',
})
const track = (file: string) => ({
  ...{ file, name: file, sha256: put(`music/${file}`, file), seconds: 9, loopStart: 1, loopEnd: 8 },
  source: { author: 'band', url: '', licence: 'CC0-1.0' },
})
put('music/record.json', JSON.stringify(track('only.mp3')))
put('music/calm-end.json', JSON.stringify(track('calm.mp3')))
const item = (id: string, more = {}) => ({
  ...{ id, name: id, files: [{ sha256: put(`sounds/${id}.wav`, id) }], audio: { seconds: 1 }, ...more },
})
const items = [item('clunk-1', { pack: 'the-maker-s' }), item('drum-1', { pack: from('drummer') })]
put('sounds/record.json', JSON.stringify({ pack: from('maker'), items }))

describe('a pack', () => {
  test('has one track without a name, and others by name, each once', () => {
    const { music, assets } = openPack(here)
    expect([music(), music('calm-end'), music(), music('calm-end')]).toEqual([
      ...['a_music', 'a_music_calm_end', 'a_music', 'a_music_calm_end'],
    ])
    expect(assets.map(({ name }) => name)).toEqual(['only.mp3', 'calm.mp3'])
  })
  test('names the source of the folder, or the one that a sound has of its own', () => {
    const { sound, assets } = openPack(here)
    sound('clunk-1')
    sound('drum-1')
    expect(assets.map(({ author, sourceUrl }) => [author, sourceUrl])).toEqual([
      ['maker', 'https://maker.example'],
      ['drummer', 'https://drummer.example'],
    ])
  })
  test('refuses a file that is not the one in its record', () => {
    put('sounds/drum-1.wav', 'another')
    expect(() => openPack(here).sound('drum-1')).toThrow('not the file in its record')
  })
})
