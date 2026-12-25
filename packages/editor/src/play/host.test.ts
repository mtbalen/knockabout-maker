import { LIMITS } from '@knockabout/player/bridge'
import { describe, expect, it } from 'vitest'
import { type Breach, createHost, type Told } from './host.ts'
import { fakeFrame, settle } from './testing.ts'

function make(options: { answer?: boolean } = {}) {
  let time = 0
  let look = () => {}
  const told: Told[] = []
  const breaches: Breach[] = []
  const silences: boolean[] = []
  let looking = true
  const frame = fakeFrame((message) => {
    if (message.kind === 'ask' && options.answer)
      frame.say({ kind: 'answer', n: message.n, ok: true, gives: null })
  })
  const host = createHost(frame, {
    told: (message) => told.push(message),
    breached: (why) => breaches.push(why),
    silent: (silent) => silences.push(silent),
    now: () => time,
    every(_, run) {
      look = run
      return () => {
        looking = false
      }
    },
  })
  return {
    ...{ frame, host, told, breaches, silences },
    isLooking: () => looking,
    pass(ms: number) {
      for (let i = 0; i < ms; i += 500) {
        time += 500
        look()
      }
    },
    ready() {
      frame.load()
      frame.say({ kind: 'ready' })
    },
  }
}
const REPORT = {
  ...{ kind: 'report', run: 1, report: 7, step: 1, scene: 's_a', copies: 0 },
  ...{ values: {}, trace: [], troubles: [], saved: null, lost: null },
}

describe('the frame', () => {
  it('is asked only once it is ready, in order', async () => {
    const it = make({ answer: true })
    const answers = [it.host.ask('pause', {}), it.host.ask('step', { count: 2 })]
    it.frame.load()
    expect(it.frame.heard).toEqual([])
    it.frame.say({ kind: 'ready' })
    expect(await Promise.all(answers)).toEqual([null, null])
    expect(it.frame.heard).toEqual([
      { kind: 'ask', n: 1, ask: 'pause' },
      { kind: 'ask', n: 2, ask: 'step', count: 2 },
    ])
  })
  it('gets each answer to its own question, whatever the order', async () => {
    const it = make()
    it.ready()
    const load = it.host.ask('load', { project: {} as never, files: [] })
    const pause = it.host.ask('pause', {})
    it.frame.say({ kind: 'answer', n: 2, ok: false, why: 'No' })
    it.frame.say({ kind: 'answer', n: 1, ok: true, gives: { ok: true, missing: [] } })
    expect(await load).toEqual({ ok: true, missing: [] })
    await expect(pause).rejects.toThrow('No')
    expect(it.breaches).toEqual([])
  })
  it('is told that a report was dealt with, after it was', () => {
    const it = make()
    it.ready()
    it.frame.say(REPORT)
    expect(it.told).toEqual([REPORT])
    expect(it.frame.heard).toEqual([{ kind: 'seen', report: 7 }])
  })
})
describe('a hostile frame', () => {
  it.each([
    ['nonsense', { kind: 'nonsense' }],
    ['a bad report', { ...REPORT, scene: 5 }],
    ['ready twice', { kind: 'ready' }],
    ['an answer to nothing', { kind: 'answer', n: 9, ok: true, gives: null }],
  ])('is taken away for %s', async (_, message) => {
    const it = make()
    it.ready()
    const asked = it.host.ask('pause', {})
    it.frame.say(message)
    expect(it.breaches).toEqual(['odd'])
    expect(it.frame.removed).toBe(true)
    expect(it.isLooking()).toBe(false)
    expect(it.frame.closed()).toBe(true)
    await expect(asked).rejects.toThrow()
    await expect(it.host.ask('pause', {})).rejects.toThrow()
    // Nothing more is heard from it.
    it.frame.say(REPORT)
    expect(it.told).toEqual([])
    expect(it.breaches).toEqual(['odd'])
  })
  it('is taken away for an answer that makes no sense', async () => {
    const it = make()
    it.ready()
    const asked = it.host.ask('load', { project: {} as never, files: [] })
    it.frame.say({ kind: 'answer', n: 1, ok: true, gives: { ok: 'yes' } })
    await expect(asked).rejects.toThrow()
    expect(it.breaches).toEqual(['odd'])
  })
  /** Something new each time, so that only how much it is counts. */
  let blocked = false
  const more = () => {
    blocked = !blocked
    return { kind: 'sound', blocked }
  }
  it('is taken away when it floods, and not for what an honest one sends', () => {
    const it = make()
    it.ready()
    for (let second = 0; second < 60; second++) {
      // Much at once, now and then: a browser that stood still for a while.
      if (second % 10 === 0) for (let i = 0; i < 100; i++) it.frame.say(more())
      for (let i = 0; i < 20; i++) it.frame.say(more())
      it.pass(1000)
    }
    expect(it.breaches).toEqual([])
    const before = it.told.length
    for (let i = 0; i < LIMITS.burst * 3; i++) it.frame.say(more())
    expect(it.breaches).toEqual(['flood'])
    expect(it.told.length - before).toBeLessThanOrEqual(LIMITS.burst)
  })
  // What Firefox passed on of a flood, on two cores that were free, and on two that were busy.
  for (const [each, words] of [
    [80, more],
    [20, () => ({ kind: 'sound', blocked: false })],
    [20, () => ({ kind: 'state', run: 0, running: true, why: null, rule: null, code: null })],
  ] as const)
    it(`is taken away also when the browser brings ${each} a second of ${words().kind}`, () => {
      const it = make()
      it.ready()
      for (let half = 0; half < 20; half++) {
        for (let i = 0; i < each / 2; i++) it.frame.say(words())
        it.pass(500)
      }
      expect(it.breaches).toEqual(['flood'])
    })
  it('may say more when it is asked much, as by a key that is held down on Step', () => {
    const it = make({ answer: true })
    it.ready()
    for (let i = 0; i < 1000; i++) {
      void it.host.ask('step', { count: 1 })
      for (let each = 0; each < 3; each++) it.frame.say(more())
      if (i % 15 === 0) it.pass(500)
    }
    expect(it.breaches).toEqual([])
  })
  it('is taken away when it goes to another page', () => {
    const it = make()
    it.ready()
    it.frame.load()
    expect(it.breaches).toEqual(['moved'])
    expect(it.frame.removed).toBe(true)
  })
})
describe('silence', () => {
  it('is told after two seconds without an answer, and taken back', async () => {
    const it = make()
    it.ready()
    const asked = it.host.ask('pause', {})
    it.pass(2000)
    expect(it.silences).toEqual([])
    it.pass(500)
    expect(it.silences).toEqual([true])
    it.frame.say({ kind: 'answer', n: 1, ok: true, gives: null })
    await asked
    it.pass(500)
    expect(it.silences).toEqual([true, false])
  })
  it('of a running game is told, of a paused one not', async () => {
    const it = make()
    it.ready()
    it.pass(9000)
    expect(it.silences).toEqual([])
    it.host.expect(true)
    it.pass(2000)
    it.frame.say(REPORT)
    it.pass(2000)
    expect(it.silences).toEqual([])
    it.pass(1000)
    expect(it.silences).toEqual([true])
    it.host.expect(false)
    it.pass(500)
    expect(it.silences).toEqual([true, false])
    await settle()
  })
  it('from the very start is told too', () => {
    const it = make()
    it.host.ask('pause', {}).catch(() => {})
    it.pass(3000)
    expect(it.silences).toEqual([true])
    it.host.close()
    expect(it.frame.removed).toBe(true)
  })
})
