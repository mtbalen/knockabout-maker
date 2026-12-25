// What the list says and shows of a piece before it is taken.
import type { Look, Thing } from '@knockabout/model'
import { expect, test } from 'vitest'
import { canDo, frameAt, turnsOf } from './moves.ts'

const look = (name: string, frames: number, fps = 10): Look => ({
  ...{ id: `k_${name}`, name, madeFor: 'both', fps, repeats: 'loop', density: 2 },
  ...{ anchor: { x: 5, y: 9 }, shape: { kind: 'none' }, solidHeight: 0 },
  facings: [
    { frames: Array.from({ length: frames }, (_, i) => ({ image: 'a_1', x: i * 10, y: 0, w: 10, h: 20 })) },
  ],
})
const thing = (looks: Look[], traits: unknown[] = []) =>
  ({ id: 't_1', name: 'Knight', kind: 'picture', looks, traits, values: [] }) as unknown as Thing
const said = (looks: Look[], ...traits: unknown[]) =>
  canDo({ name: 'Knight', kind: 'thing', thing: thing(looks, traits) })

test('walking comes right after standing, and each is seen for a second', () => {
  const turns = turnsOf(thing([look('Usual', 1), look('Hurt', 2), look('Walk', 4)]))
  expect(turns.map(({ frames }) => frames.length)).toEqual([1, 4, 2])
  expect(frameAt(turns, 0.5)?.turn).toBe(turns[0])
  expect(frameAt(turns, 1.15)?.frame.x).toBe(10)
  expect(frameAt(turns, 2.5)?.turn).toBe(turns[2])
  // Round again.
  expect(frameAt(turns, 3.65)?.turn).toBe(turns[0])
  expect(frameAt([], 1)).toBeNull()
})
test('from above it is seen from the front, also when that is a mirrored one', () => {
  const four = look('Usual', 1)
  four.facings = [{ frames: [{ image: 'a_1', x: 70, y: 0, w: 9, h: 9 }] }, { mirrorOf: 0 }, null, null]
  expect(turnsOf(thing([four]))[0]).toMatchObject({ mirrored: true, frames: [{ x: 70 }] })
})
test('in words: what it does, and which pictures it has', () => {
  const steered = { type: 'platformWalker', on: true, settings: {} }
  expect(said([look('Usual', 1), look('Walk', 2), look('Jump', 2)], steered)).toBe(
    'Knight: you steer it with the arrow keys, and it jumps. Pictures: walk and jump.',
  )
  expect(said([look('Usual', 1)], { ...steered, settings: { controlledBy: 'patrol' } })).toBe(
    'Knight: it walks to and fro by itself.',
  )
  expect(said([look('Usual', 1)])).toBe('Knight: it stands still until a rule tells it what to do.')
  expect(said([look('Usual', 1), look('2', 1), look('3', 1)])).toMatch(/Pictures: 2 more\.$/)
})
