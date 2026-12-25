import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createKeptNote, keptWords } from './kept-note.ts'

function rig(said = false) {
  let steps = 0
  const listeners = new Set<() => void>()
  const say = vi.fn()
  const note = createKeptNote({
    ...{ said, say, steps: () => steps },
    onCommit(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  })
  const work = (more: number) => {
    steps += more
    for (const listener of [...listeners]) listener()
  }
  return { note, say, work, listeners }
}
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

test('it comes at the tenth step, and not before', () => {
  const { note, work, listeners } = rig()
  for (let n = 0; n < 9; n++) work(1)
  // Typing changes the project at each letter, and is one step.
  for (let n = 0; n < 20; n++) work(0)
  expect(note.get().due).toBe(false)
  work(1)
  expect(note.get().due).toBe(true)
  expect(listeners.size).toBe(0)
})
test('or five minutes after the first one', () => {
  const { note, work } = rig()
  vi.advanceTimersByTime(3_600_000)
  expect(note.get().due).toBe(false)
  work(1)
  vi.advanceTimersByTime(200_000)
  work(1)
  vi.advanceTimersByTime(99_000)
  expect(note.get().due).toBe(false)
  vi.advanceTimersByTime(1_000)
  expect(note.get().due).toBe(true)
})
test('once closed it is remembered, and one that was said does not come again', () => {
  const { note, say, work } = rig()
  note.done()
  expect(say).not.toHaveBeenCalled()
  work(10)
  note.done()
  work(10)
  vi.advanceTimersByTime(3_600_000)
  expect(note.get().due).toBe(false)
  expect(say).toHaveBeenCalledTimes(1)
  const again = rig(true)
  again.work(50)
  vi.advanceTimersByTime(3_600_000)
  expect(again.note.get().due).toBe(false)
})
test('when the project closes, nothing comes after it', () => {
  const { note, work } = rig()
  work(1)
  note.stop()
  vi.advanceTimersByTime(3_600_000)
  expect(note.get().due).toBe(false)
})
test('a refusal of the browser is said, and no answer is not one', () => {
  expect(keptWords(false).first).toContain('may be deleted')
  expect(keptWords(null)).toEqual(keptWords(true))
  for (const persistent of [true, false, null])
    expect(JSON.stringify(keptWords(persistent))).not.toMatch(/saved|is safe/i)
})
