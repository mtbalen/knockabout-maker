// The end of a game, `game.end`: spec 02 section 10 and spec 03 section 11.
import type { ProjectDoc, Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../model/src/testing.ts'
import type { EndInfo } from './api.ts'
import type { AudioOutput } from './presenter/audio/index.ts'
import type { ClockHandlers } from './presenter/input/index.ts'
import { createEffects } from './presenter/render/effects.ts'
import type { GamePicture } from './presenter/render/index.ts'
import { makeRuntime } from './runtime.ts'
import { scenesNext } from './scene-uses.ts'
import { noInput, tidyFrame } from './sim/core/input.ts'
import { newGame, newWorld } from './sim/core/step.ts'

const add = (id: string, amount = 1) => act(id, 'value.add', { value: { value: 'v_score' }, amount })
/** Counts every step in Score, and ends the game in step 5. */
const counting = (...more: Rule[]): ProjectDoc =>
  beach([
    rule(
      'r_end',
      [when('x_1', 'value.compare', { left: { f: '[v_score]' }, op: '=', right: 5 })],
      [
        act('x_2', 'game.end', { result: 'won', words: { f: '"All " & [v_score]' } }),
        act('x_3', 'scene.restart'),
        act('x_4', 'timer.start', { name: 'late', seconds: 5 }),
      ],
    ),
    rule('r_count', [], [add('x_5')]),
    ...more,
  ])
const END: EndInfo = { result: 'won', words: 'All 5', score: { name: 'Score', text: '6' } }

async function playing(project = counting()) {
  const said: string[] = []
  const alphas: number[] = []
  let handlers: ClockHandlers | null = null
  let held = 0
  const nothing = () => {}
  const device = { load: async () => [], setPreferences: nothing, destroy: nothing }
  const runtime = makeRuntime({ canvas: {} as HTMLCanvasElement }, undefined, {
    createGamePicture: (): GamePicture => ({
      ...device,
      draw: (_, alpha) => void alphas.push(alpha),
      play: () => void said.push('play'),
      rest: () => void said.push('rest'),
      toView: (point) => point,
      speechAt: () => null,
    }),
    createInput: () => ({
      ...device,
      read() {
        said.push('read')
        return tidyFrame({ held })
      },
      setProject: nothing,
      setScene: nothing,
      release: () => void said.push('release'),
    }),
    createAudio: (): AudioOutput => ({
      ...device,
      play: () => void said.push('sound'),
      rest: () => void said.push('quiet'),
      ...{ resumeAt: nothing, pause: nothing, resume: nothing, stop: nothing, onBlocked: nothing },
    }),
    createClock(given) {
      handlers = given
      return { start: nothing, stop: nothing }
    },
  })
  const ends: (EndInfo | null)[] = []
  runtime.on('ended', (end) => ends.push(end))
  await runtime.load(project, { get: async () => new Blob() })
  return {
    ...{ runtime, said, alphas, ends },
    hold: (bits: number) => {
      held = bits
    },
    tick(steps: number) {
      for (let i = 0; i < steps; i++) {
        handlers?.step()
        handlers?.draw(0.25)
      }
    },
  }
}

describe('the end of a game', () => {
  it('finishes its step, and then everything stands still', async () => {
    const { runtime, ends, said, alphas, tick, hold } = await playing()
    const steps: number[] = []
    runtime.on('stepped', ({ step }) => steps.push(step))
    runtime.start({ seed: 1 })
    tick(5)
    expect([ends, runtime.inspect().ended]).toEqual([[], null])
    tick(1)
    // The rule after it still ran.
    expect(ends).toEqual([END])
    const end = runtime.inspect()
    expect(end).toMatchObject({ step: 5, sceneTime: 5 / 60, ended: END, projectValues: { v_score: 6 } })
    const hash = runtime.hash()
    expect(said.splice(0).slice(-4)).toEqual(['read', 'play', 'sound', 'release'])
    expect(alphas.splice(0)).toEqual([0.25, 0.25, 0.25, 0.25, 0.25, 1])
    hold(1)
    tick(400)
    expect(runtime.inspect()).toEqual(end)
    expect(end.timers).toEqual([{ name: 'late', seconds: 5 }])
    expect([runtime.hash(), steps, ends]).toEqual([hash, [0, 1, 2, 3, 4, 5], [END]])
    // No input is read. What was in the air may settle.
    expect([...new Set(said)]).toEqual(['rest', 'quiet'])
    expect([...new Set(alphas)]).toEqual([1])
    runtime.pause()
    runtime.step(3, { pressed: 1 })
    runtime.catchUp([noInput(), noInput()])
    expect(runtime.inspect()).toEqual(end)
  })
  it('is over with a new run, and with stop', async () => {
    const { runtime, ends, tick } = await playing()
    runtime.start({ seed: 1 })
    tick(9)
    runtime.restart()
    expect(ends).toEqual([END, null])
    expect(runtime.inspect().ended).toBeNull()
    tick(3)
    expect(runtime.inspect().step).toBe(2)
    runtime.restart()
    expect(ends).toHaveLength(2)
    tick(9)
    runtime.stop()
    expect(ends).toEqual([END, null, END, null])
  })
  it('changes the hash, goes into snapshots, and can be rewound', async () => {
    const { runtime, ends } = await playing()
    runtime.start({ seed: 1, paused: true })
    runtime.step(5)
    const [before, early] = [runtime.snapshot(), runtime.hash()]
    runtime.step(1)
    const [last, hash] = [runtime.snapshot(), runtime.hash()]
    runtime.restore(before)
    expect([runtime.inspect().ended, runtime.hash()]).toEqual([null, early])
    runtime.catchUp([noInput()])
    expect([runtime.inspect().ended, runtime.hash()]).toEqual([END, hash])
    runtime.restore(before)
    runtime.restore(last)
    expect([runtime.inspect().ended, runtime.hash()]).toEqual([END, hash])
    expect(ends).toEqual([END])
    runtime.restore(before)
    runtime.step(1)
    expect(ends).toEqual([END, END])
  })
  it('ends a recording, and its replay ends the same way', async () => {
    const { runtime, ends, tick } = await playing()
    runtime.startRecording()
    runtime.start({ seed: 1 })
    tick(30)
    const replay = runtime.stopRecording()
    expect(replay.steps).toBe(6)
    runtime.start({ replay })
    tick(30)
    expect([runtime.hash(), runtime.inspect().step]).toEqual([replay.finalHash, 5])
    expect(ends).toEqual([END, null, END])
  })
  it('two ends that say different things differ', async () => {
    const hashes = new Set<string>()
    for (const [result, words] of [
      ['won', 'A'],
      ['lost', 'A'],
      ['won', 'B'],
    ]) {
      const { runtime } = await playing(
        beach([rule('r_a', [], [act('x_a', 'game.end', { result, words } as never)])]),
      )
      runtime.start({ seed: 1, paused: true })
      runtime.step()
      hashes.add(runtime.hash())
    }
    expect(hashes.size).toBe(3)
  })
  it('a Pause pressed in the last step opens no menu', async () => {
    const project = beach([
      rule(
        'r_a',
        [when('x_1', 'input.pressed', { control: 'i_wait' })],
        [act('x_2', 'game.end', { result: 'lost' })],
      ),
    ])
    project.controls = [{ id: 'i_wait', name: 'Wait', player: 1, role: 'pause', keys: ['KeyP'], gamepad: [] }]
    const { runtime, ends, tick, hold } = await playing(project)
    const pauses: unknown[] = []
    runtime.on('pausePressed', (e) => pauses.push(e))
    runtime.start({ seed: 1 })
    tick(2)
    hold(1)
    tick(2)
    expect([ends.length, pauses]).toEqual([1, []])
  })
  it('waits with a live edit until the next run', async () => {
    const { runtime, tick } = await playing()
    runtime.start({ seed: 1 })
    tick(9)
    runtime.replaceProject({
      ...counting(),
      values: counting().values.map((v) => ({ ...v, name: `My ${v.name}` })),
    })
    tick(9)
    expect(runtime.inspect().ended).toEqual(END)
    runtime.restart()
    tick(9)
    // No Value is called Score any more.
    expect(runtime.inspect().ended).toEqual({ ...END, score: null })
  })
  it('finds the Score however its name is written, and shows it as a player reads it', async () => {
    const project = counting()
    for (const value of project.values)
      if (value.id === 'v_score') Object.assign(value, { name: ' SCORE ', start: 4.5 })
    const always = rule('r_now', [], [act('x_9', 'game.end', { result: 'neither' })])
    const { runtime, tick } = await playing({
      ...project,
      sharedRules: { items: [always] },
    } as never)
    runtime.start({ seed: 1 })
    tick(1)
    expect(runtime.inspect().ended).toEqual({
      ...{ result: 'neither', words: 'The end', score: { name: 'SCORE', text: '5.5' } },
    })
  })
})
it('the first scene is made ready for "Play again"', () => {
  const project = beach([])
  const [first] = project.scenes
  if (!first) throw new Error('no scene')
  const end = rule('r_a', [], [act('x_a', 'game.end', { result: 'won' })])
  const second = {
    ...first,
    id: 's_two',
    copies: [],
    values: [],
    layers: [],
    rules: { items: [end] },
  }
  project.scenes.push(second as never)
  const { index } = newGame(project)
  expect(scenesNext(index, index.scenes.get('s_two') as never)).toEqual([first.id])
})
it('what is in the air settles after the end', () => {
  const world = newWorld(newGame(beach()), { seed: 1 })
  world.step = 0
  const effects = createEffects()
  world.cues.push({ kind: 'shake', strength: 8, seconds: 1 })
  world.ghosts.push({ copy: { serial: 1 }, left: 4, total: 8 } as never)
  effects.play(world, false)
  effects.rest()
  effects.rest()
  expect(effects.remnants(world)).toMatchObject([{ share: 0.25 }])
  expect(effects.shake(0.5)).not.toEqual({ x: 0, y: 0 })
  effects.rest()
  effects.rest()
  expect(effects.remnants(world)).toEqual([])
  for (let i = 0; i < 60; i++) effects.rest()
  expect(effects.shake(1)).toEqual({ x: 0, y: 0 })
  effects.clear()
  effects.play(world, false)
  expect(effects.remnants(world)).toMatchObject([{ share: 0.5 }])
})
