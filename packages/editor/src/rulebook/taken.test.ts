import { type Condition, indexProject, type ProjectDoc, type Rule, type RuleId } from '@knockabout/model'
import { createRuntime, type TraceStep } from '@knockabout/runtime'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { createMarks } from './play.ts'
import { everyRule, type Row } from './rule-edits.ts'
import type { Reading } from './sentence.ts'
import { joinRules, putBefore, type Taken, takenFirst, takenWords } from './taken.ts'

const [bubble, crab, gull, baddies] = ['t_bubble', 't_crab', 't_gull', 'g_baddies'].map((ref) => ({
  ref,
})) as [{ ref: string }, { ref: string }, { ref: string }, { ref: string }]
type With = Condition['with']
let turn = 0
const test = (id: string, params: With = {}, more: Partial<Condition> = {}) =>
  when(`x_${turn++}`, id, params, more)
const does = (id: string, params: With = {}, more = {}) => act(`x_${turn++}`, id, params, more)
const hits = (a = bubble, b = crab) => test('copy.touches', { a, b })
const gone = (who = crab) => does('copy.remove', { who })
const score = () => does('value.add', { value: { value: 'v_score' }, amount: 1 })
const first = (tests = [hits()], acts = [gone()], more: Partial<Rule> = {}) =>
  rule('r_first', tests, acts, more)
const late = (tests: Rule['when'] = [hits()], acts = [score()], more: Partial<Rule> = {}) =>
  rule('r_late', tests, acts, more)

/** Bubbles that fly through Crabs and Gulls. */
const game = (rows: readonly Row[]): ProjectDoc => {
  const doc = beach([
    ...rows,
    rule('r_go', [test('scene.starts')], [does('copy.launch', { who: bubble, direction: 0, speed: 200 })]),
  ] as Rule[])
  const [scene] = doc.scenes as [ProjectDoc['scenes'][0]]
  const at = (thing: string, x: number, i: number) => ({
    id: `c_${thing}${i}`,
    thing,
    layer: 'l_main',
    x,
    y: 100,
  })
  const copies = [
    ...[20, 60, 300].map((x, i) => at('t_bubble', x, i)),
    ...[64, 120, 180, 310].map((x, i) => at('t_crab', x, i)),
    ...[90, 150, 320].map((x, i) => at('t_gull', x, i)),
  ]
  return { ...doc, scenes: [{ ...scene, copies }] }
}
const never = () => false
const find = (rows: readonly Row[], skips: (id: RuleId) => boolean = never) =>
  takenFirst(indexProject(game(rows)), rows, skips).get('r_late')
const words = (rows: readonly Row[]) => {
  const found = find(rows)
  return found && takenWords(indexProject(game(rows)), rows, found)
}
/** What the real engine does with these rules. */
async function play(rows: readonly Row[], asked = 'r_late', steps = 90): Promise<TraceStep[]> {
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(game(rows), { get: async () => new Blob() })
  if (!report.ok) throw new Error(report.findings[0]?.message)
  runtime.trace({ level: 'detail', ruleIds: [asked] })
  runtime.start({ seed: 1 })
  runtime.step(steps)
  return runtime.readTrace(0)
}
const ran = async (rows: readonly Row[], id: string) =>
  (await play(rows)).some(({ rules }) => rules.some(({ rule: each, fired }) => each === id && fired))

describe('a rule that comes too late', () => {
  it('is true in the engine: what was removed is gone for the rules below, in the same step', async () => {
    const rows = [first(), late()]
    expect(await ran(rows, 'r_first')).toBe(true)
    expect(await ran(rows, 'r_late')).toBe(false)
    expect(words(rows)).toBe('Rule 1 removes the Crab first, so this never happens.')
  })
  it('put before it, both happen', async () => {
    const rows = [first(), late()]
    const next = putBefore(rows, find(rows) as Taken) as Row[]
    expect(next.map(({ id }) => id)).toEqual(['r_late', 'r_first'])
    expect([await ran(next, 'r_late'), await ran(next, 'r_first')]).toEqual([true, true])
    expect(find(next)).toBeUndefined()
  })
  it('added to it, everything happens before the Copy goes', () => {
    const rows = [first([hits()], [score(), gone(), score()]), late([hits()], [does('scene.restart')])]
    const found = find(rows) as Taken
    expect(found.canJoin).toBe(true)
    const [joined, ...others] = joinRules(rows, found) as Rule[]
    expect(joined?.do.map((each) => each.act)).toEqual([
      'value.add',
      'scene.restart',
      'copy.remove',
      'value.add',
    ])
    expect(others).toEqual([])
  })
  it('with more in its When, or a member of the Group, or the other way round', () => {
    const more = test('value.isYes', { value: { value: 'v_open' } })
    const narrower = [first(), late([hits(), more])]
    expect(find(narrower)).toMatchObject({ canMove: true, canJoin: false })
    expect(words([first([hits(bubble, baddies)], [gone(baddies)]), late([hits(bubble, gull)])])).toMatch(
      /the Gull/,
    )
    expect(find([first(), late([hits(crab, bubble)])])).toMatchObject({ canJoin: true })
    expect(find([first(), late([test('copy.isTouching', { a: bubble, b: crab })])])).toBeDefined()
    expect(find([first([test('input.pressed', { control: 'i_fire' })]), late([hits()])])).toBeUndefined()
    // All Crabs go, whichever it is.
    const fire = test('input.pressed', { control: 'i_fire' })
    expect(find([first([fire]), late([fire, hits()])])).toBeDefined()
    const own = () => test('value.compare', { left: { f: '[t_crab.v_health]' }, op: '<=', right: 0 })
    expect(find([first([own()]), late([own()])])).toBeDefined()
  })
  it('in sections, and among inner rules', () => {
    const section = (id: string, items: Rule[]): Row => ({ kind: 'section', id, name: 'A', items })
    expect(words([section('r_a', [first()]), section('r_b', [late()])])).toMatch(/^Rule 1 /)
    const outer = rule('r_out', [], [], { rules: [first(), late()] })
    expect(words([outer])).toBe('The inner rule above removes the Crab first, so this never happens.')
    expect(find([{ ...section('r_a', [first()]), off: true } as Row, late()])).toBeUndefined()
  })
  it('not where it may happen', () => {
    const fine: Row[][] = [
      [late(), first()],
      [first([hits()], [gone(bubble)], { off: true }), late()],
      [first([hits()], [does('copy.remove', { who: crab }, { off: true })]), late()],
      [first([hits()], [gone()], { pace: { kind: 'once' } }), late()],
      [first(), late([hits()], [score()], { otherwise: true })],
      [first(), late([hits(bubble, gull)])],
      [first(), late([hits(bubble, baddies)])],
      // Rule 1 asks for more than this one.
      [first([hits(), hits(bubble, gull)]), late()],
      [
        first([test('random.chance', { percent: 50 }), hits()]),
        late([test('random.chance', { percent: 50 }), hits()]),
      ],
      // The Crab that kept it from being true may be gone after Rule 1.
      [
        first(
          [
            test('copy.isTouching', { a: gull, b: crab }, { not: true }),
            test('copy.isMoving', { who: gull }),
          ],
          [gone(gull)],
        ),
        rule('r_mid', [], [gone(crab)]),
        late([
          test('copy.isTouching', { a: gull, b: crab }, { not: true }),
          test('copy.isMoving', { who: gull }),
        ]),
      ],
      // Another one is the nearest then.
      [
        first([test('pick.nearest', { which: 'nearest', who: crab, to: gull })]),
        late([test('pick.nearest', { which: 'nearest', who: crab, to: gull })]),
      ],
      // Only the Gulls that were hit go, and another one is near.
      [first([hits(bubble, baddies)], [gone(gull)]), late([hits(bubble, baddies), hits(crab, gull)])],
      [first([test('scene.starts')]), late([test('copy.noneLeft', { who: crab })])],
    ]
    expect(fine.map((rows) => find(rows)?.rule)).toEqual(fine.map(() => undefined))
    expect(find([first(), late()], (id) => id === 'r_first')).toBeUndefined()
    expect(find([first(), late()], (id) => id === 'r_late')).toBeUndefined()
  })
  it('a Value that a rule in between changes may make it true after all', () => {
    const open = () => test('value.isYes', { value: { value: 'v_open' } })
    const between = (word: string, params: With) => rule('r_mid', [hits(bubble, gull)], [does(word, params)])
    const rows = (mid: Rule) => [first([open(), hits()]), mid, late([open(), hits()])]
    expect(find(rows(between('value.set', { value: { value: 'v_open' }, to: true })))).toBeUndefined()
    expect(find(rows(between('sound.stopAll', {})))).toBeDefined()
  })
  it('is offered only what helps', () => {
    // Both remove the Crab, so whichever is first takes it from the other.
    expect(find([first(), late([hits()], [gone()])])).toMatchObject({ canMove: false, canJoin: true })
    const other = rule('r_other', [], [score()], { otherwise: true })
    expect(find([first(), late(), other])).toMatchObject({ canMove: false, canJoin: false })
    expect(find([first(), late([hits()], [score()], { pace: { kind: 'once' } })])).toMatchObject({
      canMove: true,
      canJoin: false,
    })
    expect(find([first(), late([hits()], [score()], { note: 'mine' })])).toMatchObject({ canJoin: false })
  })
  it('never says so of a rule that the engine runs', async () => {
    let seed = 7
    const pick = <T>(list: readonly T[]): T => {
      seed = (seed * 48271) % 2147483647
      return list[seed % list.length] as T
    }
    const who = () => pick([bubble, crab, gull, baddies])
    const tests = (): Condition[] =>
      Array.from({ length: pick([1, 1, 2]) }, () => {
        const pair = { a: pick([bubble, crab]), b: who() }
        const more = { not: true }
        return pick([
          () => test('copy.touches', pair),
          () => test('copy.touches', pair),
          () => test('copy.isTouching', pair),
          () => test('copy.isTouching', pair, more),
          () => test('copy.stopsTouching', pair),
          () => test('copy.isNear', { ...pair, distance: 40 }),
          () => test('copy.noneLeft', { who: who() }),
          () => test('pick.nearest', { which: 'nearest', who: who(), to: bubble }),
          () => test('value.compare', { left: { f: '[v_score]' }, op: '>=', right: 2 }),
          () => test('time.every', { seconds: 0.2 }),
        ])()
      }).filter(({ with: { a, b } }) => !a || JSON.stringify(a) !== JSON.stringify(b))
    let claims = 0
    for (let i = 0; i < 1500; i++) {
      const base = tests()
      // Often alike, or nothing would be found.
      const same = () => base.map((each) => ({ ...each, id: `x_${turn++}` }))
      const rows = [
        first(base, [gone(who())], pick([{}, {}, { loop: { kind: 'each', of: crab } }])),
        rule('r_mid', tests(), [pick([score, () => gone(who())])()]),
        late(pick([same, () => [...same(), ...tests()], tests])()),
      ]
      if (base.length === 0 || !find(rows)) continue
      claims++
      if (await ran(rows, 'r_late')) throw new Error(JSON.stringify(rows, null, 1))
    }
    expect(claims).toBeGreaterThan(150)
  }, 60_000)
})

describe('why it did not run', () => {
  it('names the rule that had just removed it', async () => {
    const rows = [first(), late()]
    const doc = game(rows)
    const reading = { project: doc, index: indexProject(doc), book: 's_beach', ground: 'flat' } as Reading
    const marks = createMarks(() => reading)
    marks.ask('r_late')
    const all = await play(rows)
    const at = all.findIndex(({ rules }) => rules.some(({ rule: id, fired }) => id === 'r_first' && fired))
    const why = () => marks.mark('r_late')?.why
    marks.add(all.slice(0, at))
    // Nothing is blamed that was not seen to happen.
    const missed = all.at(-1)?.rules.find(({ rule: id }) => id === 'r_late')
    marks.add([{ step: 0, scene: 's_beach', rules: missed ? [missed] : [] }])
    expect(why()).toMatch(/^Did not run: “Bubble touches Crab” was not true\. There (?!.*Rule 1)/)
    marks.add(all.slice(at, at + 1))
    expect(why()).toBe('Did not run: “Bubble touches Crab” was not true. Rule 1 had just removed the Crab.')
    const quiet = all.findIndex(
      ({ rules }, i) => i > at && !rules.some(({ rule: id, fired }) => id === 'r_first' && fired),
    )
    marks.add(all.slice(at + 1, quiet + 1))
    expect(why()).toBe('Did not run: “Bubble touches Crab” was not true. Rule 1 removed the Crab first.')
    expect([...everyRule(rows)]).toHaveLength(2)
  })
})
