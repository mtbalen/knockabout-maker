import { describe, expect, it } from 'vitest'
import { askTrait, launch, moveTo, setSetting, setTrait } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['pathFollower']>
/** An L: 60 east, then 30 south. */
const walk = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      width: 1000,
      height: 1000,
      view: more.view ?? 'flat',
      paths: {
        ell: [
          [0, 0],
          [60, 0],
          [60, 30],
        ],
        dot: [[0, 0]],
        none: [
          [0, 0],
          [0, 0],
        ],
      },
      things: {
        Cart: { traits: { pathFollower: { path: 'h_ell', speed: 60, ...settings } } },
        Wall: { traits: { solid: {} } },
        ...more.things,
      },
      copies: more.copies ?? [['Cart', 100, 200]],
    }),
  )
const at = (play: Play) => [play.one('Cart').x - 100, play.one('Cart').y - 200]
const points = (play: Play) => play.steps('pathFollower.reachesPoint')
const ends = (play: Play) => play.steps('pathFollower.reachesEnd')

describe('following', () => {
  it('goes at an even speed, corners included, through everything', () => {
    const play = walk(
      {},
      {
        copies: [
          ['Cart', 100, 200],
          ['Wall', 130, 200],
        ],
      },
    ).step(30)
    expect(at(play)).toEqual([30, 0])
    expect(at(play.step(31))).toEqual([60, 1])
    expect(play.one('Cart')).toMatchObject({ vx: 0, vy: 60, facing: 90 })
    const quick = walk({ speed: 100 }).step(37)
    expect(at(quick)[1]).toBeCloseTo(1.67, 1)
  })
  it('back and forth', () => {
    const play = walk().step(90)
    expect(at(play)).toEqual([60, 30])
    expect(at(play.step(10))).toEqual([60, 20])
    expect(at(play.step(80))).toEqual([0, 0])
    expect(at(play.step(10))).toEqual([10, 0])
    expect(points(play)).toEqual([60, 90, 120, 180])
    expect(ends(play)).toEqual([90])
  })
  it('round and round, with a straight leg home', () => {
    const play = walk({ atEnd: 'loop' }).step(90)
    expect(at(play)).toEqual([60, 30])
    const home = Math.hypot(60, 30)
    play.step(30)
    expect(at(play)[0]).toBeCloseTo(60 - (30 * 60) / home, 1)
    expect(at(play)[1]).toBeCloseTo(30 - (30 * 30) / home, 1)
    play.step(Math.ceil(home) - 30)
    expect(points(play)).toEqual([60, 90, 158])
    expect(at(play.step(9))[0]).toBeCloseTo(9 + 68 - home, 1)
    expect(ends(play)).toEqual([90])
  })
  it('or stops at the end for good', () => {
    const play = walk({ atEnd: 'stop' }).step(200)
    expect(at(play)).toEqual([60, 30])
    expect([ends(play), play.one('Cart').vy]).toEqual([[90], 0])
  })
  it('waits at every point', () => {
    const play = walk({ wait: 0.5 }).step(90)
    expect(at(play)).toEqual([60, 0])
    expect(at(play.step(1))).toEqual([60, 1])
    expect(points(play.step(200))).toEqual([60, 120, 180, 270])
  })
  it('tells how far along it is', () => {
    const progress = (settings: Settings, steps: number) =>
      walk(settings).step(steps).trait('Cart', 'pathFollower').readings.progress
    expect([progress({}, 45), progress({}, 90), progress({}, 135)]).toEqual([50, 100, 50])
    expect(progress({ atEnd: 'loop' }, 90)).toBeCloseTo((100 * 90) / (90 + Math.hypot(60, 30)))
  })
  it('starts part of the way along, without a glide', () => {
    const play = walk({ startPosition: 50 }).step()
    expect(at(play)).toEqual([46, 0])
    expect(play.one('Cart').snap).toBe(true)
    expect(at(walk({ startPosition: 100 }).step(11))).toEqual([60, 19])
  })
  it('turns to face its way only if told to', () => {
    expect(walk().step(70).one('Cart').angle).toBe(0)
    expect(walk({ turnToFace: true }).step(70).one('Cart').angle).toBe(90)
  })
  it('several share one path from their own places, and keep their heights', () => {
    const copies: RoomPlan['copies'] = [
      ['Cart', 100, 200, { height: 12 }],
      ['Cart', 500, 600],
    ]
    const play = walk({}, { copies, view: 'isometric' }).step(30)
    expect(play.all('Cart').map(({ x, y, height }) => [x, y, height])).toEqual([
      [130, 200, 12],
      [530, 600, 0],
    ])
  })
  it.each(['h_dot', 'h_none', 'h_gone', ''])('stands still on the path "%s"', (path) => {
    for (const atEnd of ['backAndForth', 'loop', 'stop']) {
      const play = walk({ path, atEnd, wait: 0 }).step(20)
      expect([...at(play), play.trait('Cart', 'pathFollower').readings.progress]).toEqual([0, 0, 0])
    }
  })
  it('a speed longer than the path does no harm', () => {
    const play = walk({ speed: 100000 }).step(50)
    expect(at(play)[0]).toBeGreaterThanOrEqual(0)
    expect(at(play)[0]).toBeLessThanOrEqual(60)
  })
  it('reports the velocity it travels with', () => {
    expect(walk().step(10).one('Cart')).toMatchObject({ vx: 60, vy: 0 })
  })
  it('a step longer than the path reaches the end, and no further', () => {
    const play = walk({ speed: 6000 }).step()
    expect(at(play)).toEqual([60, 30])
    expect([points(play), ends(play)]).toEqual([[1, 1], [1]])
  })
})

describe('easing at the ends', () => {
  it('starts and stops gently, arrives exactly, and is as fast as ever between', () => {
    const play = walk({ ease: true })
    const speeds: number[] = []
    while (ends(play).length === 0) speeds.push(Math.hypot(play.step().one('Cart').vx, play.one('Cart').vy))
    expect(at(play)).toEqual([60, 30])
    expect(speeds[0]).toBeLessThan(5)
    expect(speeds.at(-1)).toBeLessThan(5)
    expect(speeds.indexOf(60)).toBeGreaterThan(25)
    expect(speeds.indexOf(60)).toBeLessThan(33)
    expect(speeds.length).toBeGreaterThan(115)
    expect(speeds.length).toBeLessThan(125)
    for (let i = 1; i < speeds.length; i++) expect(Math.abs(speeds[i]! - speeds[i - 1]!)).toBeLessThan(4)
    play.step(5)
    expect(at(play)[1]).toBeGreaterThan(29)
  })
  it('a loop has no ends', () => {
    expect(at(walk({ ease: true, atEnd: 'loop' }).step(10))).toEqual([10, 0])
  })
})

describe('rules', () => {
  it('can send it back to the start, even from a stop at the end', () => {
    const play = walk({ atEnd: 'stop' }).step(120)
    play.rule((world, p) => askTrait(world, p.one('Cart'), 'pathFollower', 'restart')).step()
    expect(at(play)).toEqual([1, 0])
    expect(play.one('Cart').snap).toBe(true)
    expect(at(play.step(89))).toEqual([60, 30])
  })
  it('that move it make it walk back to the nearest point and go on from there', () => {
    const play = walk()
      .step(10)
      .rule((world, p) => moveTo(world, p.one('Cart'), 130, 180))
    expect(at(play.step(10))).toEqual([30, -10])
    expect(at(play.step(10))).toEqual([30, 0])
    expect(at(play.step(10))).toEqual([40, 0])
  })
  it('that move it near its second leg make it go on along that one', () => {
    const play = walk()
      .step(10)
      .rule((world, p) => moveTo(world, p.one('Cart'), 180, 220))
    expect(at(play.step(10))).toEqual([70, 20])
    expect(at(play.step(10))).toEqual([60, 20])
    expect(at(play.step(5))).toEqual([60, 25])
  })
  it('that restart or move it end its wait', () => {
    const play = walk({ wait: 2 }).step(70)
    play.rule((world, p) => askTrait(world, p.one('Cart'), 'pathFollower', 'restart')).step(10)
    expect(at(play)).toEqual([10, 0])
    play
      .step(60)
      .rule((world, p) => moveTo(world, p.one('Cart'), 130, 200))
      .step(10)
    expect(at(play)[0]).toBeGreaterThan(35)
  })
  it('that move it near a later leg do the same', () => {
    const project = room({
      paths: {
        hook: [
          [0, 0],
          [60, 0],
          [60, 30],
          [0, 90],
        ],
      },
      things: { Cart: { traits: { pathFollower: { path: 'h_hook', speed: 60 } } } },
      copies: [['Cart', 100, 200]],
    })
    const play = new Play(project).step(5).rule((world, p) => moveTo(world, p.one('Cart'), 140, 270))
    // The nearest point of the slanting leg is (30, 60), 14 px away.
    expect(at(play.step(14))).toEqual([expect.closeTo(30, 0), expect.closeTo(60, 0)])
    const [x, y] = at(play.step(20)) as [number, number]
    expect([x + y, x]).toEqual([expect.closeTo(90, 1), expect.closeTo(16, -0.5)])
  })
  it('that launch it are overruled', () => {
    const play = walk()
      .step(10)
      .rule((world, p) => launch(world, p.one('Cart'), 90, 300))
    expect(at(play.step())).toEqual([12, 0])
  })
  it('that change its speed or its end act on the next step', () => {
    const play = walk({ atEnd: 'stop' }).step(100)
    play.rule((world, p) => setSetting(world, p.one('Cart'), 'pathFollower', 'atEnd', 'backAndForth'))
    expect(at(play.step(10))).toEqual([60, 20])
    play.rule((world, p) => setSetting(world, p.one('Cart'), 'pathFollower', 'speed', 120))
    expect(at(play.step(1))).toEqual([60, 17])
  })
  it('that switch to it from another mover send it to the nearest point, from where it is', () => {
    const things = {
      Cart: {
        traits: { topDownMover: {}, pathFollower: { path: 'h_ell', speed: 60, startPosition: 50 } },
        off: ['pathFollower'],
      } as ThingPlan,
    }
    const play = walk({}, { things }).step(30, ['up'])
    const [, y] = at(play) as [number, number]
    play.rule((world, p) => setTrait(world, p.one('Cart'), 'pathFollower', true), ['up'])
    const from = at(play)[1] as number
    expect(from).toBeLessThan(y)
    expect(at(play.step())).toEqual([0, from + 1])
  })
  it('switching it off and on again does not restart it part of the way along', () => {
    const play = walk({ startPosition: 50 }).step()
    play.rule((world, p) => setTrait(world, p.one('Cart'), 'pathFollower', false))
    play.rule((world, p) => moveTo(world, p.one('Cart'), 100, 200))
    play.rule((world, p) => setTrait(world, p.one('Cart'), 'pathFollower', true))
    expect(at(play.step())).toEqual([1, 0])
  })
  it('a restart while it goes back does not raise the first point again', () => {
    const play = walk().step(100)
    play.rule((world, p) => askTrait(world, p.one('Cart'), 'pathFollower', 'restart'))
    expect(at(play.step())).toEqual([1, 0])
    expect(points(play)).toEqual([60, 90])
  })
  it('moved to a point as near two legs, it walks to the first of them', () => {
    const play = walk()
      .step(10)
      .rule((world, p) => moveTo(world, p.one('Cart'), 130, 230))
    expect(at(play.step())).toEqual([30, 29])
  })
  it('moved after a stop at the end, it goes on from the nearest point', () => {
    const play = walk({ atEnd: 'stop' })
      .step(120)
      .rule((world, p) => moveTo(world, p.one('Cart'), 130, 200))
    expect(at(play.step(2))).toEqual([31, 0])
  })
  it('changing its end while it goes back makes it go forward', () => {
    const play = walk().step(100)
    play.rule((world, p) => setSetting(world, p.one('Cart'), 'pathFollower', 'atEnd', 'loop'))
    expect(at(play.step())).toEqual([60, 20])
  })
})
