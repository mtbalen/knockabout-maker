// What must hold for any play.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { launch } from '../core/index.ts'
import { KEYS, type Key, Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

const keys = fc.array(
  fc.record({ keys: fc.subarray([...KEYS] as Key[]), steps: fc.integer({ min: 1, max: 25 }) }),
  { minLength: 5, maxLength: 25 },
)
const NAMES = ['Walker', 'Mover', 'Ball', 'Fox', 'Cart']
const things: Record<string, ThingPlan> = {
  Mover: { traits: { topDownMover: { arrowsFollow: 'tiles', directions: 'any' } }, facings: 8 },
  Ball: { traits: { bouncer: { energyKept: 90 } } },
  Fox: { traits: { chaser: { target: 't_mover', turningLimit: 200, range: 0 } }, facings: 16 },
  Cart: { traits: { pathFollower: { path: 'h_way', speed: 77, atEnd: 'loop' } } },
  Post: { traits: { solid: {} }, box: [-20, -20, 40, 40], tall: 40 },
}
const plan: RoomPlan = {
  width: 416,
  height: 416,
  paths: {
    way: [
      [0, 0],
      [90, 13],
      [40, 70],
    ],
  },
  things,
  copies: [
    ['Mover', 100, 100],
    ['Ball', 200, 200],
    ['Fox', 350, 350],
    ['Cart', 60, 300],
    ['Post', 150, 150],
    ['Post', 260, 220],
  ],
}

describe('any play', () => {
  it('moves along the ground the same in a flat and in an isometric scene', async () => {
    await fc.assert(
      fc.property(keys, (parts) => {
        const [flat, slanted] = [new Play(room(plan)), new Play(room({ ...plan, view: 'isometric' }))]
        for (const part of parts) {
          const held = part.keys.filter((key) => !key.startsWith('action'))
          flat.step(part.steps, held)
          slanted.step(part.steps, held)
          const seen = (play: Play) =>
            play.world.copies.map(({ x, y, vx, vy, facing }) => [x, y, vx, vy, facing])
          expect(seen(slanted)).toEqual(seen(flat))
        }
      }),
      { numRuns: 40 },
    )
  })
  it('leaves nobody inside a wall, whoever launches them', async () => {
    const tiles = [
      '#############',
      ...Array.from({ length: 11 }, (_, i) => (i % 4 === 2 ? '#...##......#' : '#...........#')),
      '#############',
    ]
    const walled: RoomPlan = {
      ...plan,
      tiles,
      things: {
        ...things,
        Walker: { traits: { platformWalker: { extraJumps: 2 } }, box: [-8, -24, 16, 24] },
      },
      copies: [
        ['Walker', 60, 90],
        ['Mover', 100, 60],
        ['Ball', 200, 60],
        ['Fox', 350, 300],
      ],
    }
    const width = 32
    await fc.assert(
      fc.property(
        keys,
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 0, max: 5000 }),
        (parts, way, speed) => {
          const play = new Play(room(walled))
          parts.forEach((part, i) => {
            if (i % 3 === 0) {
              play.rule((world, p) => {
                for (const name of ['Walker', 'Mover', 'Ball'])
                  launch(world, p.one(name), way + 77 * i, speed)
              })
            }
            play.step(part.steps, part.keys)
            for (const name of NAMES) {
              for (const { x, y } of play.all(name)) {
                const [x0, x1] = [x - 8, x + 8]
                const [y0, y1] = name === 'Walker' ? [y - 24, y] : [y - 8, y + 8]
                for (let row = Math.floor(y0 / width); row < y1 / width; row++) {
                  for (let column = Math.floor(x0 / width); column < x1 / width; column++) {
                    expect([name, x, y, tiles[row]?.[column]]).toEqual([name, x, y, '.'])
                  }
                }
              }
            }
          })
        },
      ),
      { numRuns: 40 },
    )
  })
})
