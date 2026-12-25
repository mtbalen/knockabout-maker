import { describe, expect, it } from 'vitest'
import { launch, moveTo, removeCopy, setSetting, setTrait } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['chaser']>
const meadow = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      width: 1000,
      height: 1000,
      view: more.view ?? 'flat',
      groups: { prey: ['Lamb', 'Kid'] },
      things: {
        Fox: { traits: { chaser: { target: 't_lamb', ...settings } } },
        Lamb: {},
        Kid: {},
        Wall: { traits: { solid: {} }, box: [-10, -40, 20, 80] },
        ...more.things,
      },
      copies: more.copies ?? [
        ['Fox', 500, 500],
        ['Lamb', 600, 500],
      ],
    }),
  )
const sees = (play: Play) => play.trait('Fox', 'chaser').readings.seesTarget
const speed = (play: Play) => Math.hypot(play.one('Fox').vx, play.one('Fox').vy)

describe('chasing', () => {
  it('goes to its target at its speed and stops on it without shaking', () => {
    const play = meadow().step(10)
    expect(play.one('Fox').x).toBe(515)
    expect(meadow({ speed: 150 }).step(10).one('Fox').x).toBe(525)
    play.step(100)
    expect(play.one('Fox')).toMatchObject({ x: 600, y: 500, vx: 0 })
  })
  it('stops within its distance', () => {
    expect(meadow({ stopWithin: 40 }).step(200).one('Fox').x).toBeCloseTo(560, 1)
  })
  it('sees as far as its range, the exact distance included, and with 0 for ever', () => {
    const at = (x: number, range?: number) =>
      sees(
        meadow(range === undefined ? {} : { range }, {
          copies: [
            ['Fox', 100, 500],
            ['Lamb', x, 500],
          ],
        }).step(),
      )
    expect([at(400), at(401), at(201, 100), at(200, 100), at(900, 0)]).toEqual([
      true,
      false,
      false,
      true,
      true,
    ])
  })
  it('stands still with nothing to follow, and says so', () => {
    const play = meadow({ target: 't_kid' }).step(5)
    expect([sees(play), play.one('Fox').x]).toEqual([false, 500])
    play.rule((world, p) => setTrait(world, p.one('Fox'), 'chaser', false)).step()
    expect(sees(play)).toBeUndefined()
  })
  it('stops at once when its target goes', () => {
    const play = meadow(
      {},
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 560, 600],
        ],
      },
    ).step(5)
    play.rule((world, p) => removeCopy(world, p.one('Lamb'))).step()
    expect(play.one('Fox')).toMatchObject({ vx: 0, vy: 0 })
  })
  it('chooses the nearest of a Group, and the first made if two are as near', () => {
    const chosen = (copies: RoomPlan['copies']) =>
      meadow({ target: 'g_prey' }, { copies }).step().trait('Fox', 'chaser').memory.target
    expect(
      chosen([
        ['Fox', 500, 500],
        ['Lamb', 650, 500],
        ['Kid', 500, 400],
      ]),
    ).toBe(3)
    expect(
      chosen([
        ['Fox', 500, 500],
        ['Lamb', 600, 500],
        ['Kid', 500, 400],
      ]),
    ).toBe(2)
  })
  it('looks again every 10 steps, or at once when its target has gone', () => {
    const play = meadow(
      { speed: 0 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 600, 500],
          ['Lamb', 700, 500],
        ],
      },
    )
    const target = () => play.trait('Fox', 'chaser').memory.target
    play.step()
    play.rule((world, p) => moveTo(world, p.one('Lamb', 1), 520, 500))
    expect([target(), play.step(8) && target(), play.step() && target()]).toEqual([2, 2, 3])
    play.rule((world, p) => removeCopy(world, p.one('Lamb', 1))).step()
    expect(target()).toBe(2)
  })
  it('a target that comes into range waits for the next look round', () => {
    const play = meadow(
      { speed: 0 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 900, 500],
        ],
      },
    ).step()
    play.rule((world, p) => moveTo(world, p.one('Lamb'), 520, 500))
    expect(sees(play.step(8))).toBe(false)
    expect(sees(play.step())).toBe(true)
  })
  it('a still one starts its heading from its facing', () => {
    const play = meadow(
      { turningLimit: 90 },
      {
        copies: [
          ['Fox', 500, 500, { facing: 90 }],
          ['Lamb', 400, 500],
        ],
      },
    ).step()
    expect(play.one('Fox').direction).toBeCloseTo(91.5, 5)
  })
  it('a new target setting counts at once', () => {
    const play = meadow(
      {},
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 600, 500],
          ['Kid', 500, 400],
        ],
      },
    ).step(3)
    play.rule((world, p) => setSetting(world, p.one('Fox'), 'chaser', 'target', 't_kid')).step()
    expect(play.one('Fox').vy).toBeCloseTo(-90, 0)
  })
  it('running away does not stop within its distance', () => {
    const play = meadow(
      { mode: 'away', stopWithin: 40 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 541, 500],
        ],
      },
    ).step()
    expect(play.one('Fox').vx).toBe(-90)
  })
  it('with no speed it does not turn its heading', () => {
    const play = meadow(
      { speed: 0, turningLimit: 90 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 500, 700],
        ],
      },
    ).step()
    play.rule((world, p) => setSetting(world, p.one('Fox'), 'chaser', 'speed', 90))
    expect(play.step().one('Fox').direction).toBeCloseTo(1.5, 5)
  })
  it('runs away if that is its mode, only from what it sees', () => {
    const play = meadow({ mode: 'away', range: 150 }).step(5)
    expect(play.one('Fox').vx).toBe(-90)
    play.step(200)
    expect([play.one('Fox').vx, sees(play)]).toEqual([0, false])
    expect(play.one('Fox').x).toBeLessThan(451)
    expect(play.one('Fox').x).toBeGreaterThan(430)
  })
  it('runs straight away, in both directions of the ground', () => {
    const play = meadow(
      { mode: 'away' },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 530, 560],
        ],
      },
    ).step()
    const { vx, vy } = play.one('Fox')
    expect([vx < 0, vy < 0, vy / vx]).toEqual([true, true, expect.closeTo(2)])
  })
  it('slides along a wall', () => {
    const play = meadow(
      {},
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 600, 560],
          ['Wall', 530, 500],
        ],
      },
    ).step(40)
    expect(play.one('Fox').x).toBe(512)
    expect(play.one('Fox').y).toBeGreaterThan(520)
  })
  it('a layer fixed to the screen is another world', () => {
    const copies: RoomPlan['copies'] = [
      ['Fox', 500, 500],
      ['Lamb', 520, 500, { layer: 'l_fixed' }],
    ]
    expect(sees(meadow({}, { copies }).step())).toBe(false)
  })
  it('overrules a launch, and replaces the velocity it had', () => {
    const play = meadow()
      .step(3)
      .rule((world, p) => launch(world, p.one('Fox'), 90, 500))
      .step()
    expect(play.one('Fox')).toMatchObject({ vx: 90, vy: 0, facing: 0 })
  })
  it('heights do not count when it chooses', () => {
    const copies: RoomPlan['copies'] = [
      ['Fox', 500, 500],
      ['Lamb', 520, 500, { height: 400 }],
      ['Lamb', 560, 500],
    ]
    expect(meadow({}, { copies, view: 'isometric' }).step().trait('Fox', 'chaser').memory.target).toBe(2)
  })
})

describe('the turning limit', () => {
  const copies: RoomPlan['copies'] = [
    ['Fox', 500, 500],
    ['Lamb', 500, 700],
  ]
  it('turns by so many degrees a second, the short way, at full speed', () => {
    const play = meadow({ turningLimit: 90 }, { copies }).step(30)
    expect(play.one('Fox').direction).toBeCloseTo(45, 0)
    expect(speed(play)).toBeCloseTo(90)
    const up = meadow(
      { turningLimit: 90 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 500, 300],
        ],
      },
    ).step(30)
    expect(up.one('Fox').direction).toBeCloseTo(315, 0)
    expect(meadow({}, { copies }).step().one('Fox').direction).toBe(90)
  })
  it('exactly opposite, it turns clockwise', () => {
    const play = meadow(
      { turningLimit: 90 },
      {
        copies: [
          ['Fox', 500, 500],
          ['Lamb', 400, 500],
        ],
      },
    ).step(30)
    expect(play.one('Fox').direction).toBeCloseTo(45, 0)
  })
  it('starts from the direction the last mover left', () => {
    const things = {
      Fox: {
        traits: { topDownMover: {}, chaser: { target: 't_lamb', turningLimit: 60 } },
        off: ['chaser'],
      } as ThingPlan,
    }
    const play = meadow({}, { things, copies }).step(20, ['left'])
    play.rule((world, p) => setTrait(world, p.one('Fox'), 'chaser', true), ['left']).step()
    expect(play.one('Fox').direction).toBeCloseTo(179, 1)
  })
})
