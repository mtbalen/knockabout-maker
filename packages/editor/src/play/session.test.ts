// The whole of Play without a browser: the bench, both sides of the bridge, and the real runtime.
import { type Asset, type ProjectDoc, type Rule, type RuleId, validate } from '@knockabout/model'
import type { TraceStep } from '@knockabout/runtime'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { type Command, createBench } from '../state/index.ts'
import { deleteCopies, EXAMPLES, moveCopies, placeCopy, putRule, renameProject } from '../state/testing.ts'
import { createHost } from './host.ts'
import { createPlayLink, type Marks, type SavedGames } from './link.ts'
import { isThere, type Moments, ownValues, type PlayState, startPlay } from './session.ts'
import { type FakeFrame, fakeFrame, playerFrame, settle } from './testing.ts'
import { pauseWords, ruleName, timeWords, valuesShown } from './words.ts'

const add = (id: string, value: string, amount: number) => act(id, 'value.add', { value: { value }, amount })
const always = rule('r_always', [], [add('x_1', 'v_score', 1)])
const best = rule('r_best', [], [add('x_2', 'v_best', 1)])
const never = rule(
  'r_never',
  [when('x_3', 'value.compare', { left: { f: '[v_score]' }, op: '>=', right: 900 })],
  [add('x_4', 'v_score', 1)],
)

const dropScene: Command<{ id: string }> = {
  id: 'play.dropScene',
  label: () => 'delete a scene',
  run: (project, { id }) => ({ ...project, scenes: project.scenes.filter((scene) => scene.id !== id) }),
}

function fakeMarks() {
  const log: string[] = []
  const steps: TraceStep[] = []
  let phase: ReturnType<Marks['phase']> = null
  let asked: RuleId | null = null
  const marks: Marks = {
    phase: () => phase,
    asked: () => asked,
    ask(which) {
      asked = which
    },
    add: (more) => void steps.push(...more),
    setPhase(next) {
      phase = next
      log.push(`${next}`)
    },
    clear() {
      steps.length = 0
      log.push('clear')
    },
  }
  return { marks, log, steps }
}
async function play(
  options: {
    rules?: Rule[]
    games?: SavedGames
    change?(project: ProjectDoc): void
    frame?: FakeFrame
    blob?(asset: Asset): Promise<Blob | null>
    moments?: Moments
  } = {},
) {
  const doc = beach(options.rules ?? [always, best, never])
  doc.values.push({ id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true })
  options.change?.(doc)
  const checked = validate(doc)
  if (!checked.ok) throw new Error(JSON.stringify(checked.findings))
  const bench = createBench({ project: checked.project, commands: { ...EXAMPLES, play: [dropScene] } })
  const { marks, log, steps } = fakeMarks()
  const link = createPlayLink(bench, marks, options.games)
  const keys: string[] = []
  let seed = 100
  let frame = options.frame as FakeFrame
  let bed = null as unknown as ReturnType<typeof playerFrame>['bed']
  let time = 0
  let look = () => {}
  const begin = async () => {
    if (!options.frame) ({ frame, bed } = playerFrame())
    const session = startPlay({
      ...{ bench, link },
      blob: options.blob ?? (async () => new Blob(['x'])),
      open: (told) =>
        createHost(frame, {
          ...told,
          now: () => time,
          every(_, run) {
            look = run
            return () => {}
          },
        }),
      newSeed: () => ++seed,
      key: (key) => keys.push(key),
      ...(options.moments ? { moments: options.moments } : {}),
    })
    frame.load()
    frame.say({ kind: 'ready' })
    await settle()
    await settle()
    return session
  }
  const session = await begin()
  return {
    ...{ bench, link, marks, log, steps, keys, session, begin },
    frame: () => frame,
    bed: () => bed,
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        bed.tick()
        await settle()
      }
    },
    pass(ms: number) {
      time += ms
      look()
    },
    heard: (ask: string) => frame.heard.filter((each) => each.kind === 'ask' && each.ask === ask),
  }
}

describe('Play', () => {
  it('starts the scene on the bench, and tells the Rulebook what fired', async () => {
    const it = await play()
    expect(it.session.get()).toMatchObject({ phase: 'running', seed: 101, missing: 0 })
    expect(it.heard('start')).toMatchObject([{ run: 1, scene: 's_beach', seed: 101, paused: false }])
    expect(it.log).toEqual(['clear', 'playing'])
    await it.tick(13)
    expect(it.steps.length).toBeGreaterThan(5)
    expect(it.steps[0]?.rules.map((each) => each.rule)).toEqual(['r_always', 'r_best'])
    expect(it.session.get()).toMatchObject({ copies: 6, troubles: [] })
    expect(it.session.get().values.v_score).toBe(it.session.get().step + 1)
  })
  it('knows when the game has drawn its first picture', async () => {
    const it = await play()
    // It runs, but has not told of a step yet, so a still picture stands in its place.
    expect(it.session.get()).toMatchObject({ phase: 'running', drawn: false })
    expect(isThere(it.session.get())).toBe(false)
    await it.tick(1)
    expect(isThere(it.session.get())).toBe(true)
    expect(isThere({ drawn: false, phase: 'gone' })).toBe(true)
  })
  it('keeps where somebody stopped, and gives it back at the next visit', async () => {
    let kept: string | null = null
    const moments: Moments = {
      read: () => kept,
      write(text) {
        kept = text
      },
    }
    const it = await play({ moments })
    expect(it.heard('load')).toMatchObject([{ moment: null }])
    it.bed().hold({ pointers: [{ id: 1, state: 'down', x: 5, y: 5 }] })
    await it.tick(2)
    it.bed().hold({})
    it.bed().tick(400)
    await it.session.leave()
    expect(kept).toContain('"steps":402')
    it.session.stop()
    const session = await it.begin()
    expect(session.get()).toMatchObject({ phase: 'paused', why: 'card' })
    // From the card.
    it.frame().say({ kind: 'key', key: 'again' })
    await settle()
    await settle()
    expect(session.get().phase).toBe('running')
    expect(it.heard('start')).toHaveLength(2)
    // The old one stays until there is a new one.
    expect(kept).toContain('"steps":402')
  })
  it('lets nobody wait who leaves a game that does not answer', async () => {
    const it = await play({ moments: { read: () => null, write() {} } })
    it.frame().stuck = true
    const from = performance.now()
    await it.session.leave()
    expect(performance.now() - from).toBeLessThan(2000)
  })
  it('leaves the project and the bench as they were', async () => {
    const it = await play()
    const { committed } = it.bench.project.get()
    const view = it.bench.view.get()
    await it.tick(20)
    it.bench.view.set({
      selection: { kind: 'things', ids: ['t_crab'] },
      cameras: { s_beach: { zoom: 3, x: 1, y: 2 } },
    })
    it.session.stop()
    expect(it.bench.project.get().committed).toBe(committed)
    expect(it.bench.project.get().undo).toBeNull()
    expect(it.bench.view.get()).toMatchObject({
      scene: view.scene,
      selection: view.selection,
      layer: view.layer,
    })
    expect(it.frame().removed).toBe(true)
    expect(it.marks.phase()).toBeNull()
  })
  it('puts back the selection and the camera, but for what was deleted', async () => {
    const it = await play()
    it.session.stop()
    const selection = { kind: 'copies' as const, scene: 's_beach', ids: ['c_1', 'c_2'] }
    const cameras = { s_beach: { zoom: 2, x: 5, y: 6 } }
    it.bench.view.set({ selection, cameras })
    const again = await it.begin()
    it.bench.view.set({ selection: { kind: 'nothing' }, cameras: {} })
    again.stop()
    expect(it.bench.view.get()).toMatchObject({ selection, cameras })
    const third = await it.begin()
    it.bench.project.run(deleteCopies, { scene: 's_beach', ids: ['c_1'] })
    it.bench.view.set({ selection: { kind: 'nothing' } })
    third.stop()
    expect(it.bench.view.get().selection).toEqual({ ...selection, ids: ['c_2'] })
  })
  it('keeps the marks after stopping, until the next edit', async () => {
    const it = await play()
    await it.tick(10)
    it.bench.project.run(renameProject, { title: 'In play' })
    await settle()
    expect(it.steps.length).toBeGreaterThan(0)
    it.session.stop()
    expect(it.steps.length).toBeGreaterThan(0)
    it.bench.project.run(renameProject, { title: 'After' })
    expect(it.steps).toEqual([])
  })
  it('pauses, steps and goes on', async () => {
    const it = await play()
    await it.tick(3)
    it.session.pause()
    await settle()
    expect(it.session.get()).toMatchObject({ phase: 'paused', why: 'asked', step: 2 })
    expect(it.marks.phase()).toBe('paused')
    it.session.step()
    await settle()
    expect(it.session.get().step).toBe(3)
    expect(it.steps.map(({ step }) => step)).toEqual([0, 1, 2, 3])
    it.session.resume()
    await settle()
    expect(it.session.get()).toMatchObject({ phase: 'running', why: null })
  })
  it('restarts with the same seed, or a new one, and forgets the old run', async () => {
    const it = await play()
    await it.tick(20)
    it.session.restart()
    await settle()
    await it.tick(1)
    expect(it.heard('start').at(-1)).toMatchObject({ run: 2, seed: 101, paused: false })
    expect(it.session.get()).toMatchObject({ seed: 101, step: 0 })
    expect(it.steps.map(({ step }) => step)).toEqual([0])
    it.session.restart({ newSeed: true })
    await settle()
    expect(it.heard('start').at(-1)).toMatchObject({ run: 3, seed: 102 })
    // What the run before said late.
    it.frame().say({ kind: 'state', run: 2, running: false, why: 'fault', rule: null, code: null })
    expect(it.session.get().phase).toBe('running')
    it.session.pause()
    await settle()
    it.session.restart()
    await settle()
    expect(it.session.get()).toMatchObject({ phase: 'paused', step: -1 })
  })
  it('a restart right after an edit has the edit in it', async () => {
    const it = await play({ rules: [always] })
    await it.tick(3)
    it.bench.project.run(putRule, {
      scene: 's_beach',
      rule: { ...always, do: [add('x_1', 'v_score', 50)] },
    })
    it.session.restart()
    await settle()
    await settle()
    await it.tick(1)
    const order = it.frame().heard.flatMap((each) => (each.kind === 'ask' ? each.ask : []))
    expect(order.indexOf('edit')).toBeLessThan(order.lastIndexOf('start'))
    expect(it.session.get()).toMatchObject({ step: 0, restartFor: 0, values: { v_score: 50 } })
  })
  const end = rule(
    'r_end',
    [when('x_8', 'value.compare', { left: { f: '[v_score]' }, op: '=', right: 9 })],
    [act('x_9', 'game.end', { result: 'won' })],
  )
  it('says that the game has ended, and "Play again" restarts it as Restart does', async () => {
    const it = await play({ rules: [always, best, end] })
    it.frame().say({ kind: 'key', key: 'again' })
    await settle()
    expect(it.heard('start')).toHaveLength(1)
    await it.tick(40)
    const ended = { result: 'won', words: 'You win!', score: { name: 'Score', text: '9' } }
    expect(it.session.get()).toMatchObject({ phase: 'running', step: 8, ended })
    expect(it.steps).toHaveLength(9)
    // It has nothing to tell any more, and that is no fault.
    it.pass(9000)
    expect(it.session.get().silent).toBe(false)
    it.frame().say({ kind: 'key', key: 'again' })
    await settle()
    expect(it.heard('start').at(-1)).toMatchObject({ run: 2, seed: 101, paused: false, saved: { v_best: 9 } })
    expect(it.session.get()).toMatchObject({ phase: 'running', ended: null })
    expect(it.keys).toEqual([])
    await it.tick(3)
    it.pass(9000)
    expect(it.session.get().silent).toBe(true)
  })
  it('plays again also after single steps, and an edit after the end waits for that', async () => {
    const it = await play({ rules: [always, end] })
    it.session.pause()
    await settle()
    for (let i = 0; i < 12; i++) it.session.step()
    await settle()
    await settle()
    expect(it.session.get()).toMatchObject({
      phase: 'paused',
      why: 'asked',
      step: 8,
      ended: { result: 'won' },
    })
    it.bench.project.run(renameProject, { title: 'Another' })
    await settle()
    expect(it.session.get()).toMatchObject({ waiting: 0, restartFor: 1 })
    it.frame().say({ kind: 'key', key: 'again' })
    await settle()
    expect(it.session.get()).toMatchObject({ phase: 'running', ended: null, restartFor: 0 })
  })
  it('explains the rule that is asked about, before Play and during it', async () => {
    const it = await play()
    await it.tick(2)
    it.link.rulebook.play.ask('r_never')
    await settle()
    await it.tick(8)
    const why = () => it.steps.at(-1)?.rules.find((each) => each.rule === 'r_never')
    expect(why()).toMatchObject({ fired: false, failed: { step: 'x_3' } })
    const asked = () => it.heard('explain').filter((each) => JSON.stringify(each).includes('r_never'))
    expect(asked()).toHaveLength(1)
    it.link.rulebook.play.ask('r_never')
    expect(asked()).toHaveLength(1)
    it.session.stop()
    await it.begin()
    await it.tick(1)
    expect(why()).toMatchObject({ fired: false })
  })
  it('pauses when a rule fires', async () => {
    const it = await play()
    it.link.rulebook.pauseWhen('r_always')
    await settle()
    await it.tick(2)
    expect(it.session.get()).toMatchObject({ phase: 'paused', why: 'rule', rule: 'r_always' })
    expect(pauseWords(it.session.get(), it.bench.project.get().committed)).toBe(
      'Paused, because Rule 1 fired.',
    )
  })
  it('passes on keys and that sound waits', async () => {
    const it = await play()
    it.frame().say({ kind: 'key', key: 'out' })
    it.bed().blockSound(true)
    expect(it.keys).toEqual(['out'])
    expect(it.session.get().soundBlocked).toBe(true)
  })
  it('says when nothing answers', async () => {
    const it = await play()
    it.frame().stuck = true
    it.session.pause()
    it.pass(2500)
    expect(it.session.get()).toMatchObject({ silent: true })
  })
})

describe('an edit during Play', () => {
  it('takes effect at the next step', async () => {
    const it = await play()
    await it.tick(3)
    it.bench.project.run(putRule, { scene: 's_beach', rule: { ...always, do: [add('x_1', 'v_score', 100)] } })
    await settle()
    await it.tick(12)
    expect(it.session.get().values.v_score).toBeGreaterThan(500)
    expect(it.session.get()).toMatchObject({ restartFor: 0, waiting: 0 })
  })
  it('waits while the game is paused, and says so', async () => {
    const it = await play()
    await it.tick(3)
    it.session.pause()
    await settle()
    for (const amount of [10, 20])
      it.bench.project.run(putRule, {
        scene: 's_beach',
        rule: { ...always, do: [add('x_1', 'v_score', amount)] },
      })
    await settle()
    await settle()
    expect(it.session.get().waiting).toBe(2)
    it.link.rulebook.play.ask('r_never')
    await settle()
    expect(it.session.get().waiting).toBe(2)
    it.session.step()
    await settle()
    expect(it.session.get().waiting).toBe(0)
  })
  it('of where things start needs a restart, which counts them', async () => {
    const it = await play()
    await it.tick(3)
    it.bench.project.run(moveCopies, { scene: 's_beach', ids: ['c_1'], dx: 5, dy: 0 })
    it.bench.project.run(placeCopy, {
      ...{ scene: 's_beach', copy: { id: 'c_new', thing: 't_crab', layer: 'l_main', x: 5, y: 5 } },
    })
    await settle()
    await settle()
    expect(it.session.get().restartFor).toBe(2)
    it.session.restart()
    await settle()
    await it.tick(1)
    expect(it.session.get()).toMatchObject({ restartFor: 0, copies: 7 })
  })
  it('that deletes the scene restarts in the first, and Stop goes there', async () => {
    const it = await play({
      change(project) {
        const [scene] = project.scenes
        if (scene)
          project.scenes.push({ ...structuredClone(scene), id: 's_two', name: 'Two', values: [], copies: [] })
      },
    })
    it.session.stop()
    it.bench.view.set({ scene: 's_two' })
    const again = await it.begin()
    expect(it.heard('start').at(-1)).toMatchObject({ scene: 's_two' })
    it.bench.project.run(dropScene, { id: 's_two' })
    await settle()
    again.restart()
    await settle()
    expect(it.heard('start').at(-1)).toMatchObject({ scene: 's_beach' })
    again.stop()
    expect(it.bench.view.get().scene).toBe('s_beach')
  })
  it('sends each file once', async () => {
    const asked: string[] = []
    const it = await play({
      async blob({ id }) {
        asked.push(id)
        return new Blob(['x'])
      },
    })
    it.bench.project.run(renameProject, { title: 'Again' })
    await settle()
    expect(asked).toEqual(['a_all'])
    expect(it.heard('edit')).toMatchObject([{ files: [] }])
  })
})

describe('saved Values', () => {
  const store = (first: Record<string, number | string>) => {
    const written: unknown[] = []
    const games: SavedGames = {
      read: async () => first,
      write: async (values) => void written.push(values),
    }
    return { games, written }
  }
  it('are given to the game, and kept as it changes them', async () => {
    const { games, written } = store({ v_best: 40, v_score: 9, v_gone: 1 })
    const it = await play({ games })
    const [start] = it.heard('start') as { saved?: unknown }[]
    expect(start?.saved).toEqual({ v_best: 40 })
    await it.tick(10)
    expect(it.session.get().values.v_best).toBeGreaterThan(40)
    expect(written.at(-1)).toEqual({ v_best: it.session.get().values.v_best })
    it.session.restart()
    await settle()
    expect(it.heard('start').at(-1)).toMatchObject({ saved: { v_best: it.link.saved().v_best } })
  })
  it('of the wrong kind, or of nobody, are dropped', () => {
    const project = beach()
    project.values.push({ id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true })
    expect(ownValues(project, { v_best: 'x', v_score: 3, v_other: 1 })).toEqual({})
    expect(ownValues(project, { v_best: 3 })).toEqual({ v_best: 3 })
  })
})

describe('a game that must go', () => {
  it('says something odd', async () => {
    const it = await play()
    await it.tick(3)
    const { committed } = it.bench.project.get()
    it.frame().say({ kind: 'report', step: 'x' })
    expect(it.session.get()).toMatchObject({ phase: 'gone', why: 'odd' })
    expect(it.frame().removed).toBe(true)
    expect(it.marks.phase()).toBeNull()
    it.session.restart()
    it.session.resume()
    await settle()
    expect(it.session.get().phase).toBe('gone')
    expect(it.bench.project.get().committed).toBe(committed)
    it.session.stop()
  })
  it('tells each trouble once', async () => {
    const it = await play()
    const report = {
      kind: 'report',
      run: 1,
      step: 1,
      scene: 's_beach',
      copies: 1,
      values: {},
      trace: [],
      saved: null,
      lost: null,
    }
    for (const n of [1, 2])
      it.frame().say({ ...report, report: n, troubles: [{ code: 'ruleFailed', rule: 'r_best' }] })
    expect(it.session.get().troubles).toEqual([{ code: 'ruleFailed', rule: 'r_best' }])
  })
  it('cannot load', async () => {
    const frame: FakeFrame = fakeFrame((message) => {
      if (message.kind === 'ask')
        frame.say({ kind: 'answer', n: message.n, ok: false, why: 'No graphics card' })
    })
    const it = await play({ frame })
    expect(it.session.get()).toMatchObject({ phase: 'gone', why: 'failed' })
    expect(frame.removed).toBe(true)
  })
  it('runs away: it pauses and the rule is named', async () => {
    const loop = rule('r_mad', [], [add('x_9', 'v_score', 1)], { loop: { kind: 'repeat', times: 1e9 } })
    const it = await play({ rules: [always, loop] })
    await it.tick(2)
    const state = it.session.get()
    expect(state).toMatchObject({ phase: 'paused', why: 'runaway', rule: 'r_mad' })
    expect(pauseWords(state, it.bench.project.get().committed)).toBe(
      'Paused: Rule 2 repeated too many times in one step. Change it, then carry on.',
    )
    it.session.resume()
    await settle()
    await it.tick(2)
    expect(it.session.get().phase).toBe('running')
  })
})

describe('words', () => {
  it('count rules as the Rulebook does', () => {
    const nested = { ...never, id: 'r_in' }
    const project = beach([{ ...always, rules: [nested] }, best])
    project.scenes[0]?.rules.items.splice(1, 0, { kind: 'section', id: 'r_s', name: 'S', items: [never] })
    expect(['r_always', 'r_in', 'r_never', 'r_best', 'r_none'].map((id) => ruleName(project, id))).toEqual([
      ...['Rule 1', 'Rule 1', 'Rule 2', 'Rule 3', 'A rule'],
    ])
  })
  it('say what ran away, also when no rule is to blame', () => {
    const said = (code: string, rule: string | null = null) =>
      pauseWords({ why: 'runaway', code, rule } as PlayState, beach([always]))
    expect(said('runaway.copies', 'r_always')).toBe(
      'Paused: Rule 1 made too many Copies. Change it, then carry on.',
    )
    expect(said('runaway.copies')).toBe('Paused: the game made too many Copies.')
    expect(said('runaway.pairs')).toMatch(/^Paused: too many Copies touch/)
  })
  it('tell the time and the Values', () => {
    expect([-1, 0, 852, 3600, 36_001].map(timeWords)).toEqual([
      '0:00.00',
      '0:00.00',
      '0:14.20',
      '1:00.00',
      '10:00.01',
    ])
    const project = beach()
    expect(valuesShown(project, { v_tide: 1.23456, v_score: 10, v_open: true, v_x: 1 })).toEqual([
      { id: 'v_score', name: 'Score', value: '10' },
      { id: 'v_tide', name: 'Tide', value: '1.23' },
    ])
  })
})
