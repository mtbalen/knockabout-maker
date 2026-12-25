import { describe, expect, it } from 'vitest'
import type { Rule } from '../document.ts'
import { indexProject } from '../project-index.ts'
import { act, beach, rule, when } from '../testing.ts'
import { explainRule } from './explain.ts'
import { planRule } from './slots.ts'
import { valueStatement } from './statement.ts'

const crab = { ref: 't_crab' }
const bubble = { ref: 't_bubble' }
const shield = { ref: 't_shield' }
const baddies = { ref: 'g_baddies' }
const hit = when('x_hit', 'copy.touches', { a: bubble, b: crab })
/** Two of everything, so that no Thing goes by its plain name. */
function crowded(rules: Rule[]) {
  const project = beach(rules)
  const [scene] = project.scenes
  scene?.copies.push(...scene.copies.map((copy) => ({ ...copy, id: `${copy.id}b` })))
  return project
}
/** Each mention as 'step.param word', and each action as 'id: what it runs per'. */
function explain(top: Rule, id = top.id) {
  const { mentions, actions } = explainRule(crowded([top]), id)
  return {
    words: mentions.map((m) => `${m.at.step.slice(2)}.${m.at.param} ${m.word}`),
    because: Object.fromEntries(mentions.map((m) => [`${m.at.step.slice(2)}.${m.at.param}`, m.because])),
    runs: Object.fromEntries(
      actions.map((a) => [a.act.slice(2), a.runsPer.map((r) => (r.as ? `${r.ref}~${r.as}` : r.ref))]),
    ),
    juice: Object.fromEntries(actions.map((a) => [a.act.slice(2), a.juiceOn])),
  }
}

describe('explainRule', () => {
  it('example 1 and 2: narrowed means those, otherwise every', () => {
    const remove = act('x_go', 'copy.remove', { who: crab })
    const narrowed = explain(rule('r_1', [hit], [remove]))
    expect(narrowed.words).toEqual(['hit.a every', 'hit.b every', 'go.who those'])
    expect(narrowed.because['go.who']).toEqual(['x_hit'])
    const all = explain(rule('r_1', [when('x_fire', 'input.pressed', { control: 'i_fire' })], [remove]))
    expect(all.words).toEqual(['go.who every'])
    expect(all.runs.go).toEqual(['t_crab'])
  })

  it('example 4: once, for each Crab, and picked() adds no runs', () => {
    const add = (id: string, amount: number | { f: string }) =>
      act(id, 'value.add', { amount, value: { value: 'v_score' } })
    const { runs } = explain(
      rule(
        'r_1',
        [hit],
        [add('x_a', 10), add('x_b', { f: '[t_crab.v_points]' }), add('x_c', { f: '10 * picked([t_crab])' })],
      ),
    )
    expect(runs).toEqual({ a: [], b: ['t_crab'], c: [] })
  })

  it('example 3: a Value of a Copy is a subject and the formula links to it', () => {
    const { runs } = explain(
      rule(
        'r_1',
        [hit],
        [
          act('x_a', 'value.take', {
            amount: { f: '[t_bubble.v_power]' },
            value: { value: 'v_health', of: crab },
          }),
        ],
      ),
    )
    expect(runs.a).toEqual(['t_bubble', 't_crab'])
  })

  it('example 6: "not" narrows the first Thing only', () => {
    const none = when('x_no', 'copy.isTouching', { a: crab, b: shield }, { not: true })
    const { words } = explain(
      rule(
        'r_1',
        [none],
        [act('x_a', 'copy.remove', { who: crab }), act('x_b', 'copy.remove', { who: shield })],
      ),
    )
    expect(words.slice(2)).toEqual(['a.who those', 'b.who every'])
  })

  it('example 8: a member of a picked Group means those members, but not the other way round', () => {
    const baddy = when('x_hit', 'copy.touches', { a: bubble, b: baddies })
    expect(explain(rule('r_1', [baddy], [act('x_a', 'copy.remove', { who: crab })])).words.at(-1)).toBe(
      'a.who those',
    )
    expect(explain(rule('r_1', [hit], [act('x_a', 'copy.remove', { who: baddies })])).words.at(-1)).toBe(
      'a.who every',
    )
    // Two different mentions in one condition never share a slot.
    const both = when('x_2', 'copy.isTouching', { a: baddies, b: crab })
    expect(explain(rule('r_1', [baddy, both], [])).words.slice(2)).toEqual(['2.a those', '2.b every'])
    // Example 34: whichever is named first.
    const turned = when('x_2', 'copy.isTouching', { a: crab, b: baddies })
    expect(explain(rule('r_1', [baddy, turned], [])).words.slice(2)).toEqual(['2.a every', '2.b those'])
  })

  it('the plan has slots for picked(), the count of a repeat and the pace', () => {
    const baddy = when('x_hit', 'copy.touches', { a: bubble, b: baddies })
    const add = act('x_a', 'value.add', {
      amount: { f: 'picked([t_crab]) + picked([t_shield])' },
      value: { value: 'v_score' },
    })
    const top: Rule = {
      ...rule('r_1', [baddy], [add]),
      loop: {
        kind: 'repeat',
        times: { f: 'picked([g_baddies]) + [t_crab.v_health] + [t_shield.x] + [t_crab.x]' },
      },
      pace: { kind: 'atMostEvery', seconds: { f: 'max(1, picked([t_bubble]))' } },
    }
    const plan = planRule(indexProject(beach([top])), top)
    expect(plan.steps.get('x_a')?.picked).toEqual(
      new Map([
        ['t_crab', { key: 'g_baddies', only: 't_crab' }],
        ['t_shield', null],
      ]),
    )
    expect(plan.picked).toEqual(
      new Map([
        ['g_baddies', { key: 'g_baddies' }],
        ['t_bubble', { key: 't_bubble' }],
      ]),
    )
    expect(plan.times.map(({ ref, slot, only }) => [ref.ref, slot, only])).toEqual([
      ['t_crab', 'g_baddies', 't_crab'],
      ['t_shield', null, undefined],
    ])
  })

  it('example 16: a target is the nearest, a formula reads the first', () => {
    const { words, runs } = explain(
      rule(
        'r_1',
        [when('x_w', 'always')],
        [
          act('x_a', 'copy.pointAt', { who: crab, target: bubble }),
          act('x_b', 'value.set', { value: { value: 'v_health', of: crab }, to: { f: '[t_bubble.x]' } }),
        ],
      ),
    )
    expect(words).toEqual(['a.who every', 'a.target nearest', 'b.value every', 'b.to first'])
    expect(runs).toEqual({ a: ['t_crab'], b: ['t_crab'] })
  })

  it('new Copies: the new one, and a plain mention means it too', () => {
    const make = act('x_make', 'copy.create', { thing: 't_splash', at: crab })
    const { words, because } = explain(
      rule(
        'r_1',
        [hit],
        [
          make,
          act('x_a', 'copy.stop', { who: { ref: 't_splash', as: 'new' } }),
          act('x_b', 'copy.stop', { who: { ref: 't_splash' } }),
          act('x_c', 'copy.stop', { who: { ref: 't_crab' } }),
        ],
      ),
    )
    expect(words.slice(2)).toEqual(['make.at those', 'a.who new', 'b.who new', 'c.who those'])
    expect(because['b.who']).toEqual(['x_make'])
  })

  it('"any of" keeps a slot only if every branch opens it', () => {
    const weak = when('x_weak', 'value.compare', { left: { f: '[t_crab.v_health]' }, op: '<=', right: 0 })
    const shielded = when('x_sh', 'copy.touches', { a: crab, b: shield })
    const block = { id: 'x_any', any: [[weak], [shielded]] }
    const { words, because } = explain(
      rule(
        'r_1',
        [block],
        [act('x_a', 'copy.remove', { who: crab }), act('x_b', 'copy.remove', { who: shield })],
      ),
    )
    expect(words.slice(-2)).toEqual(['a.who those', 'b.who every'])
    expect(because['a.who']).toEqual(['x_weak', 'x_sh'])
  })

  it('nested rules start from the parent, and "for each" narrows', () => {
    const inner = rule('r_in', [], [act('x_a', 'copy.remove', { who: crab })])
    const top = rule('r_1', [when('x_w', 'always')], [], { loop: { kind: 'each', of: crab }, rules: [inner] })
    expect(explain(top).words).toEqual(['1. every'])
    expect(explain(top, 'r_in').words).toEqual(['a.who those'])
  })

  it('conditions that pick nothing narrow nothing, and steps that are off are left out', () => {
    const none = when('x_n', 'copy.noneLeft', { who: crab })
    const off = when('x_o', 'copy.isMoving', { who: crab }, { off: true })
    expect(explain(rule('r_1', [none, off], [act('x_a', 'copy.stop', { who: crab })])).words).toEqual([
      'n.who every',
      'a.who every',
    ])
  })

  it('juice lands on the new Copy, else the subject, else "on", else the screen, and adds no runs', () => {
    const juice = { preset: 'hit', strength: 3 } as const
    const score = { amount: 10, value: { value: 'v_score' } }
    const { juice: on, runs } = explain(
      rule(
        'r_1',
        [hit],
        [
          act('x_a', 'copy.create', { thing: 't_splash', at: crab }, { juice }),
          act('x_b', 'copy.remove', { who: crab }, { juice: { ...juice, on: bubble } }),
          act('x_c', 'value.add', score, { juice: { ...juice, on: crab } }),
          act('x_d', 'value.add', score, { juice }),
          act('x_e', 'value.add', score, { juice: { ...juice, off: true } }),
        ],
      ),
    )
    expect(on).toEqual({ a: { ref: 't_splash', as: 'new' }, b: crab, c: crab, d: 'screen', e: undefined })
    expect(runs.c).toEqual([])
  })

  it('knows nothing about a missing rule', () => {
    expect(explainRule(beach(), 'r_gone')).toEqual({ mentions: [], actions: [], looks: [], statements: [] })
  })
})

describe('"only one"', () => {
  const remove = (who: { ref: string }) =>
    rule('r_1', [when('x_w', 'always')], [act('x_a', 'copy.remove', { who })])
  const told = (project: ReturnType<typeof beach>) => {
    const { mentions, actions } = explainRule(project, 'r_1')
    return [mentions[0]?.word, actions[0]?.runsPer.length]
  }
  it('is the word where a Thing can have just one Copy, and its actions run once', () => {
    expect(told(beach([remove(shield)]))).toEqual(['only', 0])
    expect(told(beach([remove(crab)]))).toEqual(['every', 1])
    expect(told(beach([remove(baddies)]))).toEqual(['every', 1])
  })
  it('wins over those, first and nearest', () => {
    const top = rule(
      'r_1',
      [when('x_w', 'copy.isTouching', { a: shield, b: crab })],
      [
        act('x_a', 'copy.remove', { who: shield }),
        act('x_b', 'copy.pointAt', { who: crab, target: bubble }),
        act('x_c', 'value.set', { value: { value: 'v_score' }, to: { f: '[t_gull.x]' } }),
      ],
    )
    const words = explainRule(beach([top]), 'r_1').mentions.map((m) => `${m.ref.ref.slice(2)} ${m.word}`)
    expect(words).toEqual([
      'shield only',
      'crab every',
      'shield only',
      'crab those',
      'bubble only',
      'gull only',
    ])
  })
  it.each(['t_shield', 'g_baddies'])('ends when a rule creates %s', (thing) => {
    const made = rule(
      'r_2',
      [when('x_v', 'scene.starts')],
      [act('x_m', 'copy.createAt', { thing, x: 0, y: 0 })],
    )
    const who = { ref: thing === 't_shield' ? thing : 't_gull' }
    expect(told(beach([remove(who)]))).toEqual(['only', 0])
    expect(told(beach([remove(who), made]))).toEqual(['every', 1])
    expect(told(beach([remove(who), { ...made, off: true }]))).toEqual(['only', 0])
  })
  it('counts the scenes where the rule runs', () => {
    const project = beach([remove(shield)])
    const [first] = project.scenes
    if (!first) throw new Error('no scene')
    const [copy] = first.copies.filter((c) => c.thing === 't_shield')
    const two = [1, 2].map((n) => ({ ...copy, id: `c_x${n}`, layer: 'l_two' })) as typeof first.copies
    project.scenes.push({ ...first, id: 's_two', copies: two, values: [], rules: { items: [] } })
    expect(told(project)).toEqual(['only', 0])
    first.rules = { items: [] }
    project.sharedRules = { items: [remove(shield)] }
    expect(told(project)).toEqual(['every', 1])
    ;(project.scenes[1] as typeof first).useSharedRules = false
    expect(told(project)).toEqual(['only', 0])
  })
})

describe('yes/no Values', () => {
  it.each([
    ['Supper is over', 'Supper is over', 'Supper is not over'],
    ['is asleep', 'is asleep', 'is not asleep'],
    ['Is asleep', 'Is asleep', 'Is not asleep'],
    ['Door is not locked', 'Door is not locked', 'Door is locked'],
    ['Crab can swim', 'Crab can swim', 'Crab cannot swim'],
    ['Crab has a key', 'Crab has a key', 'Crab does not have a key'],
    ['Crab has escaped', 'Crab has escaped', 'Crab has not escaped'],
    ['Key', 'Key: yes', 'Key: no'],
    ['constructor', 'constructor: yes', 'constructor: no'],
  ])('%s', (name, yes, no) => {
    expect([valueStatement(name, true), valueStatement(name, false)]).toEqual([yes, no])
  })
  it('read as statements in conditions and in "set" with a plain yes or no', () => {
    const value = { value: 'v_open' }
    const project = beach([
      rule(
        'r_1',
        [when('x_a', 'value.isYes', { value }), when('x_b', 'value.isYes', { value }, { not: true })],
        [
          act('x_c', 'value.set', { value, to: false }),
          act('x_d', 'value.set', { value, to: { f: '![v_open]' } }),
          act('x_e', 'value.set', { value: { value: 'v_score' }, to: 3 }),
        ],
      ),
    ])
    Object.assign(project.values[1] as object, { name: 'Gate is open' })
    const { statements } = explainRule(project, 'r_1')
    expect(statements.map((s) => `${s.step} ${s.sentence.replace('[value]', s.text)}`)).toEqual([
      'x_a Gate is open',
      'x_b Gate is not open',
      'x_c mark that Gate is not open',
    ])
  })
})

it('explainRule names Looks, and says which Things of a Group have one', () => {
  const project = beach([
    rule(
      'r_1',
      [when('x_a', 'look.is', { who: crab, look: 'k_crab' })],
      [act('x_b', 'look.show', { who: baddies, look: 'k_crab' })],
    ),
  ])
  expect(explainRule(project, 'r_1').looks).toEqual([
    { step: 'x_a', name: 'Usual' },
    { step: 'x_b', name: 'Usual', matches: ['t_crab', 't_gull'] },
  ])
})
