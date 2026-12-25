// A simulated sound card for tests. It remembers what was planned, and can say what any number of the graph is at any
// time, by the rules of the Web Audio specification. Nothing here is shipped.
import type { AudioPage } from './output.ts'

type Plan = { kind: 'set' | 'ramp'; value: number; time: number }
export class FakeParam {
  value = 0
  plans: Plan[] = []
  setValueAtTime(value: number, time: number) {
    this.plans.push({ kind: 'set', value, time })
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.plans.push({ kind: 'ramp', value, time })
  }
  cancelScheduledValues(time: number) {
    this.plans = this.plans.filter((plan) => plan.time < time)
  }
  at(time: number): number {
    let now = this.value
    let from = 0
    for (const plan of this.plans) {
      if (plan.time <= time) {
        now = plan.value
        from = plan.time
      } else if (plan.kind === 'ramp') {
        return now + ((plan.value - now) * (time - from)) / (plan.time - from)
      } else break
    }
    return now
  }
}
class FakeNode {
  to: FakeNode | null = null
  gain = new FakeParam()
  connect(to: FakeNode) {
    this.to = to
  }
  disconnect() {
    this.to = null
  }
}
export class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null
  loop = false
  loopStart = 0
  loopEnd = 0
  onended: (() => void) | null = null
  playbackRate = new FakeParam()
  started = Number.POSITIVE_INFINITY
  offset = 0
  stopped = Number.POSITIVE_INFINITY
  start(time: number, offset = 0) {
    this.started = time
    this.offset = offset
  }
  stop(time: number) {
    this.stopped = time
  }
  /** How loud it is at the output. 0 if it has not begun, or has ended. */
  loudness(time: number): number {
    const over = this.loop ? Number.POSITIVE_INFINITY : this.started + (this.buffer?.duration ?? 0)
    if (time < this.started || time >= Math.min(over, this.stopped)) return 0
    let level = 1
    for (let node: FakeNode | null = this.to; node; node = node.to) level *= node.gain.at(time)
    return level
  }
}
export class FakeContext extends EventTarget {
  currentTime = 0
  state = 'suspended'
  /** Whether resume() works, or waits for the player. */
  allowed = true
  closed = false
  decodes = 0
  /** Decoding waits for this. */
  gate: Promise<unknown> = Promise.resolve()
  sources: FakeSource[] = []
  destination = Object.assign(new FakeNode(), { gain: Object.assign(new FakeParam(), { value: 1 }) })
  createGain() {
    return new FakeNode()
  }
  createBufferSource() {
    const source = new FakeSource()
    this.sources.push(source)
    return source
  }
  createMediaElementSource() {
    return new FakeNode()
  }
  private enter(state: string) {
    if (this.state === state) return
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
  async resume() {
    if (this.allowed) this.enter('running')
  }
  async suspend() {
    this.enter('suspended')
  }
  interrupt() {
    this.enter('interrupted')
  }
  async close() {
    this.closed = true
  }
  /** The data says how long the sound is: a tenth of a second for each byte. */
  async decodeAudioData(data: ArrayBuffer) {
    this.decodes++
    await this.gate
    if (new Uint8Array(data)[0] === 0) throw new DOMException('Not a sound', 'EncodingError')
    return { duration: data.byteLength / 10 }
  }
}
export interface FakeElement {
  url: string
  currentTime: number
  loop: boolean
  playing: boolean
  play(): Promise<void>
  pause(): void
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
  // Reading a Blob takes a turn of the real loop.
  await new Promise((done) => setTimeout(done, 0))
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
export function fakeAudioPage() {
  const context = new FakeContext()
  const window = new EventTarget()
  const elements: FakeElement[] = []
  let timers: { at: number; work: () => void }[] = []
  let time = 0
  let made = 0
  const page: AudioPage = {
    claim() {},
    createContext: () => {
      made++
      return context as unknown as AudioContext
    },
    window,
    later(ms, work) {
      const timer = { at: time + ms, work }
      timers.push(timer)
      return () => {
        timers = timers.filter((other) => other !== timer)
      }
    },
    createElement(url) {
      const element: FakeElement = {
        url,
        currentTime: 0,
        loop: false,
        playing: false,
        play: async () => {
          element.playing = true
        },
        pause: () => {
          element.playing = false
        },
      }
      elements.push(element)
      return element as unknown as HTMLAudioElement
    },
    random: () => 0.75,
  }
  return {
    page,
    context,
    window,
    elements,
    contexts: () => made,
    settle,
    /** Lets time pass, for timers and for a sound card that is running. */
    async pass(ms: number) {
      const end = time + ms
      for (;;) {
        for (let i = 0; i < 20; i++) await Promise.resolve()
        const [next] = timers.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)
        const until = next?.at ?? end
        if (context.state === 'running') context.currentTime += (until - time) / 1000
        time = until
        if (!next) break
        timers = timers.filter((timer) => timer !== next)
        next.work()
      }
    },
    /** Sources that can be heard now. */
    sounding: () => context.sources.filter((source) => source.loudness(context.currentTime) > 0.0001),
  }
}
