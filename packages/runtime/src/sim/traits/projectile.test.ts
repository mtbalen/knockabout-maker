import { describe, expect, it } from 'vitest'
import {
  createCopy,
  hop,
  launch,
  moveTo,
  type ReadCopy,
  setHeight,
  setSetting,
  setTrait,
  type World,
} from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['projectile']>
const range = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      width: 1000,
      height: 400,
      view: more.view ?? 'flat',
      things: {
        Shot: { traits: { projectile: settings }, box: [-4, -4, 8, 8], tall: 6, facings: 1 },
        Wall: { traits: { solid: {} }, box: [0, -100, 20, 200], tall: 40 },
        Ledge: { traits: { oneWayLedge: {} }, box: [-500, 0, 1000, 8] },
        ...more.things,
      },
      copies: more.copies ?? [['Shot', 100, 200]],
      asks: more.asks ?? [],
    }),
  )
const wall: RoomPlan['copies'] = [
  ['Shot', 100, 200],
  ['Wall', 200, 200],
]
const hits = (play: Play) => play.steps('projectile.hitsSolid').length

describe('flying', () => {
  it('goes at its speed, the way its angle says, from its first step', () => {
    const play = range({}, { copies: [['Shot', 100, 200, { angle: 90 }]] }).step(6)
    expect([play.one('Shot').x, play.one('Shot').y]).toEqual([100, expect.closeTo(240)])
    expect(range({ speed: 120, direction: 180 }).step(10).one('Shot').x).toBe(80)
  })
  it('a launch in the rule that makes it beats its settings', () => {
    const play = range({ speed: 100 })
    play.rule((world) => {
      const shot = createCopy(world, 't_shot', 'l_main', { x: 300, y: 200, height: 0 })
      if (shot) launch(world, shot, 270, 240)
    })
    expect(play.step(10).all('Shot')[1]).toMatchObject({ x: 300, y: 160, vy: -240 })
  })
  it('new values of its speed and direction act at once, and equal ones do nothing', () => {
    const play = range({ speed: 100, direction: 0 })
    const set = (name: string, to: number) =>
      play.rule((world, p) => setSetting(world, p.one('Shot'), 'projectile', name, to)).step()
    set('speed', 60)
    expect(play.one('Shot').vx).toBe(60)
    set('direction', 90)
    expect(play.one('Shot')).toMatchObject({ vx: 0, vy: 60 })
    play.rule((world, p) => launch(world, p.one('Shot'), 180, 30)).step()
    set('direction', 90)
    expect(play.one('Shot').vx).toBe(-30)
  })
  it('a launch and a new direction in the same rule keep the launch', () => {
    const play = range({ speed: 100, direction: 0 }).step()
    play.rule((world, p) => {
      launch(world, p.one('Shot'), 180, 30)
      setSetting(world, p.one('Shot'), 'projectile', 'direction', 90)
    })
    expect(play.step().one('Shot')).toMatchObject({ vx: -30, vy: 0 })
  })
  it('one that has stopped keeps its way for when it is given a speed again', () => {
    const play = range({ speed: 100, direction: 90 }).step(3)
    const set = (speed: number) =>
      play.rule((world, p) => setSetting(world, p.one('Shot'), 'projectile', 'speed', speed)).step()
    set(0)
    expect(play.one('Shot').vy).toBe(0)
    set(40)
    expect([play.one('Shot').vx, play.one('Shot').vy]).toEqual([0, 40])
  })
  it('gravity bends its way, and its picture turns with it unless that is off', () => {
    const play = range({ gravity: 600, direction: 0, speed: 100 }).step(30)
    expect(play.one('Shot').y).toBeCloseTo(275, 0)
    expect(play.one('Shot').x).toBeCloseTo(150, 0)
    expect(play.one('Shot').angle).toBeCloseTo(71.6, 0)
    expect(play.one('Shot').facing).toBe(90)
    expect(
      range({ gravity: 600, direction: 0, speed: 100, turnToFace: false }).step(30).one('Shot').angle,
    ).toBe(0)
  })
})

describe('hitting something Solid', () => {
  it('removes it at the end of the step, after the rules have seen it', () => {
    const play = range({}, { copies: wall })
    let seen = 0
    play.rules = (world) => {
      if (world.moments.some(({ id }) => id === 'projectile.hitsSolid')) seen = play.all('Shot').length
    }
    while (hits(play) === 0) play.step()
    expect([seen, play.all('Shot').length, hits(play)]).toEqual([1, 0, 1])
  })
  it('a rule can save it by switching the trait off', () => {
    const play = range({}, { copies: wall })
    play.rules = (world, p) => {
      if (world.moments.some(({ id }) => id === 'projectile.hitsSolid')) {
        setTrait(world, p.one('Shot'), 'projectile', false)
      }
    }
    expect(play.step(30).one('Shot').x).toBe(196)
  })
  it('or stops it there for good, until it is launched', () => {
    const play = range({ onSolid: 'stop', gravity: 300, direction: 0 }, { copies: wall }).step(60)
    const { x, y } = play.one('Shot')
    expect([x, hits(play)]).toEqual([196, 1])
    expect(play.step(30).one('Shot').y).toBe(y)
    play.rule((world, p) => launch(world, p.one('Shot'), 180, 120)).step(5)
    expect(play.one('Shot').x).toBe(186)
  })
  it('a stuck one keeps no speed from a new setting', () => {
    const play = range({ onSolid: 'stop', direction: 0 }, { copies: wall }).step(60)
    expect(play.one('Shot').x).toBe(196)
    play.rule((world, p) => setSetting(world, p.one('Shot'), 'projectile', 'speed', 120))
    expect(play.step().one('Shot')).toMatchObject({ x: 196, vx: 0, vy: 0 })
  })
  it('or lets it through, with one hit for each thing it enters', () => {
    const copies: RoomPlan['copies'] = [...wall, ['Wall', 300, 200]]
    const play = range({ onSolid: 'passThrough' }, { copies }).step(60)
    expect(play.one('Shot').x).toBeCloseTo(500, 0)
    expect(hits(play)).toBe(2)
  })
  it('passing through two walls side by side counts as one thing', () => {
    const copies: RoomPlan['copies'] = [
      ['Shot', 100, 200],
      ['Wall', 200, 200],
      ['Wall', 220, 200],
    ]
    const play = range({ onSolid: 'passThrough' }, { copies }).step(60)
    expect(play.one('Shot').x).toBeCloseTo(500, 0)
    expect(hits(play)).toBe(1)
  })
  it('is never missed, however fast', () => {
    const play = range({ speed: 30000 }, { copies: wall }).step(2)
    expect([hits(play), play.all('Shot').length]).toEqual([1, 0])
  })
  it('leaves the Solid that made it', () => {
    const play = range(
      {},
      {
        copies: [
          ['Shot', 210, 200],
          ['Wall', 200, 200],
        ],
      },
    ).step(10)
    expect([play.one('Shot').x > 260, hits(play)]).toEqual([true, 0])
  })
  describe('made in or beyond something Solid', () => {
    const Gun: ThingPlan = { box: [-10, -10, 20, 20], tall: 28 }
    const Post: ThingPlan = { traits: { solid: {} }, box: [0, -100, 2, 200], tall: 40 }
    /** A gun at 100 makes a shot `ahead` of it, and `then` may change that. The shot has 1 step. */
    const fire = (
      ahead: number,
      others: RoomPlan['copies'],
      settings: Settings = {},
      { after, ...more }: Partial<RoomPlan> & { after?: (world: World, shot: ReadCopy) => void } = {},
    ) => {
      const copies: RoomPlan['copies'] = [['Gun', 100, 200], ...others]
      const play = range(settings, { ...more, things: { Gun, Post, ...more.things }, copies })
      play.rule((world, p) => {
        const gun = p.one('Gun')
        const at = { x: gun.x + ahead, y: gun.y, height: gun.height }
        const shot = createCopy(world, 't_shot', 'l_main', at, gun)
        if (shot) after?.(world, shot)
      })
      expect(play.one('Shot').madeAt).toEqual({ maker: play.one('Gun').serial, x: 100, y: 200 })
      return play
    }
    it('hits it at once, on the near side', () => {
      // In a wall from 120 to 140, and past a post from 110 to 112.
      for (const [ahead, other, x] of [
        [25, 'Wall', 116],
        [30, 'Post', 106],
      ] as const) {
        const play = fire(ahead, [[other, x + 4, 200]], { onSolid: 'stop' }).step()
        expect([play.one('Shot').x, play.one('Shot').madeAt, hits(play)]).toEqual([x, null, 1])
        expect(play.step(30).one('Shot').x).toBe(x)
        expect(hits(play)).toBe(1)
        // As usual, it is removed after the rules have seen it.
        const gone = fire(ahead, [[other, x + 4, 200]]).step()
        expect([gone.all('Shot').length, hits(gone)]).toEqual([0, 1])
      }
    })
    it('touches what it hit', () => {
      const asks: RoomPlan['asks'] = [['Shot', 'Wall']]
      const play = fire(25, [['Wall', 120, 200]], { onSolid: 'stop' }, { asks }).step()
      expect(play.world.contacts.began).toMatchObject([{ side: 180 }])
      // Going in, it was not stopped at any side.
      const into = fire(25, [['Wall', 120, 200]], { onSolid: 'passThrough', speed: 60 }, { asks }).step()
      expect(into.world.contacts.began).toMatchObject([{ side: null }])
    })
    it('flies as before where nothing is in the way, from where it was made', () => {
      const play = fire(30, [['Wall', 300, 200]]).step()
      expect([play.one('Shot').x, hits(play)]).toEqual([expect.closeTo(130 + 400 / 60, 2), 0])
      while (hits(play) === 0) play.step()
      expect(play.all('Shot')).toEqual([])
    })
    it('is not stopped by its maker, nor by what is around the maker', () => {
      const solid = { Gun: { ...Gun, traits: { solid: {} } } }
      expect(fire(12, [], {}, { things: solid }).step(3).one('Shot').x).toBeCloseTo(132, 1)
      // Its gun is in the wall, whose edge is at 115.
      expect(
        fire(12, [['Wall', 95, 200]])
          .step(3)
          .one('Shot').x,
      ).toBeCloseTo(132, 1)
    })
    it('is not stopped by a maker whose shape lies before its position', () => {
      const things = { Gun: { ...Gun, traits: { solid: {} }, box: [10, -10, 20, 20] } as ThingPlan }
      const play = fire(40, [], {}, { things }).step()
      expect([play.one('Shot').x > 140, hits(play)]).toEqual([true, 0])
    })
    it('stays where it was stopped in that same step, gravity or not', () => {
      const play = fire(25, [['Wall', 120, 200]], { onSolid: 'stop', gravity: 3000, direction: 0 }).step()
      expect([play.one('Shot').x, play.one('Shot').y]).toEqual([116, 200])
    })
    it('is not stopped by a ledge below its maker', () => {
      const play = range(
        { direction: 90, gravity: 10 },
        {
          things: { Gun },
          copies: [
            ['Gun', 100, 200],
            ['Ledge', 100, 210],
          ],
        },
      )
      play.rule((world, p) =>
        createCopy(world, 't_shot', 'l_main', { x: 100, y: 230, height: 0 }, p.one('Gun')),
      )
      expect(hits(play.step(2))).toBe(0)
      expect(play.one('Shot').y).toBeGreaterThan(230)
    })
    it('passes through if it may, with one hit', () => {
      const play = fire(25, [['Wall', 120, 200]], { onSolid: 'passThrough' }).step(9)
      expect([play.one('Shot').x, hits(play)]).toEqual([expect.closeTo(185, 1), 1])
    })
    it('counts the height it was given, in an isometric scene', () => {
      const others: RoomPlan['copies'] = [['Wall', 120, 200]]
      const at = (height: number) =>
        hits(
          fire(
            25,
            others,
            {},
            { view: 'isometric', after: (world, shot) => setHeight(world, shot, height) },
          ).step(),
        )
      expect([at(0), at(39), at(40)]).toEqual([1, 1, 0])
    })
    it('is left alone if a rule moved it, if it was made nowhere near a Copy, and later on', () => {
      const moved = fire(
        25,
        [['Wall', 120, 200]],
        {},
        { after: (world, shot) => moveTo(world, shot, 130, 201) },
      )
      expect(moved.step(5).one('Shot').x).toBeCloseTo(130 + 2000 / 60, 1)
      const along = fire(
        25,
        [['Wall', 120, 200]],
        {},
        { after: (world, shot) => moveTo(world, shot, 125, 201) },
      )
      expect(hits(along.step(5))).toBe(0)
      const play = range({}, { things: { Gun, Post }, copies: [['Wall', 120, 200]] })
      play.rule((world) => createCopy(world, 't_shot', 'l_main', { x: 125, y: 200, height: 0 }))
      expect(play.one('Shot').madeAt).toBeNull()
      expect(hits(play.step(5))).toBe(0)
      // Switched on a step late, it only starts there.
      const late = fire(
        25,
        [['Wall', 120, 200]],
        {},
        {
          after: (world, shot) => setTrait(world, shot, 'projectile', false),
        },
      ).step()
      expect(late.one('Shot').madeAt).toBeNull()
      late.rule((world, p) => setTrait(world, p.one('Shot'), 'projectile', true)).step(5)
      expect([late.one('Shot').x > 140, hits(late)]).toEqual([true, 0])
    })
    it('is remembered only for shots', () => {
      const play = range({}, { things: { Gun }, copies: [['Gun', 100, 200]] })
      play.rule((world, p) => createCopy(world, 't_gun', 'l_main', { x: 1, y: 2, height: 0 }, p.one('Gun')))
      expect(play.one('Gun', 1).madeAt).toBeNull()
    })
  })
  it('ledges count only when gravity pulls it down', () => {
    const copies: RoomPlan['copies'] = [
      ['Shot', 100, 200],
      ['Ledge', 100, 260],
    ]
    expect(hits(range({ direction: 90 }, { copies }).step(20))).toBe(0)
    expect(hits(range({ direction: 90, gravity: 10 }, { copies }).step(20))).toBe(1)
  })
})

describe('going away', () => {
  it('after its lifetime, and never with 0', () => {
    const gone = (lifetime: number) => {
      const play = range({ speed: 0, lifetime })
      let steps = 0
      while (play.all('Shot').length > 0 && steps < 400) {
        play.step()
        steps++
      }
      return steps
    }
    expect([gone(3), gone(0.5), gone(0)]).toEqual([180, 30, 400])
  })
  it('64 px outside the scene, unless that is off', () => {
    const left = (removeOutside: boolean) => {
      const play = range({ direction: 180, speed: 60, lifetime: 0, removeOutside })
      let least = 0
      for (let i = 0; i < 300 && play.all('Shot').length > 0; i++)
        least = Math.min(least, play.step().all('Shot')[0]?.x ?? 0)
      return least
    }
    // Its right edge is 4 px ahead of it, and it is taken away in the step that brings it to 64.
    expect(left(true)).toBe(-67)
    expect(left(false)).toBe(-200)
  })
})

describe('on the slanted ground', () => {
  const yard = (settings: Settings, copies: RoomPlan['copies'], more: Partial<RoomPlan> = {}) =>
    range({ direction: 0, ...settings }, { view: 'isometric', copies, ...more })
  it('flies level at its height, over what is lower and into what is not', () => {
    expect(
      hits(
        yard({}, [
          ['Shot', 100, 200, { height: 40 }],
          ['Wall', 200, 200],
        ]).step(40),
      ),
    ).toBe(0)
    expect(
      hits(
        yard({}, [
          ['Shot', 100, 200, { height: 39 }],
          ['Wall', 200, 200],
        ]).step(40),
      ),
    ).toBe(1)
    const play = yard({}, [
      ['Shot', 100, 200, { height: 40 }],
      ['Wall', 200, 200],
    ]).step(40)
    expect(play.one('Shot')).toMatchObject({ height: 40, falling: false })
  })
  it('one that starts on top of something does not fall off it', () => {
    const play = yard({}, [
      ['Shot', 210, 200, { height: 40 }],
      ['Wall', 200, 200],
    ]).step(30)
    expect(play.one('Shot')).toMatchObject({ height: 40, falling: false })
  })
  it('flying level at 0 does not reach the ground; gravity does, which counts as a hit', () => {
    expect(hits(yard({}, [['Shot', 100, 200]]).step(30))).toBe(0)
    const play = yard({ gravity: 600, speed: 100 }, [['Shot', 100, 200, { height: 30 }]])
    while (play.all('Shot').length > 0) play.step()
    expect([hits(play), play.world.step]).toEqual([1, 19])
  })
  it('hitting the ground leaves no falling speed behind', () => {
    const play = yard({ gravity: 600, speed: 100, onSolid: 'stop' }, [
      ['Shot', 100, 200, { height: 30 }],
    ]).step(30)
    expect(play.one('Shot')).toMatchObject({ height: 0, vh: 0 })
    expect(hits(play)).toBe(1)
  })
  it('passing through, it slides along the ground after one hit', () => {
    const settings = { gravity: 600, speed: 100, onSolid: 'passThrough' }
    const play = yard(settings, [['Shot', 100, 200, { height: 30 }]]).step(60)
    expect([hits(play), play.one('Shot').height, play.one('Shot').x]).toEqual([1, 0, expect.closeTo(200, 0)])
  })
  it('its own gravity takes the place of the one of a hop', () => {
    const peak = (gravity: number) => {
      const play = yard({ gravity, speed: 10 }, [['Shot', 100, 200, { height: 5 }]])
      play.rule((world, p) => hop(world, p.one('Shot'), 24))
      let top = 0
      while (play.all('Shot').length > 0 && play.world.step < 150)
        top = Math.max(top, play.step().all('Shot')[0]?.height ?? 0)
      return Math.round(top)
    }
    // Half the gravity, twice the height.
    expect(peak(600)).toBe(53)
  })
  it('a hop ends with a landing and is no hit', () => {
    const play = yard({}, [['Shot', 100, 200]]).step()
    play.rule((world, p) => hop(world, p.one('Shot'), 24)).step(30)
    expect([hits(play), play.steps('copy.lands').length, play.one('Shot').vx]).toEqual([0, 1, 400])
  })
})
