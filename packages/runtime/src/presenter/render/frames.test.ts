import type { Facing, Look } from '@knockabout/model'
import { expect, it } from 'vitest'
import { drawingFor, frameAt } from './frames.ts'

const one = (image: string): Facing => ({ frames: [{ image, x: 0, y: 0, w: 1, h: 1 }] })
const lookOf = (facings: Facing[]) => ({ facings }) as unknown as Look
const shown = (facings: Facing[], degrees: number) => {
  const found = drawingFor(lookOf(facings), degrees)
  return found && `${found.frames[0]?.image}${found.mirrored ? ' mirrored' : ''}`
}
it('takes the facing nearest to the direction', () => {
  const eight = Array.from({ length: 8 }, (_, i) => one(`${i * 45}`))
  expect([0, 45, 90, 315, 360, -45, 350].map((d) => shown(eight, d))).toEqual([
    '0',
    '45',
    '90',
    '315',
    '0',
    '315',
    '0',
  ])
})
it('takes the nearest that is drawn, clockwise first', () => {
  const some = [one('right'), null, null, null, one('left'), null, null, null]
  expect([45, 90, 135, 180, 270].map((d) => shown(some, d))).toEqual([
    'right',
    'left',
    'left',
    'left',
    'right',
  ])
})
it('counts a mirrored one as drawn, but not one that mirrors nothing', () => {
  expect(shown([one('right'), null, { mirrorOf: 0 }, null], 180)).toBe('right mirrored')
  expect(shown([one('right'), null, { mirrorOf: 1 }, null], 180)).toBe('right')
  expect(shown([null, { frames: [] }], 0)).toBeNull()
  expect(shown([], 0)).toBeNull()
})
it('shows a first frame when time stands still', () => {
  const frames = [0, 1].map((x) => ({ image: 'a', x, y: 0, w: 1, h: 1 }))
  expect(frameAt(frames, { fps: 0, repeats: 'loop' }, 500)).toBe(frames[0])
  expect(frameAt(frames, { fps: 60, repeats: 'loop' }, -3)).toBe(frames[0])
  expect(frameAt(frames, { fps: 60, repeats: 'loop' }, 3)).toBe(frames[1])
})
