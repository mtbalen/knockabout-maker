import { describe, expect, it } from 'vitest'
import { Level } from './level.ts'
import { loopPart, makeMixer, placeIn } from './mixer.ts'
import { FakeContext, FakeParam, type FakeSource } from './testing.ts'

const buffer = (duration = 1) => ({ duration }) as AudioBuffer
const make = () => {
  const context = new FakeContext()
  const mixer = makeMixer(context as unknown as BaseAudioContext, 0)
  const heard = (time: number) => context.sources.filter((source) => source.loudness(time) > 0.0001)
  return { context, mixer, heard }
}
const WHOLE = { start: 0, end: 1 }

describe('a level', () => {
  it('goes from wherever it is, with no jump, and knows where that was', () => {
    const param = new FakeParam()
    const level = new Level(param, 0, 0)
    const seen: number[] = []
    const watch = (until: number) => {
      for (let t = seen.length / 100; t < until; t += 0.01) {
        expect(param.at(t)).toBeCloseTo(level.at(t), 6)
        seen.push(param.at(t))
      }
    }
    level.go(1, 1, 1)
    watch(1.5)
    level.go(0.2, 1.5, 0.5)
    watch(5)
    level.go(0.2, 5, 1)
    watch(7)
    seen.slice(1).forEach((value, i) => {
      expect(Math.abs(value - (seen[i] ?? 0))).toBeLessThan(0.0171)
    })
    expect([100, 125, 150, 175, 200, 600].map((i) => seen[i])).toEqual(
      [0, 0.25, 0.5, 0.35, 0.2, 0.2].map((n) => expect.closeTo(n, 5)),
    )
    expect(level.target).toBe(0.2)
  })
  it('keeps the line it was on when a change is planned ahead', () => {
    const param = new FakeParam()
    const level = new Level(param, 0, 0)
    level.go(1, 1, 1)
    level.go(0, 1.5, 0.5)
    expect(param.at(1.25)).toBeCloseTo(0.25)
    expect(param.at(1.5)).toBeCloseTo(0.5)
  })
  it('may be changed twice at the same moment', () => {
    const param = new FakeParam()
    const level = new Level(param, 1, 0)
    level.go(0, 2, 1)
    level.go(1, 2, 1)
    level.go(0.5, 2, 1)
    expect(param.at(2)).toBeCloseTo(1)
    expect(param.at(3)).toBeCloseTo(0.5)
    expect(level.at(2.5)).toBeCloseTo(0.75)
  })
})

describe('voices', () => {
  it('play at their volume and speed, and are over when the sound is', () => {
    const { mixer, context } = make()
    expect(mixer.play('play', buffer(1), 0.5, 2, 3)).toBe(true)
    const [source] = context.sources
    expect(source?.loudness(3.2)).toBeCloseTo(0.5)
    expect(source?.playbackRate.at(3.2)).toBe(2)
    expect([mixer.count(3.4), mixer.count(3.6)]).toEqual([1, 0])
  })
  it('are four for one sound: the oldest gives way, softly', () => {
    const { mixer, context } = make()
    const [a, b] = [buffer(9), buffer(9)]
    mixer.play('play', b, 1, 1, 0)
    for (let i = 1; i <= 5; i++) mixer.play('play', a, 1, 1, i)
    expect(mixer.count(5)).toBe(5)
    const [other, first, second] = context.sources
    expect(other?.loudness(5.1)).toBe(1)
    expect(first?.loudness(5.006)).toBeGreaterThan(0.3)
    expect(first?.loudness(5.006)).toBeLessThan(0.7)
    expect(first?.loudness(5.02)).toBe(0)
    expect(second?.loudness(5.1)).toBe(1)
  })
  it('are 32 in all: the oldest gives way to a rule’s sound', () => {
    const { mixer, context } = make()
    for (let i = 0; i < 40; i++) mixer.play('play', buffer(100), 1, 1, i)
    expect(mixer.count(40)).toBe(32)
    expect(context.sources.map((source) => source.loudness(41) > 0)).toEqual(
      Array.from({ length: 40 }, (_, i) => i >= 8),
    )
  })
  it('of juice are eight, and never take one from a rule', () => {
    const { mixer } = make()
    for (let i = 0; i < 12; i++) mixer.play('juice', buffer(100), 1, 1, i)
    expect(mixer.count(12, 'juice')).toBe(8)
    for (let i = 0; i < 32; i++) mixer.play('play', buffer(100), 1, 1, 20 + i)
    expect(mixer.count(60, 'juice')).toBe(0)
    expect(mixer.play('juice', buffer(100), 1, 1, 61)).toBe(false)
    expect(mixer.count(62, 'play')).toBe(32)
    const same = make().mixer
    const a = buffer(100)
    for (let i = 0; i < 4; i++) same.play('play', a, 1, 1, i)
    expect(same.play('juice', a, 1, 1, 5)).toBe(false)
    expect(same.count(6, 'play')).toBe(4)
  })
  it('of Looks give way to everything else, and never ask for room', () => {
    const { mixer } = make()
    const loop = mixer.loop(buffer(1), WHOLE, 1, 0)
    for (let i = 0; i < 31; i++) mixer.play('play', buffer(100), 1, 1, i)
    expect(mixer.count(40)).toBe(32)
    expect(mixer.loop(buffer(1), WHOLE, 1, 40)).toBeNull()
    expect(mixer.play('step', buffer(1), 1, 1, 40)).toBe(false)
    expect(loop?.ended(40)).toBe(false)
    mixer.play('play', buffer(100), 1, 1, 41)
    expect(loop?.ended(41)).toBe(true)
    expect(mixer.count(41, 'play')).toBe(32)
  })
  it('of Looks give way before older sounds of rules', () => {
    const { mixer } = make()
    for (let i = 0; i < 31; i++) mixer.play('play', buffer(100), 1, 1, i)
    const loop = mixer.loop(buffer(1), WHOLE, 1, 40)
    mixer.play('play', buffer(100), 1, 1, 41)
    expect(loop?.ended(41)).toBe(true)
    expect(mixer.count(41, 'play')).toBe(32)
  })
  it('that loop come in and go without a click, and change over 0.1 s', () => {
    const { mixer, context } = make()
    const loop = mixer.loop(buffer(3), { start: 0.25, end: 2 }, 0.7, 1)
    loop?.set(0.8, 0.7, 1)
    const source = context.sources[0] as FakeSource
    expect(source).toMatchObject({ loop: true, loopStart: 0.25, loopEnd: 2, offset: 0.25 })
    expect(source.loudness(1)).toBe(0)
    expect(source.loudness(1.05)).toBeCloseTo(0.4)
    expect(source.loudness(1.2)).toBeCloseTo(0.8)
    loop?.set(0.4, 1.4, 2)
    expect(source.playbackRate.at(2.05)).toBeCloseTo(1.05)
    expect(source.playbackRate.at(2.2)).toBeCloseTo(1.4)
    expect(source.loudness(2.05)).toBeCloseTo(0.6)
    loop?.stop(3)
    expect(source.loudness(3.05)).toBeCloseTo(0.2)
    expect(source.loudness(3.2)).toBe(0)
    expect(source.stopped).toBeLessThan(3.2)
    expect(mixer.count(3)).toBe(0)
  })
  it('stop together when asked, but not those of Looks', () => {
    const { mixer, heard } = make()
    mixer.loop(buffer(1), WHOLE, 1, 0)?.set(1, 1, 0)
    for (const kind of ['play', 'juice', 'step'] as const) mixer.play(kind, buffer(100), 1, 1, 0)
    mixer.stopEffects(1)
    expect(heard(1.1)).toHaveLength(2)
    mixer.silence(2)
    expect(heard(2.1)).toHaveLength(0)
  })
})

describe('music', () => {
  const track = (elapsed = 0) => ({ buffer: buffer(10), part: { start: 0.25, end: 9.75 }, elapsed })
  it('begins at once out of silence, where the loop begins', () => {
    const { mixer, context } = make()
    mixer.music(track(), 1)
    const wanted = { started: 1, offset: 0.25, loop: true, loopStart: 0.25, loopEnd: 9.75 }
    expect(context.sources[0]).toMatchObject(wanted)
    expect(context.sources[0]?.loudness(1.02)).toBeCloseTo(1)
  })
  it('crosses over in a second with the same power throughout', () => {
    const { mixer, context } = make()
    mixer.music(track(), 0)
    mixer.music(track(), 5)
    const [a, b] = context.sources as [FakeSource, FakeSource]
    for (let t = 5; t <= 6; t += 0.05) {
      expect(a.loudness(t) ** 2 + b.loudness(t) ** 2).toBeCloseTo(1, 2)
    }
    expect(a.loudness(5.5)).toBeCloseTo(Math.SQRT1_2, 2)
    expect([a.loudness(6.01), b.loudness(6.01)]).toEqual([0, 1])
    expect(a.stopped).toBeCloseTo(6, 1)
  })
  it('is never more than two tracks, even when changed in a hurry', () => {
    const { mixer, heard } = make()
    mixer.music(track(), 0)
    for (const time of [5, 5.3, 5.6]) mixer.music(track(), time)
    expect(heard(5.65)).toHaveLength(2)
    expect(heard(6.7)).toHaveLength(1)
  })
  it('fades to silence', () => {
    const { mixer, context, heard } = make()
    mixer.music(track(), 0)
    mixer.music(null, 3)
    expect(context.sources[0]?.loudness(3.5)).toBeCloseTo(Math.SQRT1_2, 2)
    expect(heard(4.01)).toHaveLength(0)
  })
  it('has its own volume, and so have effects, and all of it', () => {
    const { mixer, context } = make()
    mixer.music(track(), 0)
    mixer.play('play', buffer(100), 1, 1, 0)
    mixer.setVolumes({ master: 0.5, music: 0.4, effects: 0.8 }, 1)
    expect(context.sources.map((source) => source.loudness(2))).toEqual([
      expect.closeTo(0.2),
      expect.closeTo(0.4),
    ])
    mixer.curtain(false, 3, 0.02)
    expect(context.sources[0]?.loudness(3.01)).toBeCloseTo(0.1)
    expect(context.sources[0]?.loudness(3.1)).toBe(0)
  })
})
describe('places in a loop', () => {
  it('come from the file’s own points, or are the whole of it', () => {
    expect(loopPart({ loopStart: 0.25, loopEnd: 8 }, 8.5)).toEqual({ start: 0.25, end: 8 })
    expect(loopPart({}, 8.5)).toEqual({ start: 0, end: 8.5 })
    expect(loopPart({ loopStart: 5, loopEnd: 3 }, 8.5)).toEqual({ start: 0, end: 8.5 })
    expect(loopPart({ loopEnd: 99 }, 8.5)).toEqual({ start: 0, end: 8.5 })
  })
  it('go round: a short lead is skipped, an opening is played once', () => {
    const joined = { start: 0.25, end: 8.25 }
    expect([0, 7, 8, 17].map((t) => placeIn(joined, t))).toEqual([0.25, 7.25, 0.25, 1.25])
    const opening = { start: 4, end: 8 }
    expect([0, 7, 8, 13].map((t) => placeIn(opening, t))).toEqual([0, 7, 4, 5])
  })
})
