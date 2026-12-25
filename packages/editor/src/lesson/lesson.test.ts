import type { ProjectDoc, Rule, Thing } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { newProject } from '../../../model/src/new-project.ts'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { validate } from '../../../model/src/validate/index.ts'
import { walkSection } from '../looks/walk-section.ts'
import { helpWith, lessonHelp } from './help.ts'
import { readLesson, unfinished } from './kept.ts'
import { ownGame } from './own-game.ts'
import { factsOf, STEPS, sayable, stepOf, wordsOf } from './steps.ts'

const [, shape] = beach().things as [Thing, Thing]
const base = newProject('p_lesson', 'Lesson')
const [first] = base.scenes as [ProjectDoc['scenes'][number]]
const thing = (id: string, name: string, more: object = {}) =>
  ({ ...shape, id, name, plural: undefined, values: [], traits: [], ...more }) as unknown as Thing
const copy = (of: string, x = 100) => ({
  id: `c_${of}`,
  thing: of,
  layer: first.layers[0]?.id ?? '',
  x,
  y: 100,
})
const walker = { traits: [{ type: 'topDownMover', on: true, settings: {} }] }
function game(things: Thing[], placed: string[], rules: Rule[] = []): ProjectDoc {
  const scene = { ...first, copies: placed.map((id) => copy(id)), rules: { items: rules } }
  return { ...base, things, scenes: [scene] } as unknown as ProjectDoc
}
const at = (project: ProjectDoc, played = false) => STEPS[stepOf(factsOf(project, first.id), played)] ?? 'end'
const bob = thing('t_bob', 'Bob', walker)
const star = thing('t_star', 'Star')
const catches = rule(
  'r_a',
  [when('x_w', 'copy.touches', { a: { ref: 't_bob' }, b: { ref: 't_star' } })],
  [act('x_r', 'copy.remove', { who: { ref: 't_star' } })],
)
const heard = { ...catches, do: [...catches.do, act('x_s', 'sound.play', { sound: 'a_ping' })] } as Rule
const both = ['t_bob', 't_star']

describe('where the lesson is', () => {
  it('is read from the game', () => {
    expect(at(game([], []))).toBe('somebody')
    expect(at(game([bob], []))).toBe('somebody')
    expect(at(game([thing('t_bob', 'Bob')], ['t_bob']))).toBe('walk')
    expect(at(game([bob], ['t_bob']))).toBe('catch')
    expect(at(game([bob, star], ['t_bob']))).toBe('catch')
    expect(at(game([bob, star], both))).toBe('rule')
    expect(at(game([bob, star], both, [catches]))).toBe('sound')
    expect(at(game([bob, star], both, [heard]))).toBe('play')
    expect(at(game([bob, star], both, [heard]), true)).toBe('end')
  })
  it('does not count what is half done or off', () => {
    const off = { traits: [{ type: 'topDownMover', on: false, settings: {} }] }
    expect(at(game([thing('t_bob', 'Bob', off)], ['t_bob']))).toBe('walk')
    const byRules = { traits: [{ type: 'topDownMover', on: true, settings: { controlledBy: 'rules' } }] }
    expect(at(game([thing('t_bob', 'Bob', byRules)], ['t_bob']))).toBe('walk')
    expect(at(game([bob, star], both, [{ ...catches, off: true }]))).toBe('rule')
    expect(at(game([bob, star], both, [{ ...catches, do: [] }]))).toBe('rule')
    const silent = { ...catches, do: [...catches.do, act('x_s', 'sound.play', {})] } as Rule
    expect(at(game([bob, star], both, [silent]))).toBe('sound')
  })
  it('takes whoever walks for the hero, though the Star came first', () => {
    const facts = factsOf(game([star, bob], both), first.id)
    expect([facts.hero?.name, facts.other?.name]).toEqual(['Bob', 'Star'])
  })
})

describe('the words to type', () => {
  const said = (hero: string, other: string) =>
    wordsOf(
      'rule',
      factsOf(game([thing('t_bob', hero, walker), thing('t_star', other)], both), first.id),
      false,
    ).words
  it('use the names of the maker, and are the first suggestion', () => {
    expect(said('Bob', 'Star')).toContain('*bob touches star*')
    expect(said('Bob', 'Star')).toContain('*remove star*')
    expect(said('My drawing', 'Star 2')).toContain('*my drawing touches star 2*')
  })
  it('are only those whose first suggestion says just that, of just these Things', () => {
    const facts = factsOf(game([bob, star], both), first.id)
    const say = (word: string, who: string, typed: string) =>
      sayable(facts, 'do', { word, with: { who } }, ['remove nobody', typed])
    expect(say('copy.remove', 't_star', 'remove star')).toBe('remove star')
    expect(say('copy.remove', 't_bob', 'remove star')).toBeNull()
    expect(say('copy.create', 't_star', 'remove star')).toBeNull()
  })
  it('are never offered when the Rulebook would take them for something else', () => {
    // Hard names: either the words are right, or the card says what to choose.
    const names = [
      'Key',
      'Score',
      'It',
      'Touches',
      'Remove',
      'Player',
      'Scene',
      'Any',
      'Zoë',
      '5',
      'A',
      'The End',
    ]
    let typed = 0
    for (const name of names)
      for (const words of [said(name, 'Star'), said('Bob', name)]) {
        expect(words).toMatch(/and type: \*.+ touches .+\*.*\*remove .+\*|Choose .+ “touches”/)
        if (words.includes('and type')) typed++
      }
    expect(typed).toBeGreaterThan(names.length)
  })
})

describe('"Do it for me"', () => {
  const keep = { addAsset: async () => 'a'.repeat(64) }
  it('does the step, in one change', async () => {
    let project = game([thing('t_bob', 'Bob'), star], both)
    for (const step of ['walk', 'rule', 'sound'] as const) {
      expect(at(project)).toBe(step)
      const help = await helpWith(step, factsOf(project, first.id), keep)
      if (!help) throw new Error(`No help with ${step}`)
      project = lessonHelp.run(project, help)
    }
    expect(project.assets.filter(({ kind }) => kind === 'sound')).toMatchObject([{ name: 'Pick up' }])
    expect(at(project)).toBe('play')
    expect(await helpWith('play', factsOf(project, first.id), keep)).toBeNull()
  })
  it('places what was drawn, and does not bring the Crab too', async () => {
    const project = game([thing('t_bob', 'Bob')], [])
    const help = await helpWith('somebody', factsOf(project, first.id), keep)
    const next = lessonHelp.run(project, help as NonNullable<typeof help>)
    expect(next.things).toHaveLength(1)
    expect(next.scenes[0]?.copies).toMatchObject([{ thing: 't_bob' }])
  })
})

describe('the lesson that this browser keeps', () => {
  const kept = { project: 'p_a', open: true, folded: false, played: false }
  it('is read as it was, and nonsense is no lesson', () => {
    expect(readLesson(JSON.stringify({ ...kept, folded: true }))).toEqual({ ...kept, folded: true })
    for (const words of [null, '', '{', 'null', '[]', '{"project":4,"open":true}'])
      expect(readLesson(words), String(words)).toMatchObject({ project: null, open: false })
  })
  it('goes on in its game, unless that is gone or was played to the end', () => {
    expect(unfinished([{ id: 'p_b' }, { id: 'p_a' }], kept)).toBe('p_a')
    expect(unfinished([{ id: 'p_b' }], kept)).toBeNull()
    expect(unfinished([{ id: 'p_a' }], { ...kept, played: true })).toBeNull()
  })
})

describe('a game of your own after the lesson', () => {
  const own = (project: ProjectDoc) => ownGame(project, 't_bob', { id: 'p_own', title: 'My own game' })
  it('has the hero where they stood, and nobody else, no rules and no Values', () => {
    const lessonGame = game([star, bob], both, [heard])
    const made = own({
      ...lessonGame,
      values: [{ id: 'v_score', name: 'Score', type: 'number', start: 0 }],
      groups: [{ id: 'g_all', name: 'All', things: both, values: [] }],
    })
    expect(made).toMatchObject({ id: 'p_own', title: 'My own game', groups: [], values: [], things: [bob] })
    expect(made?.scenes).toHaveLength(1)
    expect(made?.scenes[0]?.copies).toEqual([copy('t_bob')])
    expect(made?.scenes[0]?.rules.items).toEqual([])
    expect(made?.scenes[0]?.layers).toEqual(lessonGame.scenes[0]?.layers)
    expect(validate(JSON.parse(JSON.stringify(made)))).toMatchObject({ ok: true })
  })
  it('keeps the walk that belongs to the hero', () => {
    const walk = walkSection({ id: 't_bob', name: 'Bob' }, { stand: 'l_a', walk: 'l_b' }, () => 's_x')
    const project = {
      ...game([bob, star], both, [heard]),
      sharedRules: { items: [walk, heard] },
    } as ProjectDoc
    expect(own(project)?.sharedRules.items).toEqual([walk])
  })
  it('takes along the pictures of the hero alone', () => {
    const picture = (id: string) => ({ ...beach().assets[0], id })
    const with2 = game([{ ...bob, note: 'a_bob' }, star], both)
    const project = { ...with2, assets: [picture('a_bob'), picture('a_star')] } as ProjectDoc
    expect(own(project)?.assets.map(({ id }) => id)).toEqual(['a_bob'])
  })
  it('is refused for somebody who is nowhere', () => {
    expect(own(game([bob, star], ['t_star']))).toBeNull()
  })
})
