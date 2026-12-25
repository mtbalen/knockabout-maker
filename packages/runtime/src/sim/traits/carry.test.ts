import { describe, expect, it } from 'vitest'
import { createCopy, hop, moveTo, removeCopy, sendHome, setHeight, setTrait } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

const lift = (path: string, more: ThingPlan['traits'] = {}, speed = 60): ThingPlan => ({
  traits: { solid: {}, pathFollower: { path: `h_${path}`, speed }, ...more },
  box: [-40, 0, 80, 10],
  tall: 16,
})
const shaft = (
  copies: RoomPlan['copies'],
  things: RoomPlan['things'] = {},
  view: 'flat' | 'isometric' = 'flat',
) =>
  new Play(
    room({
      width: 2000,
      height: 2000,
      view,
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
        west: [
          [0, 0],
          [-300, 0],
        ],
        slant: [
          [0, 0],
          [120, -90],
        ],
      },
      groups: { swabs: ['Swab'] },
      things: {
        Swab: { traits: { platformWalker: {} }, box: [-8, -24, 16, 24] },
        Tansy: { traits: { topDownMover: { arrowsFollow: 'tiles' } }, box: [-8, -8, 16, 16], tall: 24 },
        Lamp: { box: [-4, -4, 8, 8], tall: 8 },
        Up: lift('up'),
        Down: lift('down'),
        East: lift('east'),
        West: lift('west'),
        Slant: lift('slant'),
        Wall: { traits: { solid: {} }, box: [0, -300, 32, 600], tall: 100 },
        Floor: { traits: { solid: {} }, box: [-500, 0, 1000, 32] },
        Roof: { traits: { solid: {} }, box: [-500, -32, 1000, 32] },
        Leaf: {
          traits: { oneWayLedge: {}, pathFollower: { path: 'h_up', speed: 60 } },
          box: [-40, 0, 80, 6],
        },
        Fall: {
          traits: { oneWayLedge: {}, pathFollower: { path: 'h_down', speed: 60 } },
          box: [-40, 0, 80, 6],
        },
        ...things,
      },
      copies,
    }),
  )
const place = (play: Play, name: string) => [play.one(name).x, play.one(name).y]
const lands = (play: Play) => play.steps('platformWalker.lands').length

describe('riding in a flat scene', () => {
  it.each(['Up', 'Down', 'East', 'Slant', 'Leaf', 'Fall'])('a walker stays exactly on %s', (name) => {
    const play = shaft([
      ['Swab', 1000, 1000],
      [name, 1000, 1000],
    ])
    for (let i = 0; i < 600; i++) {
      play.step()
      expect(place(play, 'Swab')).toEqual(place(play, name))
      expect(play.one('Swab').support).toEqual({ kind: 'copy', serial: 2 })
    }
    expect(lands(play)).toBe(0)
  })
  it('for 10,000 steps', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['Slant', 1000, 1000],
    ]).step(10_000)
    expect(place(play, 'Swab')).toEqual(place(play, 'Slant'))
    expect([lands(play), play.one('Swab').squashed]).toEqual([0, false])
  })
  it('walks on it as on a floor, and keeps its own speed when it leaves', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['East', 1000, 1000],
    ]).step(6, ['right'])
    expect(play.one('Swab').x - play.one('East').x).toBeCloseTo((20 + 40 + 60 + 80 + 100 + 120) / 60, 1)
    play.step(3, ['right', 'action1'])
    expect(play.one('Swab').vx).toBeCloseTo(172)
  })
  it('jumps from a rising lift as high as from a floor', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['Up', 1000, 1000],
    ]).step(20)
    const from = play.one('Swab').y
    let top = from
    for (let i = 0; i < 30; i++) top = Math.min(top, play.step(1, ['action1']).one('Swab').y)
    expect(from - top).toBeGreaterThan(71)
    expect(from - top).toBeLessThan(74)
  })
  it('a wall holds the rider back, and the lift goes on', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['East', 1000, 1000],
      ['Wall', 1020, 990],
    ])
    play.step(20)
    expect(play.one('Swab').x).toBe(1012)
    expect(play.one('East').x).toBe(1020)
  })
  it('a ceiling squashes the rider: the lift passes, and the mark goes when they part', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['Up', 1000, 1000],
      ['Roof', 1000, 966],
    ]).step(15)
    expect(play.one('Swab').squashed).toBe(true)
    expect(play.one('Swab').y - play.one('Up').y).toBeGreaterThan(0)
    const [, y] = place(play, 'Swab')
    play.step(40)
    expect(play.one('Swab').y).toBeGreaterThanOrEqual(y as number)
    expect(play.one('Swab').squashed).toBe(false)
  })
  it('a rising ledge catches a walker that is falling on it', () => {
    const play = shaft([
      ['Swab', 1000, 950],
      ['Leaf', 1000, 1000],
    ]).step(30)
    expect(play.one('Swab').y).toBe(play.one('Leaf').y)
    expect(lands(play)).toBe(1)
  })
  it('dropping through a sinking ledge works', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['Fall', 1000, 1000],
    ])
      .step(10)
      .step(1, ['down', 'action1'])
    play.step(40)
    expect(play.one('Swab').y).toBeGreaterThan(play.one('Fall').y + 30)
  })
  it('only walkers ride: nothing else is held down here', () => {
    const play = shaft([
      ['Tansy', 1000, 992],
      ['East', 1000, 1000],
    ]).step(20)
    expect(place(play, 'Tansy')).toEqual([1000, 992])
  })
  it('a lift switched off or removed carries nobody', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['East', 1000, 1000],
    ]).step(5)
    play.rule((world, p) => setTrait(world, p.one('East'), 'solid', false)).step(20)
    expect(play.one('Swab').y).toBeGreaterThan(1010)
  })
  it('heights mean nothing here', () => {
    const play = shaft([
      ['Swab', 1000, 1000],
      ['Floor', 1000, 1000],
    ]).step(3)
    play.rule((world, p) => setHeight(world, p.one('Floor'), 30, 0.5)).step(40)
    expect([play.one('Floor').height, play.one('Swab').height]).toEqual([30, 0])
  })
})

describe('pushing', () => {
  it('moves a walker along, sideways', () => {
    const things = { Ram: { ...lift('east'), box: [-20, -30, 40, 30] } as ThingPlan }
    const play = shaft(
      [
        ['Swab', 1040, 1000],
        ['Ram', 1000, 1000],
        ['Floor', 1000, 1000],
      ],
      things,
    ).step(60)
    expect(play.one('Swab').x).toBe(play.one('Ram').x + 28)
    expect(play.one('Swab').vx).toBe(0)
  })
  it('against a wall it squashes, leaves it there and passes', () => {
    const things = { Ram: { ...lift('east'), box: [-20, -30, 40, 30] } as ThingPlan }
    const copies: RoomPlan['copies'] = [
      ['Swab', 1040, 1000],
      ['Ram', 1000, 1000],
      ['Floor', 1000, 1000],
      ['Wall', 1060, 990],
    ]
    const play = shaft(copies, things).step(40)
    expect([play.one('Swab').x, play.one('Swab').squashed]).toEqual([1052, true])
    expect(play.one('Ram').x).toBe(1040)
    // It can walk out.
    play.step(40, ['left'])
    expect(play.one('Swab').x).toBeLessThan(1010)
  })
  it('records the contact with what it pushes', () => {
    const play = shaft([
      ['Tansy', 1050, 1005],
      ['East', 1000, 1000],
    ]).step(10)
    expect(play.one('Tansy').x).toBe(play.one('East').x + 48)
    expect(play.world.hits).toEqual([
      expect.objectContaining({ copy: 1, what: { kind: 'copy', serial: 2 }, side: 180 }),
    ])
  })
  it('west, north and south too', () => {
    expect(
      shaft([
        ['Tansy', 950, 1005],
        ['West', 1000, 1000],
      ])
        .step(20)
        .one('Tansy').x,
    ).toBe(932)
    expect(
      shaft([
        ['Tansy', 1000, 990],
        ['Up', 1000, 1000],
      ])
        .step(20)
        .one('Tansy').y,
    ).toBe(972)
    expect(
      shaft([
        ['Tansy', 1000, 1020],
        ['Down', 1000, 1000],
      ])
        .step(20)
        .one('Tansy').y,
    ).toBe(1038)
  })
  it('only whom it affects, and never through a ledge', () => {
    const picky = { East: lift('east', { solid: { affects: 'g_swabs' } }) }
    expect(
      shaft(
        [
          ['Tansy', 1050, 1005],
          ['East', 1000, 1000],
        ],
        picky,
      )
        .step(20)
        .one('Tansy').x,
    ).toBe(1050)
    expect(
      shaft([
        ['Tansy', 1000, 990],
        ['Leaf', 1000, 1000],
      ])
        .step(20)
        .one('Tansy').y,
    ).toBe(990)
  })
  it('not one that it was already around, nor a Path Follower, nor one on another layer', () => {
    expect(
      shaft([
        ['Tansy', 1030, 1005],
        ['East', 1000, 1000],
      ])
        .step(20)
        .one('Tansy').x,
    ).toBe(1030)
    const things = { Cart: { traits: { pathFollower: { path: '' } } } as ThingPlan }
    expect(
      shaft(
        [
          ['Cart', 1050, 1005],
          ['East', 1000, 1000],
        ],
        things,
      )
        .step(20)
        .one('Cart').x,
    ).toBe(1050)
    const fixed = shaft([
      ['Tansy', 550, 305, { layer: 'l_fixed' }],
      ['East', 500, 300],
    ])
    expect(fixed.step(20).one('Tansy').x).toBe(550)
  })
  it('a paddle that a player moves pushes, and other Solids stop it', () => {
    const things = {
      Paddle: { traits: { solid: {}, topDownMover: {} }, box: [-10, -30, 20, 60] } as ThingPlan,
      Ball: { traits: { bouncer: { speed: 0 } } } as ThingPlan,
    }
    const play = shaft(
      [
        ['Paddle', 1000, 1000],
        ['Ball', 1030, 1000],
        ['Wall', 1100, 1000],
      ],
      things,
    )
    play.step(120, ['right'])
    expect(play.one('Paddle').x).toBe(1090)
    expect(play.one('Ball').squashed).toBe(true)
  })
})

describe('resting on things in an isometric scene', () => {
  const iso = (copies: RoomPlan['copies'], things: RoomPlan['things'] = {}) =>
    shaft(copies, things, 'isometric')
  it('a moving Solid carries what rests on it, movers or not', () => {
    const play = iso([
      ['Tansy', 1000, 1005, { height: 16 }],
      ['Lamp', 980, 1005, { height: 16 }],
      ['East', 1000, 1000],
    ])
    const gap = () => [play.one('East').x - play.one('Tansy').x, play.one('East').x - play.one('Lamp').x]
    const before = gap()
    const { x } = play.one('Tansy')
    expect([play.step(60).one('Tansy').x - x, gap()]).toEqual([60, before])
    expect(play.one('Tansy').height).toBe(16)
  })
  it('but nothing that hovers above it or is hopping', () => {
    const play = iso([
      ['Lamp', 1000, 1005, { height: 40 }],
      ['Tansy', 1000, 1005, { height: 16 }],
      ['East', 1000, 1000],
    ])
    play.step(2).rule((world, p) => hop(world, p.one('Tansy'), 24))
    const { x } = play.one('Tansy')
    expect([play.step(20).one('Tansy').x, play.one('Lamp').x]).toEqual([x, 1000])
  })
  it('nor what is on a layer of another kind', () => {
    const play = iso([
      ['Tansy', 550, 305, { layer: 'l_fixed' }],
      ['East', 500, 300],
    ])
    expect(play.step(20).one('Tansy').x).toBe(550)
  })
  it.each(['flat', 'isometric'] as const)('but on another layer of the ground it does, %s', (view) => {
    const play = shaft(
      [
        ['Tansy', 1050, 1005, { layer: 'l_second' }],
        ['East', 1000, 1000],
      ],
      {},
      view,
    )
    expect(play.step(20).one('Tansy').x).toBe(1068)
  })
  it('a pile goes along together', () => {
    const things = {
      Box: { traits: { solid: {} }, box: [-10, 0, 20, 10], tall: 10 } as ThingPlan,
    }
    const play = iso(
      [
        ['Lamp', 1000, 1005, { height: 26 }],
        ['Box', 1000, 1000, { height: 16 }],
        ['East', 1000, 1000],
      ],
      things,
    )
    const [box, lamp] = [play.one('Box').x, play.one('Lamp').x]
    play.step(30)
    expect([play.one('Box').x - box, play.one('Lamp').x - lamp, play.one('Lamp').height]).toEqual([
      30, 30, 26,
    ])
  })
  it('going up it lifts, evenly, and it lets them down again', () => {
    const play = iso(
      [
        ['Tansy', 1000, 1005, { height: 16 }],
        ['East', 1000, 1000],
      ],
      { East: { ...lift('east', {}, 0) } },
    )
    play.step(2).rule((world, p) => setHeight(world, p.one('East'), 30, 1))
    expect([play.step(20).one('East').height, play.one('Tansy').height]).toEqual([10, 26])
    expect(play.step(60).one('Tansy').height).toBe(46)
    play.rule((world, p) => setHeight(world, p.one('East'), 0, 1)).step(60)
    expect([play.one('Tansy').height, play.one('Tansy').falling]).toEqual([16, false])
  })
  it('lowered on to someone it marks them squashed and passes; they can walk out', () => {
    const things = { Slab: { traits: { solid: {} }, box: [-40, -40, 80, 80], tall: 16 } as ThingPlan }
    const play = iso(
      [
        ['Tansy', 1000, 1000],
        ['Slab', 1000, 1000, { height: 60 }],
      ],
      things,
    )
    play.rule((world, p) => setHeight(world, p.one('Slab'), 0, 1)).step(60)
    expect(play.one('Slab').height).toBe(0)
    expect(play.one('Tansy')).toMatchObject({ x: 1000, height: 0, squashed: true })
    play.step(60, ['right'])
    expect(play.one('Tansy').x).toBeGreaterThan(1050)
    expect(play.one('Tansy').squashed).toBe(false)
  })
  it('rising under something that hovers it takes it along', () => {
    const things = { Slab: { traits: { solid: {} }, box: [-40, -40, 80, 80], tall: 16 } as ThingPlan }
    const play = iso(
      [
        ['Tansy', 1000, 1000, { height: 30 }],
        ['Slab', 1000, 1000],
      ],
      things,
    ).step(3)
    play.rule((world, p) => setHeight(world, p.one('Slab'), 40, 1)).step(60)
    expect(play.one('Tansy')).toMatchObject({ height: 56, support: { kind: 'copy', serial: 2 } })
  })
  it('a still thing falls when what it rests on goes, and lands on what is below', () => {
    const things = { Box: { traits: { solid: {} }, box: [-20, -20, 40, 40], tall: 10 } as ThingPlan }
    const copies: RoomPlan['copies'] = [
      ['Lamp', 500, 500, { height: 20 }],
      ['Box', 500, 500],
      ['Box', 500, 500, { height: 10 }],
    ]
    const play = iso(copies, things)
      .step(3)
      .rule((world, p) => removeCopy(world, p.one('Box', 1)))
    play.step(20)
    expect([play.one('Lamp').height, play.steps('copy.lands').length]).toEqual([10, 1])
  })
})

describe('placed on top', () => {
  const Box = { traits: { solid: {} }, box: [-10, 0, 20, 10], tall: 10 } as ThingPlan
  const iso = (copies: RoomPlan['copies'], things: RoomPlan['things'] = {}) =>
    shaft(copies, { Box, ...things }, 'isometric')
  const EAST = ['East', 1000, 1000] as const
  /** How far behind the lift each Lamp is after some steps. */
  const behind = (play: Play, steps = 50) => {
    play.step(steps)
    return play.all('Lamp').map(({ x }) => play.one('East').x - x)
  }
  it('it rests from the scene start, and touches at once, without landing', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 16 }], [...EAST]])
    expect(play.one('Lamp').support).toEqual({ kind: 'copy', serial: 2 })
    expect([behind(play), play.steps('copy.lands')]).toEqual([[0], []])
  })
  it('on a full block too, and falls off its edge', () => {
    const play = new Play(
      room({
        view: 'isometric',
        tiles: ['....', '.#..', '....'],
        things: { Tansy: { traits: { topDownMover: { arrowsFollow: 'tiles' } } } },
        copies: [['Tansy', 48, 48, { height: 32 }]],
      }),
    )
    expect(play.one('Tansy').support?.kind).toBe('tile')
    expect(play.step(60, ['right']).one('Tansy').height).toBe(0)
  })
  it('it hovers a hair above, beside it, inside it, or on a Thing that is no Solid', () => {
    for (const [x, height] of [
      [1000, 16 + 1 / 1024],
      [1000, 17],
      [1044, 16],
      [1000, 15],
    ] as const) {
      const play = iso([['Lamp', x, 1005, { height }], [...EAST]]).step(50)
      expect(play.one('Lamp')).toMatchObject({ x, height, support: null })
    }
    const play = iso([
      ['Lamp', 1000, 1000, { height: 24 }],
      ['Tansy', 1000, 1000],
    ]).step(5)
    expect(play.one('Lamp').support).toBeNull()
  })
  it('a rule that makes one there, gives it that height, or sends it home counts', () => {
    const made = iso([[...EAST]]).step(10)
    made.rule((world, p) =>
      createCopy(world, 't_lamp', 'l_main', { x: p.one('East').x, y: 1005, height: 16 }),
    )
    expect(behind(made)).toEqual([0])
    const given = iso([['Lamp', 1000, 1005, { height: 40 }], [...EAST]])
    given.rule((world, p) => setHeight(world, p.one('Lamp'), 16))
    expect(behind(given)).toEqual([1])
    const home = iso([['Lamp', 1000, 1005, { height: 16 }], [...EAST]]).step(10)
    home.rule((world, p) => sendHome(world, p.one('Lamp')))
    expect([home.one('Lamp').support?.kind, behind(home)]).toEqual(['copy', [11]])
  })
  it('also if a rule gives it the height it has while it rests', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 16 }], [...EAST]])
    play.rules = (world, p) => setHeight(world, p.one('Lamp'), 16)
    expect(behind(play)).toEqual([0])
  })
  it('and if it hovered level with the top, and is given the height it has', () => {
    const play = iso([['Lamp', 500, 500, { height: 16 }], [...EAST]]).step(5)
    play.rule((world, p) => moveTo(world, p.one('Lamp'), p.one('East').x, 1005))
    expect(play.one('Lamp').support).toBeNull()
    play.rule((world, p) => setHeight(world, p.one('Lamp'), 16))
    expect(play.one('Lamp').support).toEqual({ kind: 'copy', serial: 2 })
    expect(play.step(10).steps('copy.lands')).toEqual([])
    // The mark lasts for one step: moved off and on again, it falls or hovers like any other.
    expect(play.one('Lamp').placed).toBe(false)
  })
  it('a height set over some seconds counts when it arrives, not before', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 26 }], [...EAST]])
    play.rule((world, p) => setHeight(world, p.one('Lamp'), 16, 0.5)).step(29)
    expect(play.one('Lamp')).toMatchObject({ x: 1000, support: null })
    expect(play.step(1).one('Lamp').support).toEqual({ kind: 'copy', serial: 2 })
    expect([behind(play), play.steps('copy.lands')]).toEqual([[31], []])
  })
  it('while it has some seconds to go it is on its own, even to the height it has', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 16 }], [...EAST]])
    play.rule((world, p) => setHeight(world, p.one('Lamp'), 16, 0.5)).step(29)
    expect(play.one('Lamp')).toMatchObject({ x: 1001, support: null })
    expect(play.step(1).one('Lamp').support).toEqual({ kind: 'copy', serial: 2 })
  })
  it('it rides on over another top of the same height', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 16 }], ['Slab', 1090, 1000], [...EAST]], {
      Slab: { traits: { solid: {} }, box: [-40, -40, 80, 80], tall: 16 },
    })
    expect(behind(play, 200)).toEqual([0])
  })
  it('one that only moves to where a top is level goes on hovering, by rule or by itself', () => {
    const play = iso([
      ['Lamp', 500, 500, { height: 16 }],
      ['Tansy', 940, 1005, { height: 16 }],
      [...EAST],
    ]).step(5)
    play.rule((world, p) => moveTo(world, p.one('Lamp'), 1010, 1005)).step(40, ['right'])
    expect([play.one('Lamp').x, play.one('Lamp').support, play.one('Tansy').support]).toEqual([
      1010,
      null,
      null,
    ])
    expect(play.one('Tansy').x).toBeGreaterThan(1000)
  })
  it('a Projectile or Path Follower hovers', () => {
    const things = {
      Shot: { traits: { projectile: { speed: 60, direction: 90 } } } as ThingPlan,
      Cart: { traits: { pathFollower: { path: 'h_down', speed: 60 } } } as ThingPlan,
    }
    const play = iso(
      [['Shot', 1000, 1005, { height: 16 }], ['Cart', 980, 1005, { height: 16 }], [...EAST]],
      things,
    )
    expect([play.one('Shot').support, play.one('Cart').support]).toEqual([null, null])
    play.step(60)
    expect([play.one('Shot'), play.one('Cart')].map(({ x, y, height }) => [x, y, height])).toEqual([
      [1000, 1065, 16],
      [980, 1065, 16],
    ])
  })
  it('one on two things stays with the one it has', () => {
    const play = iso([['Lamp', 1000, 1005, { height: 16 }], ['Slab', 1000, 1030], [...EAST]], {
      Slab: { traits: { solid: {} }, box: [-40, -40, 80, 80], tall: 16 },
    })
    expect(play.step(40).one('Lamp')).toMatchObject({ x: 1000, support: { kind: 'copy', serial: 2 } })
  })
  it('a pile goes up and down with its lift', () => {
    const play = iso(
      [
        ['Lamp', 1000, 1005, { height: 36 }],
        ['Box', 1000, 1000, { height: 26 }],
        ['Box', 1000, 1000, { height: 16 }],
        [...EAST],
      ],
      { East: lift('east', {}, 0) },
    )
    const heights = () => [play.one('Lamp').height, ...play.all('Box').map(({ height }) => height)]
    play.rule((world, p) => setHeight(world, p.one('East'), 30, 1)).step(60)
    expect(heights()).toEqual([66, 56, 46])
    play.rule((world, p) => setHeight(world, p.one('East'), 0, 0.5)).step(40)
    expect([heights(), play.steps('copy.lands')]).toEqual([[36, 26, 16], []])
  })
  it('nothing of this in a flat scene, but a walker placed on a lift rides it', () => {
    const play = shaft(
      [
        ['Box', 1000, 990],
        ['Swab', 1020, 1000],
        ['East', 1000, 1000],
      ],
      { Box },
    ).step(50)
    expect([play.one('Box').x, play.one('Swab').x]).toEqual([1000, 1070])
  })
})
