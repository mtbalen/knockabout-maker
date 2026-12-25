import { describe, expect, it } from 'vitest'
import { overlapping } from './index.ts'
import { copyAt, makeRoom, type TestRoom } from './testing.ts'

const things: TestRoom['things'] = {
  box: { box: [0, 0, 16, 16], tall: 16 },
  ball: { circle: [8, 8, 8], tall: 16 },
  none: {},
}
const serials = (copies: TestRoom['copies'], ref: string, more: Partial<TestRoom> = {}) => {
  const world = makeRoom({ things, copies, groups: { all: ['ball', 'box', 'none'] }, ...more })
  return overlapping(world, copyAt(world, 0), ref as `t_${string}`).map(({ serial }) => serial)
}
describe('overlapping()', () => {
  it('lists the Copies of a Thing or Group, by serial, never itself', () => {
    const copies: TestRoom['copies'] = [
      ['box', 0, 0],
      ['box', 15, 15],
      ['ball', 4, 4],
      ['box', 8, 0],
      ['none', 8, 8],
      ['box', 40, 0],
    ]
    expect(serials(copies, 't_box')).toEqual([2, 4])
    expect(serials(copies, 't_ball')).toEqual([3])
    expect(serials(copies, 'g_all')).toEqual([2, 3, 4])
    expect(serials(copies, 't_missing')).toEqual([])
    expect(
      serials(
        [
          ['none', 8, 8],
          ['box', 0, 0],
        ],
        't_box',
      ),
    ).toEqual([])
  })
  it('does not count edges that only meet', () => {
    expect(
      serials(
        [
          ['box', 0, 0],
          ['box', 16, 0],
          ['box', 0, 16],
          ['box', -16, 0],
          ['box', 0, -16],
        ],
        't_box',
      ),
    ).toEqual([])
    expect(
      serials(
        [
          ['box', 0, 0],
          ['box', 16 - 1 / 1024, 0],
        ],
        't_box',
      ),
    ).toEqual([2])
  })
  it('sees circles as round', () => {
    // Centres 12 apart on each axis: 16.97 > 16. At 11: 15.6.
    expect(
      serials(
        [
          ['ball', 0, 0],
          ['ball', 12, 12],
          ['ball', 11, 11],
        ],
        't_ball',
      ),
    ).toEqual([3])
    // From the centre at 8, 8 to the corner: 6 and 6 is 8.49 > 8, 5 and 6 is 7.8.
    expect(
      serials(
        [
          ['ball', 0, 0],
          ['box', 14, 14],
          ['box', 13, 14],
        ],
        't_box',
      ),
    ).toEqual([3])
    expect(
      serials(
        [
          ['box', 14, 14],
          ['ball', 0, 0],
          ['ball', 1, 0],
        ],
        't_ball',
      ),
    ).toEqual([3])
  })
  it('counts heights in an isometric scene only', () => {
    const copies: TestRoom['copies'] = [
      ['box', 0, 0],
      ['box', 0, 0, { height: 16 }],
      ['box', 0, 0, { height: 15 }],
    ]
    expect(serials(copies, 't_box')).toEqual([2, 3])
    expect(serials(copies, 't_box', { view: 'isometric' })).toEqual([3])
  })
  it('keeps fixed layers apart, and backdrops in an isometric scene', () => {
    const copies: TestRoom['copies'] = [
      ['box', 0, 0],
      ['box', 0, 0, { layer: 'l_hud' }],
      ['box', 0, 0, { layer: 'l_far' }],
    ]
    expect(serials(copies, 't_box')).toEqual([3])
    expect(serials(copies, 't_box', { view: 'isometric' })).toEqual([])
  })
  it('sees hidden Copies, but no removed ones', () => {
    const world = makeRoom({
      things,
      copies: [
        ['box', 0, 0],
        ['box', 0, 0],
        ['box', 0, 0],
      ],
    })
    copyAt(world, 1).visible = false
    copyAt(world, 2).removed = true
    expect(overlapping(world, copyAt(world, 0), 't_box').map(({ serial }) => serial)).toEqual([2])
  })
})
