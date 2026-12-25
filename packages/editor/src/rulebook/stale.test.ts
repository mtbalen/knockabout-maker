import {
  type Action,
  type Condition,
  indexProject,
  type ProjectDoc,
  type Rule,
  type Thing,
} from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import room from '../../../model/fixtures/flat-room.json'
import yard from '../../../model/fixtures/iso-yard.json'
import moth from '../../../model/fixtures/tiny-moth-supper.json'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import type { Row } from './rule-edits.ts'
import { keepUpToDate, writtenOnce } from './stale.ts'

const sign = { ref: 't_sign' }
const game = (rules: readonly Row[], more: Partial<ProjectDoc> = {}): ProjectDoc => {
  const doc = beach(rules as Rule[])
  const text = { ...doc.things[0], id: 't_sign', name: 'Sign', kind: 'text', looks: [], values: [] }
  return { ...doc, things: [...doc.things, text as unknown as Thing], ...more }
}
const write = (text = '"Score " & [v_score]', id = 'x_write'): Action =>
  act(id, 'text.set', { who: sign, text: { f: text } })
const begins = when('x_begin', 'scene.starts')
const pop = rule(
  'r_pop',
  [when('x_1', 'copy.touches', { a: { ref: 't_bubble' }, b: { ref: 't_crab' } })],
  [
    act('x_2', 'value.add', { value: { value: 'v_score' }, amount: 1 }),
    act('x_3', 'copy.remove', { who: { ref: 't_crab' } }),
  ],
)
const first = (more: Partial<Rule> = {}, acts: Action[] = [write()], tests: Condition[] = [begins]) =>
  rule('r_first', tests, acts, more)
const words = (rules: Row[], more?: Partial<ProjectDoc>) =>
  [...writtenOnce(indexProject(game(rules, more))).values()].map((each) => each.words)
const said = 'This is written only once, so Sign will not change when Score does.'
const near = when('x_near', 'copy.isNear', { a: { ref: 't_gull' }, b: { ref: 't_bubble' } })
const once: Partial<Rule> = { pace: { kind: 'once' } }

describe('a number that is written once', () => {
  it('is found where it goes on changing', () => {
    expect(words([first(), pop])).toEqual([said])
    // Whichever rule is first, and in sections, inner rules and the shared Rulebook.
    expect(words([pop, first()])).toEqual([said])
    expect(words([{ kind: 'section', id: 'r_s', name: '', items: [first()] }, pop])).toEqual([said])
    expect(words([rule('r_out', [begins], [], { rules: [first({}, [write()], [])] }), pop])).toEqual([said])
    expect(words([pop], { sharedRules: { items: [first()] } })).toEqual([said])
    expect(words([first(once, [write()], [near]), pop])).toEqual([said])
  })
  it('says what changes', () => {
    const says = (text: string) => words([first({}, [write(text)]), pop])
    expect(says('count([t_crab])')).toEqual([
      'This is written only once, so Sign will not change when the number of Crabs does.',
    ])
    expect(says('[v_score] & [scene.time]')).toEqual([
      'This is written only once, so Sign will not change when Score and the time in this scene do.',
    ])
    expect(says('[t_gull.x]')).toEqual([
      'This is written only once, so Sign will not change when Gull moves.',
    ])
  })
  it('is no trouble if nothing changes later, or not in this scene', () => {
    expect(words([first()])).toEqual([])
    expect(words([first({}, [write('[v_tide]')]), pop])).toEqual([])
    expect(words([first({}, [write('"Hello"')]), pop])).toEqual([])
    expect(words([rule('r_set', [begins], pop.do), first()])).toEqual([])
    expect(words([first(), { ...pop, off: true }])).toEqual([])
    expect(words([{ ...first(), off: true }, pop])).toEqual([])
    // "You got [Score]" in a scene for the end, where nobody is left to touch anybody.
    const [scene] = game([]).scenes as [ProjectDoc['scenes'][0]]
    const end = { ...scene, id: 's_end', copies: [], rules: { items: [first()] } }
    expect(words([], { scenes: [scene, end], sharedRules: { items: [pop] } })).toEqual([])
  })
  it('is no trouble if it is meant: an ending, news, or another rule that writes it', () => {
    expect(words([first(once, [write(), act('x_e', 'game.end')], [near]), pop])).toEqual([])
    expect(words([first({}, [write(), act('x_e', 'scene.restart')]), pop])).toEqual([])
    const ten = when('x_t', 'value.compare', { left: { f: '[v_score]' }, op: '>=', right: 10 })
    expect(words([first(once, [write()], [ten]), pop])).toEqual([])
    const none = when('x_n', 'copy.noneLeft', { who: { ref: 't_crab' } })
    expect(words([first(once, [write()], [none]), pop])).toEqual([])
    expect(words([first(), { ...pop, do: [...pop.do, write('[v_score]', 'x_again')] }])).toEqual([])
    // The rule that changes the number writes it too.
    expect(words([first(once, [...pop.do, write()], [near])])).toEqual([])
  })
  it('is not looked for in what is more than one text: a loop, or an "otherwise"', () => {
    expect(words([first({ loop: { kind: 'each', of: { ref: 't_crab' } } }), pop])).toEqual([])
    expect(words([pop, first({ otherwise: true })])).toEqual([])
  })
  it('is no trouble where it is written again, or by chance', () => {
    expect(words([first({}, [write()], [near]), pop])).toEqual([])
    expect(words([first({}, [write()], [begins, when('x_p', 'pointer.pressed')]), pop])).toEqual([])
    expect(words([first({}, [write()], [begins, when('x_p', 'random.chance')]), pop])).toEqual([])
    expect(words([first({}, [write('[v_score] + randomWhole(1, 6)')]), pop])).toEqual([])
  })
  it.each(Object.entries({ moth, room, yard }))('is nowhere in %s', (_, project) => {
    expect([...writtenOnce(indexProject(project as unknown as ProjectDoc))]).toEqual([])
  })
})

describe('keep it up to date', () => {
  const set = act('x_set', 'value.set', { value: { value: 'v_score' }, to: 0 })
  const keep = (rows: Row[]) => {
    let n = 0
    const found = keepUpToDate(rows, 'r_first', 'x_write', () => (n = (n + 0.137) % 1))
    if (!found) throw new Error('Nothing was changed.')
    // The trouble is gone, whatever was done.
    expect([...writtenOnce(indexProject(game(found.rows)))]).toEqual([])
    return found
  }
  const tests = (row: Row | undefined) =>
    row?.kind === 'rule' ? row.when.map((each) => ('test' in each ? each.test : 'any')) : null
  const ids = (rows: readonly Row[]) => rows.map(({ id }) => id)
  it('a rule that does nothing else becomes "always"', () => {
    const { rows, rule } = keep([{ ...first(once), note: 'The score' }, pop])
    expect([rule, ids(rows)]).toEqual(['r_first', ['r_first', 'r_pop']])
    expect(rows[0]).toEqual({
      ...{ kind: 'rule', id: 'r_first', note: 'The score' },
      when: [{ id: expect.any(String), test: 'always', with: {} }],
      do: [write()],
    })
  })
  it('the rest of a rule stays as it was, and the line gets its own', () => {
    const line = { ...write(), juice: { preset: 'pop', strength: 1 } } as unknown as Action
    const { rows, rule } = keep([first({}, [set, line]), pop])
    expect(ids(rows)).toEqual(['r_first', rule, 'r_pop'])
    expect(rows[0]).toEqual(first({}, [set]))
    expect(tests(rows[1])).toEqual(['always'])
    // An effect would start again 60 times a second.
    expect((rows[1] as Rule).do).toEqual([write()])
  })
  it('other conditions still hold', () => {
    expect(keep([first(once, [write()], [near]), pop]).rows[0]).toEqual(first({}, [write()], [near]))
  })
  it('in both rules, if both do something', () => {
    const { rows } = keep([first(once, [set, write()], [near]), pop])
    expect(rows.slice(0, 2).map(tests)).toEqual([['copy.isNear'], ['copy.isNear']])
    const all = rows.slice(0, 2).flatMap((row) => (row.kind === 'rule' ? row.when.map(({ id }) => id) : []))
    expect(new Set(all).size).toBe(2)
  })
  it('an "otherwise" stays below its own rule', () => {
    const other = rule('r_other', [], [act('x_o', 'copy.hide', { who: sign })], { otherwise: true })
    const { rows, rule: made } = keep([first({}, [set, write()]), other, pop])
    expect(ids(rows)).toEqual([made, 'r_first', 'r_other', 'r_pop'])
  })
  it('a line of an inner rule, and no empty rules are left', () => {
    const inner = first({}, [write()], [near])
    const alone = keep([rule('r_out', [begins], [], { rules: [inner] }), pop])
    expect(ids(alone.rows)).toEqual([alone.rule, 'r_pop'])
    expect(tests(alone.rows[0])).toEqual(['copy.isNear'])
    const outer = rule('r_out', [begins], [act('x_h', 'copy.hide', { who: sign })], { rules: [inner] })
    const both = keep([outer, pop])
    expect(ids(both.rows)).toEqual(['r_out', both.rule, 'r_pop'])
    expect((both.rows[0] as Rule).rules ?? []).toEqual([])
  })
  it('in its section', () => {
    const part = { kind: 'section', id: 'r_s', name: 'Start', items: [first({}, [set, write()])] } as Row
    const { rows, rule: made } = keep([part, pop])
    expect(rows[0]?.kind === 'section' && ids(rows[0].items)).toEqual(['r_first', made])
  })
})
