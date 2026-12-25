import { indexProject, type ProjectDoc, type Rule, type RuleId, type Thing } from '@knockabout/model'
import { createRuntime } from '@knockabout/runtime'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { pickContext, searchPhrases } from './phrases.ts'
import { everyRule } from './rule-edits.ts'
import { keepWhile, withWhile } from './while.ts'

const base = beach()
const [bubble] = base.things as [Thing]
const thing = (name: string, traits: unknown[] = []): Thing =>
  ({
    ...bubble,
    id: `t_${name.toLowerCase()}`,
    name,
    plural: undefined,
    traits,
    values: [],
  }) as unknown as Thing
const [scene] = base.scenes as [ProjectDoc['scenes'][0]]
const walks = { type: 'topDownMover', on: true, settings: { controlledBy: 'player1', topSpeed: 160 } }
const doc: ProjectDoc = {
  ...base,
  things: [thing('Knight', [walks]), thing('Tree')],
  scenes: [{ ...scene, copies: [], values: [], rules: { items: [] } }],
}
const touch = when('x_1', 'copy.touches', { a: { ref: 't_knight' }, b: { ref: 't_tree' } })
const offers = (typed: string, of = rule('r_new', [touch], [])) => {
  const context = pickContext(
    { project: doc, index: indexProject(doc), book: scene.id, ground: 'flat' },
    'do',
    of,
  )
  return withWhile(context, searchPhrases(context, typed)).map(({ text }) => text)
}
describe('hiding on a touch', () => {
  it('of whoever is played is first offered only for as long as it touches', () => {
    expect(offers('the knight hides')[0]).toBe(
      'hide Knight while Knight is touching Tree, otherwise show Knight',
    )
    expect(offers('the knight hides')[1]).toMatch(/^hide .*Knight$/)
  })
  it('of anything else has it second', () => {
    expect(offers('hide the tree')[0]).toMatch(/^hide .*Tree$/)
    expect(offers('hide the tree')[1]).toMatch(/while Knight is touching Tree, otherwise show Tree$/)
  })
  it.each([
    ['something else', 'remove the tree', rule('r_new', [touch], [])],
    ['a rule that does more', 'hide the knight', rule('r_new', [touch], [act('x_2', 'scene.restart')])],
    [
      'a rule that waits for more',
      'hide the knight',
      rule('r_new', [touch, when('x_3', 'scene.starts')], []),
    ],
  ])('is not offered for %s', (_, typed, of) => expect(offers(typed, of).join()).not.toContain('while'))
})
describe('in the engine', () => {
  const [bubble, crab] = [{ ref: 't_bubble' }, { ref: 't_crab' }]
  /** Bubbles that fly through Crabs of which some overlap: in each step, whether it was hidden and whether it was shown. */
  async function run(bubbles: number[], crabs: number[]) {
    const hides = rule(
      'r_hide',
      [when('x_1', 'copy.touches', { a: bubble, b: crab })],
      [act('x_2', 'copy.hide', { who: bubble })],
    )
    const rows = keepWhile(
      [hides],
      'r_hide' as RuleId,
      { back: 'copy.show', who: 't_bubble' },
      bubbles.length > 1,
      Math.random,
    )
    const go = rule(
      'r_go',
      [when('x_3', 'always')],
      [act('x_4', 'copy.moveBy', { who: bubble, dx: 4, dy: 0 })],
    )
    const made = beach([...rows, go] as Rule[])
    const [first] = made.scenes as [ProjectDoc['scenes'][0]]
    const at = (thing: string, x: number, i: number) => ({
      id: `c_${thing}${i}`,
      thing,
      layer: 'l_main',
      x,
      y: 100,
    })
    const copies = [
      ...bubbles.map((x, i) => at('t_bubble', x, i)),
      ...crabs.map((x, i) => at('t_crab', x, i)),
    ]
    const runtime = createRuntime({ headless: true })
    const report = await runtime.load({ ...made, scenes: [{ ...first, copies }] } as ProjectDoc, {
      get: async () => new Blob(),
    })
    if (!report.ok) throw new Error(report.findings[0]?.message)
    const shows = [...everyRule(rows)].find(({ otherwise }) => otherwise)?.id as RuleId
    runtime.trace({ level: 'detail', ruleIds: ['r_hide' as RuleId, shows] })
    runtime.start({ seed: 1 })
    runtime.step(60)
    return runtime.readTrace(0).map(({ rules }) => {
      const did = (id: string) => rules.some((each) => each.rule === id && each.fired)
      return `${did('r_hide') ? 'h' : ''}${did(shows) ? 's' : ''}`
    })
  }
  it('it is hidden without a gap where two overlap, and shown before and after', async () => {
    const steps = (await run([20], [80, 90])).join(' ').replace(/(\w+)(?: \1)+/g, '$1')
    expect(steps.trim()).toBe('s h s')
  })
  it('each of several is decided by itself', async () => {
    expect(await run([20, 400], [80])).toContain('hs')
  })
})
