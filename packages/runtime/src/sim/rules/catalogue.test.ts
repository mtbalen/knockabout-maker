// A rule that validate() has nothing against must run. This fills every gap of the whole catalogue with every kind of
// thing a gap can hold, the wrong kinds too, and plays what validate() lets through.
import {
  ACTION_BY_ID,
  type Asset,
  type CatalogueEntry,
  CONDITION_BY_ID,
  type Param,
  type ParamSpec,
  type Rule,
} from '@knockabout/model'
import { expect, it } from 'vitest'
import { createRuntime } from '../../index.ts'
import { noInput } from '../core/input.ts'
import { act, create, f, look, projectOf, R, rule, set, V, when } from './kit.test.ts'

const crab = R('crab')
/** One of each kind that suits, the first for the other gaps while one is tried. */
function fitting(entry: CatalogueEntry, spec: ParamSpec): Param {
  switch (spec.kind) {
    case 'number':
    case 'direction':
      return 1
    case 'yesNo':
      return true
    case 'any':
      return 1
    case 'text':
      return 'Hello'
    case 'thing':
      return spec.role === 'target' ? R('gull') : crab
    case 'thingType':
      return 't_gull'
    case 'value':
      return V(/isYes|flip/.test(entry.id) ? 'v_open' : 'v_score')
    case 'scene':
      return 's_2'
    case 'look':
      return 'k_crab_usual'
    case 'layer':
      return 'l_main'
    case 'sound':
    case 'music':
      return 'a_tune'
    case 'control':
      return 'i_fire'
    case 'trait':
      return 'platformWalker'
    case 'setting':
      return 'jumpHeight'
    case 'option':
      return spec.options?.[0] ?? ''
    case 'side':
      return 'any'
    case 'name':
      return 'Tea'
  }
}
const ANYTHING: Param[] = [
  ...[null, 0, 1, -7.5, 90, true, false, '', 'Tea', 'any', 'solid', 'platformWalker', 'jumpHeight', '='],
  ...['t_crab', 'g_baddies', 's_2', 'k_crab_usual', 'l_main', 'a_tune', 'i_fire', 'v_score'],
  ...['1', '1 / 0', '[v_score]', '[v_open]', '[v_name]', '"a" & 1', '[scene.time] > 1', '[camera.zoom]'].map(
    f,
  ),
  ...['[t_crab.x]', '[t_crab.v_health]', '[t_crab~other.x]', '[t_gull~new.x]', '[g_baddies.x]'].map(f),
  ...['count([t_crab])', 'picked([t_crab])', '[v_gone]', '[v_health]', '1 +', ''].map(f),
  ...[V('v_score'), V('v_open'), V('v_name'), V('v_gone'), V('v_health')],
  ...[V('v_health', crab), V('v_score', crab), V('v_health', R('gull')), V('v_health', R('crab', 'other'))],
  ...[crab, R('crab', 'other'), R('gull', 'new'), R('g_baddies'), R('any_solid'), R('t_gone')],
]

/** Rules with this entry, each with one gap filled in another way. */
function rulesFor(entry: CatalogueEntry): Rule[] {
  const usual = Object.fromEntries(
    Object.entries(entry.params).map(([key, spec]) => [key, fitting(entry, spec)] as const),
  )
  const fillings: Record<string, Param>[] = [usual, {}]
  for (const key of Object.keys(entry.params)) {
    for (const param of ANYTHING) fillings.push({ ...usual, [key]: param })
    const { [key]: _, ...without } = usual
    fillings.push(without)
  }
  return fillings.map((params) =>
    entry.side === 'when'
      ? rule([when(entry.id, params)], [set('v_done', 1)])
      : rule([], [create('gull', crab), act(entry.id, params, { juice: { preset: 'hit', strength: 1 } })]),
  )
}
async function playAll(rules: Rule[]) {
  const things = {
    crab: {
      values: { v_health: 3 },
      traits: { solid: {}, platformWalker: {}, cameraTarget: {} },
      looks: [look('crab')],
    },
    gull: { traits: { fades: {} } },
  }
  const project = projectOf({
    things,
    copies: [
      ['a', 'crab'],
      ['b', 'crab', { x: 110 }],
      ['c', 'gull', { x: 104 }],
    ],
    groups: { g_baddies: { things: ['crab', 'gull'] } },
    values: { v_score: 0, v_open: false, v_name: 'Ann', v_done: 0 },
    scenes: [{}],
    rules,
  })
  project.assets.push({
    ...{ id: 'a_tune', name: 'Tune', kind: 'sound', file: 'tune.ogg', bytes: 1, author: 'Us' },
    ...{ sourceUrl: '', licence: 'CC0-1.0', origin: 'import' },
  } as Asset)
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(project, { get: async () => new Blob() })
  expect(report.findings.filter(({ level }) => level === 'refuse')).toEqual([])
  const unfinished = new Set(
    report.findings.flatMap((found) => (found.level === 'unfinished' && found.rule ? [found.rule] : [])),
  )
  const faults: string[] = []
  runtime.on('diagnostic', ({ code, rule: id }) => {
    if (!/^rule(Broken|Failed)$/.test(code)) return
    const found = rules.find((one) => one.id === id)
    faults.push(`${code}: ${JSON.stringify([found?.when, found?.do.at(-1), found?.pace, found?.loop])}`)
  })
  runtime.start({ seed: 1, paused: true })
  runtime.step(1, { ...noInput(), held: 1, pointers: [{ id: 1, state: 'down', x: 1600, y: 1600 }] })
  runtime.step(3)
  return { faults: [...new Set(faults)], ran: rules.length - unfinished.size }
}

it('runs every rule that validate() has nothing against, whatever fills its gaps', async () => {
  const faults: string[] = []
  for (const entry of [...CONDITION_BY_ID.values(), ...ACTION_BY_ID.values()]) {
    const all = rulesFor(entry)
    // Few at a time, so that one budget is enough.
    for (let i = 0; i < all.length; i += 40) faults.push(...(await playAll(all.slice(i, i + 40))).faults)
    const first = await playAll(all.slice(0, 1))
    if (first.ran !== 1) faults.push(`${entry.id}: the usual filling is unfinished`)
  }
  expect(faults).toEqual([])
})
it('leaves out a Value given as it is where 02 wants a plain value or a formula', async () => {
  const wrong = rule([when('value.compare', { left: V('v_score'), op: '=', right: 0 })], [set('v_done', 1)])
  const right = rule([when('value.compare', { left: f('[v_score]'), op: '=', right: 0 })], [set('v_done', 1)])
  expect(await playAll([wrong])).toEqual({ faults: [], ran: 0 })
  expect(await playAll([right])).toEqual({ faults: [], ran: 1 })
})
it('runs every pace and loop that validate() has nothing against', async () => {
  const exprs = ANYTHING.filter((p) => p !== null && (typeof p !== 'object' || 'f' in p)) as never[]
  const rules = exprs.flatMap((expr) => [
    rule([], [set('v_done', 1)], { pace: { kind: 'atMostEvery', seconds: expr } }),
    rule([], [set('v_done', 1)], { loop: { kind: 'repeat', times: expr } }),
    rule([when('copy.isOnScreen', { who: crab })], [set('v_done', 1)], {
      loop: { kind: 'repeat', times: expr },
    }),
  ])
  expect((await playAll(rules)).faults).toEqual([])
})
