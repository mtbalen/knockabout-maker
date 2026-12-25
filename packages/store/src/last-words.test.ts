import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LeavingRecord } from './db.ts'
import { getLastWords, putLastWords } from './last-words.ts'

const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const words = (text: string): LeavingRecord => ({
  project: 'p_1',
  slot: 'leaving',
  owner: 'p_owner',
  at: 10,
  text,
  files: [],
  unwritten: true,
  about: {
    title: 'Tide',
    changedAt: 10,
    revision: 2,
    file: null,
    picture: new Uint8Array([1, 2]),
    remembered: {},
    workMs: 0,
    remindedMs: null,
    versionMs: 0,
  },
})

it('leaves the picture out, because JSON would spoil it and the record has it', () => {
  putLastWords(words('{}'), new Map())
  expect(getLastWords('p_1')?.about).toMatchObject({ title: 'Tide' })
  expect(getLastWords('p_1')?.about).not.toHaveProperty('picture')
})
it('words that do not fit take away the older ones, which are no longer the last', () => {
  putLastWords(words('x'.repeat(1_000_000)), new Map())
  expect(getLastWords('p_1')?.text).toHaveLength(1_000_000)
  putLastWords(words('x'.repeat(1_000_001)), new Map())
  expect(getLastWords('p_1')).toBeNull()
})
it('new files count towards what fits, a third longer as text', () => {
  putLastWords(words(''), new Map([['a', new Uint8Array(750_000)]]))
  expect(getLastWords('p_1')?.news?.get('a')).toHaveLength(750_000)
  putLastWords(words(''), new Map([['a', new Uint8Array(750_003)]]))
  expect(getLastWords('p_1')).toBeNull()
})
it.each(['not JSON', '{"project":"p_1"}', JSON.stringify({ ...words('{}'), project: 'p_2' })])(
  'pays no heed to a damaged note, or one about another project',
  (note) => {
    kept.set('knockabout-leaving:p_1', note)
    expect(getLastWords('p_1')).toBeNull()
  },
)
