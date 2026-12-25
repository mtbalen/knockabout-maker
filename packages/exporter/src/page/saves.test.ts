import type { ProjectDoc } from '@knockabout/model'
import { expect, test } from 'vitest'
import { makeSaves } from './saves.ts'

const value = (id: string, type: string, start: unknown, saved = true) => ({
  id,
  name: id,
  type,
  start,
  saved,
})
const project = {
  id: 'p_moth',
  values: [
    ...[value('v_best', 'number', 0), value('v_name', 'text', ''), value('v_done', 'yesNo', false)],
    value('v_score', 'number', 0, false),
  ],
} as unknown as ProjectDoc
function memory(...start: [string, string][]) {
  const kept = new Map(start)
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  }
  return { kept, saves: makeSaves(project, () => storage) }
}
test('values come back, under a key of this game alone', () => {
  const { kept, saves } = memory(['knockabout:p_other', '{"v_best":9}'])
  expect(saves.read()).toEqual({})
  const values = { v_best: 5, v_name: 'Ada', v_done: true }
  saves.write(values)
  expect(saves.read()).toEqual(values)
  expect([...kept.keys()]).toEqual(['knockabout:p_other', 'knockabout:p_moth'])
})
test('only its own saved values are taken, each of its own type', () => {
  const read = (text: string) => memory(['knockabout:p_moth', text]).saves.read()
  expect(read('{"v_best":"5","v_name":7,"v_done":1,"v_score":3,"v_new":1}')).toEqual({})
  expect(read('{"v_best":5,"v_name":{},"v_score":3}')).toEqual({ v_best: 5 })
  expect(read('{"v_best":1e999}')).toEqual({})
  for (const text of ['', 'null', '5', '"x"', '{', '{"__proto__":{"v_best":5}}'])
    expect(read(text)).toEqual({})
})
test('a browser that refuses is met quietly', () => {
  const refuse = () => {
    throw new Error('SecurityError')
  }
  for (const storage of [refuse, () => ({ getItem: refuse, setItem: refuse, removeItem: refuse })]) {
    const saves = makeSaves(project, storage)
    expect(saves.read()).toEqual({})
    expect(() => saves.write({ v_best: 5 })).not.toThrow()
    expect(saves.moment.read()).toBeNull()
    expect(() => saves.moment.write('x')).not.toThrow()
    expect(() => saves.moment.forget()).not.toThrow()
  }
})
test('a value that has grown without end is not written', () => {
  const { kept, saves } = memory()
  saves.write({ v_name: 'x'.repeat(1_000_001) })
  expect(kept.size).toBe(0)
})

test('the moment has a place of its own, and can be forgotten', () => {
  const { kept, saves } = memory(['knockabout:p_other:moment', 'theirs'])
  expect(saves.moment.read()).toBeNull()
  saves.write({ v_best: 5 })
  saves.moment.write('here')
  expect(saves.moment.read()).toBe('here')
  saves.moment.forget()
  expect([...kept]).toEqual([
    ['knockabout:p_other:moment', 'theirs'],
    ['knockabout:p_moth', '{"v_best":5}'],
  ])
})
test('a moment that has no room takes the older one with it', () => {
  const { kept, saves } = memory()
  saves.moment.write('old')
  saves.moment.write('x'.repeat(1_000_001))
  expect(kept.size).toBe(0)
})
test('saved Values take the room of the moment when there is not enough for both', () => {
  const kept = new Map<string, string>()
  const size = () => [...kept.values()].reduce((sum, text) => sum + text.length, 0)
  const setItem = (key: string, text: string) => {
    if (size() + text.length > 100) throw new Error('QuotaExceededError')
    kept.set(key, text)
  }
  const storage = { setItem, getItem: () => null, removeItem: (key: string) => void kept.delete(key) }
  const saves = makeSaves(project, () => storage)
  saves.moment.write('x'.repeat(95))
  saves.write({ v_best: 5 })
  expect([...kept]).toEqual([['knockabout:p_moth', '{"v_best":5}']])
})
