// What the specs drive. Sound is rendered offline and examined here, sample by sample. Whatever goes to a real
// sound card is silence.
import type { Asset, ProjectDoc } from '../../../../model/src/index.ts'
import { act, beach, rule, when } from '../../../../model/src/testing.ts'
import * as runtime from '../../../src/index.ts'
import { createAudio } from '../../../src/presenter/audio/index.ts'
import { type LoopPart, loopPart, type Mixer, makeMixer } from '../../../src/presenter/audio/mixer.ts'
import { createClock, createInput, type InputDevice } from '../../../src/presenter/input/index.ts'
import type { InputFrame } from '../../../src/sim/core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../../../src/sim/core/step.ts'
import { groundPush } from '../../../src/view/index.ts'
import bare from './bare.mp3?url'
import marked from './loop.mp3?url'

const violations: string[] = []
document.addEventListener('securitypolicyviolation', (e) =>
  violations.push(`${e.violatedDirective} ${e.blockedURI}`),
)
const errors: string[] = []
window.addEventListener('error', (e) => errors.push(e.message))
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
const canvas = document.querySelector('canvas') as HTMLCanvasElement

// ---- Controls

const roles = [
  ['left', 'ArrowLeft', 'KeyA'],
  ['right', 'ArrowRight', 'KeyD'],
  ['up', 'ArrowUp', 'KeyW'],
  ['down', 'ArrowDown', 'KeyS'],
  ['action1', 'Space', 'KeyZ'],
] as const
const game = (): ProjectDoc => ({
  ...beach(
    roles.map(([role], i) => rule(`r_${i}`, [when(`x_${i}`, 'input.held', { control: `i_${role}` })], [])),
  ),
  controls: roles.map(([role, ...keys]) => ({
    id: `i_${role}`,
    name: role,
    player: 1,
    role,
    keys: [...keys],
    gamepad: role === 'action1' ? ['south'] : [`dpad${role[0]?.toUpperCase()}${role.slice(1)}`],
  })),
})
let input: InputDevice | null = null
const names = (bits: number) => roles.map(([role]) => role).filter((_, i) => bits & (1 << i))
const readable = (frame: InputFrame) => ({ ...frame, held: names(frame.held), pressed: names(frame.pressed) })

// ---- Sound

const RATE = 48_000
/** A buffer of a tone. */
function tone(
  context: BaseAudioContext,
  hertz: number,
  seconds: number,
  loud = 0.5,
  rate = RATE,
): AudioBuffer {
  const buffer = context.createBuffer(1, Math.round(seconds * rate), rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = loud * Math.sin((2 * Math.PI * hertz * i) / rate)
  return buffer
}
/**
 * Rendered until two results are the same, but for rounding. Now and then, probably when its garbage collector runs, WebKit may leave a block
 * of 128 samples out of a looping sound, even one played by a single plain node. That falls somewhere else each time.
 * A fault of ours is there every time, so it is still seen.
 */
async function render(
  seconds: number,
  plan: (mixer: Mixer, context: OfflineAudioContext) => void | Promise<void>,
) {
  const before: Float32Array[] = []
  for (let i = 0; i < 12; i++) {
    const context = new OfflineAudioContext(1, Math.round(seconds * RATE), RATE)
    await plan(makeMixer(context, 0), context)
    const data = (await context.startRendering()).getChannelData(0)
    if (before.some((other) => other.every((value, at) => Math.abs(value - (data[at] as number)) < 1e-6)))
      return data
    before.push(data)
  }
  throw new Error('No two renderings are the same')
}
const part = (data: Float32Array, from: number, to: number) =>
  data.subarray(Math.round(from * RATE), Math.round(to * RATE))
/** The average power, as the peak of a sine that has it. */
const loudness = (data: Float32Array) =>
  Math.sqrt((2 * data.reduce((sum, v) => sum + v * v, 0)) / data.length)
/** The largest change from one sample to the next. A click is a large one. */
const steepest = (data: Float32Array) => {
  let most = 0
  for (let i = 1; i < data.length; i++)
    most = Math.max(most, Math.abs((data[i] as number) - (data[i - 1] as number)))
  return most
}
/** From the first and last upward crossing of zero. */
function pitch(data: Float32Array): number {
  const at: number[] = []
  for (let i = 1; i < data.length; i++) {
    const [a, b] = [data[i - 1] as number, data[i] as number]
    if (a < 0 && b >= 0) at.push(i - 1 + a / (a - b))
  }
  return ((at.length - 1) * RATE) / ((at.at(-1) as number) - (at[0] as number))
}
/** The tone that a file of these sines would give for ever. */
type Ideal = (time: number) => number
/**
 * The largest difference from what should be heard, over all the joins. A browser may trim the start of an MP3 in its
 * own way, which only shifts everything: `shift` is measured in the first round, before any join, and must then hold.
 */
function unlike(data: Float32Array, ideal: Ideal, from: number, to: number, mostShift = 0) {
  const error = (shift: number, a: number, b: number, every: number) => {
    let most = 0
    for (let i = Math.round(a * RATE); i < b * RATE; i += every)
      most = Math.max(most, Math.abs((data[i] as number) - ideal(i / RATE + shift)))
    return most
  }
  let best = { shift: 0, error: error(0, 0.2, 1.5, 7) }
  // In steps of a hundredth of a millisecond.
  for (let n = -mostShift * 1e5; n <= mostShift * 1e5; n++) {
    const found = error(n / 1e5, 0.2, 1.5, 701)
    if (found < best.error) best = { shift: n / 1e5, error: error(n / 1e5, 0.2, 1.5, 7) }
  }
  /** Where it goes wrong, if it does: the first and last moment, and how many samples. */
  const wrong: number[] = []
  for (let i = Math.round(from * RATE); i < to * RATE; i++)
    if (Math.abs((data[i] as number) - ideal(i / RATE + best.shift)) > 0.01) wrong.push(i / RATE)
  const where = wrong.length === 0 ? null : { first: wrong[0], last: wrong.at(-1), samples: wrong.length }
  return { ...best, joined: error(best.shift, from, to, 1), where }
}
const sines =
  (...parts: [number, number][]): Ideal =>
  (time) =>
    parts.reduce((sum, [loud, hertz]) => sum + loud * Math.sin(2 * Math.PI * hertz * time), 0)

const sound = {
  /** A loop of 2 s with 0.25 s of itself at each end, from a file of another rate, played three times round. */
  async loop(rate: number) {
    const whole = (buffer: AudioBuffer): LoopPart =>
      loopPart({ loopStart: 0.25, loopEnd: 2.25 }, buffer.duration)
    const data = await render(7, (mixer, context) => {
      const buffer = tone(context, 220, 2.5, 0.5, rate)
      mixer.music({ buffer, part: whole(buffer), elapsed: 0 }, 0)
    })
    const { joined, where } = unlike(data, sines([0.5, 220]), 0.1, 6.9)
    return {
      unlike: joined,
      where,
      steepest: steepest(part(data, 0.1, 6.9)),
      loud: loudness(part(data, 0.1, 6.9)),
    }
  },
  /**
   * The same from a real MP3, made with `ffmpeg -b:a 128k`. One says how much padding the encoder added, and one does
   * not (`-write_xing 0`), so it starts late. The encoder makes everything 5% quieter.
   */
  async mp3Loop(kind: 'marked' | 'bare') {
    const bytes = await (await fetch(kind === 'bare' ? bare : marked)).arrayBuffer()
    let seconds = 0
    const data = await render(7, async (mixer, context) => {
      const buffer = await context.decodeAudioData(bytes.slice(0))
      seconds = buffer.duration
      const looping = loopPart({ loopStart: 0.25, loopEnd: 2.25 }, seconds)
      mixer.music({ buffer, part: looping, elapsed: 0 }, 0)
    })
    return {
      seconds,
      ...unlike(data, sines([0.285, 220], [0.19, 331.5]), 0.1, 6.9, 0.06),
      steepest: steepest(part(data, 0.1, 6.9)),
    }
  },
  /** Nine sounds one after another, four at a time: five are cut short, at any point of their wave. */
  async cuts() {
    const one = await render(1.2, (mixer, context) => {
      const buffer = tone(context, 220, 1, 0.1)
      for (let i = 0; i < 9; i++) mixer.play('play', buffer, 1, 1, 0.013 * i)
      mixer.stopEffects(0.5)
    })
    return {
      steepest: steepest(one),
      before: loudness(part(one, 0.3, 0.45)),
      after: loudness(part(one, 0.53, 1.1)),
    }
  },
  async pitchAndVolume() {
    const at = async (volume: number, speed: number) => {
      const data = await render(1, (mixer, context) => {
        mixer.play('play', tone(context, 440, 2), volume, speed, 0)
      })
      return { pitch: pitch(part(data, 0.1, 0.4)), loud: loudness(part(data, 0.1, 0.4)) }
    }
    return [await at(1, 1), await at(0.25, 1.5), await at(0.5, 0.7)]
  },
  /** An engine: it comes in, speeds up, fades away. */
  async engine() {
    const data = await render(4, (mixer, context) => {
      const loop = mixer.loop(tone(context, 200, 1), { start: 0, end: 1 }, 0.7, 0)
      loop?.set(0.3, 0.7, 0)
      for (let i = 0; i < 60; i++) loop?.set(0.3 + (0.7 * i) / 59, 0.7 + (0.7 * i) / 59, 1 + i / 60)
      loop?.stop(3)
    })
    const of = (from: number, to: number) => ({
      pitch: pitch(part(data, from, to)),
      loud: loudness(part(data, from, to)),
    })
    return {
      idle: of(0.3, 0.9),
      fast: of(2.3, 2.9),
      after: loudness(part(data, 3.12, 4)),
      steepest: steepest(data),
    }
  },
  async crossfade() {
    const data = await render(4, (mixer, context) => {
      const track = (hertz: number) => {
        const buffer = tone(context, hertz, 1, 0.4)
        return { buffer, part: { start: 0, end: 1 }, elapsed: 0 }
      }
      mixer.music(track(300), 0)
      mixer.music(track(470), 1.5)
      mixer.music(null, 3, 0.5)
    })
    const levels = Array.from({ length: 20 }, (_, i) => loudness(part(data, 1 + i * 0.1, 1.1 + i * 0.1)))
    return {
      levels,
      steepest: steepest(data),
      after: loudness(part(data, 3.52, 4)),
      pitch: pitch(part(data, 2.6, 2.9)),
    }
  },
  async curtain() {
    const data = await render(1, (mixer, context) => {
      const buffer = tone(context, 220, 1)
      mixer.music({ buffer, part: { start: 0, end: 1 }, elapsed: 0 }, 0)
      mixer.curtain(false, 0.3123, 0.02)
      mixer.curtain(true, 0.6, 0.02)
    })
    return {
      steepest: steepest(data),
      shut: loudness(part(data, 0.34, 0.59)),
      open: loudness(part(data, 0.65, 0.95)),
    }
  },
}

/** A WAV file of silence. */
function silence(seconds: number): Blob {
  const rate = 8000
  const size = Math.round(seconds * rate)
  const data = new DataView(new ArrayBuffer(44 + size * 2))
  const word = (at: number, text: string) => {
    for (const [i, c] of [...text].entries()) data.setUint8(at + i, c.charCodeAt(0))
  }
  word(0, 'RIFF')
  data.setUint32(4, 36 + size * 2, true)
  word(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  word(36, 'data')
  data.setUint32(40, size * 2, true)
  return new Blob([data.buffer], { type: 'audio/wav' })
}
const asset = (n: number, id: string, kind: 'sound' | 'music', seconds: number): Asset => ({
  id,
  name: id,
  kind,
  file: `assets/${String(n).repeat(64)}.wav`,
  bytes: 1,
  author: '',
  sourceUrl: '',
  licence: 'CC0-1.0',
  origin: 'drawn',
  seconds,
})
const played = {
  blocked: [] as boolean[],
  missing: [] as string[],
  audio: null as ReturnType<typeof createAudio> | null,
  elements: [] as HTMLAudioElement[],
  contexts: [] as AudioContext[],
}
/** The real thing, with files of silence. */
async function startAudio(seconds: number, volume = 100) {
  const RealAudio = window.Audio
  window.Audio = class extends RealAudio {
    constructor(url?: string) {
      super(url)
      played.elements.push(this)
    }
  }
  const RealContext = window.AudioContext
  window.AudioContext = class extends RealContext {
    constructor() {
      super()
      played.contexts.push(this)
    }
  }
  const project = beach()
  project.assets.push(asset(1, 'a_tune', 'music', seconds), asset(2, 'a_gone', 'sound', 1))
  if (project.scenes[0]) project.scenes[0].music = 'a_tune'
  const audio = createAudio()
  audio.setPreferences({
    reducedMotion: 'device',
    volume: { master: volume, music: 100, effects: 100 },
    keys: {},
    swapGamepads: false,
  })
  audio.onBlocked((blocked) => played.blocked.push(blocked))
  const get = async (id: string) => {
    if (id !== 'a_tune') throw new Error('Not there')
    return silence(seconds)
  }
  played.missing = await audio.load(project, { get })
  played.audio = audio
  audio.resume()
  const world = newWorld(newGame(project), { seed: 1 })
  const clock = createClock({
    step() {
      stepWorld(
        world,
        { held: 0, pressed: 0, axes: [0, 0, 0, 0], pointers: [], reply: null },
        standardPhases(),
      )
      audio.play(world)
    },
    draw() {},
    hidden() {},
  })
  clock.start()
}

let playing: runtime.Runtime | null = null
const tools = {
  sound,
  startAudio,
  audioNow: () => ({
    blocked: played.blocked,
    missing: played.missing,
    states: played.contexts.map((context) => context.state),
    elements: played.elements.map((element) => ({ at: element.currentTime, paused: element.paused })),
  }),
  pauseAudio: () => played.audio?.pause(),
  resumeAudio: () => played.audio?.resume(),
  problems: () => ({ violations, errors }),
  startInput() {
    input = createInput(canvas, ({ x, y }) => ({ x, y }))
    input.setProject(game())
    input.setScene('s_beach')
  },
  read: () => readable((input as InputDevice).read()),
  release: () => (input as InputDevice).release(),
  /** The way a push goes over the ground of an isometric scene, in degrees. */
  groundWay() {
    const { axes } = (input as InputDevice).read()
    const view = { kind: 'isometric', tile: { width: 32, height: 32 } } as const
    const { x, y } = groundPush(view, { x: axes[0], y: axes[1] })
    return Math.round((((Math.atan2(y, x) * 180) / Math.PI + 360) % 360) * 10) / 10
  },
  /** What is drawn over the canvas, in its own pixels. */
  drawn() {
    const holder = document.querySelector('[data-knockabout=touch]') as HTMLElement | null
    if (!holder || getComputedStyle(holder).display === 'none') return []
    const from = canvas.getBoundingClientRect()
    return [...holder.querySelectorAll(':scope > div:not(:first-child) > div')].map((circle) => {
      const { left, top, width, height } = circle.getBoundingClientRect()
      return {
        x: left - from.left + width / 2,
        y: top - from.top + height / 2,
        size: width,
        label: circle.textContent,
      }
    })
  },
  /** A finger, as the browser reports it. */
  finger(name: string, id: number, x: number, y: number) {
    const from = canvas.getBoundingClientRect()
    canvas.dispatchEvent(
      new PointerEvent(name, {
        pointerId: id,
        pointerType: 'touch',
        clientX: from.left + x,
        clientY: from.top + y,
        buttons: name === 'pointerup' ? 0 : 1,
        bubbles: true,
        cancelable: true,
      }),
    )
  },
  /**
   * The real clock until 60 steps have been taken, however long that takes on a busy computer. Half-way the page may be
   * hidden, or be busy. `allowed` is how many steps fit between the frames that the browser gave. A late frame gives
   * four at most, and may leave part of a fifth for later.
   */
  async clock(middle: 'nothing' | 'busy' | 'hidden' = 'nothing') {
    const seen = { steps: 0, hidden: 0, most: 0, allowed: 0 }
    let thisFrame = 0
    let last: number | null = null
    const real = window.requestAnimationFrame
    window.requestAnimationFrame = (then) =>
      real.call(window, (now) => {
        if (last !== null) seen.allowed += Math.min(5, ((now - last) * 60) / 1000)
        last = now
        then(now)
      })
    const clock = createClock({
      step() {
        seen.steps++
        thisFrame++
      },
      draw() {
        seen.most = Math.max(seen.most, thisFrame)
        thisFrame = 0
      },
      hidden: () => {
        seen.hidden++
      },
    })
    const until = async (steps: number) => {
      while (seen.steps < steps) await new Promise((done) => setTimeout(done, 10))
    }
    clock.start()
    await until(30)
    const from = performance.now()
    if (middle === 'busy') {
      while (performance.now() < from + 600);
    }
    if (middle === 'hidden') {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      const { steps } = seen
      await new Promise((done) => setTimeout(done, 300))
      if (seen.steps !== steps) throw new Error('It went on while hidden.')
      Reflect.deleteProperty(document, 'hidden')
      clock.start()
    }
    await until(60)
    clock.stop()
    window.requestAnimationFrame = real
    return seen
  },
  /** The whole runtime, played with real keys until `finish`. Its recording must replay to the same hash. */
  async record() {
    const player = runtime.createRuntime({ canvas })
    player.setPreferences({
      reducedMotion: 'device',
      volume: { master: 0, music: 0, effects: 0 },
      keys: {},
      swapGamepads: false,
    })
    await player.load(game(), { get: async () => new Blob() })
    player.startRecording()
    player.start({ seed: 1 })
    playing = player
  },
  /**
   * A phone held sideways: the canvas fills the window, and the scene is much larger than the view. Low on the left, where a finger
   * steers, are a Button fixed to the screen (adds 1), and a Crab that a rule listens to (10). Another Button (100) lies under the
   * button on the screen, which adds 1000. A Shield is only a picture.
   */
  async phone(view: 'flat' | 'isometric') {
    Object.assign(canvas.style, { margin: '0', width: '100vw', height: '100vh' })
    const project = game()
    const scene = project.scenes[0]!
    const counts = [
      ['button.pressed', 't_bubble', 1],
      ['pointer.presses', 't_crab', 10],
      ['button.pressed', 't_gull', 100],
    ] as const
    scene.rules.items.push(
      ...counts.map(([test, ref, amount], i) =>
        rule(
          `r_1${i}`,
          [when(`x_1${i}`, test, { who: { ref } })],
          [act(`x_2${i}`, 'value.add', { value: { value: 'v_score' }, amount })],
        ),
      ),
      rule(
        'r_13',
        [when('x_13', 'input.pressed', { control: 'i_action1' })],
        [act('x_23', 'value.add', { value: { value: 'v_score' }, amount: 1000 })],
      ),
    )
    project.picture = 'smooth'
    scene.view.kind = view
    Object.assign(scene, { width: 2000, height: 2000, cameraStart: { x: 1000, y: 1000 } })
    scene.layers.push({ ...scene.layers[0]!, id: 'l_front', name: 'Front', fixed: true })
    for (const thing of project.things) {
      if (thing.id !== 't_bubble' && thing.id !== 't_gull') continue
      thing.kind = 'button'
      thing.text = { content: '', size: 12, colour: '#000000', align: 'left', width: 16, height: 16 }
    }
    const place = (id: string, thing: string, x: number, y: number, layer = 'l_front') => ({
      id,
      thing,
      layer,
      x,
      y,
    })
    // The Crab lies on the ground, at (200, 260) of the view.
    const [dx, dy] = [200 - 320, 260 - 180]
    const crab = view === 'flat' ? { x: dx, y: dy } : { x: dx / 2 + dy, y: dy - dx / 2 }
    scene.copies = [
      place('c_1', 't_bubble', 100, 260),
      place('c_2', 't_crab', 1000 + crab.x, 1000 + crab.y, 'l_main'),
      place('c_3', 't_gull', 0, 0),
      place('c_4', 't_shield', 200, 180),
    ]
    const player = runtime.createRuntime({ canvas })
    // Where our own button will be, in the view.
    const size = Math.min(innerWidth / 640, innerHeight / 360)
    const under = { x: innerWidth - 16 - 34, y: innerHeight - 16 - 34 }
    Object.assign(scene.copies[2]!, {
      x: Math.min(630, (under.x - innerWidth / 2) / size + 320),
      y: (under.y - innerHeight / 2) / size + 180,
    })
    const loaded = await player.load(project, { get: async () => new Blob() })
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.findings.slice(0, 3)))
    player.start({ seed: 1 })
    playing = player
  },
  /**
   * On a phone: somebody says one long line as the scene starts, and says it again a second after it was closed. A stick steers the Crab,
   * Action 1 adds 1000 and Action 2 adds 100.
   */
  async talk(freeze: 'sceneWaits' | 'sceneCarriesOn') {
    Object.assign(canvas.style, { margin: '0', width: '100vw', height: '100vh' })
    const project = game()
    const scene = project.scenes[0]!
    for (const control of project.controls) if (control.role === 'action1') control.name = 'Action 1'
    project.controls.push({
      ...{ id: 'i_action2', name: 'Action 2', player: 1, role: 'action2', keys: ['KeyX'], gamepad: [] },
    })
    project.picture = 'smooth'
    // One of them, or each would have its say.
    scene.copies = scene.copies.filter(({ thing }) => thing === 't_crab').slice(0, 1)
    let nth = 0
    const score = (amount: number) => [
      act(`x_a${nth++}`, 'value.add', { value: { value: 'v_score' }, amount }),
    ]
    scene.rules.items = [
      rule(
        'r_say',
        [when('x_say', 'scene.starts')],
        [
          act('x_words', 'speech.say', {
            who: { ref: 't_crab' },
            text: 'Wet footprints, every morning. Up from my cellar and down again. Never out the door.',
            freeze,
          }),
        ],
      ),
      rule('r_one', [when('x_one', 'input.pressed', { control: 'i_action1' })], score(1000)),
      rule('r_two', [when('x_two', 'input.pressed', { control: 'i_action2' })], score(100)),
      ...['left', 'right', 'up', 'down'].map((way) =>
        rule(`r_${way}`, [when(`x_${way}`, 'input.held', { control: `i_${way}` })], score(1)),
      ),
    ] as never
    const player = runtime.createRuntime({ canvas })
    const loaded = await player.load(project, { get: async () => new Blob() })
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.findings.slice(0, 3)))
    player.start({ seed: 1 })
    playing = player
  },
  isTalking: () => playing?.inspect().speech !== null,
  score: () => playing?.inspect().projectValues.v_score,
  stepsPlayed: () => playing?.inspect().step ?? -1,
  async finish() {
    const player = playing as runtime.Runtime
    player.pause()
    const replay = player.stopRecording()
    player.destroy()
    const again = runtime.createRuntime({ headless: true })
    await again.load(game(), { get: async () => new Blob() })
    again.start({ replay })
    again.step(replay.steps)
    return { steps: replay.steps, changes: replay.changes.length, same: again.hash() === replay.finalHash }
  },
}
declare global {
  interface Window {
    tools: typeof tools
  }
}
window.tools = tools

// For the browsers' own rules about sound before the player has done anything. A test that calls into the page would
// count as the player, so this starts by itself and answers in the console.
const alone = new URLSearchParams(location.search).get('sound')
if (alone) {
  const report = () => {
    let told = ''
    setInterval(() => {
      const now = `sound ${played.contexts[0]?.state} ${JSON.stringify(played.blocked)}`
      if (now !== told) console.log(now)
      told = now
    }, 20)
  }
  startAudio(Number(alone)).then(report, (fault: unknown) => errors.push(String(fault)))
}
