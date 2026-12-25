import type { ProjectDoc } from '@knockabout/model'
import { produce } from 'immer'
import { describe, expect, test } from 'vitest'
import { act, beach, rule } from '../../../model/src/testing.ts'
import { begun, type Challenge, isDone } from './checks.ts'
import { beginChallenges, changeGame, games, hasChallenges, readGames } from './kept.ts'

const walker = (settings: Record<string, number> = {}) =>
  produce(beach(), (draft) => {
    const crab = draft.things.find(({ id }) => id === 't_crab')
    if (crab) crab.traits = [{ type: 'platformWalker', on: true, settings }]
  })
const done = (was: ProjectDoc, now: ProjectDoc, check: Challenge['check']) => {
  const [kept] = begun(was, [{ words: 'Try it', ...(check ? { check } : {}) }])
  return kept ? isDone(now, kept) : undefined
}
const jump = { setting: 'jumpHeight', of: 'Crab', trait: 'platformWalker' } as const

describe('whether something has been done', () => {
  test('twice as high, from the usual height that is written nowhere', () => {
    const check = { look: jump, goal: { times: 2 } }
    expect(done(walker(), walker(), check)).toBe(false)
    expect(done(walker(), walker({ jumpHeight: 143 }), check)).toBe(false)
    expect(done(walker(), walker({ jumpHeight: 144 }), check)).toBe(true)
    expect(done(walker({ jumpHeight: 100 }), walker({ jumpHeight: 144 }), check)).toBe(false)
    const half = { look: jump, goal: { times: 0.5 } }
    expect(done(walker(), walker({ jumpHeight: 36 }), half)).toBe(true)
    expect(done(walker(), walker({ jumpHeight: 40 }), half)).toBe(false)
  })
  test('also when somebody has renamed them', () => {
    const now = produce(walker({ jumpHeight: 200 }), (draft) => {
      for (const thing of draft.things) thing.name = `${thing.name} the First`
    })
    expect(done(walker(), now, { look: jump, goal: { times: 2 } })).toBe(true)
  })
  test('not when they or the trait have gone', () => {
    const check = { look: jump, goal: { other: true } } as const
    expect(done(walker(), { ...walker(), things: [] }, check)).toBe(false)
    expect(done(walker(), beach(), check)).toBe(false)
    expect(done(walker(), walker({ jumpHeight: 10 }), check)).toBe(true)
  })
  test('more Copies, rules or Things, and another start of a Value', () => {
    const more = produce(beach(), (draft) => {
      const [scene] = draft.scenes
      const crab = scene?.copies.find(({ thing }) => thing === 't_crab')
      if (crab) scene?.copies.push({ ...crab, id: 'c_new' })
      draft.sharedRules.items.push(
        rule('r_new', [], [act('x_new', 'copy.remove', { who: { ref: 't_crab' } })]),
      )
    })
    const crabs = { copies: 'Crab' }
    expect(done(beach(), more, { look: crabs, goal: { more: 1 } })).toBe(true)
    expect(done(beach(), more, { look: crabs, goal: { more: 2 } })).toBe(false)
    expect(done(beach(), more, { look: { count: 'rules' }, goal: { more: 1 } })).toBe(true)
    expect(done(beach(), more, { look: { count: 'things' }, goal: { more: 1 } })).toBe(false)
    expect(done(beach(), beach(), { look: crabs, goal: { atMost: 1 } })).toBe(false)
    const lives = (start: number): ProjectDoc => ({
      ...beach(),
      values: [{ id: 'v_lives', name: 'Lives', type: 'number', start }],
    })
    expect(done(lives(3), lives(1), { look: { value: 'Lives' }, goal: { atMost: 1 } })).toBe(true)
    // Twice nothing is nothing, which is no reason for a tick.
    expect(done(lives(0), lives(0), { look: { value: 'Lives' }, goal: { times: 2 } })).toBe(false)
  })
  test('one without a check, or that asks for what is not there, has no tick at all', () => {
    expect(done(beach(), beach(), undefined)).toBeNull()
    expect(done(beach(), beach(), { look: { copies: 'Dragon' }, goal: { more: 1 } })).toBeNull()
  })
})

describe('what is kept', () => {
  const texts = { sample: [{ words: 'Add a Crab.', check: { look: { copies: 'Crab' }, goal: { more: 1 } } }] }
  test('a sample with something to try is remembered, one without is not', () => {
    beginChallenges({ ...beach(), id: 'p_a' }, 'other', texts)
    expect(hasChallenges('p_a')).toBe(false)
    beginChallenges({ ...beach(), id: 'p_a' }, 'sample', texts)
    changeGame('p_a', { open: false })
    expect(games.get().all).toMatchObject([{ project: 'p_a', open: false, folded: false }])
    expect(readGames(JSON.stringify(games.get().all))).toEqual(games.get().all)
  })
  test('the newest twenty stay', () => {
    for (let n = 0; n < 25; n++) beginChallenges({ ...beach(), id: `p_${n}` }, 'sample', texts)
    expect(games.get().all).toHaveLength(20)
    expect([hasChallenges('p_24'), hasChallenges('p_5'), hasChallenges('p_4')]).toEqual([true, true, false])
  })
  test('what cannot be read is nothing', () => {
    for (const words of [null, '', '{}', '[{}]', '[{"project":"p_a","list":[1]}]', 'null'])
      expect(readGames(words), String(words)).toEqual([])
    // One that is damaged takes nothing from the others.
    const good = { project: 'p_b', list: [], open: true, folded: false }
    expect(readGames(JSON.stringify([{ project: 'p_a' }, good]))).toEqual([good])
  })
})
