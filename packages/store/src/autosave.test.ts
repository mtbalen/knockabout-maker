import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosave } from './autosave.ts'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/** Records what is written and when. A write takes `takes` ms, and fails while `broken`. */
function make(takes = 0) {
  const began = Date.now()
  const time = () => Date.now() - began
  const log: [string, number][] = []
  const how = { broken: false, takes, atOnce: 0, most: 0 }
  const settled = vi.fn()
  const autosave = createAutosave<string>(
    async (value) => {
      how.most = Math.max(how.most, ++how.atOnce)
      log.push([value, time()])
      if (how.takes) await new Promise((done) => setTimeout(done, how.takes))
      how.atOnce--
      if (how.broken) throw new Error('full')
    },
    settled,
    Date.now,
  )
  return { autosave, log, how, settled }
}

describe('autosave', () => {
  it('writes 500 ms after the last change', async () => {
    const { autosave, log } = make()
    autosave.change('a')
    await pass(400)
    autosave.change('b')
    await pass(499)
    expect(log).toEqual([])
    expect(autosave.waiting()).toEqual({ value: 'b', since: expect.any(Number) })
    await pass(1)
    expect(log).toEqual([['b', 900]])
    expect(autosave.waiting()).toBeNull()
    await pass(60_000)
    expect(log).toHaveLength(1)
  })
  it('writes at least once a second while changes go on', async () => {
    const { autosave, log } = make()
    for (let i = 0; i < 35; i++) {
      autosave.change(`${i}`)
      await pass(100)
    }
    expect(log.map(([, at]) => at)).toEqual([1000, 2000, 3000])
    await pass(1000)
    expect(log.at(-1)).toEqual(['34', 3900])
  })
  it('never writes twice at once, and ends with the newest', async () => {
    const { autosave, log, how } = make(2000)
    autosave.change('a')
    await pass(600)
    autosave.change('b')
    await pass(100)
    autosave.change('c')
    // Two changes wait: the one being written, from the start, is the older.
    expect(autosave.waiting()).toMatchObject({ value: 'c', since: Date.now() - 700 })
    await pass(10_000)
    expect(log.map(([value]) => value)).toEqual(['a', 'c'])
    expect(how.most).toBe(1)
    expect(autosave.waiting()).toBeNull()
  })
  it('flush writes what is waiting now, after any write under way', async () => {
    const { autosave, log } = make(50)
    autosave.change('a')
    await pass(500)
    autosave.change('b')
    const flushed = vi.fn()
    void autosave.flush().then(flushed)
    await pass(99)
    expect(flushed).not.toHaveBeenCalled()
    await pass(1)
    expect(flushed).toHaveBeenCalled()
    expect(log).toEqual([
      ['a', 500],
      ['b', 550],
    ])
    await autosave.flush()
    expect(log).toHaveLength(2)
  })
  it('keeps what could not be written, says since when, and tries again', async () => {
    const { autosave, log, how, settled } = make()
    how.broken = true
    const since = Date.now()
    autosave.change('a')
    await autosave.flush()
    expect(settled).toHaveBeenCalledTimes(1)
    expect(autosave.waiting()).toEqual({ value: 'a', since })
    await pass(4999)
    expect(log).toHaveLength(1)
    await pass(1)
    expect(log).toHaveLength(2)
    // New changes are tried too, but not at every key press, and "since" stays at the first one lost.
    for (let i = 0; i < 20; i++) {
      autosave.change(`b${i}`)
      await pass(100)
    }
    expect(log.length).toBeLessThanOrEqual(5)
    expect(log.length).toBeGreaterThan(2)
    expect(autosave.waiting()).toEqual({ value: 'b19', since })
    how.broken = false
    await pass(5000)
    expect(log.at(-1)?.[0]).toBe('b19')
    expect(autosave.waiting()).toBeNull()
  })
  it('keeps a newer value that came while the older one was failing', async () => {
    const { autosave, log, how } = make(50)
    how.broken = true
    autosave.change('a')
    await pass(500)
    autosave.change('b')
    await pass(50)
    expect(autosave.waiting()?.value).toBe('b')
    how.broken = false
    await pass(6000)
    expect(log.map(([value]) => value)).toEqual(['a', 'b'])
  })
  it('stops for good', async () => {
    const { autosave, log } = make()
    autosave.change('a')
    autosave.stop()
    autosave.change('b')
    await autosave.flush()
    await pass(10_000)
    expect(log).toEqual([])
    expect(autosave.waiting()?.value).toBe('a')
  })
})
