// A whole rule in one sentence. Both halves are written in one go, if both are certain.

import { indexProject, type ProjectDoc, type Rule, type Thing } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { bothHalves } from './both.ts'
import { pickContext, searchPhrases, whyNear } from './phrases.ts'
import { wholeRule } from './whole.ts'

const base = beach()
const [bubble] = base.things as [Thing]
const thing = (name: string): Thing =>
  ({
    ...bubble,
    id: `t_${name.toLowerCase()}`,
    name,
    plural: undefined,
    traits: [],
    values: [],
  }) as unknown as Thing
const [scene] = base.scenes as [ProjectDoc['scenes'][0]]
const doc: ProjectDoc = {
  ...base,
  things: [thing('Cat'), thing('Fish'), thing('Dog')],
  values: [
    { id: 'v_score', name: 'Score', type: 'number', start: 0 },
    { id: 'v_lives', name: 'Lives', type: 'number', start: 3 },
  ],
  scenes: [{ ...scene, copies: [], values: [], rules: { items: [] } }],
}
const blank = (side: 'when' | 'do', of: Rule = rule('r_new', [], [])) =>
  pickContext({ project: doc, index: indexProject(doc), book: scene.id, ground: 'flat' }, side, of)
const both = (typed: string, side: 'when' | 'do' = 'when') => bothHalves(blank(side), typed)?.text ?? null

describe('a whole rule in one sentence', () => {
  it.each([
    [
      'when the cat touches the fish the cat gets bigger',
      "When Cat touches Fish, do change Cat's size by 10",
    ],
    ['if cat touches fish then remove fish', 'When Cat touches Fish, do remove Fish'],
    ['when the dog touches the cat, take 1 from lives', 'When Dog touches Cat, do take 1 from Lives'],
    ['cat catches fish add 1 to score', 'When Cat touches Fish, do add 1 to Score'],
    ['when i click the fish it disappears', 'When the pointer presses Fish, do remove Fish'],
    ['when score is 10 you win', 'When Score is 10, do end the game: won, saying “You win!”'],
    ['when lives is 0 the game is over', 'When Lives is 0, do end the game: lost, saying “Game over”'],
    ['remove the fish when the cat touches it', 'When Cat touches Fish, do remove Fish'],
    ['add 1 to score when the cat touches the fish', 'When Cat touches Fish, do add 1 to Score'],
    ['every 3 seconds create a fish', 'When every 3 seconds, do create Fish somewhere in the scene'],
    [
      'when the cat touches the fish, remove the fish and add 1 to score',
      'When Cat touches Fish, do remove Fish and add 1 to Score',
    ],
    [
      'when all the fish are gone go to the next scene',
      'When there is no Fish left, do go to the next scene',
    ],
    ['wen the cat touchs the fish the fish goes away', 'When Cat touches Fish, do remove Fish'],
    [
      'when the cat touches the fish, the dog gets bigger and spins',
      "When Cat touches Fish, do change Dog's size by 10 and change Dog's angle by 10",
    ],
  ])('%s', (typed, expected) => {
    expect(both(typed)).toBe(expected)
  })
  it.each([
    'cat touches fish',
    'when cat touches fish',
    'the timer Clock finishes',
    'cat is near the dog',
    'when score is at least 10',
    'cat touches fish the cat',
    'when cat touches fish banana split',
    'the fish makes the cat bigger',
    'there is only one fish that stays to me',
  ])('is not made of %s', (typed) => expect(both(typed)).toBeNull())
  it('is not offered where a rule is written already', () => {
    const written = rule('r_new', [when('x_1', 'scene.starts')], [act('x_2', 'scene.restart')])
    expect(bothHalves(blank('when', written), 'when the cat touches the fish remove the fish')).toBeNull()
    const half = rule('r_new', [], [act('x_2', 'scene.restart')])
    expect(bothHalves(blank('when', half), 'when the cat touches the fish remove the fish')).toBeNull()
  })
  it('is quick enough for typing, with many Things', () => {
    const many = {
      ...doc,
      things: [...doc.things, ...Array.from({ length: 40 }, (_, n) => thing(`Bolt ${n}`))],
    }
    const context = pickContext(
      { project: many, index: indexProject(many), book: scene.id, ground: 'flat' },
      'when',
      rule('r_new', [], []),
    )
    const typed = 'when the cat touches the fish by the old river then nobody knows what on earth is going on'
    const words = typed.split(' ')
    const times = words.map((_, n) => {
      const began = performance.now()
      bothHalves(context, words.slice(0, n + 1).join(' '))
      return performance.now() - began
    })
    // Each word by itself: what came before it is remembered. Generous, because other work may share the computer.
    expect(times.sort((a, b) => a - b)[Math.floor(times.length / 2)]).toBeLessThan(150)
  })
  it('leaves an action alone that says when in its words', () => {
    expect(both('cat says come back when you are ready', 'do')).toBeNull()
  })
})
describe('a finished rule for the rest of the editor', () => {
  let n = 0
  const whole = (typed: string, of: ProjectDoc = doc) =>
    wholeRule(of, scene.id, typed, (prefix) => `${prefix}_n${n++}`)
  it('is what the Rulebook would write', () => {
    const made = whole('when the cat touches the fish, remove the fish and add 1 to score')
    expect(made?.text).toBe('When Cat touches Fish, do remove Fish and add 1 to Score')
    expect(made?.rule.when).toMatchObject([
      { test: 'copy.touches', with: { a: { ref: 't_cat' }, b: { ref: 't_fish' } } },
    ])
    expect(made?.rule.do).toMatchObject([
      { act: 'copy.remove' },
      { act: 'value.add', with: { value: { value: 'v_score' }, amount: 1 } },
    ])
    expect(made?.values).toEqual([])
    const ids = [
      made?.rule.id,
      ...(made?.rule.when ?? []).map(({ id }) => id),
      ...(made?.rule.do ?? []).map(({ id }) => id),
    ]
    expect(new Set(ids).size).toBe(4)
  })
  it('brings the Value that the game does not have yet', () => {
    const made = whole('when the cat touches the fish, remove the fish and add 1 to score', {
      ...doc,
      values: [],
    })
    expect(made?.values).toMatchObject([{ name: 'Score', type: 'number', start: 0 }])
    expect(made?.rule.do[1]).toMatchObject({
      act: 'value.add',
      with: { value: { value: made?.values[0]?.id } },
    })
  })
  it.each([
    'when the cat touches the fish, take 1 from lives',
    'when the cat touches the fish, restart this scene',
    'when the cat touches the fish, win the game',
    'when the cat touches the fish, remove the cat',
    'when the cat touches the fish, add 1 to lives and remove the fish',
  ])('reads %s', (typed) => expect(whole(typed)).not.toBeNull())
  it.each(['cat touches fish', 'when the cat zorbles, remove the fish'])('is not made of %s', (typed) =>
    expect(whole(typed)).toBeNull(),
  )
})
describe('small words', () => {
  it('says nothing about words when it knows them all', () =>
    expect(whyNear(blank('do'), 'cat dog fish')).toBeNull())
  it.each([
    ['uh oh remove the cat', 'remove Cat'],
    ['bring the cat bak to the start', 'send Cat back to where it started'],
  ])('%s', (typed, expected) => expect(searchPhrases(blank('do'), typed)[0]?.text).toBe(expected))
})
describe('what cannot be done yet, and what nobody knows', () => {
  it.each([
    ['do', 'cat turns into dog', /cannot do that yet: a rule cannot turn one Thing/],
    ['do', 'remove half of the fish', /only a part of them/],
    ['when', 'cat touches fish twice', /count how often/],
    ['do', 'make it rain', /weather/],
    ['do', 'cat zorbles the florb', /does not know “zorbles” and “florb”\.$/],
  ] as const)('%s %s', (side, typed, words) => {
    expect(searchPhrases(blank(side), typed)).toEqual([])
    expect(whyNear(blank(side), typed)).toMatch(words)
  })
})
