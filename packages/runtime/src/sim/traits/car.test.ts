// Spec 09. Numbers in brackets are the rows of its section 11.
import type { SettingData } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  driveTo,
  hop,
  launch,
  sendHome,
  setProperty,
  setSetting,
  setTrait,
  stop,
  turnBetween,
  turnTo,
} from '../core/index.ts'
import { type Key, Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = Record<string, SettingData>
const BIG = { width: 20000, height: 20000 }
/** One Car on open ground, at 10000, 10000, pointing east unless told otherwise. */
const open = (
  settings: Settings = {},
  more: Partial<RoomPlan> = {},
  thing: Partial<ThingPlan> = {},
  angle = 0,
) =>
  new Play(
    room({
      ...BIG,
      things: { Van: { traits: { car: settings }, box: [-13, -13, 26, 26], facings: 16, ...thing } },
      copies: [['Van', 10000, 10000, { angle }]],
      ...more,
    }),
  )
const van = (play: Play) => play.one('Van')
const heading = (play: Play) => van(play).car!.heading
const read = (play: Play, name: string) => play.trait('Van', 'car').readings[name] as number
const speed = (play: Play) => Math.hypot(van(play).vx, van(play).vy)
const set = (play: Play, name: string, to: number) =>
  play.rule((w, p) => setSetting(w, p.one('Van'), 'car', name, to))
/** Steps until something holds. */
function until(play: Play, keys: readonly Key[], holds: () => boolean, axes?: [number, number]): number {
  for (let n = 0; n < 2000; n++) {
    if (holds()) return n
    play.step(1, keys, axes ? { axes: [...axes, 0, 0] } : {})
  }
  throw new Error('It never happens.')
}
const stick = (play: Play, x: number, y: number, steps = 1, keys: readonly Key[] = []) =>
  play.step(steps, keys, { axes: [x, y, 0, 0] })

describe('driving straight', () => {
  it('reaches 90 % of top speed in 0.8 s over 78 px, and stays at the top (1)', () => {
    const play = open()
    expect(Math.abs(until(play, ['up'], () => speed(play) >= 180) - 50)).toBeLessThanOrEqual(1)
    expect(Math.abs(van(play).x - 10000 - 78)).toBeLessThan(4)
    play.step(100, ['up'])
    expect(van(play)).toMatchObject({ y: 10000, vy: 0 })
    expect(speed(play)).toBeCloseTo(200, 9)
  })
  it('brakes to a stop in 0.5 s and 46 px, then reverses (2)', () => {
    const play = open().step(120, ['up'])
    const from = van(play).x
    expect(Math.abs(until(play, ['down'], () => read(play, 'forwardSpeed') <= 0) - 29)).toBeLessThanOrEqual(1)
    expect(Math.abs(van(play).x - from - 46)).toBeLessThan(3)
    play.step(60, ['down'])
    expect(read(play, 'forwardSpeed')).toBeCloseTo(-70, 2)
    expect(play.trait('Van', 'car').readings).toMatchObject({ heading: 0, sliding: 0, isReversing: true })
    expect(van(play)).toMatchObject({ facing: 0, angle: 0, direction: 180 })
    // Go, while it rolls back, first uses the brakes: 70 / 420 s.
    expect(until(play, ['up'], () => read(play, 'forwardSpeed') >= 0)).toBe(10)
  })
  it('slows down by itself with nothing pressed', () => {
    const play = open().step(120, ['up'])
    // 200 / 110 s.
    expect(Math.abs(until(play, [], () => speed(play) === 0) - 109)).toBeLessThanOrEqual(1)
    expect(open({ slowDown: 0 }).step(120, ['up']).step(200).trait('Van', 'car').readings.forwardSpeed).toBe(
      200,
    )
  })
  it.each([
    ['topSpeed', 90, ['up'], 200, 90],
    ['speedUp', 60, ['up'], 60, 60],
    ['reverseSpeed', 30, ['down'], 60, -30],
    ['reverseSpeed', 0, ['down'], 60, 0],
    ['speedHere', 150, ['up'], 200, 300],
    ['topSpeed', 0, ['up', 'left'], 30, 0],
  ] as const)('%s %d', (name, value, keys, steps, expected) => {
    expect(read(open({ [name]: value }).step(steps, keys), 'forwardSpeed')).toBeCloseTo(expected, 2)
  })
  it('brakes as hard as it is told to', () => {
    const play = open({ brake: 100 }).step(120, ['up'])
    expect(Math.abs(until(play, ['down'], () => read(play, 'forwardSpeed') <= 0) - 120)).toBeLessThanOrEqual(
      1,
    )
  })
  it('goes by itself unless it is told to brake, and steers with Left and Right alone', () => {
    const play = open({ goesByItself: true }).step(120)
    expect(speed(play)).toBeCloseTo(200, 6)
    play.step(20, ['right'])
    expect(heading(play)).toBeGreaterThan(20)
    expect(speed(play)).toBeGreaterThan(190)
    play.step(90, ['down'])
    expect(read(play, 'forwardSpeed')).toBeCloseTo(-70, 2)
    // A Car that rules control has nobody who could press anything.
    expect(speed(open({ goesByItself: true, controlledBy: 'rules' }).step(60))).toBe(0)
    // Pointing the way, it goes straight on when the stick is let go.
    const pointed = stick(open({ goesByItself: true, steering: 'point' }), 0, 127, 240).step(60)
    expect(heading(pointed)).toBeCloseTo(90, 4)
    expect(speed(pointed)).toBeCloseTo(200, 6)
  })
  it('listens to its own player, and to nobody if rules control it', () => {
    const moved = (controlledBy: string, keys: Key[]) => van(open({ controlledBy }).step(30, keys)).x > 10000
    expect(moved('player1', ['up'])).toBe(true)
    expect(moved('player1', ['up2'])).toBe(false)
    expect(moved('player2', ['up2'])).toBe(true)
    expect(moved('player2', ['up'])).toBe(false)
    expect(moved('rules', ['up', 'up2'])).toBe(false)
  })
})

describe('the wheel', () => {
  it('goes round in a circle of 176 px at top speed without sliding (3)', () => {
    const play = open().step(120, ['up'])
    let [low, high, turned, slid] = [Infinity, -Infinity, 0, 0]
    while (turned < 360) {
      const before = heading(play)
      play.step(1, ['up', 'right'])
      turned += turnBetween(heading(play), before)
      low = Math.min(low, van(play).y)
      high = Math.max(high, van(play).y)
      slid = Math.max(slid, read(play, 'sliding'))
    }
    expect(Math.abs(high - low - 176)).toBeLessThan(6)
    expect(slid).toBe(0)
  })
  it('turns the nose clockwise for Right, the other way for Left, and mirrored in reverse', () => {
    const after = (keys: Key[]) => heading(open({}, {}, {}, 90).step(40, keys))
    expect(after(['up', 'right'])).toBeGreaterThan(100)
    expect(after(['up', 'left'])).toBeLessThan(80)
    expect(turnBetween(after(['down', 'right']), 0)).toBeLessThan(80)
    expect(after(['up', 'right']) + after(['up', 'left'])).toBeCloseTo(180, 9)
  })
  it('takes 0.1 s to full lock and back, and does not turn a Car that stands still', () => {
    const play = open().step(3, ['right'])
    expect(van(play).car!.steer).toBeCloseTo(0.5, 9)
    play.step(6, ['right'])
    expect([van(play).car!.steer, heading(play)]).toEqual([1, 0])
    play.step(12, ['left'])
    expect(van(play).car!.steer).toBeCloseTo(-1, 9)
  })
  it('turns at the rate it is given: full below top speed, 65 % at it', () => {
    const rate = (settings: Settings, at: number) => {
      const play = open({ grip: 5000, ...settings })
      Object.assign(van(play), { vx: at })
      play.step(8, ['up', 'right'])
      const before = heading(play)
      // Sums over one step: its speed hardly changes.
      const { forwardSpeed } = play.trait('Van', 'car').readings
      play.step(1, ['up', 'right'])
      return [turnBetween(heading(play), before) * 60, forwardSpeed as number] as const
    }
    expect(rate({}, 200)[0]).toBeCloseTo(130, 1)
    expect(rate({ turnRate: 400 }, 200)[0]).toBeCloseTo(260, 1)
    expect(rate({ turnRate: 0 }, 200)[0]).toBe(0)
    const [turned, forward] = rate({ speedUp: 0 }, 100)
    expect(turned).toBeCloseTo(200 * (1 - (0.35 * forward) / 200), 1)
    // Below 30 % of top speed the wheels have less to bite on.
    const [slowly, creeping] = rate({ speedUp: 0 }, 30)
    expect(slowly).toBeCloseTo(200 * (1 - (0.35 * creeping) / 200) * (creeping / 60), 1)
  })
})

describe('grip and sliding', () => {
  const slidOn = (settings: Settings, keys: Key[] = ['up', 'right'], steps = 40) => {
    const play = open(settings).step(120, ['up'])
    let most = 0
    for (let i = 0; i < steps; i++) most = Math.max(most, read(play.step(1, keys), 'sliding'))
    return { play, most }
  }
  it('slides on ice, and drifts wide (3)', () => {
    const ice = slidOn({ gripHere: 30 })
    expect(ice.most).toBeGreaterThan(60)
    expect(van(ice.play).x).toBeGreaterThan(van(slidOn({}).play).x + 10)
    expect(ice.play.trait('Van', 'car').readings.isSliding).toBe(true)
    // Its own grip counts the same way.
    expect(slidOn({ grip: 210 }).most).toBeCloseTo(ice.most, 6)
  })
  it('turns more sharply with the slide control, on less grip', () => {
    const turnedBy = (settings: Settings, keys: Key[]) =>
      heading(slidOn(settings, ['up', 'right', ...keys], 20).play)
    const [usual, held] = [turnedBy({}, []), turnedBy({}, ['action1'])]
    expect(held).toBeGreaterThan(usual * 1.25)
    expect(held).toBeLessThan(usual * 1.4)
    expect(slidOn({}, ['up', 'right', 'action1']).most).toBeGreaterThan(5)
    expect(slidOn({ slideGrip: 100 }, ['up', 'right', 'action1']).most).toBe(0)
    expect(slidOn({ slideGrip: 20 }, ['up', 'right', 'action1']).most).toBeGreaterThan(80)
  })
  it.each([
    ['action1', 'player1', 'action1', true],
    ['action1', 'player1', 'action12', false],
    ['action1', 'player2', 'action12', true],
    ['action2', 'player1', 'action2', true],
    ['action2', 'player1', 'action1', false],
    ['off', 'player1', 'action1', false],
    ['action1', 'rules', 'action1', false],
    ['i_action2', 'player2', 'action2', true],
    ['i_action2', 'player2', 'action22', false],
  ] as const)('slides by %s, for %s, on %s: %s', (slideControl, controlledBy, key, slides) => {
    const two = controlledBy === 'player2' ? '2' : ''
    if (controlledBy === 'rules') {
      // It drives sideways off, and slides no more with the button than without.
      const driven = (keys: Key[]) => {
        const play = open({ slideControl, controlledBy })
        play.rules = (w, p) => driveTo(w, p.one('Van'), 10100, 13000, 100)
        return heading(play.step(25, keys))
      }
      expect(driven([key])).toBe(driven([]))
      return
    }
    const play = open({ slideControl, controlledBy }).step(120, [`up${two}`])
    play.step(20, [`up${two}`, `right${two}`, key])
    expect(heading(play) > 45).toBe(slides)
  })
  it('does not spin: past 30° of slide the nose turns less, down to a fifth at 60°', () => {
    const turnAt = (slip: number) => {
      const play = open({ grip: 0, slowDown: 0 })
      play.rule((w, p) => launch(w, p.one('Van'), 360 - slip, 200)).step(12, ['right'])
      // Measured from the travel, which without grip never changes.
      play.rule((w, p) => turnTo(w, p.one('Van'), 0))
      play.step(1, ['right'])
      const forward = 200 * Math.cos((slip * Math.PI) / 180)
      return (heading(play) * 60) / (200 * (1 - (0.35 * forward) / 200) * Math.min(1, forward / 60))
    }
    expect(turnAt(20)).toBeCloseTo(1, 3)
    expect(turnAt(45)).toBeCloseTo(0.6, 3)
    expect(turnAt(60)).toBeCloseTo(0.2, 3)
    expect(turnAt(80)).toBeCloseTo(0.2, 3)
  })
  it('takes no notice of the way it slides below 20 px/s', () => {
    const turnAt = (sliding: number) => {
      const play = open({ grip: 0, slowDown: 0 }).step(8, ['right'])
      play.rule(
        (w, p) => {
          turnTo(w, p.one('Van'), 0)
          setProperty(w, p.one('Van'), 'speedX', 5)
          setProperty(w, p.one('Van'), 'speedY', sliding)
        },
        ['right'],
      )
      return heading(play.step(1, ['right']))
    }
    expect(turnAt(18)).toBeCloseTo(turnAt(0), 9)
    expect(turnAt(20)).toBeCloseTo(turnAt(0) / 5, 9)
  })
  it('says so above 40 px/s sideways', () => {
    const play = open({ grip: 0 })
    const sideways = (vy: number) => {
      play.rule((w, p) => setProperty(w, p.one('Van'), 'speedY', vy)).step()
      return play.trait('Van', 'car').readings
    }
    expect(sideways(40)).toMatchObject({ sliding: 40, isSliding: false })
    expect(sideways(-41)).toMatchObject({ sliding: 41, isSliding: true, forwardSpeed: 0 })
  })
})

describe('the ground', () => {
  it('drags a Car down to 55 % in about 0.3 s, never at once (4)', () => {
    const play = set(open().step(120, ['up']), 'speedHere', 55)
    play.step(1, ['up'])
    expect(speed(play)).toBeGreaterThan(190)
    const steps = until(play, ['up'], () => speed(play) <= 110.001)
    // 90 px/s at 0.7 of the brakes.
    expect(Math.abs(steps / 60 - 0.3)).toBeLessThan(0.04)
    play.step(30, ['up'])
    expect(speed(play)).toBeCloseTo(110, 6)
    // The brakes, if used, are stronger than the drag. Its own top speed was never touched.
    const braked = set(open().step(120, ['up']), 'speedHere', 55).step(10, ['down'])
    expect(speed(braked)).toBeCloseTo(200 - 110 / 60 - 70, 1)
    expect(play.trait('Van', 'car').settings.topSpeed).toBe(200)
  })
  it('boosts, and eases back afterwards', () => {
    const play = open({ speedHere: 150 }).step(200, ['up'])
    expect(speed(play)).toBeCloseTo(300, 6)
    set(play, 'speedHere', 100).step(1, ['up'])
    const before = speed(play)
    play.step(1, ['up'])
    expect(before - speed(play)).toBeCloseTo((420 * 0.7) / 60, 6)
  })
})

describe('pointing the way', () => {
  it('turns to where the stick points and drives there, faster the further it is pushed', () => {
    const full = stick(open(), 0, 127, 240)
    expect(heading(full)).toBeCloseTo(90, 4)
    expect(speed(full)).toBeCloseTo(200, 6)
    const half = stick(open(), 0, 64, 400)
    expect(heading(half)).toBeCloseTo(90, 4)
    expect(speed(half)).toBeCloseTo((200 * 64) / 127, 6)
    // A corner of the square is no faster.
    expect(speed(stick(open(), 127, 127, 180))).toBeCloseTo(200, 6)
  })
  it('uses the wheel for keys and points for a stick, which wins if both are used', () => {
    const keys = open().step(60, ['up'])
    expect(van(keys)).toMatchObject({ y: 10000 })
    const both = stick(open(), 0, 127, 240, ['up', 'left'])
    expect(heading(both)).toBeCloseTo(90, 4)
  })
  it('can be set to one or the other', () => {
    const wheel = stick(open({ steering: 'wheel' }), 0, -127, 60)
    expect([heading(wheel), van(wheel).y]).toEqual([0, 10000])
    expect(read(wheel, 'forwardSpeed')).toBeGreaterThan(190)
    const gently = stick(open({ steering: 'wheel' }), 32, -64, 200)
    expect(van(gently).car!.steer).toBeCloseTo(32 / 127, 9)
    expect(speed(gently)).toBeCloseTo((200 * 64) / 127, 6)
    expect(read(stick(open({ steering: 'wheel' }), 0, 64, 60), 'forwardSpeed')).toBeCloseTo(
      (-70 * 64) / 127,
      2,
    )
    const point = open({ steering: 'point' }).step(240, ['down'])
    expect(heading(point)).toBeCloseTo(90, 4)
    expect(speed(point)).toBeCloseTo(200, 6)
  })
  it('turns on the spot, by the shorter way, and never reverses', () => {
    const play = open()
    let back = 0
    for (let i = 0; i < 120; i++) back = Math.min(back, read(stick(play, -127, 10), 'forwardSpeed'))
    expect(back).toBe(0)
    expect(turnBetween(heading(play), 180)).toBeLessThan(10)
    expect(Math.abs(van(play).x - 10000)).toBeLessThan(200)
    expect(heading(stick(open(), -100, 100, 9))).toBeGreaterThan(5)
    expect(heading(stick(open(), -100, -100, 9))).toBeLessThan(355)
    // Rolling back when it is told where to go, it turns the same way round.
    const rolling = open().step(60, ['down'])
    expect(heading(stick(rolling, 0, 127, 5))).toBeGreaterThan(3)
  })
  it('turns on the spot at 40 % of its rate, and not at all by the wheel', () => {
    const play = stick(open({ speedUp: 0 }), 0, 127, 6)
    const before = heading(play)
    expect(turnBetween(heading(stick(play, 0, 127, 6)), before)).toBeCloseTo(8, 6)
    // A top speed of 0 counts as no speed, even while it is shoved along.
    for (const steps of [0, 10]) {
      const still = open({ topSpeed: 0, grip: 0, brake: 0, slowDown: 0 })
      if (steps > 0) still.rule((w, p) => launch(w, p.one('Van'), 0, 100))
      expect(heading(still.step(20, ['right']))).toBe(0)
    }
  })
  it('lifts off for a corner: 40 % of its speed at 120° or more', () => {
    const settled = (angle: number) => {
      const play = open({ turnRate: 0, slowDown: 5000 })
      const [x, y] = [Math.round(127 * Math.cos(angle)), Math.round(127 * Math.sin(angle))]
      return speed(stick(play, x, y, 200))
    }
    expect(settled(0)).toBeCloseTo(200, 6)
    // 29.7 degrees, as near as a stick can say it. Nothing is lost up to 30.
    expect(settled((29.5 * Math.PI) / 180)).toBeGreaterThan(198.9)
    expect(settled((75 * Math.PI) / 180) / 200).toBeCloseTo(0.7, 2)
    expect(settled((120 * Math.PI) / 180) / 200).toBeCloseTo(0.4, 2)
    expect(settled(Math.PI) / 200).toBeCloseTo(0.4, 6)
    // It brakes for the corner; for a lighter push it only rolls out.
    const slowing = (x: number, y: number) => {
      const play = open({ turnRate: 0 }).step(120, ['up'])
      return 200 - speed(stick(play, x, y, 6))
    }
    expect(slowing(-127, 0)).toBeCloseTo(42, 6)
    expect(slowing(60, 0)).toBeCloseTo(11, 6)
  })
  it('follows a road as it is drawn in an isometric scene (5)', () => {
    // East along the tiles is drawn 2 across, 1 down.
    const roads = [
      [126, 63, 0],
      [-126, 63, 90],
      [-126, -63, 180],
      [126, -63, 270],
      [0, -127, 225],
      [127, 0, 315],
    ] as const
    for (const [x, y, way] of roads) {
      const play = stick(open({}, { view: 'isometric' }), x, y, 240)
      expect(turnBetween(heading(play), way), `${x}, ${y}`).toBeLessThan(0.0001)
      if (way === 0) expect(van(play).y).toBe(10000)
      expect(speed(play)).toBeCloseTo(200 * Math.min(1, Math.hypot(x, y) / 127), 6)
    }
  })
  it('leaves Up and Down to a question on the screen', () => {
    const play = open()
    for (let i = 0; i < 30; i++) stick(play.ask(), 0, 127, 1, ['up'])
    expect(speed(play)).toBe(0)
  })
})

describe('walls', () => {
  const walled = (angle: number, more: Partial<RoomPlan> = {}, settings: Settings = {}) =>
    new Play(
      room({
        ...{ width: 4000, height: 1000 },
        things: {
          Van: { traits: { car: settings }, box: [-13, -13, 26, 26] },
          Wall: { traits: { solid: {} }, box: [0, 0, 4000, 50], tall: 40 },
        },
        copies: [
          ['Van', 200, 380, { angle }],
          ['Wall', 0, 400],
        ],
        ...more,
      }),
    )
  it.each([10, 30, 50, 79])(
    'a glancing one at %d° turns the nose along it, and the Car runs on (6)',
    (angle) => {
      for (const view of ['flat', 'isometric'] as const) {
        const play = walled(angle, { view }).step(150, ['up'])
        expect(turnBetween(heading(play), 0)).toBeLessThan(2)
        expect(van(play).x).toBeGreaterThan(350)
        expect(van(play).y).toBeLessThanOrEqual(387)
      }
    },
  )
  it('works on all four sides', () => {
    const boxed = (x: number, y: number, angle: number) =>
      new Play(
        room({
          ...{ width: 640, height: 640 },
          tiles: Array.from({ length: 20 }, (_, i) =>
            i === 0 || i === 19 ? '#'.repeat(20) : `#${'.'.repeat(18)}#`,
          ),
          things: { Van: { traits: { car: {} }, box: [-13, -13, 26, 26] } },
          copies: [['Van', x, y, { angle }]],
        }),
      ).step(40, ['up'])
    const near = (play: Play, way: number) => expect(turnBetween(heading(play), way)).toBeLessThan(6)
    near(boxed(590, 300, 40), 90)
    near(boxed(590, 300, 320), 270)
    near(boxed(50, 300, 140), 90)
    near(boxed(50, 300, 220), 270)
    near(boxed(300, 50, 310), 0)
    near(boxed(300, 50, 230), 180)
    near(boxed(300, 590, 130), 180)
    // Into a corner, the second axis has the say.
    expect(heading(boxed(595, 595, 45))).toBeLessThan(45)
  })
  it('turns by at most 5° a step, and only when going forward', () => {
    const play = walled(45)
    let last = 45
    const turns: number[] = []
    for (let i = 0; i < 60; i++) {
      play.step(1, ['up'])
      turns.push(last - heading(play))
      last = heading(play)
    }
    expect(Math.max(...turns)).toBeCloseTo(5, 9)
    expect(heading(walled(225).step(60, ['down']))).toBe(225)
  })
  it('met head on, stops it, and a push away frees it (6)', () => {
    const play = walled(90).step(120, ['up'])
    expect([heading(play), speed(play) < 5, van(play).y]).toEqual([90, true, expect.closeTo(387, 0)])
    stick(play, 0, -127, 90)
    expect(van(play).y).toBeLessThan(350)
    // 80° is head on, 79° is not.
    expect(heading(walled(80).step(60, ['up']))).toBe(80)
  })
  it('throws it back by its bounce, and says when that was hard', () => {
    const hit = (bounce: number, vy: number) => {
      const copies: RoomPlan['copies'] = [
        ['Van', 200, 386, { angle: 90 }],
        ['Wall', 0, 400],
      ]
      const play = walled(90, { copies }, { bounce })
      play.rule((w, p) => launch(w, p.one('Van'), 90, vy))
      until(play, [], () => van(play).vy <= 0)
      return [van(play).vy, play.step(3).steps('car.hitsHard').length]
    }
    expect(hit(25, 200)).toEqual([-50, 1])
    expect(hit(100, 80)).toEqual([-80, 1])
    expect(hit(0, 300)).toEqual([-0, 1])
    expect(hit(50, 79)).toEqual([-39.5, 0])
    // Sliding along the wall at speed is not a hard hit; only what the wall stopped counts.
    const along = walled(0)
    along.rule((w, p) => {
      setProperty(w, p.one('Van'), 'speedX', 200)
      setProperty(w, p.one('Van'), 'speedY', 60)
    })
    expect(along.step(30, ['up']).steps('car.hitsHard')).toEqual([])
  })
  it('does the same on the other axis', () => {
    const post = (vx: number, vy: number) => {
      const play = new Play(
        room({
          things: {
            Van: { traits: { car: {} }, box: [-13, -13, 26, 26] },
            Post: { traits: { solid: {} }, box: [-10, -300, 20, 600] },
          },
          copies: [
            ['Van', 176, 200],
            ['Post', 200, 200],
          ],
        }),
      )
      play.rule((w, p) => {
        setProperty(w, p.one('Van'), 'speedX', vx)
        setProperty(w, p.one('Van'), 'speedY', vy)
        p.one('Van').steered = 'launch'
      })
      play.step()
      return [van(play).vx, van(play).vy, play.step(2).steps('car.hitsHard').length]
    }
    expect(post(200, 0)).toEqual([-50, 0, 1])
    // Fast along the wall and gently into it.
    expect(post(76, 200)).toEqual([-19, 200, 0])
  })
  it('passes under a bridge in an isometric scene, not through its foot', () => {
    const past = (height: number) => {
      const play = walled(90, {
        view: 'isometric',
        copies: [
          ['Van', 200, 380, { angle: 90 }],
          ['Wall', 0, 400, { height }],
        ],
      })
      return van(play.step(60, ['up'])).y > 400
    }
    expect([past(0), past(20)]).toEqual([false, true])
  })
  it('never holds or swallows it, whatever it does (11)', async () => {
    const solid = (x: number, y: number) =>
      x < 1 || y < 1 || x > 14 || y > 14 || ((x * 7 + y * 5) % 6 === 0 && x % 3 !== 0 && !(x < 4 && y < 4))
    const tiles = Array.from({ length: 16 }, (_, y) =>
      Array.from({ length: 16 }, (_, x) => (solid(x, y) ? '#' : '.')).join(''),
    )
    const part = fc.record({
      keys: fc.subarray(['left', 'right', 'up', 'down', 'action1'] as Key[]),
      axes: fc.option(fc.tuple(fc.integer({ min: -127, max: 127 }), fc.integer({ min: -127, max: 127 }))),
      steps: fc.integer({ min: 1, max: 40 }),
      shove: fc.option(fc.tuple(fc.integer({ min: 0, max: 359 }), fc.integer({ min: 0, max: 900 })), {
        freq: 4,
      }),
    })
    await fc.assert(
      fc.property(fc.array(part, { minLength: 10, maxLength: 60 }), fc.boolean(), (parts, flat) => {
        const play = new Play(
          room({
            ...{ view: flat ? 'flat' : 'isometric', width: 512, height: 512, tiles },
            things: { Van: { traits: { car: {} }, box: [-13, -13, 26, 26] } },
            copies: [['Van', 90, 80]],
          }),
        )
        for (const { keys, axes, steps, shove } of parts) {
          if (shove) play.rule((w, p) => launch(w, p.one('Van'), shove[0], shove[1]))
          for (let i = 0; i < steps; i++) {
            play.step(1, keys, axes ? { axes: [...axes, 0, 0] } : {})
            const { x, y, vx, vy } = van(play)
            expect(Number.isFinite(vx + vy + heading(play))).toBe(true)
            for (const [px, py] of [
              [x - 13, y - 13],
              [x + 12.999, y - 13],
              [x - 13, y + 12.999],
              [x + 12.999, y + 12.999],
            ] as const) {
              expect(solid(Math.floor(px / 32), Math.floor(py / 32))).toBe(false)
            }
          }
        }
        expect(play.codes).toEqual([])
      }),
      { numRuns: 25 },
    )
  })
})

describe('driven by rules', () => {
  const driver = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
    open({ controlledBy: 'rules', ...settings }, more)
  /** Asks in every step. */
  const drive = (play: Play, x: number, y: number, power = 100) => {
    play.rules = (w, p) => driveTo(w, p.one('Van'), x, y, power)
    return play
  }
  it('drives towards a point, at the power asked for', () => {
    const play = drive(driver(), 10000, 13000).step(180)
    expect(heading(play)).toBeGreaterThan(80)
    expect(speed(play)).toBeCloseTo(200, 6)
    expect(speed(drive(driver(), 13000, 10000, 60).step(180))).toBeCloseTo(120, 6)
  })
  it('slows to a stop when nobody asks', () => {
    const play = drive(driver(), 13000, 10000).step(120)
    play.rules = null
    play.step(2)
    expect(speed(play)).toBeCloseTo(200 - 110 / 60, 6)
    play.step(130)
    expect(speed(play)).toBe(0)
  })
  it('replaces keys and stick for a step, on any Car', () => {
    const play = drive(open(), 10000, 13000).step(120, ['up', 'left'])
    expect(heading(play)).toBeGreaterThan(80)
    play.rules = null
    play.step(2)
    const straight = heading(play)
    play.step(20, ['up', 'left'])
    expect(heading(play)).toBeLessThan(straight - 20)
  })
  /** Its nose in a wall that lies before the point it drives to. */
  const blocked = (settings: Settings = {}, power = 100) => {
    const play = driver(settings, {
      things: {
        Van: { traits: { car: { controlledBy: 'rules', ...settings } }, box: [-13, -13, 26, 26] },
        Wall: { traits: { solid: {} }, box: [0, -400, 20, 800] },
      },
      copies: [
        ['Van', 10000, 10000],
        ['Wall', 10013, 10000],
      ],
    })
    return drive(play, 10400, 10001, power)
  }
  it('backs out of trouble after 40 steps, for 36', () => {
    const play = blocked()
    const backing: number[] = []
    for (let i = 0; i < 80; i++) if (van(play.step()).car!.backing > 0) backing.push(i)
    expect(backing).toHaveLength(36)
    // The first ask is in step 1, so it is stuck from step 2 on.
    expect(backing[0]).toBe(40)
    expect(play.one('Van').x).toBeLessThan(10000)
  })
  it('backs with the wheel the other way, which brings the nose round to where it must go', () => {
    for (const [y, sign] of [
      [13000, 1],
      [7000, -1],
    ] as const) {
      const play = drive(driver(), 10000, y).step()
      Object.assign(van(play).car!, { backing: 36 })
      play.step(20)
      expect(van(play).car!.steer).toBe(-sign)
      const turned = sign === 1 ? heading(play) : 360 - heading(play)
      expect([turned > 20, turned < 90]).toEqual([true, true])
      // Up to its reverse speed as fast as it speeds up: 70 / 220 s.
      expect(read(play, 'forwardSpeed')).toBeCloseTo(-70, 2)
      expect(van(play).x).toBeLessThan(10000)
    }
  })
  it('turns as it backs away even when it hardly moves', () => {
    const play = drive(driver({ reverseSpeed: 0 }), 10000, 13000).step()
    // Full lock, but 40 % of the bite of a rolling Car: 80 degrees a second.
    Object.assign(van(play).car!, { backing: 36, steer: -1 })
    const before = heading(play)
    play.step(6)
    expect(turnBetween(heading(play), before)).toBeCloseTo(8, 6)
  })
  it('backs at its reverse speed, whatever the power', () => {
    const play = blocked({ reverseSpeed: 30 }, 20)
    let least = 0
    for (let i = 0; i < 80; i++) least = Math.min(least, read(play.step(), 'forwardSpeed'))
    expect(least).toBeCloseTo(-30, 2)
  })
  it('never does so for a player, or while it is asked to stand still', () => {
    for (const play of [blocked({ controlledBy: 'player1' }), blocked({}, 0)]) {
      for (let i = 0; i < 100; i++) {
        expect(play.step().one('Van').car).toMatchObject({ backing: 0, stuck: 0 })
      }
    }
    const taken = blocked().step(50)
    expect(taken.one('Van').car!.backing).toBeGreaterThan(0)
    taken.rule((w, p) => setSetting(w, p.one('Van'), 'car', 'controlledBy', 'player1')).step()
    expect(taken.one('Van').car).toMatchObject({ backing: 0, stuck: 0 })
  })
  it('forgets a short stop one step at a time', () => {
    const play = blocked().step(30)
    expect(play.one('Van').car!.stuck).toBeGreaterThan(20)
    const free = drive(driver(), 13000, 10000).step(60)
    Object.assign(van(free).car!, { stuck: 30 })
    expect(van(free.step(8)).car!.stuck).toBe(22)
    expect(van(free.step(30)).car!.stuck).toBe(0)
  })
  it('counts from where it was a step ago, not from where it set off', () => {
    for (const [dx, dy, box] of [
      [300, 0, [0, -900, 40, 1800]],
      [0, 300, [-900, 0, 1800, 40]],
    ] as const) {
      const play = driver(
        {},
        {
          things: {
            Van: { traits: { car: { controlledBy: 'rules' } }, box: [-13, -13, 26, 26] },
            Wall: { traits: { solid: {} }, box: [...box] },
          },
          copies: [
            ['Van', 10000, 10000, { angle: dy > 0 ? 90 : 0 }],
            ['Wall', 10000 + dx, 10000 + dy],
          ],
        },
      )
      drive(play, 10000 + 3 * dx, 10000 + 3 * dy)
      expect(until(play, [], () => play.one('Van').car!.backing > 0)).toBeLessThan(250)
    }
  })
  it('starts to count again once it has backed away', () => {
    const play = blocked()
    until(play, [], () => play.one('Van').car!.backing === 36)
    expect(play.one('Van').car!.stuck).toBe(0)
  })
  it('counts moving along either axis as getting somewhere', () => {
    for (const [x, y] of [
      [13000, 10000],
      [10000, 13000],
    ] as const) {
      const play = drive(driver(), x, y).step(100)
      for (let i = 0; i < 60; i++) expect(play.step().one('Van').car!.stuck).toBe(0)
    }
  })
})

describe('what other words do to a Car', () => {
  it('launch shoves it: in full for one step, with the nose where it was (10)', () => {
    const play = open().rule((w, p) => launch(w, p.one('Van'), 90, 300))
    play.step(1, ['up'])
    expect(van(play)).toMatchObject({ x: 10000, y: 10005, vy: 300, direction: 90, facing: 0, angle: 0 })
    expect([heading(play), read(play, 'sliding')]).toEqual([0, 300])
    play.step(1)
    expect(van(play).vy).toBeCloseTo(300 - 700 / 60, 9)
  })
  it('turn to face and point at set the heading and leave the velocity, so it slides', () => {
    const play = open()
      .step(120, ['up'])
      .rule((w, p) => turnTo(w, p.one('Van'), 90), ['up'])
    expect(van(play)).toMatchObject({ angle: 90, facing: 90, direction: 0 })
    play.step(1, ['up'])
    expect([heading(play), Math.round(read(play, 'sliding'))]).toEqual([90, 188])
    expect(van(play).facing).toBe(90)
  })
  it('stop ends its speed and centres the wheel', () => {
    const play = open()
      .step(60, ['up', 'right'])
      .rule((w, p) => stop(w, p.one('Van')))
    expect([speed(play), van(play).car!.steer]).toEqual([0, 0])
    const { x } = van(play)
    play.step(1, ['up'])
    expect(van(play).x).toBe(x)
  })
  it('send home gives it back the heading it was made with', () => {
    const play = open({}, {}, {}, 30).step(90, ['up', 'right'])
    play.rule((w, p) => sendHome(w, p.one('Van'))).step()
    expect(van(play)).toMatchObject({ x: 10000, y: 10000, angle: 30, vx: 0, vy: 0 })
    expect(heading(play)).toBe(30)
  })
  it('another mover hands over its velocity and direction', () => {
    const play = new Play(
      room({
        things: {
          Van: {
            traits: { topDownMover: { arrowsFollow: 'tiles' }, car: {} },
            off: ['car'],
            facings: 16,
          },
        },
        copies: [['Van', 100, 100]],
      }),
    )
    play.step(30, ['down']).rule((w, p) => setTrait(w, p.one('Van'), 'car', true), ['down'])
    const before = van(play).vy
    play.step(1, ['up'])
    expect(heading(play)).toBe(90)
    expect(van(play).vy).toBeCloseTo(before + (before < 200 ? 220 / 60 : 0), 6)
    expect(play.trait('Van', 'car').readings.forwardSpeed).toBeGreaterThan(100)
    play.rule((w, p) => setTrait(w, p.one('Van'), 'topDownMover', true)).step()
    expect(play.trait('Van', 'car').readings).toEqual({})
  })
  it('its facing and angle follow its nose, not its way, in a slide too (10)', () => {
    const play = open({ gripHere: 5 }).step(120, ['up']).step(40, ['up', 'right'])
    const { angle, facing, direction } = van(play)
    expect(angle).toBe(heading(play))
    expect(turnBetween(facing, angle)).toBeLessThan(14)
    expect(turnBetween(direction, angle)).toBeGreaterThan(20)
  })
  it('in the air it flies straight, and grips again when it lands', () => {
    const play = open({}, { view: 'isometric' }).step(120, ['up'])
    play.rule((w, p) => hop(w, p.one('Van'), 40), ['up'])
    const [way, { vx, vy, y }] = [heading(play), van(play)]
    expect(van(play).falling).toBe(true)
    for (let i = 0; i < 100 && van(play).falling; i++) {
      play.step(1, ['down', 'left'])
      if (van(play).falling) expect(van(play)).toMatchObject({ vx, vy, y })
    }
    expect([heading(play), van(play).height]).toEqual([way, 0])
    play.step(10, ['down', 'left'])
    expect(heading(play)).not.toBe(way)
    expect(play.steps('copy.lands')).toHaveLength(1)
  })
  it('flies against a wall without turning', () => {
    const play = new Play(
      room({
        ...{ view: 'isometric', width: 1000, height: 1000 },
        things: {
          Van: { traits: { car: {} }, box: [-13, -13, 26, 26] },
          Wall: { traits: { solid: {} }, box: [0, 0, 900, 50], tall: 200 },
        },
        copies: [
          ['Van', 200, 370, { angle: 40, height: 100 }],
          ['Wall', 0, 400],
        ],
      }),
    )
    play.rule((w, p) => {
      hop(w, p.one('Van'), 30)
      launch(w, p.one('Van'), 40, 200)
    })
    play.step(20)
    expect(van(play)).toMatchObject({ falling: true, angle: 40 })
    expect([play.steps('car.hitsHard').length, van(play).vy < 0]).toEqual([1, true])
  })
  it('a Draggable one is held still, and let go with its nose where it was', () => {
    const play = open({}, { ...BIG, camera: { x: 10000, y: 10000 } }, { traits: { car: {}, draggable: {} } })
    play.step(60, ['up', 'right'])
    const way = heading(play)
    const at = van(play)
    // The view is 640 by 360 around the camera.
    const [x, y] = [at.x - 10000 + 320, at.y - 10000 + 180]
    play.point({ x, y })
    expect([speed(play), van(play).car!.steer, heading(play)]).toEqual([0, 0, way])
    play.step(20, ['up'], { pointers: [{ id: 1, state: 'down', x: (x + 50) * 16, y: y * 16 }] })
    expect(speed(play)).toBe(0)
    play.point({ x: x + 50, y, state: 'up' }).step()
    expect([speed(play), heading(play)]).toEqual([0, way])
    expect(speed(play.step(20, ['up']))).toBeGreaterThan(50)
  })
  it('goes round the edge with its speed and heading, and otherwise simply leaves', () => {
    const across = (wraps: boolean) =>
      open(
        {},
        { width: 640, height: 360, copies: [['Van', 600, 100]] },
        { traits: { car: {}, ...(wraps ? { screenWrap: {} } : {}) } },
      ).step(60, ['up'])
    const round = across(true)
    expect(round.steps('screenWrap.wraps')).toHaveLength(1)
    expect([van(round).x < 200, heading(round), Math.round(speed(round))]).toEqual([true, 0, 200])
    expect(van(across(false)).x).toBeGreaterThan(660)
  })
})

describe('readings', () => {
  it('are there in the first step, before it has moved', () => {
    const play = open({}, {}, {}, 135)
    expect(play.world.step).toBe(0)
    expect(play.trait('Van', 'car').readings).toEqual({
      ...{ heading: 135, forwardSpeed: 0, sliding: 0 },
      ...{ isSliding: false, isReversing: false },
    })
  })
  it('say what a wall or another Car has done to it in the same step', () => {
    const play = new Play(
      room({
        things: { Van: { traits: { car: { bounce: 100 } }, box: [-13, -13, 26, 26] } },
        copies: [
          ['Van', 100, 100],
          ['Van', 160, 100, { angle: 180 }],
        ],
      }),
    )
    play.rule((w, p) => {
      launch(w, p.one('Van', 0), 0, 300)
      launch(w, p.one('Van', 1), 180, 300)
    })
    play.step(4)
    for (const i of [0, 1]) {
      const [copy, { readings }] = [play.one('Van', i), play.trait('Van', 'car', i)]
      expect(readings.forwardSpeed).toBeCloseTo(copy.vx * (i === 0 ? 1 : -1), 2)
      expect(readings.isReversing).toBe(true)
    }
  })
  it('reversing begins below -5 px/s', () => {
    const at = (vx: number) => {
      const play = open()
      play.rule((w, p) => launch(w, p.one('Van'), 0, vx)).step()
      return play.trait('Van', 'car').readings.isReversing
    }
    expect([at(-5), at(-5.1), at(6)]).toEqual([false, true, false])
  })
})
