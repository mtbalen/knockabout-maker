import type { ProjectDoc } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { madeUpInput, noAssets, SCENARIOS } from '../../../../../tests/replays/scenarios.ts'
import { makeRuntime } from '../../runtime.ts'
import { noInput } from '../../sim/core/input.ts'
import { type ClockHandlers, makeClock, STEP } from './clock.ts'
import { fakeFrames } from './testing.ts'

function running(more: Partial<ClockHandlers> = {}) {
  const frames = fakeFrames()
  const seen = { steps: 0, draws: [] as number[], hidden: 0, perFrame: [] as number[] }
  const clock = makeClock(
    {
      step: () => {
        seen.steps++
        more.step?.()
      },
      draw: (alpha) => void seen.draws.push(alpha),
      hidden: () => {
        seen.hidden++
        more.hidden?.()
      },
    },
    frames.page,
  )
  clock.start()
  const frame = (ms: number) => {
    const before = seen.steps
    frames.frame(ms)
    seen.perFrame.push(seen.steps - before)
  }
  return { ...frames, clock, seen, frame }
}

describe('the frame clock', () => {
  // 59.94 and 60.2 Hz are near enough to 60 to be rounded, and 119.88 to 120.
  for (const rate of [30, 48, 50, 59.94, 60, 60.2, 75, 90, 119.88, 120, 144, 165, 240]) {
    it(`takes 60 steps a second at ${rate} Hz, and never two at once for no reason`, () => {
      const { frame, seen } = running()
      frame(0)
      const seconds = 200
      for (let i = 0; i < rate * seconds; i++) frame(1000 / rate)
      expect(Math.abs(seen.steps - 60 * seconds)).toBeLessThanOrEqual(2)
      const most = Math.ceil(60 / rate) + 1
      expect(Math.max(...seen.perFrame)).toBeLessThanOrEqual(most)
      expect(Math.min(...seen.draws)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...seen.draws)).toBeLessThan(1)
    })
  }
  it('takes exactly one step a frame at 60 Hz when timers are noisy', () => {
    const { frame, seen } = running()
    let [real, told] = [0, 0]
    frame(0)
    for (let i = 0; i < 6000; i++) {
      real += STEP
      const next = real + Math.sin(i * 12.9898) * 0.14
      frame(next - told)
      told = next
    }
    expect(new Set(seen.perFrame)).toEqual(new Set([1]))
    expect(new Set(seen.draws)).toEqual(new Set([0]))
  })
  it('takes a step every other frame at 120 Hz, drawing halfway between', () => {
    const { frame, seen } = running()
    frame(0)
    for (let i = 0; i < 6; i++) frame(1000 / 120)
    expect(seen.perFrame).toEqual([1, 0, 1, 0, 1, 0, 1])
    expect(seen.draws).toEqual([0, 0.5, 0, 0.5, 0, 0.5, 0])
  })
  it('catches up with a short stall, but with four steps at most, and never later', () => {
    const { frame, seen } = running()
    frame(0)
    for (const ms of [50.1, 100, STEP, STEP, 3000, STEP, STEP]) frame(ms)
    expect(seen.perFrame).toEqual([1, 3, 4, 1, 1, 4, 1, 1])
  })
  it('keeps the part of a step that is left when it throws time away', () => {
    const { frame, seen } = running()
    frame(0)
    frame(STEP * 9.5)
    expect(seen.perFrame.at(-1)).toBe(4)
    expect(seen.draws.at(-1)).toBeCloseTo(0.5)
  })
  it('counts a frame of more than 250 ms as 250 ms', () => {
    const { frame, seen } = running()
    frame(0)
    frame(1004)
    // 1004 ms leaves 0.24 of a step, 250 ms leaves none.
    expect(seen.draws.at(-1)).toBeCloseTo(0, 5)
  })
  it('ignores a clock that goes backwards', () => {
    const { frame, seen } = running()
    frame(1000)
    frame(-500)
    frame(STEP)
    expect(seen.perFrame).toEqual([1, 0, 1])
    expect(seen.draws.at(-1)).toBeGreaterThanOrEqual(0)
  })
  it('tells when the page is hidden, stops, and does not make up for it', () => {
    const { frame, seen, setHidden, clock, waiting } = running()
    frame(0)
    frame(STEP * 1.5)
    setHidden(true)
    expect(seen.hidden).toBe(1)
    expect(waiting.size).toBe(0)
    setHidden(false)
    expect(seen.hidden).toBe(1)
    clock.start()
    frame(60_000)
    frame(STEP)
    expect(seen.perFrame.slice(-2)).toEqual([1, 1])
    expect(seen.draws.slice(-2)).toEqual([0, 0])
  })
  it('hears nothing more once stopped', () => {
    const { seen, setHidden, clock, frame } = running()
    frame(0)
    clock.stop()
    setHidden(true)
    setHidden(false)
    frame(STEP)
    expect(seen).toMatchObject({ hidden: 0, steps: 1 })
  })
  it('starts once, however often it is told', () => {
    const { clock, waiting, frame, seen } = running()
    clock.start()
    expect(waiting.size).toBe(1)
    frame(0)
    clock.start()
    frame(STEP)
    expect(seen.steps).toBe(2)
  })
  it('takes no more steps in a frame when one of them pauses, and draws the last', () => {
    const it = running({ step: () => it.seen.steps === 3 && it.clock.stop() })
    it.frame(0)
    it.frame(STEP * 4)
    expect(it.seen.steps).toBe(3)
    expect(it.seen.draws.at(-1)).toBe(1)
    expect(it.waiting.size).toBe(0)
  })
  it('carries on with one frame at a time when a step restarts it', () => {
    const it = running({
      step: () => {
        if (it.seen.steps !== 3) return
        it.clock.stop()
        it.clock.start()
      },
    })
    it.frame(0)
    it.frame(STEP * 4)
    expect(it.seen.steps).toBe(3)
    expect(it.waiting.size).toBe(1)
    it.frame(STEP)
    it.frame(STEP)
    expect(it.seen.steps).toBe(5)
  })
})

describe('a game driven by the clock', () => {
  /** Plays the same input frames, one for each step, on a display of this rate. */
  const playAt = async (rate: number, jitter: number, stall: number) => {
    const frames = fakeFrames()
    const inputs = madeUpInput(3, 400)
    let reads = 0
    const runtime = makeRuntime({ canvas: {} as HTMLCanvasElement }, undefined, {
      createGamePicture: () => ({
        load: async () => [],
        draw() {},
        play() {},
        rest() {},
        setPreferences() {},
        toView: (point) => point,
        speechAt: () => null,
        destroy() {},
      }),
      createInput: () => ({
        read: () => inputs[reads++] ?? noInput(),
        setProject() {},
        setScene() {},
        setPreferences() {},
        release() {},
        destroy() {},
      }),
      createAudio: () => ({
        load: async () => [],
        play() {},
        rest() {},
        resumeAt() {},
        setPreferences() {},
        pause() {},
        resume() {},
        stop() {},
        onBlocked() {},
        destroy() {},
      }),
      createClock: (handlers) => makeClock(handlers, frames.page),
    })
    const [scenario] = SCENARIOS
    await runtime.load(scenario?.project as ProjectDoc, noAssets)
    runtime.start({ seed: 5 })
    for (let i = 0; runtime.inspect().step < 299; i++) {
      if (i === 40) {
        frames.setHidden(true)
        frames.setHidden(false)
        runtime.resume()
      }
      frames.frame(1000 / rate + Math.sin(i * 12.9898) * jitter + (i % 50 === 49 ? stall : 0))
      // To stop at exactly the same step.
      if (runtime.inspect().step > 290) runtime.pause()
      if (runtime.inspect().step > 290 && runtime.inspect().step < 299)
        runtime.step(299 - runtime.inspect().step)
    }
    return runtime.hash()
  }
  it('ends the same at any rate, with noise, stalls and a hidden page', async () => {
    const hashes = new Set<string>()
    for (const rate of [30, 60, 90, 120, 144]) {
      hashes.add(await playAt(rate, 0, 0))
      hashes.add(await playAt(rate, 2, 180))
    }
    expect(hashes.size).toBe(1)
  })
})
