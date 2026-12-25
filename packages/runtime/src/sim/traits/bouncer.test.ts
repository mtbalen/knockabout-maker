import { describe, expect, it } from 'vitest'
import { hop, launch, setProperty, setSetting, setTrait, stop } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['bouncer']>
const court = (settings: Settings = {}, more: Partial<RoomPlan> = {}, seed = 1) =>
  new Play(
    room({
      width: 400,
      height: 300,
      things: {
        Ball: { traits: { bouncer: settings } },
        Post: { traits: { solid: {} }, box: [-20, -20, 40, 40], tall: 40 },
        Ledge: { traits: { oneWayLedge: {} }, box: [-100, 0, 200, 8] },
        ...more.things,
      },
      copies: more.copies ?? [['Ball', 200, 150]],
      view: more.view ?? 'flat',
    }),
    seed,
  )
const speedOf = (play: Play) => Math.hypot(play.one('Ball').vx, play.one('Ball').vy)
const angleOf = (play: Play) => (Math.atan2(play.one('Ball').vy, play.one('Ball').vx) * 180) / Math.PI
const edges = (play: Play) =>
  play.log.filter(({ id }) => id === 'bouncer.hitsEdge').map(({ number }) => number)
/** Straight along, and it stays so. */
const LEVEL = { startAngle: 0, avoidFlatAngles: false }

describe('starting', () => {
  it('goes at its speed and angle', () => {
    const play = court().step()
    expect([speedOf(play), angleOf(play)]).toEqual([expect.closeTo(200), expect.closeTo(45)])
    const other = court({ speed: 90, startAngle: -120 }).step()
    expect([speedOf(other), angleOf(other)]).toEqual([expect.closeTo(90), expect.closeTo(-120)])
  })
  it('random differs with the seed, repeats with it, and avoids flat angles only if asked', () => {
    const angles = (settings: Settings) =>
      Array.from({ length: 200 }, (_, seed) =>
        angleOf(court({ startAngle: 'random', ...settings }, {}, seed).step()),
      )
    const flatness = (angle: number) =>
      Math.min(...[-180, -90, 0, 90, 180].map((axis) => Math.abs(angle - axis)))
    const kept = angles({})
    expect(Math.min(...kept.map(flatness))).toBeGreaterThanOrEqual(9.999)
    expect(Math.max(...kept.map(flatness))).toBeGreaterThan(40)
    expect(new Set(kept.map((angle) => Math.floor(angle / 90))).size).toBe(4)
    expect(angles({})).toEqual(kept)
    expect(Math.min(...angles({ avoidFlatAngles: false }).map(flatness))).toBeLessThan(5)
    expect(Math.min(...angles({ slowDown: 1 }).map(flatness))).toBeLessThan(5)
  })
  it('a launch before its first step, or later, replaces speed and direction', () => {
    const play = court()
    launch(play.world, play.one('Ball'), 90, 320)
    play.step(3)
    expect([play.one('Ball').vx, play.one('Ball').vy]).toEqual([0, 320])
    play.rule((world, p) => launch(world, p.one('Ball'), 180, 50)).step(4)
    expect(play.one('Ball').vx).toBe(-50)
  })
})

describe('rebounds', () => {
  it.each([
    ['edgeEast', 0],
    ['edgeSouth', 90],
    ['edgeWest', 180],
    ['edgeNorth', 270],
  ] as const)('off %s, and only if it is on', (name, side) => {
    const settings = { startAngle: side, avoidFlatAngles: false, speed: 240 }
    const play = court(settings).step(60)
    expect(edges(play)).toEqual([side])
    expect(play.steps('bouncer.rebounds')).toHaveLength(1)
    expect((Math.round(angleOf(play)) + 360) % 360).toBe((side + 180) % 360)
    const { x, y } = court({ ...settings, [name]: false })
      .step(90)
      .one('Ball')
    expect(x < 0 || x > 400 || y < 0 || y > 300).toBe(true)
  })
  it('uses the rest of the step after a hit', () => {
    const play = court({ ...LEVEL, speed: 600 }, { copies: [['Ball', 387, 150]] })
    expect(play.step().one('Ball').x).toBe(387)
  })
  it('off a Solid, without the moment for an edge', () => {
    const play = court(LEVEL, {
      copies: [
        ['Ball', 100, 150],
        ['Post', 200, 150],
      ],
    }).step(30)
    expect(play.one('Ball').vx).toBe(-200)
    expect([play.steps('bouncer.rebounds').length, edges(play).length]).toEqual([1, 0])
  })
  it('both ways at once in a corner', () => {
    const play = court({ startAngle: 45 }, { copies: [['Ball', 390, 290]] }).step(2)
    expect(play.one('Ball').vx).toBeLessThan(0)
    expect(play.one('Ball').vy).toBeLessThan(0)
    expect(edges(play)).toEqual([0, 90])
    expect(play.steps('bouncer.rebounds')).toHaveLength(1)
  })
  it('multiplies its speed by the energy kept each time', () => {
    expect(speedOf(court({ ...LEVEL, energyKept: 50 }).step(80))).toBeCloseTo(100)
    expect(speedOf(court({ ...LEVEL, energyKept: 150 }).step(80))).toBeCloseTo(300)
  })
  it('keeps its speed for ever at 100 %, and stays inside', () => {
    const play = court({ startAngle: 33 })
    for (let i = 0; i < 3000; i++) {
      const { x, y } = play.step().one('Ball')
      expect(x >= 8 && x <= 392 && y >= 8 && y <= 292).toBe(true)
    }
    expect(speedOf(play)).toBeCloseTo(200, 6)
  })
  it('keeps 10 degrees from both axes, unless that is off or it is a ball that slows', () => {
    const after = (settings: Settings) => {
      const play = court({ startAngle: 3, ...settings })
      while (play.steps('bouncer.rebounds').length === 0) play.step()
      return Math.round(angleOf(play) * 1000) / 1000
    }
    expect(after({})).toBe(170)
    expect(after({ avoidFlatAngles: false })).toBe(177)
    expect(after({ slowDown: 1 })).toBe(177)
    expect(after({ startAngle: 87 })).toBe(-80)
  })
  it('gives up after four hits in a step', () => {
    const copies: RoomPlan['copies'] = [
      ['Ball', 200, 150],
      ['Post', 229, 150],
      ['Post', 171, 150],
    ]
    const play = court({ ...LEVEL, speed: 6000 }, { copies })
    expect(play.step().world.hits).toHaveLength(4)
    expect(Math.abs(play.one('Ball').x - 200)).toBeLessThanOrEqual(1)
  })
  it('does not go through a thin wall, however fast', () => {
    const things = { Wall: { traits: { solid: {} }, box: [0, -150, 1, 300] } as ThingPlan }
    const play = court(
      { ...LEVEL, speed: 20000 },
      {
        things,
        copies: [
          ['Ball', 100, 150],
          ['Wall', 200, 150],
        ],
      },
    )
    for (let i = 0; i < 50; i++) expect(play.step().one('Ball').x).toBeLessThanOrEqual(192)
  })
  it('ledges count only with gravity', () => {
    const down = (gravity: number) => {
      const copies: RoomPlan['copies'] = [
        ['Ball', 200, 50],
        ['Ledge', 200, 150],
      ]
      const play = court({ startAngle: 90, gravity, avoidFlatAngles: false }, { copies })
      return Math.max(...Array.from({ length: 200 }, () => play.step().one('Ball').y))
    }
    expect(down(0)).toBeGreaterThan(280)
    expect(down(600)).toBeLessThanOrEqual(142)
  })
})

describe('speed', () => {
  it('nothing tops it up; a new value of the setting, a launch or a stop replaces it', () => {
    const play = court({ ...LEVEL, energyKept: 50 }).step(80)
    const set = (speed: number) =>
      play.rule((world, p) => setSetting(world, p.one('Ball'), 'bouncer', 'speed', speed)).step()
    set(200)
    expect(speedOf(play)).toBeCloseTo(100)
    set(80)
    expect([speedOf(play), Math.round(play.one('Ball').vx)]).toEqual([expect.closeTo(80), -80])
    play.rule((world, p) => stop(world, p.one('Ball'))).step(5)
    expect(speedOf(play)).toBe(0)
    set(70)
    expect(play.one('Ball').vx).toBeCloseTo(-70)
  })
  it('a rule may set the speeds themselves', () => {
    const play = court()
      .step()
      .rule((world, p) => {
        setProperty(world, p.one('Ball'), 'speedX', -30)
        setProperty(world, p.one('Ball'), 'speedY', 0)
      })
    expect(play.step().one('Ball').vx).toBe(-30)
  })
  it('slows to a stop: a kick of 300 rolls for 2.5 s and about 375 px', () => {
    const things = { Ball: { traits: { bouncer: { speed: 0, slowDown: 120 } } } as ThingPlan }
    const play = new Play(room({ width: 2000, things, copies: [['Ball', 100, 150]] }))
    expect(play.step(5).one('Ball').x).toBe(100)
    play.rule((world, p) => launch(world, p.one('Ball'), 0, 300))
    let steps = 0
    while (play.step().one('Ball').vx > 0) steps++
    expect(steps).toBe(150)
    expect(Math.abs(play.one('Ball').x - 475)).toBeLessThan(3)
  })
  it('a ball at rest given a speed starts at its start angle', () => {
    const play = court({ speed: 0, startAngle: 90 }).step(3)
    play.rule((world, p) => setSetting(world, p.one('Ball'), 'bouncer', 'speed', 60)).step()
    expect([play.one('Ball').vx, play.one('Ball').vy]).toEqual([0, 60])
  })
  it('after another mover it keeps the direction and uses its own speed', () => {
    const things = {
      Ball: { traits: { topDownMover: {}, bouncer: { speed: 90 } }, off: ['bouncer'] } as ThingPlan,
    }
    const switched = (keys: 'left'[]) => {
      const play = court({}, { things }).step(20, keys)
      play.rule((world, p) => setTrait(world, p.one('Ball'), 'bouncer', true), keys).step()
      return [Math.round(speedOf(play)), Math.round(Math.abs(angleOf(play)))]
    }
    expect([switched(['left']), switched([])]).toEqual([
      [90, 180],
      [90, 45],
    ])
  })
  it('faces the way it goes, at once after a rebound', () => {
    const play = court(LEVEL, { copies: [['Ball', 389, 150]] }).step()
    expect([play.one('Ball').vx, play.one('Ball').facing, play.one('Ball').direction]).toEqual([
      -200, 180, 180,
    ])
  })
})

describe('gravity', () => {
  it('pulls down, and a ball that keeps its energy comes back to the same height for ever', () => {
    const play = court({ speed: 0, gravity: 600 }, { copies: [['Ball', 200, 100]] })
    let top = 300
    for (let i = 0; i < 6000; i++) {
      const { y } = play.step().one('Ball')
      if (i > 5000) top = Math.min(top, y)
    }
    expect(Math.abs(top - 100)).toBeLessThan(2)
  })
  it('one that loses energy bounces lower, then lies still without rebounding for ever', () => {
    const play = court({ speed: 0, gravity: 600, energyKept: 60 }, { copies: [['Ball', 200, 100]] }).step(900)
    const count = play.steps('bouncer.rebounds').length
    expect(count).toBeGreaterThan(4)
    expect(count).toBeLessThan(20)
    expect(play.one('Ball').y).toBe(292)
    expect(play.step(100).steps('bouncer.rebounds')).toHaveLength(count)
  })
  it('may pull up', () => {
    const play = court({ speed: 0, gravity: -600, energyKept: 40 }).step(300)
    const count = play.steps('bouncer.rebounds').length
    expect([play.one('Ball').y, play.step(60).steps('bouncer.rebounds').length]).toEqual([8, count])
  })
})

describe('on the slanted ground', () => {
  const pitch = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
    court(settings, { view: 'isometric', ...more })
  it('rebounds from the edges of the ground as in a flat scene', () => {
    const [flat, slanted] = [court({ startAngle: 33 }), pitch({ startAngle: 33 })]
    for (let i = 0; i < 300; i++) {
      const [a, b] = [flat.step().one('Ball'), slanted.step().one('Ball')]
      expect([a.x, a.y]).toEqual([b.x, b.y])
    }
  })
  it('is not falling for the rules while its own gravity bounces it, and never lands', () => {
    const play = pitch({ speed: 0, gravity: 600 }, { copies: [['Ball', 200, 150, { height: 50 }]] }).step(5)
    play.rule((world, p) => hop(world, p.one('Ball'), 30))
    for (let i = 0; i < 100; i++) expect(play.step().one('Ball').falling).toBe(false)
    expect(play.steps('copy.lands')).toEqual([])
  })
  it('loses energy in height too, and comes to rest', () => {
    const settings = { speed: 0, gravity: 600, energyKept: 60 }
    const play = pitch(settings, { copies: [['Ball', 200, 150, { height: 50 }]] })
    while (play.steps('bouncer.rebounds').length === 0) play.step()
    let top = 0
    while (play.steps('bouncer.rebounds').length === 1) top = Math.max(top, play.step().one('Ball').height)
    expect(top).toBeCloseTo(50 * 0.36, 0)
    const count = play.step(600).steps('bouncer.rebounds').length
    expect(count).toBeLessThan(20)
    expect([play.one('Ball').height, play.step(60).steps('bouncer.rebounds').length]).toEqual([0, count])
  })
  it('gravity acts on height, and it bounces off the ground', () => {
    const play = pitch({ speed: 0, gravity: 600 }, { copies: [['Ball', 200, 150, { height: 50 }]] })
    const heights = Array.from({ length: 200 }, () => play.step().one('Ball').height)
    expect(Math.min(...heights)).toBeLessThan(5)
    expect(Math.max(...heights.slice(60))).toBeGreaterThan(48)
    expect(play.one('Ball').y).toBe(150)
    expect(play.steps('bouncer.rebounds').length).toBeGreaterThan(2)
    expect(edges(play)).toEqual([])
  })
  it.each([
    [48, 34],
    [16.8, 21],
    [5.9, 12],
  ])('a hop of %d never rebounds: it keeps its way and lands on step %d', (height, step) => {
    const play = pitch({ ...LEVEL, speed: 100 }, { copies: [['Ball', 50, 150]] }).step(2)
    play.rule((world, p) => hop(world, p.one('Ball'), height))
    const start = play.world.step
    const { x } = play.one('Ball')
    const heights = Array.from({ length: 60 }, () => play.step().one('Ball').height)
    expect(Math.abs(Math.max(...heights) - height)).toBeLessThan(0.4)
    expect(play.steps('copy.lands').map((at) => at - start)).toEqual([step])
    expect(play.steps('bouncer.rebounds')).toEqual([])
    expect(play.one('Ball').x - x).toBeCloseTo(100, 0)
  })
  it('slow down still applies in the air', () => {
    const play = pitch({ slowDown: 120 }).step(1)
    play.rule((world, p) => hop(world, p.one('Ball'), 24))
    const before = speedOf(play)
    expect(speedOf(play.step(10))).toBeCloseTo(before - 20)
  })
  it('lands on a Solid, rolls off it and falls', () => {
    const things = { Pallet: { traits: { solid: {} }, box: [-30, -30, 60, 60], tall: 14 } as ThingPlan }
    const play = pitch(
      { ...LEVEL, speed: 100 },
      {
        things,
        copies: [
          ['Ball', 100, 150],
          ['Pallet', 160, 150],
        ],
      },
    )
    play.rule((world, p) => hop(world, p.one('Ball'), 30)).step(35)
    expect(play.one('Ball').height).toBe(14)
    play.step(50)
    expect([play.one('Ball').height, play.one('Ball').vx]).toEqual([0, 100])
  })
  it('passes under a bar that it would hit if it were lifted', () => {
    const things = { Bar: { traits: { solid: {} }, box: [0, -150, 10, 300], tall: 116 } as ThingPlan }
    const copies: RoomPlan['copies'] = [
      ['Ball', 100, 150],
      ['Bar', 200, 150, { height: 44 }],
    ]
    expect(pitch(LEVEL, { things, copies }).step(45).one('Ball').x).toBeGreaterThan(220)
    const high = pitch(LEVEL, { things, copies }).rule((world, p) => hop(world, p.one('Ball'), 60))
    expect(high.step(45).one('Ball').vx).toBe(-200)
  })
})
