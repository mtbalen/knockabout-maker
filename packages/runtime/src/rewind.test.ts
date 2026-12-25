// What Rewind (spec 07 section 2) needs from the public runtime, shown by the smallest possible history.
import { describe, expect, it } from 'vitest'
import { corePhases, exercisePhases } from '../../../tests/replays/exerciser.ts'
import { madeUpInput, noAssets, open, SCENARIOS } from '../../../tests/replays/scenarios.ts'
import { beach } from '../../model/src/testing.ts'
import type { Runtime, StateSnapshot } from './index.ts'
import { makeRuntime } from './runtime.ts'
import type { InputFrame } from './sim/core/input.ts'
import { tidyFrame } from './sim/core/input.ts'
import { addFrame, cutLog, framesOf, newLog, toReplay } from './sim/core/replay.ts'
import { roadAfter, roadFrom, roadOfLog, roadsOfReplay } from './sim/core/road.ts'

const yard = structuredClone(SCENARIOS.find(({ name }) => name === 'isometric yard, exercised')!.project)

/** Snapshots every 15 steps and all input, from the public runtime alone. */
function remember(runtime: Runtime) {
  const snapshots: StateSnapshot[] = [runtime.snapshot()]
  const inputs: InputFrame[] = []
  const hashes: string[] = []
  runtime.on('stepped', ({ step, input }) => {
    inputs[step] = input
    hashes[step] = runtime.hash()
    if (step % 15 === 14) snapshots.push(runtime.snapshot())
  })
  return {
    hashes,
    inputs,
    /** Takes a second runtime to a step. */
    show(second: Runtime, step: number) {
      const from = snapshots.findLast((snapshot) => snapshot.step <= step) as StateSnapshot
      second.restore(from)
      second.catchUp(inputs.slice(from.step + 1, step + 1))
    },
  }
}
const pair = async (seed = 4, project = yard) => {
  const [real, second] = [await open(project, exercisePhases), await open(project, exercisePhases)]
  real.startRecording()
  real.start({ seed })
  second.start({ seed: 1, paused: true })
  const play = (from: number, to: number) => {
    for (const frame of madeUpInput(seed, 600).slice(from, to)) real.step(1, frame)
  }
  return { real, second, play, past: remember(real) }
}
/** Stops recording, plays it back, and returns how long it was. */
const lengthIfTrue = (runtime: Runtime) => {
  const replay = runtime.stopRecording()
  const said: string[] = []
  const off = runtime.on('diagnostic', ({ code }) => said.push(code))
  runtime.start({ replay })
  runtime.step(replay.steps)
  off()
  expect([runtime.hash(), said]).toEqual([replay.finalHash, []])
  return replay.steps
}

describe('Rewind on the public runtime', () => {
  it('shows any step again in a second runtime, and leaves the real one alone', async () => {
    const { real, second, play, past } = await pair()
    play(0, 200)
    const now = real.hash()
    for (const step of [0, 13, 14, 15, 46, 119, 120, 199, 3]) {
      past.show(second, step)
      expect([second.inspect().step, second.hash()]).toEqual([step, past.hashes[step]])
    }
    expect(real.hash()).toBe(now)
    expect(lengthIfTrue(real)).toBe(200)
  })
  it.each([0, 46, 59, 60, 61, 130, 199])(
    'plays on from step %d, and the recording stays true',
    async (step) => {
      const { real, second, play, past } = await pair()
      play(0, 200)
      past.show(second, step)
      real.restore(second.snapshot())
      expect(real.hash()).toBe(past.hashes[step])
      play(300, 390)
      expect(lengthIfTrue(real)).toBe(step + 1 + 90)
    },
  )
  it('goes back again and again', async () => {
    const { real, second, play, past } = await pair()
    play(0, 100)
    for (const [step, from] of [
      [70, 200],
      [90, 300],
      [20, 400],
    ] as const) {
      past.show(second, step)
      real.restore(second.snapshot())
      play(from, from + 45)
    }
    expect(lengthIfTrue(real)).toBe(21 + 45)
  })
  it('a second runtime that was given other input ends the recording where it was', async () => {
    const { real, second, play, past } = await pair()
    play(0, 100)
    past.show(second, 40)
    second.catchUp([tidyFrame({ held: 5 })])
    real.restore(second.snapshot())
    play(300, 330)
    expect(lengthIfTrue(real)).toBe(100)
  })
  it('so does a run that began differently, or a Copy moved by hand in it', async () => {
    for (const how of ['seed', 'move'] as const) {
      const { real, second, play, past } = await pair()
      play(0, 100)
      if (how === 'seed') {
        second.start({ seed: 5, paused: true })
        second.catchUp(past.inputs.slice(0, 41))
      } else {
        past.show(second, 39)
        second.placeCopy(1, { x: 9, y: 9 })
        second.catchUp(past.inputs.slice(40, 41))
      }
      expect(second.inspect().step).toBe(40)
      real.restore(second.snapshot())
      play(300, 330)
      expect(lengthIfTrue(real)).toBe(100)
    }
  })
  it('nor is an edit that was taken back the same as none', async () => {
    const { real, second, play, past } = await pair()
    play(0, 100)
    past.show(second, 38)
    for (const [i, project] of [{ ...yard, title: 'Other' }, yard].entries()) {
      second.replaceProject(project)
      second.catchUp(past.inputs.slice(39 + i, 40 + i))
    }
    real.restore(second.snapshot())
    play(300, 330)
    expect(lengthIfTrue(real)).toBe(100)
  })
  it('goes through a replay being watched, ahead of it too, and the replay goes on', async () => {
    const { real, second, play, past } = await pair()
    play(0, 200)
    const replay = real.stopRecording()
    past.show(second, 130)
    const ahead = second.snapshot()
    past.show(second, 20)
    const back = second.snapshot()
    real.start({ replay })
    real.step(50)
    for (const [there, left] of [
      [ahead, 69],
      [back, 179],
    ] as const) {
      real.restore(there)
      real.step(left)
      expect(real.hash()).toBe(replay.finalHash)
    }
    // Its own input wins over the replay's in a catch-up, and then the replay has been left.
    real.restore(back)
    real.catchUp([tidyFrame({ held: 1 })])
    real.step(30, { held: 2 })
    const seen: number[] = []
    real.on('stepped', ({ input }) => seen.push(input.held))
    real.step(1, { held: 3 })
    expect(seen).toEqual([3])
  })
  it('the input it is given holds answers, and is its own to keep', async () => {
    const runtime = await open(beach(), corePhases)
    runtime.startRecording()
    runtime.start({ seed: 1 })
    const seen: InputFrame[] = []
    runtime.on('stepped', ({ input }) => {
      seen.push(structuredClone(input))
      input.held = 99
      input.axes[0] = 99
    })
    runtime.replySpeech(2, 1)
    runtime.catchUp([tidyFrame({})]) // The answer waits for a step the player sees.
    runtime.step(2, { held: 1, pressed: 1 })
    expect(seen.map(({ held, pressed, reply }) => [held, pressed, reply])).toEqual([
      [1, 1, { box: 2, reply: 1 }],
      [1, 0, null],
    ])
    expect(runtime.stopRecording().changes).toEqual([
      [1, { held: 1, pressed: 1, reply: { box: 2, reply: 1 } }],
      [1, { pressed: 0, reply: null }],
    ])
  })
})

describe('roads', () => {
  it('are found again at every step of a recording, cut or not, and of its replay', () => {
    const start = { runtime: '0', project: 'p', seed: 1, scene: 's_a', saved: {} }
    const first = roadFrom(start)
    const log = newLog(start, first)
    const roads = [first]
    const record = (frames: InputFrame[]) => {
      for (const frame of frames) {
        roads.push(roadAfter(roads.at(-1) as string, frame))
        addFrame(log, frame, roads.at(-1) as string)
      }
    }
    const check = () => {
      const replayed = roadsOfReplay(first, framesOf(toReplay(log, '')))
      const all = [null, ...roads, null, null]
      const steps = all.map((_, i) => i - 2)
      expect(steps.map((step) => roadOfLog(log, step))).toEqual(all)
      expect(steps.toReversed().map(replayed)).toEqual(all.toReversed())
      expect(steps.map(replayed)).toEqual(all)
    }
    record(madeUpInput(1, 250))
    check()
    for (const cut of [181, 180, 179, 120, 0]) {
      cutLog(log, cut)
      roads.length = cut + 1
      check()
      record(madeUpInput(cut, 65))
      check()
      cutLog(log, cut)
      roads.length = cut + 1
    }
  })
})

describe('after a live edit', () => {
  it('of rules alone, a second runtime with the new project follows at once', async () => {
    const { real, play } = await pair()
    play(0, 20)
    const next = structuredClone(yard)
    next.title = 'Other'
    expect(real.replaceProject(next).needsSceneRestart).toBe(false)
    const edits: number[] = []
    real.on('edited', ({ step }) => edits.push(step))
    play(20, 30)
    expect(edits).toEqual([20])
    const second = await open(next, exercisePhases)
    second.start({ seed: 1, paused: true })
    second.restore(real.snapshot())
    expect(second.hash()).toBe(real.hash())
  })
  it('of the scene, it follows by making the same edit, in silence', async () => {
    const { real, second, play, past } = await pair()
    play(0, 20)
    const next = structuredClone(yard)
    next.scenes[0]?.copies.pop()
    const before = real.snapshot()
    expect(real.replaceProject(next).needsSceneRestart).toBe(true)
    play(20, 100) // The scene is entered again at step 81, which shows the edit in full.
    second.restore(before)
    second.replaceProject(next)
    const said: string[] = []
    second.on('edited', () => said.push('edited'))
    second.catchUp(past.inputs.slice(20, 95))
    expect([second.hash(), said]).toEqual([past.hashes[94], []])
    const there = second.snapshot()
    real.restore(there)
    real.catchUp(past.inputs.slice(95, 100))
    expect(real.hash()).toBe(past.hashes[99])
  })
})

it('a catch-up is silent: it draws once, tells the page nothing, and keeps the trace', async () => {
  const said: string[] = []
  const say = (what: string) => () => void said.push(what)
  const none = async () => []
  const nothing = () => {}
  const phases = () =>
    corePhases().map((phase) =>
      phase.name !== 'runRules'
        ? phase
        : {
            ...phase,
            run: (world: Parameters<typeof phase.run>[0]) => {
              world.savedChanged = true
              world.diagnostics.push({
                code: 'x',
                severity: 'error',
                rule: null,
                copy: null,
                step: world.step,
                count: 1,
              })
              world.speech.open =
                world.step === 2
                  ? { box: 7, speaker: 1, thing: 't_crab', text: 'Hm.', name: '', choices: [], waits: false }
                  : null
              if (world.step === 0) world.request = { kind: 'go', scene: 's_two' }
            },
          },
    )
  const runtime = makeRuntime({ canvas: {} as HTMLCanvasElement }, phases(), {
    createGamePicture: () => ({
      load: none,
      draw: say('draw'),
      play: say('play'),
      rest: nothing,
      setPreferences: nothing,
      toView: (p) => p,
      speechAt: () => null,
      destroy: nothing,
    }),
    createInput: () => ({
      read: () => tidyFrame({}),
      setProject: nothing,
      setScene: (scene) => void said.push(scene),
      setPreferences: nothing,
      release: nothing,
      destroy: nothing,
    }),
    createAudio: () => ({
      load: none,
      play: say('sound'),
      rest: nothing,
      resumeAt: nothing,
      setPreferences: nothing,
      pause: nothing,
      resume: nothing,
      stop: nothing,
      onBlocked: nothing,
      destroy: nothing,
    }),
    createClock: () => ({ start: nothing, stop: nothing }),
  })
  const project = beach()
  const [scene] = project.scenes
  if (!scene) throw new Error('no scene')
  project.scenes.push({
    ...scene,
    id: 's_two',
    values: [],
    copies: [],
    layers: scene.layers.map((l) => ({ ...l, id: 'l_two' })),
  })
  await runtime.load(project, noAssets)
  runtime.start({ seed: 1, paused: true })
  const first = runtime.snapshot()
  runtime.trace({ level: 'rules' })
  for (const event of [
    'sceneChanged',
    'diagnostic',
    'speech',
    'savedValuesChanged',
    'stepped',
    'runaway',
  ] as const)
    runtime.on(event, say(event))
  said.length = 0
  runtime.replySpeech(7, 1)
  runtime.catchUp(Array(3).fill(tidyFrame({})))
  expect(said).toEqual(['s_two', 'draw'])
  expect(runtime.readTrace(0).map(({ step }) => step)).toEqual([0, 1, 2])
  expect(runtime.inspect().speech).toMatchObject({ box: 7, text: 'Hm.', speaker: 'Crab' })
  // Touch buttons follow the scene in a restore as well.
  said.length = 0
  runtime.restore(first)
  expect(said).toEqual(['s_beach', 'draw'])
  // The same steps out loud, for comparison.
  said.length = 0
  runtime.step()
  expect(said).toEqual([
    'sceneChanged',
    's_beach',
    'diagnostic',
    'savedValuesChanged',
    'play',
    'sound',
    'stepped',
    'draw',
  ])
  runtime.resume()
  expect(() => runtime.catchUp([])).toThrow('paused')
})
