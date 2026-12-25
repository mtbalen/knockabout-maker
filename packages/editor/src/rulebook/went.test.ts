// "There were no Crabs" helps nobody who does not know where they went. Told by the real engine.
import { indexProject, type ProjectDoc, type Rule, type SettingData, type TraitType } from '@knockabout/model'
import { createRuntime } from '@knockabout/runtime'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { createMarks } from './play.ts'
import type { Reading } from './sentence.ts'

const crab = { ref: 't_crab' }
const gull = { ref: 't_gull' }
const near = (a = crab, b = { ref: 't_shield' }) => when('x_near', 'copy.isNear', { a, b, distance: 1 })
const asked = (test = near()) => rule('r_asked', [test], [act('x_win', 'scene.next')])
const at = (seconds: number, id = 'x_at') =>
  when(id, 'value.compare', { left: { f: '[scene.time]' }, op: '>=', right: seconds })
const remove = (id: string, seconds: number, who = crab) =>
  rule(
    id,
    [at(seconds, `${id.replace('r_', 'x_')}1`)],
    [act(`${id.replace('r_', 'x_')}2`, 'copy.remove', { who })],
  )

type Trait = { type: TraitType; settings: Record<string, SettingData> }
const projectile = (settings: Record<string, SettingData>): Trait => ({
  type: 'projectile',
  settings: { speed: 60, direction: 0, lifetime: 0, ...settings },
})
/** A beach with some Crabs. */
function shore(rules: Rule[], trait?: Trait, xs = [100, 140], more: Partial<ProjectDoc> = {}): ProjectDoc {
  const doc = beach(rules)
  const [scene] = doc.scenes as [ProjectDoc['scenes'][0]]
  const place = (thing: string, x: number, i: number, y = 100) => ({
    id: `c_${thing}${i}`,
    thing,
    layer: 'l_main',
    x,
    y,
  })
  const copies = [
    ...xs.map((x, i) => place('t_crab', x, i)),
    place('t_gull', 300, 0, 300),
    place('t_shield', 500, 0),
  ]
  const things = doc.things.map((thing) => ({
    ...thing,
    traits:
      thing.id === 't_crab' && trait
        ? [{ ...trait, on: true }]
        : thing.id === 't_shield'
          ? [{ type: 'solid' as const, on: true, settings: {} }]
          : [],
  }))
  return { ...doc, things, scenes: [{ ...scene, copies }], ...more } as ProjectDoc
}
async function playing(doc: ProjectDoc, level: 'detail' | 'off' = 'detail') {
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(doc, { get: async () => new Blob() })
  if (!report.ok) throw new Error(report.findings[0]?.message)
  if (level === 'detail') runtime.trace({ level, ruleIds: ['r_asked'] })
  runtime.start({ seed: 1 })
  const reading = { project: doc, index: indexProject(doc), book: 's_beach', ground: 'flat' } as Reading
  const marks = createMarks(() => reading)
  marks.ask('r_asked')
  let from = 0
  const run = (steps: number) => {
    runtime.step(steps)
    marks.add(runtime.readTrace(from))
    from += steps
    return marks.mark('r_asked')?.why
  }
  return { runtime, marks, run }
}
const why = async (doc: ProjectDoc, steps = 90) => (await playing(doc)).run(steps)
const none = 'Did not run: “Crab is within 1 of Shield” was not true. There were no Crabs.'

describe('why there are none', () => {
  it('their time was up', async () => {
    expect(await why(shore([asked()], projectile({ lifetime: 1 })))).toBe(
      `${none} The last one was gone after its 1 second.`,
    )
    const fades: Trait = { type: 'fades', settings: { start: 'afterTime', after: 0.5, fadeOut: 0.2 } }
    expect(await why(shore([asked()], fades))).toBe(`${none} The last one was gone after its 0.5 seconds.`)
  })
  it('they left the scene, or hit something', async () => {
    const left = projectile({ direction: 180, speed: 600, removeOutside: true })
    expect(await why(shore([asked()], left))).toBe(`${none} The last one left the scene.`)
    const hit = projectile({ speed: 600, onSolid: 'remove' })
    expect(await why(shore([asked()], hit))).toBe(`${none} The last one hit something, and was gone.`)
  })
  it('a rule removed them', async () => {
    expect(await why(shore([asked(), remove('r_b', 1)]))).toBe(`${none} Rule 2 removed the last one.`)
    // An inner rule has no number of its own.
    const outer = rule('r_out', [], [], { rules: [remove('r_b', 1)] })
    expect(await why(shore([outer, asked()]))).toBe(`${none} Rule 1 removed the last one.`)
    const shared = shore([asked()], undefined, undefined, { sharedRules: { items: [remove('r_b', 1)] } })
    expect(await why(shared)).toBe(`${none} Shared rule 1 removed the last one.`)
  })
  it('a rule comes before the time that was up in the same step', async () => {
    expect(await why(shore([asked(), remove('r_b', 1)], projectile({ lifetime: 1 })))).toMatch(
      /There were no Crabs\. \S/,
    )
  })
  it('says nothing while one is left, or if they went for different reasons at once', async () => {
    // Only the one at 140 is so near.
    const close = when('x_c', 'copy.isNear', { a: crab, b: { ref: 't_shield' }, distance: 370 })
    const nearest = rule('r_b', [at(0.2), close], [act('x_b', 'copy.remove', { who: crab })])
    expect(await why(shore([asked(), nearest]))).toMatch(/There was 1 Crab and 1 Shield\. The nearest/)
    expect(await why(shore([asked(), nearest, remove('r_c', 0.2)]))).toBe(none)
  })
  it('for a Group it is the one that went last', async () => {
    const baddies = { ref: 'g_baddies' }
    const rules = (first: number, second: number) => [
      asked(near(baddies)),
      remove('r_b', first),
      remove('r_c', second, gull),
    ]
    expect(await why(shore(rules(0.2, 0.5)))).toMatch(
      /There were no Baddies\. Rule 3 removed the last one\.$/,
    )
    expect(await why(shore(rules(0.5, 0.2)))).toMatch(
      /There were no Baddies\. Rule 2 removed the last one\.$/,
    )
    expect(await why(shore(rules(0.5, 0.5)))).toMatch(/There were no Baddies\.$/)
  })
  it('is forgotten when the scene begins again, and in another Play', async () => {
    const again = rule('r_again', [at(0.5, 'x_a1')], [act('x_a2', 'scene.restart')])
    const { run, marks } = await playing(shore([asked(), remove('r_b', 0.3), again]))
    expect(run(25)).toMatch(/Rule 2 removed/)
    expect(run(10)).toMatch(/There were 2 Crabs/)
    const { run: other, marks: mine } = await playing(shore([asked()], projectile({ lifetime: 0.2 })))
    expect(other(20)).toMatch(/its 0.2 seconds/)
    mine.clear()
    expect(other(5)).toBe(none)
    marks.clear()
  })
  it('costs nothing and changes nothing', async () => {
    const doc = shore([asked(), remove('r_b', 1)], projectile({ lifetime: 0.9 }))
    const [told, silent] = [await playing(doc), await playing(doc, 'off')]
    told.runtime.step(90)
    silent.runtime.step(90)
    expect(told.runtime.hash()).toBe(silent.runtime.hash())
    expect(silent.runtime.readTrace(0)).toEqual([])
    expect(told.runtime.readTrace(0).filter(({ gone }) => gone)).toHaveLength(1)
    expect(
      told.runtime
        .readTrace(0)
        .filter(({ anew }) => anew)
        .map(({ step }) => step),
    ).toEqual([0])
  })
})
