// What the picture, the controls and the host say to each other: highlight, Pause, and pressing a choice.
import type { ProjectDoc } from '@knockabout/model'
import { expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import type { AssetSource } from '../api.ts'
import { makeRuntime } from '../runtime.ts'
import type { SpeechReply } from '../sim/core/input.ts'
import type { ReadWorld } from '../sim/core/world.ts'
import { makeClock } from './input/clock.ts'
import { makeInput } from './input/index.ts'
import { fakeFrames, fakePage } from './input/testing.ts'

const AREA = { width: 400, height: 180, view: { x0: 40, y0: 0, x1: 360, y1: 180 } }
const nothing = () => {}
/** A picture whose first choice is drawn on the left, over the bar, and the second beside it. */
const CHOICES = [
  { x0: 10, x1: 90 },
  { x0: 90, x1: 200 },
]
async function playing(project: ProjectDoc, touchFirst = false) {
  const page = fakePage(AREA, touchFirst)
  const frames = fakeFrames()
  const seen: boolean[] = []
  const works: (number | undefined)[] = []
  const covered: number[] = []
  let drawn: ReadWorld['speech']['open'] = null
  const speechAt = ({ x, y }: { x: number; y: number }): SpeechReply | null => {
    if (!drawn || y < 120) return null
    const choice = CHOICES.findIndex(({ x0, x1 }) => x >= x0 && x < x1) + 1
    if (drawn.choices.length === 0) return { box: drawn.box, reply: 'continue' }
    return choice === 0 ? null : { box: drawn.box, reply: choice as 1 | 2 }
  }
  const runtime = makeRuntime({ canvas: page.canvas }, undefined, {
    createGamePicture: () => ({
      load: async () => [],
      draw(world, _, { highlight, work, covered: rects }) {
        seen.push(highlight)
        works.push(work)
        covered.push(rects?.length ?? 0)
        drawn = structuredClone(world.speech.open) as typeof drawn
      },
      play: nothing,
      rest: nothing,
      setPreferences: nothing,
      toView: ({ x, y }) => ({ x: (x - 40) * 2, y: y * 2 }),
      speechAt,
      destroy: nothing,
    }),
    createInput: (canvas, toView, speech, game) => makeInput(canvas, toView, page.page, speech, game),
    createAudio: () => ({
      load: async () => [],
      play: nothing,
      rest: nothing,
      resumeAt: nothing,
      setPreferences: nothing,
      pause: nothing,
      resume: nothing,
      stop: nothing,
      onBlocked: nothing,
      destroy: nothing,
    }),
    createClock: (handlers) => makeClock(handlers, frames.page),
  })
  const pauses: number[] = []
  runtime.on('pausePressed', ({ step }) => pauses.push(step))
  const loaded = await runtime.load(project, { get: async () => new Blob() } satisfies AssetSource)
  expect(loaded.ok ? [] : loaded).toEqual([])
  const steps = (count: number) => {
    for (let i = 0; i < count; i++) frames.frame(1000 / 60)
  }
  return { ...page, runtime, seen, works, covered, pauses, steps }
}
function withPause(): ProjectDoc {
  const project = beach()
  project.controls.push({
    id: 'i_stop',
    name: 'Pause',
    player: 1,
    role: 'pause',
    keys: ['KeyP'],
    gamepad: [],
  })
  return project
}

/** Buttons and a card that a rule listens to, left and low, where a finger steers. A press on a Button adds 1 to the score, on the card 10. */
function withButtons(): ProjectDoc {
  const project = beach([
    rule(
      'r_1',
      [when('x_1', 'button.pressed', { who: { ref: 't_bubble' } })],
      [act('x_11', 'value.add', { value: { value: 'v_score' }, amount: 1 })],
    ),
    rule(
      'r_2',
      [when('x_2', 'pointer.presses', { who: { ref: 'g_baddies' } })],
      [act('x_12', 'value.add', { value: { value: 'v_score' }, amount: 10 })],
    ),
    rule('r_3', [when('x_3', 'input.pressed', { control: 'i_fire' })], []),
    // So that there is a stick.
    ...['left', 'right', 'up', 'down'].map((way) =>
      rule(`r_${way}`, [when(`x_${way}`, 'input.held', { control: `i_${way}` })], []),
    ),
  ])
  for (const [way, code] of [
    ['left', 'KeyA'],
    ['right', 'KeyD'],
    ['up', 'KeyW'],
    ['down', 'KeyS'],
  ] as const)
    project.controls.push({ id: `i_${way}`, name: way, player: 1, role: way, keys: [code], gamepad: [] })
  const [bubble] = project.things
  if (bubble)
    Object.assign(bubble, {
      kind: 'button',
      text: { content: '', size: 12, colour: '#000000', align: 'left', width: 16, height: 16 },
    })
  const [scene] = project.scenes
  const place = (id: string, thing: string, x: number, y: number) => ({ id, thing, layer: 'l_main', x, y })
  if (scene)
    scene.copies = [
      place('c_1', 't_bubble', 60, 240),
      place('c_2', 't_bubble', 60, 300),
      place('c_3', 't_crab', 120, 240),
      place('c_4', 't_shield', 160, 240),
    ]
  return project
}
/** In CSS pixels, from the view. */
const css = (x: number, y: number) => ({ x: 40 + x / 2, y: y / 2 })

it('a finger that lands on what the game listens to presses it, and any other steers', async () => {
  const { runtime, steps, touch, shown } = await playing(withButtons(), true)
  runtime.start({ seed: 1 })
  steps(2)
  const tap = (x: number, y: number) => {
    touch('pointerdown', 1, css(x, y))
    steps(1)
    const stick = shown()?.state.stick !== null
    touch('pointerup', 1, css(x, y))
    steps(2)
    return [runtime.inspect().projectValues.v_score, stick]
  }
  expect([tap(60, 240), tap(120, 240), tap(160, 240), tap(60, 180)]).toEqual([
    [1, false],
    [11, false],
    [11, true],
    [11, true],
  ])
})
it('the highlight is seen from the first direction, and nothing is pressed through it before', async () => {
  const { runtime, steps, seen, key, mouse } = await playing(withButtons())
  runtime.startRecording()
  runtime.start({ seed: 1 })
  steps(2)
  const type = (code: string) => {
    key('keydown', code)
    steps(1)
    key('keyup', code)
    steps(2)
    const { projectValues, highlight } = { ...runtime.inspect(), highlight: seen.at(-1) }
    return [projectValues.v_score, highlight]
  }
  expect([type('Space'), type('KeyS'), type('Space'), type('KeyS'), type('Space')]).toEqual([
    [0, false],
    [0, true],
    [1, true],
    [1, true],
    [2, true],
  ])
  mouse('pointermove', { x: 100, y: 50 }, 0)
  steps(1)
  expect(seen.at(-1)).toBe(false)
  expect(type('Space')).toEqual([2, false])
  // What was seen is part of the recording.
  const wanted = runtime.hash()
  const replay = JSON.parse(JSON.stringify(runtime.stopRecording()))
  const again = makeRuntime({ headless: true })
  await again.load(withButtons(), { get: async () => new Blob() })
  again.start({ replay })
  again.step(replay.steps)
  expect(again.hash()).toBe(wanted)
})

it('steering in a scene without a highlight does not bring one up', async () => {
  const project = withButtons()
  const [scene] = project.scenes
  if (scene) scene.copies = scene.copies.filter(({ thing }) => thing !== 't_bubble')
  const { runtime, steps, seen, key } = await playing(project)
  runtime.start({ seed: 1 })
  steps(2)
  key('keydown', 'KeyS')
  steps(2)
  expect(seen.at(-1)).toBe(false)
})

it('Pause is told to the host, once for each press, and the game goes on', async () => {
  const { runtime, steps, pauses, key } = await playing(withPause())
  runtime.start({ seed: 1 })
  steps(3)
  key('keydown', 'KeyP')
  steps(3)
  key('keyup', 'KeyP')
  key('keydown', 'Space')
  steps(2)
  expect(pauses).toEqual([3])
  expect(runtime.inspect().step).toBe(7)
  // The host pauses, and the same key closes its menu. That press is not a new one.
  runtime.pause()
  key('keydown', 'KeyP')
  runtime.resume()
  steps(3)
  key('keyup', 'KeyP')
  steps(1)
  expect(pauses).toEqual([3])
  key('keydown', 'KeyP')
  steps(2)
  expect(pauses).toEqual([3, 12])
})
it('but not by a replay, and a handler may pause at once', async () => {
  const { runtime, steps, pauses, key } = await playing(withPause())
  runtime.startRecording()
  runtime.start({ seed: 1 })
  const off = runtime.on('pausePressed', () => runtime.pause())
  steps(2)
  key('keydown', 'KeyP')
  steps(2)
  expect([pauses, runtime.inspect().step]).toEqual([[2], 2])
  off()
  const replay = runtime.stopRecording()
  runtime.start({ replay, paused: true })
  runtime.step(3)
  expect([pauses, runtime.inspect().step]).toEqual([[2], 2])
})

const ask = act('x_ask', 'speech.ask', {
  who: { ref: 't_crab' },
  text: 'Well?',
  name: 'well',
  choice1: 'Yes',
  choice2: 'No',
})
const asking = () => beach([rule('r_ask', [when('x_start', 'scene.starts', {})], [ask])])
const answers = async (at: { x: number; y: number }, touch: boolean) => {
  const game = await playing(asking(), touch)
  game.runtime.start({ seed: 1 })
  game.steps(12)
  expect(game.runtime.inspect().speech?.choices).toEqual(['Yes', 'No', '', ''])
  if (touch) game.touch('pointerdown', 7, at)
  else game.mouse('pointerdown', at, 1)
  game.steps(1)
  return game
}
it.each([false, true])('a press on a choice answers with it, in the bars too (touch: %s)', async (touch) => {
  for (const [x, choice] of [
    [20, 1],
    [70, 1],
    [150, 2],
  ] as const) {
    const { runtime } = await answers({ x, y: 150 }, touch)
    // Each Crab asks, so the next question is up.
    expect(runtime.inspect().speech?.box, `at ${x}`).toBe(2)
    // The world remembers which.
    const { state } = runtime.snapshot() as unknown as { state: { speech: { choice: number } } }
    expect(state.speech.choice).toBe(choice)
  }
})
it.each([false, true])('a press beside the choices does not (touch: %s)', async (touch) => {
  const { runtime } = await answers({ x: 300, y: 150 }, touch)
  expect(runtime.inspect().speech?.box).toBe(1)
})

it('tells the picture how long our script took, but only of a game that runs', async () => {
  const { runtime, works, steps } = await playing(beach())
  runtime.start()
  steps(60)
  expect(works.length).toBeGreaterThan(50)
  // Each time from the last picture on, not from the beginning.
  expect(works.some((work, i) => (work ?? 0) < (works[i - 1] ?? 0))).toBe(true)
  // The steps before a picture count, and the picture before it.
  expect(works.at(-1)).toBeGreaterThan(0)
  expect(works.at(-1)).toBeLessThan(1000)
  runtime.pause()
  works.length = 0
  steps(3)
  runtime.step(2)
  expect(works.length).toBeGreaterThan(0)
  expect(works.every((work) => work === undefined)).toBe(true)
})

it('tells the picture what the controls on the screen cover, while they are there', async () => {
  const { runtime, covered, steps, key } = await playing(withButtons(), true)
  runtime.start()
  steps(5)
  // A stick and Action 1.
  expect(covered.at(-1)).toBe(2)
  key('keydown', 'KeyD')
  steps(2)
  expect(covered.at(-1)).toBe(0)
})
