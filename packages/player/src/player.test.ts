import { allRules, type ProjectDoc, type Rule } from '@knockabout/model'
import type { TraceStep } from '@knockabout/runtime'
import { describe, expect, it, vi } from 'vitest'
import flat from '../../model/fixtures/flat-room.json' with { type: 'json' }
import iso from '../../model/fixtures/iso-yard.json' with { type: 'json' }
import moth from '../../model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { act, beach, rule, when } from '../../model/src/testing.ts'
import {
  type Ask,
  type FromPlayer,
  LIMITS,
  type MomentTold,
  type Report,
  readFromPlayer,
  type StateTold,
} from './bridge.ts'
import { makePlayer, traceSince } from './player.ts'
import { testBed } from './testing.ts'

const add = (id: string, amount: number) => act(id, 'value.add', { value: { value: 'v_score' }, amount })
/** Fires in every step. */
const always = rule('r_always', [], [add('x_1', 1)])
/** Fires from the step in which Score has reached 5. */
const atFive = rule(
  'r_five',
  [when('x_2', 'value.compare', { left: { f: '[v_score]' }, op: '>=', right: 5 })],
  [add('x_3', 0)],
)

async function playing(
  rules: Rule[] = [always, atFive],
  change: (project: ProjectDoc) => void = () => {},
  project = beach(rules),
) {
  const bed = testBed()
  const sent: FromPlayer[] = []
  /** Steps played when it asked whether to go on. */
  const cards: (number | null)[] = []
  let acknowledge = true
  const player = makePlayer(
    bed.runtime,
    (message) => {
      // As it arrives in the editor.
      const read = readFromPlayer(structuredClone(message))
      expect(read).toEqual(message)
      sent.push(message)
      if (message.kind === 'report' && acknowledge)
        queueMicrotask(() => player.take({ kind: 'seen', report: message.report }))
    },
    bed.now,
    { addEventListener() {}, card: (moment) => void cards.push(moment?.steps ?? null) },
  )
  change(project)
  let n = 0
  const settle = () => new Promise((done) => setTimeout(done))
  const ask = async (question: Record<string, unknown>) => {
    player.take({ kind: 'ask', n: ++n, ...question } as Ask)
    await settle()
    return sent.findLast((each) => each.kind === 'answer' && each.n === n)
  }
  const start = (more: object = {}) =>
    ask({ ask: 'start', run: 1, scene: project.firstScene, seed: 5, saved: {}, paused: false, ...more })
  const loaded = await ask({ ask: 'load', project, files: [] })
  const reports = () => sent.filter((each): each is Report => each.kind === 'report')
  const states = () => sent.filter((each): each is StateTold => each.kind === 'state')
  return {
    ...{ bed, player, sent, cards, project, ask, start, settle, loaded, reports, states },
    stopAcknowledging() {
      acknowledge = false
    },
    seen: (report: number) => player.take({ kind: 'seen', report }),
    /** One step, and time for the editor to answer. */
    async tick(steps = 1) {
      for (let i = 0; i < steps; i++) {
        bed.tick()
        await settle()
      }
    },
  }
}

describe('where somebody stopped', () => {
  const press = async (it: Awaited<ReturnType<typeof playing>>) => {
    it.bed.hold({ pointers: [{ id: 1, state: 'down', x: 5, y: 5 }] })
    await it.tick()
    it.bed.hold({})
  }
  const moments = (it: Awaited<ReturnType<typeof playing>>) =>
    it.sent.filter((each): each is MomentTold => each.kind === 'moment')
  /** Loaded again, as by the next visit. */
  const visit = async (moment: string | null | undefined, project = beach([always])) => {
    const it = await playing([always], () => {}, project)
    await it.ask({ ask: 'load', project, files: [], ...(moment === undefined ? {} : { moment }) })
    return it
  }
  it('is told before the answer when the game is paused, and nothing is told unless it is wanted', async () => {
    const it = await visit(undefined)
    await it.start()
    await press(it)
    it.bed.tick(400)
    await it.ask({ ask: 'pause' })
    expect(moments(it)).toEqual([])
    const wanted = await visit(null)
    await wanted.start()
    await press(wanted)
    wanted.bed.tick(400)
    await wanted.ask({ ask: 'pause' })
    expect(moments(wanted)).toHaveLength(1)
    const kinds = wanted.sent.map(({ kind }) => kind)
    expect(kinds.lastIndexOf('moment')).toBeLessThan(kinds.lastIndexOf('answer'))
  })
  it('is offered at the first start, stands still, and goes on from there', async () => {
    const first = await visit(null)
    await first.start()
    await press(first)
    first.bed.tick(400)
    await first.ask({ ask: 'pause' })
    const text = moments(first)[0]?.text ?? ''
    const it = await visit(text)
    await it.start({ saved: {} })
    expect(it.cards.at(-1)).toBe(first.bed.runtime.inspect().step + 1)
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'card' })
    expect(it.bed.runtime.hash()).toBe(first.bed.runtime.hash())
    // Neither the editor nor a tab that is seen again goes past the card.
    await it.ask({ ask: 'resume' })
    it.player.shown()
    expect(it.states().at(-1)?.why).toBe('card')
    it.player.goOn()
    expect(it.states().at(-1)).toMatchObject({ running: true, why: null })
    first.bed.runtime.resume()
    first.bed.tick(50)
    it.bed.tick(50)
    expect(it.bed.runtime.hash()).toBe(first.bed.runtime.hash())
    // "Start again" is a start like any other.
    await it.start({ run: 2 })
    expect(it.cards.at(-1)).toBeNull()
    expect(it.bed.runtime.inspect().step).toBeLessThan(10)
  })
  it('of another game, or none at all, simply begins', async () => {
    const first = await visit(null)
    await first.start()
    await press(first)
    first.bed.tick(400)
    await first.ask({ ask: 'pause' })
    const text = moments(first)[0]?.text ?? ''
    for (const [moment, project] of [
      ['{', beach([always])],
      [text, beach([always, atFive])],
    ] as const) {
      const it = await visit(moment, project)
      await it.start()
      expect(it.states().at(-1)).toMatchObject({ running: true, why: null })
      expect(it.cards.at(-1)).toBeNull()
    }
  })
})

describe('somebody out of sight', () => {
  const walking = async (change: (project: ProjectDoc) => void = () => {}) => {
    const it = await playing([], (project) => {
      const [scene] = project.scenes as [ProjectDoc['scenes'][number]]
      const [layer] = scene.layers as [(typeof scene.layers)[number]]
      const hero = { ...project.things.find(({ kind }) => kind === 'picture'), id: 't_hero', name: 'Hero' }
      const mover = { type: 'topDownMover', on: true, settings: { topSpeed: 600 } }
      project.things = [{ ...hero, traits: [mover] }] as ProjectDoc['things']
      Object.assign(layer, { fixed: false, parallax: { x: 1, y: 1 } })
      scene.layers = [layer]
      Object.assign(scene, {
        width: 3000,
        height: 360,
        cameraStart: { x: 320, y: 180 },
        rules: { items: [] },
      })
      scene.copies = [{ id: 'c_hero', thing: 't_hero', layer: layer.id, x: 500, y: 180 }]
      change(project)
    })
    await it.start()
    it.bed.hold({ axes: [127, 0, 0, 0] })
    return { ...it, lost: () => it.reports().at(-1)?.lost }
  }
  it('is told after two seconds, and not when they are seen again', async () => {
    const it = await walking()
    await it.tick(60)
    expect(it.lost()).toBeNull()
    await it.tick(130)
    expect(it.lost()).toBe('t_hero')
    await it.start({ run: 2 })
    await it.tick(12)
    expect(it.lost()).toBeNull()
  })
  it.each<[string, (project: ProjectDoc) => void]>([
    [
      'the view follows them',
      ({ things }) => things[0]?.traits.push({ type: 'cameraTarget', on: true, settings: {} }),
    ],
    [
      'nobody steers them',
      ({ things }) => Object.assign(things[0]?.traits[0]?.settings ?? {}, { controlledBy: 'rules' }),
    ],
    [
      'the other one that they steer is there',
      ({ scenes: [scene] }) => {
        const [copy] = scene?.copies ?? []
        const rests = { topDownMover: { settings: { topSpeed: 0 } } }
        if (copy) scene?.copies.push({ ...copy, id: 'c_b', x: 100, traits: rests })
      },
    ],
    [
      'they are on a layer that stays on the screen',
      ({ scenes: [scene] }) => Object.assign(scene?.layers[0] ?? {}, { fixed: true }),
    ],
    [
      'the view follows somebody else, on purpose',
      ({ scenes: [scene], things }) => {
        const target = { type: 'cameraTarget' as const, on: true, settings: {} }
        const [hero] = things
        if (hero) things.push({ ...hero, id: 't_friend', name: 'Friend', traits: [target] })
        const [copy] = scene?.copies ?? []
        if (copy) scene?.copies.push({ ...copy, id: 'c_friend', thing: 't_friend', x: 320 })
      },
    ],
    [
      'their layer moves at its own pace',
      ({ scenes: [scene] }) => Object.assign(scene?.layers[0] ?? {}, { parallax: { x: 0.5, y: 1 } }),
    ],
    [
      'they have left the scene, where no view would help',
      ({ scenes: [scene], things }) => {
        Object.assign(scene ?? {}, { width: 700 })
        Object.assign(things[0]?.traits[0]?.settings ?? {}, { keepInside: false })
      },
    ],
  ])('is not told when %s', async (_, change) => {
    const it = await walking(change)
    await it.tick(200)
    expect(it.lost()).toBeNull()
  })
})

describe('a game in the frame', () => {
  it('loads, starts and tells what happened, each step once', async () => {
    const it = await playing()
    expect(it.loaded).toMatchObject({ ok: true, gives: { ok: true } })
    expect(await it.start()).toMatchObject({ ok: true, gives: null })
    expect(it.states()).toEqual([{ kind: 'state', run: 1, running: true, why: null, rule: null, code: null }])
    await it.tick(40)
    await it.ask({ ask: 'pause' })
    const steps = it.reports().flatMap(({ trace }) => trace)
    expect(steps.map(({ step }) => step)).toEqual(Array.from({ length: 40 }, (_, i) => i))
    expect(steps[3]?.rules).toEqual([{ rule: 'r_always', fired: true, picked: [], failed: null }])
    expect(steps[30]?.rules.map((each) => each.rule)).toEqual(['r_always', 'r_five'])
    expect(it.reports().at(-1)).toMatchObject({ run: 1, step: 39, scene: it.project.firstScene })
    expect(it.reports().at(-1)?.values.v_score).toBe(40)
    expect(it.reports().at(-1)?.copies).toBe(it.bed.runtime.inspect().copies.length)
  })
  it('tells at most ten times a second', async () => {
    const it = await playing()
    await it.start()
    await it.tick(120)
    expect(it.reports().length).toBeGreaterThan(15)
    expect(it.reports().length).toBeLessThanOrEqual(21)
  })
  const over = rule(
    'r_over',
    [when('x_8', 'value.compare', { left: { f: '[v_score]' }, op: '=', right: 9 })],
    [act('x_9', 'game.end', { result: 'lost', words: { f: 'pad(1, 90) & pad(1, 90) & pad(1, 90)' } })],
  )
  it('tells at once that it has ended, with everything up to its last step', async () => {
    const it = await playing([always, over])
    await it.start()
    await it.tick(60)
    const told = () => it.sent.flatMap((each) => (each.kind === 'ended' ? [each] : []))
    const words = `${('0'.repeat(89) + '1').repeat(3).slice(0, 199)}…`
    const end = { result: 'lost', words, score: { name: 'Score', text: '9' } }
    expect(told()).toEqual([{ kind: 'ended', run: 1, end }])
    expect(it.reports().at(-1)).toMatchObject({ step: 8, values: { v_score: 9 } })
    expect(it.reports().flatMap(({ trace }) => trace)).toHaveLength(9)
    await it.start({ run: 2 })
    expect(told().at(-1)).toEqual({ kind: 'ended', run: 2, end: null })
    // At the usual pace again, not in every step.
    const reports = it.reports().length
    await it.tick(5)
    expect(it.reports()).toHaveLength(reports + 1)
    await it.start({ run: 3 })
    // An editor that is behind gets the last report when it is ready.
    const count = it.reports().length
    it.stopAcknowledging()
    await it.tick(60)
    expect(it.reports()).toHaveLength(count + 1)
    expect(it.reports().at(-1)?.step).toBeLessThan(8)
    it.seen(it.reports().at(-1)?.report ?? 0)
    expect(it.reports().at(-1)?.step).toBe(8)
  })
  it('waits for a slow editor, and then leaves nothing out', async () => {
    const it = await playing()
    await it.start()
    it.stopAcknowledging()
    await it.tick(100)
    expect(it.reports()).toHaveLength(1)
    it.seen(1)
    await it.tick(1)
    expect(it.reports()).toHaveLength(2)
    expect(it.reports()[1]?.trace).toHaveLength(100)
    await it.ask({ ask: 'pause' })
    expect(it.reports()).toHaveLength(2)
    it.seen(2)
    expect(it.reports()).toHaveLength(3)
  })
  it('says why it paused', async () => {
    const it = await playing()
    await it.start()
    await it.tick()
    await it.ask({ ask: 'pause' })
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'asked' })
    await it.ask({ ask: 'resume' })
    expect(it.states().at(-1)).toMatchObject({ running: true, why: null })
    it.bed.hide()
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'hidden' })
    it.player.shown()
    expect(it.states().at(-1)).toMatchObject({ running: true })
    await it.ask({ ask: 'pause' })
    it.player.shown()
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'asked' })
  })
  it('steps while paused, and refuses otherwise', async () => {
    const it = await playing()
    await it.start({ paused: true })
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'asked' })
    const before = it.reports().length
    await it.ask({ ask: 'step', count: 1 })
    expect(it.reports()).toHaveLength(before + 1)
    expect(it.reports().at(-1)).toMatchObject({ step: 0, trace: [{ step: 0 }] })
    await it.ask({ ask: 'resume' })
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(await it.ask({ ask: 'step', count: 1 })).toMatchObject({ ok: false, why: expect.any(String) })
  })
  it('starts again from nothing', async () => {
    const it = await playing()
    await it.start()
    await it.tick(20)
    await it.start({ run: 2 })
    await it.tick(1)
    expect(it.reports().at(-1)).toMatchObject({
      run: 2,
      step: 0,
      trace: [{ step: 0 }],
      values: { v_score: 1 },
    })
  })
  it('says which files are missing, and takes them later', async () => {
    const it = await playing([], (project) => {
      project.assets = project.assets.slice(0, 1)
    })
    const names = it.project.assets.map(({ id }) => id)
    expect(names.length).toBe(1)
    expect(it.loaded).toMatchObject({ gives: { missing: names } })
    const again = await it.ask({
      ask: 'load',
      project: it.project,
      files: names.map((id) => [id, new Blob()]),
    })
    expect(again).toMatchObject({ gives: { ok: true, missing: [] } })
  })
  it('refuses a document that cannot be played', async () => {
    const it = await playing()
    expect(await it.ask({ ask: 'load', project: { format: 1 }, files: [] })).toMatchObject({
      ...{ ok: true, gives: { ok: false, missing: [] } },
    })
  })
})

describe('a rule', () => {
  it('that did not fire says why, at once also while paused, and is not counted twice', async () => {
    const it = await playing([
      always,
      { ...atFive, when: [when('x_2', 'value.compare', { left: { f: '[v_score]' }, op: '>=', right: 500 })] },
    ])
    await it.start()
    await it.tick(12)
    expect(it.reports().flatMap(({ trace }) => trace.flatMap(({ rules }) => rules))).not.toContainEqual(
      expect.objectContaining({ rule: 'r_five' }),
    )
    await it.ask({ ask: 'pause' })
    const before = it.reports().length
    await it.ask({ ask: 'explain', rule: 'r_five' })
    expect(it.reports()).toHaveLength(before + 1)
    expect(it.reports().at(-1)?.trace).toEqual([
      {
        ...{ step: 11, scene: it.project.firstScene },
        rules: [
          {
            ...{ rule: 'r_five', fired: false, picked: [] },
            failed: { step: 'x_2', values: { left: 12, right: 500 }, count: 0 },
          },
        ],
      },
    ])
    await it.ask({ ask: 'explain', rule: null })
    expect(it.reports()).toHaveLength(before + 1)
    await it.ask({ ask: 'explain', rule: 'r_always' })
    expect(it.reports().at(-1)?.trace).toEqual([{ step: 11, scene: it.project.firstScene, rules: [] }])
  })
  // An honest game that is refused is thrown out as a hostile one.
  it.each([
    ['tiny-moth-supper', moth],
    ['flat-room', flat],
    ['iso-yard', iso],
  ])('of a real game can be explained, each one: %s', async (_, doc) => {
    const it = await playing([], undefined, structuredClone(doc) as unknown as ProjectDoc)
    await it.start()
    await it.tick(3)
    await it.ask({ ask: 'pause' })
    for (const { rule } of allRules(it.project)) {
      const { length } = it.reports()
      await it.ask({ ask: 'explain', rule: rule.id })
      expect(it.reports()).toHaveLength(length + 1)
    }
  })
  it('that needs another of its kind can be explained', async () => {
    const pair = { a: { ref: 't_crab' }, b: { ref: 't_crab', as: 'other' as const } }
    const it = await playing([rule('r_two', [when('x_7', 'copy.isTouching', pair)], [add('x_8', 1)])])
    await it.start()
    await it.tick(2)
    await it.ask({ ask: 'pause' })
    await it.ask({ ask: 'explain', rule: 'r_two' })
    expect(it.reports().at(-1)?.trace[0]?.rules[0]?.failed?.values).toMatchObject({ 't_crab~other': 2 })
  })
  it('can pause the game when it fires, once', async () => {
    const it = await playing()
    await it.start()
    await it.ask({ ask: 'pauseWhen', rule: 'r_five' })
    await it.tick(30)
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'rule', rule: 'r_five' })
    // Told at once, with the step in which it fired.
    expect(it.reports().at(-1)?.trace.at(-1)?.rules).toContainEqual(
      expect.objectContaining({ rule: 'r_five', fired: true }),
    )
    const { step } = it.bed.runtime.inspect()
    expect(step).toBeLessThan(6)
    await it.ask({ ask: 'resume' })
    await it.tick(10)
    expect(it.bed.runtime.inspect().step).toBe(step + 10)
  })
})

describe('a game that runs away', () => {
  const loop = (id: string) => rule(id, [], [add(`x_${id}`, 1)], { loop: { kind: 'repeat', times: 1e9 } })
  it('pauses in that very step and names the rule, once for each rule in a run', async () => {
    const it = await playing([loop('r_mad'), loop('r_wild')])
    await it.start()
    await it.tick(5)
    const [first] = it.states().filter(({ running }) => !running)
    expect(first).toMatchObject({ why: 'runaway', rule: 'r_mad', code: 'runaway.loops' })
    expect(it.reports().at(-1)).toMatchObject({ step: 0 })
    expect(it.reports().at(-1)?.troubles).toContainEqual({ code: 'runaway.loops', rule: 'r_mad' })
    // Told, and so not told again.
    await it.ask({ ask: 'explain', rule: 'r_mad' })
    expect(it.reports().at(-1)?.troubles).toEqual([])
    await it.ask({ ask: 'resume' })
    await it.tick(5)
    // The second was blamed in the same step, so it is not a trap either.
    const pauses = () => it.states().filter(({ running }) => !running).length
    const { length } = it.states()
    expect(pauses()).toBeLessThanOrEqual(2)
    expect(it.states().at(-1)).toMatchObject({ running: true })
    expect(length).toBeGreaterThan(1)
    await it.start({ run: 2 })
    await it.tick(1)
    expect(it.states().at(-1)).toMatchObject({ run: 2, running: false, why: 'runaway' })
  })
  it('is stopped if its steps are so slow that the editor suffers', async () => {
    const it = await playing()
    await it.start()
    const spy = vi.spyOn(performance, 'now')
    let time = performance.now()
    // Each step takes 60 ms: the clock is read before and after.
    spy.mockImplementation(() => {
      time += 60
      return time
    })
    await it.tick(12)
    spy.mockRestore()
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'slow' })
  })
  it('a fault of our own is told', async () => {
    const it = await playing()
    await it.start()
    await it.tick()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    it.bed.break()
    await it.tick()
    vi.restoreAllMocks()
    expect(it.states().at(-1)).toMatchObject({ running: false, why: 'fault' })
  })
})

describe('what may be sent', () => {
  const steps = (count: number, rules: number): TraceStep[] =>
    Array.from({ length: count }, (_, step) => ({
      ...{ step, scene: 's_a' },
      rules: Array.from({ length: rules }, (_, i) => ({
        ...{ rule: `r_${i}`, fired: true, picked: ['x'], failed: null },
      })),
    })) as unknown as TraceStep[]
  it('leaves out the oldest steps', () => {
    const many = traceSince(steps(LIMITS.steps + 50, 1), null)
    expect([many.length, many.at(-1)?.step]).toEqual([LIMITS.steps, LIMITS.steps + 49])
    const full = traceSince(steps(500, 100), null)
    expect([full.length, full.at(-1)?.step]).toEqual([LIMITS.entries / 100, 499])
  })
  it('tells of actions that found nobody, and counts them', () => {
    const nobody = Array.from({ length: 99 }, (_, i) => ({
      step: `x_${i}`,
      who: 't_star',
      why: 'none' as const,
    }))
    const some = steps(500, 1).map((step) => ({
      ...step,
      rules: step.rules.map((entry) => ({ ...entry, nobody })),
    }))
    const told = traceSince(some, null)
    expect(told[0]?.rules[0]?.nobody).toEqual(nobody)
    expect(told).toHaveLength(LIMITS.entries / 100)
  })
  it('tells why the last of a Thing went, and when a scene began', () => {
    const [first, second] = steps(2, 0) as [TraceStep, TraceStep]
    const gone = [{ thing: 't_star', why: 'outside' as const }]
    const some = [
      { ...first, anew: true as const },
      { ...second, gone },
    ]
    expect(traceSince(some, null)).toEqual(some)
  })
  it('long texts are cut, and saved ones are whole', async () => {
    const long = 'x'.repeat(900)
    const it = await playing([], (project) => {
      project.values.push({ id: 'v_text', name: 'Text', type: 'text', start: long })
    })
    await it.start({ paused: true })
    expect(it.reports()[0]?.values.v_text).toHaveLength(LIMITS.shown)
  })
  it('questions are dealt with one after another', async () => {
    const it = await playing()
    const { project } = it
    // Sent together, as an editor in a hurry does: start has to wait for load.
    const slow = it.ask({ ask: 'load', project, files: [] })
    const fast = it.start()
    await Promise.all([slow, fast])
    const answers = it.sent.flatMap((each) => (each.kind === 'answer' ? [each] : []))
    expect(answers.map(({ n, ok }) => [n, ok])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ])
  })
})
describe('the rest', () => {
  it('keeps saved Values until they are told, and says each trouble once', async () => {
    const best = act('x_b', 'value.add', { value: { value: 'v_best' }, amount: 1 })
    const it = await playing([rule('r_best', [], [best])], (project) => {
      project.values.push({ id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true })
    })
    await it.start({ saved: { v_best: 41 } })
    await it.tick(30)
    await it.ask({ ask: 'pause' })
    const told = it.reports().flatMap(({ saved }) => (saved ? [saved] : []))
    expect(told[0]).toEqual({ v_best: 42 })
    expect(told.at(-1)).toEqual({ v_best: 71 })
    const { length } = it.reports()
    await it.ask({ ask: 'explain', rule: 'r_best' })
    expect(it.reports()[length]?.saved).toBeNull()
  })
  it('takes an edit, and explains its new rules', async () => {
    const it = await playing()
    await it.start()
    await it.tick()
    const [scene] = it.project.scenes
    const next = structuredClone(it.project)
    const never = rule(
      'r_new',
      [when('x_9', 'value.compare', { left: 1, op: '=', right: 2 })],
      [add('x_8', 1)],
    )
    next.scenes[0]?.rules.items.push(never)
    expect(await it.ask({ ask: 'edit', project: next, files: [] })).toMatchObject({
      gives: { ok: true, needsRestart: false },
    })
    await it.ask({ ask: 'explain', rule: 'r_new' })
    await it.tick(20)
    expect(it.reports().at(-1)?.trace.at(-1)?.rules).toContainEqual(
      expect.objectContaining({
        rule: 'r_new',
        fired: false,
        failed: expect.objectContaining({ step: 'x_9' }),
      }),
    )
    const moved = structuredClone(next)
    const copy = moved.scenes[0]?.copies[0]
    if (copy) copy.x += 10
    expect(await it.ask({ ask: 'edit', project: moved, files: [] })).toMatchObject({
      gives: { needsRestart: true },
    })
    expect(scene).toBeDefined()
  })
  it('passes on that sound waits', async () => {
    const it = await playing()
    it.bed.blockSound(true)
    expect(it.sent.at(-1)).toEqual({ kind: 'sound', blocked: true })
  })
})
