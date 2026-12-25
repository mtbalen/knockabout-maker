// "Is touching" for what the traits move: with the real contacts.
import { describe, expect, it } from 'vitest'
import { hop, setHeight } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

const mover = (path: string, box: ThingPlan['box'] = [-40, 0, 80, 10]) =>
  ({ traits: { solid: {}, pathFollower: { path: `h_${path}`, speed: 60 } }, box, tall: 16 }) as ThingPlan
const stage = (copies: RoomPlan['copies'], asks: [string, string][], view: 'flat' | 'isometric' = 'flat') => {
  const play = new Play(
    room({
      width: 2000,
      height: 2000,
      view,
      asks,
      paths: {
        up: [
          [0, 0],
          [0, -200],
        ],
        down: [
          [0, 0],
          [0, 200],
        ],
        east: [
          [0, 0],
          [300, 0],
        ],
        slant: [
          [0, 0],
          [120, -90],
        ],
      },
      things: {
        Swab: { traits: { platformWalker: {} }, box: [-8, -24, 16, 24] },
        Tansy: { traits: { topDownMover: { arrowsFollow: 'tiles' } }, tall: 24 },
        Ball: { traits: { bouncer: { startAngle: 0, avoidFlatAngles: false } } },
        Shot: { traits: { projectile: {} } },
        Up: mover('up'),
        Down: mover('down'),
        East: mover('east'),
        Slant: mover('slant'),
        Ram: mover('east', [-20, -30, 40, 30]),
        Slab: { traits: { solid: {} }, box: [-40, -40, 80, 80], tall: 16 },
        Leaf: {
          traits: { oneWayLedge: {}, pathFollower: { path: 'h_up', speed: 60 } },
          box: [-40, 0, 80, 6],
        },
        Wall: { traits: { solid: {} }, box: [0, -300, 32, 600], tall: 100 },
        Floor: { traits: { solid: {} }, box: [-500, 0, 1000, 32] },
      },
      copies,
    }),
  )
  return play
}
/** In how many of the next steps the first two Copies touch, as rules see it. */
function touching(play: Play, steps: number): number {
  let count = 0
  const { rules } = play
  play.rules = (world, p) => {
    rules?.(world, p)
    if (world.contacts.touching.some(({ a, b }) => Math.min(a, b) === 1 && Math.max(a, b) === 2)) count++
  }
  play.step(steps)
  play.rules = rules
  return count
}

describe('contacts in a flat scene', () => {
  it.each(['Up', 'Down', 'East', 'Slant', 'Leaf'])('a walker touches %s all the time it rides', (name) => {
    const play = stage(
      [
        ['Swab', 1000, 1000],
        [name, 1000, 1000],
      ],
      [['Swab', name]],
    ).step(1)
    expect(touching(play, 500)).toBe(500)
  })
  it('what is pushed touches what pushes it, though it does not move by itself', () => {
    const play = stage(
      [
        ['Tansy', 1048, 1005],
        ['East', 1000, 1000],
      ],
      [['Tansy', 'East']],
    ).step(1)
    expect(touching(play, 200)).toBe(200)
  })
  it('and what is crushed touches the crusher until it has passed', () => {
    const copies: RoomPlan['copies'] = [
      ['Swab', 1030, 1000],
      ['Ram', 1000, 1000],
      ['Floor', 1000, 1000],
      ['Wall', 1040, 990],
    ]
    const play = stage(copies, [['Swab', 'Ram']]).step(5)
    expect(touching(play, 30)).toBe(30)
    expect(play.one('Swab').squashed).toBe(true)
  })
  it('a rebound and a hit are contacts in the step in which they happen', () => {
    for (const [name, moment] of [
      ['Ball', 'bouncer.rebounds'],
      ['Shot', 'projectile.hitsSolid'],
    ] as const) {
      const play = stage(
        [
          [name, 900, 1000],
          ['Wall', 1000, 1000],
        ],
        [[name, 'Wall']],
      )
      const seen: boolean[] = []
      play.rules = (world) => {
        if (world.moments.some(({ id }) => id === moment)) seen.push(world.contacts.touching.length > 0)
      }
      play.step(60)
      expect([name, seen]).toEqual([name, [true]])
    }
  })
})

describe('contacts in an isometric scene', () => {
  it('one that was put on it touches what carries it from the first step, and after a hop again', () => {
    const play = stage(
      [
        ['Tansy', 1000, 1005, { height: 16 }],
        ['East', 1000, 1000],
      ],
      [['Tansy', 'East']],
      'isometric',
    )
    expect(play.world.contacts.touching).toHaveLength(1)
    expect(touching(play, 5)).toBe(5)
    play.rule((world, p) => hop(world, p.one('Tansy'), 5)).step(20)
    expect(play.one('Tansy').height).toBe(16)
    expect(touching(play, 100)).toBe(100)
  })
  it('one that is lifted from below touches the lift, and so does one it comes down on', () => {
    const lifted = stage(
      [
        ['Tansy', 1000, 1000, { height: 20 }],
        ['Slab', 1000, 1000],
      ],
      [['Tansy', 'Slab']],
      'isometric',
    )
    lifted.rule((world, p) => setHeight(world, p.one('Slab'), 60, 1)).step(10)
    expect(touching(lifted, 60)).toBe(60)
    const under = stage(
      [
        ['Tansy', 1000, 1000],
        ['Slab', 1000, 1000, { height: 40 }],
      ],
      [['Tansy', 'Slab']],
      'isometric',
    )
    under.rule((world, p) => setHeight(world, p.one('Slab'), 0, 1)).step(30)
    expect(touching(under, 40)).toBe(40)
  })
})
