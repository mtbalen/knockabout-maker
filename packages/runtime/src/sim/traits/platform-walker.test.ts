import { describe, expect, it } from 'vitest'
import { findCopy, launch, moveTo, removeCopy, setSetting, setTrait, stop } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['platformWalker']>
const FLOOR = { traits: { solid: {} }, box: [-500, 0, 1000, 32] } satisfies ThingPlan
/** A walker 16 wide standing at (300, 200), feet at 200, on a floor from -200 to 800. */
const stage = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      width: 2000,
      things: {
        Swab: { traits: { platformWalker: settings }, box: [-8, -24, 16, 24] },
        Floor: FLOOR,
        Wall: { traits: { solid: {} }, box: [0, -200, 32, 200] },
        Roof: { traits: { solid: {} }, box: [-100, -10, 200, 10] },
        Ledge: { traits: { oneWayLedge: {} }, box: [-60, 0, 120, 8] },
        ...more.things,
      },
      copies: more.copies ?? [
        ['Swab', 300, 200],
        ['Floor', 300, 200],
      ],
      ...(more.paths ? { paths: more.paths } : {}),
      ...(more.tiles ? { tiles: more.tiles } : {}),
    }),
  )
/** The highest point of a jump, in px above the floor, with Jump held for so many steps. */
function peak(play: Play, held = 60, floor = 200): number {
  let top = floor
  for (let i = 0; i < 90; i++) {
    play.step(1, i < held ? ['action1'] : [])
    top = Math.min(top, play.one('Swab').y)
  }
  return floor - top
}

describe('running', () => {
  it('reaches full speed in 9 steps and stops in 7, over 9 px', () => {
    const play = stage()
    const speeds: number[] = []
    for (let i = 0; i < 10; i++) speeds.push(play.step(1, ['right']).one('Swab').vx)
    expect(speeds.slice(0, 3)).toEqual([20, 40, 60])
    expect(speeds.indexOf(180)).toBe(8)
    const from = play.one('Swab').x
    let steps = 0
    while (play.step().one('Swab').vx > 0) steps++
    expect(steps).toBe(6)
    expect(play.one('Swab').x - from).toBeCloseTo(8.67, 1)
  })
  it('turns round with the stronger of its two rates, and faces the new way at once', () => {
    const play = stage().step(20, ['right'])
    play.step(1, ['left'])
    expect(play.one('Swab').vx).toBeCloseTo(180 - 1600 / 60)
    expect([play.one('Swab').facing, play.one('Swab').direction]).toEqual([180, 180])
    const quick = stage({ speedUp: 3000 }).step(20, ['right']).step(1, ['left'])
    expect(quick.one('Swab').vx).toBe(130)
  })
  it('top speed, speeding up and slowing down follow their settings', () => {
    const play = stage({ topSpeed: 90, speedUp: 600, slowDown: 300 })
    expect(play.step(1, ['right']).one('Swab').vx).toBe(10)
    expect(play.step(20, ['right']).one('Swab').vx).toBe(90)
    expect(play.step(1).one('Swab').vx).toBe(85)
  })
  it('has less control in the air, by its setting', () => {
    const air = (airControl?: number) => {
      const play = stage(airControl === undefined ? {} : { airControl }).step(3, ['action1'])
      return play.step(1, ['action1', 'right']).one('Swab').vx
    }
    expect([air(), air(0), air(2)]).toEqual([16, 0, 40])
  })
  it('a stick pushed half way walks at half speed; opposite keys cancel', () => {
    const play = stage().step(30, [], { axes: [64, 0, 0, 0] })
    expect(play.one('Swab').vx).toBeCloseTo((180 * 64) / 127)
    expect(stage().step(10, ['left', 'right']).one('Swab').vx).toBe(0)
  })
  it('stops at a wall, still faces it, and is free to leave at once', () => {
    const play = stage(
      {},
      {
        copies: [
          ['Swab', 300, 200],
          ['Floor', 300, 200],
          ['Wall', 340, 200],
        ],
      },
    )
    play.step(60, ['right'])
    expect([play.one('Swab').x, play.one('Swab').vx, play.one('Swab').facing]).toEqual([332, 0, 0])
    expect(play.step(1, ['left']).one('Swab').x).toBeLessThan(332)
  })
  it.each([
    ['player1', ['right'], 180],
    ['player1', ['right2'], 0],
    ['player2', ['right2'], 180],
    ['player2', ['right'], 0],
    ['rules', ['right', 'right2'], 0],
  ] as const)('controlled by %s, with %s held, runs at %d', (controlledBy, keys, speed) => {
    expect(stage({ controlledBy }).step(30, keys).one('Swab').vx).toBe(speed)
  })
  it('player 2 has a stick of their own', () => {
    const axes: [number, number, number, number] = [0, 0, -127, 0]
    expect(stage({ controlledBy: 'player2' }).step(30, [], { axes }).one('Swab').vx).toBe(-180)
    expect(stage().step(30, [], { axes }).one('Swab').vx).toBe(0)
  })
})

describe('jumping', () => {
  it.each([24, 72, 80, 150])('reaches a height of %d px within a pixel', (jumpHeight) => {
    expect(Math.abs(peak(stage({ jumpHeight })) - jumpHeight)).toBeLessThan(0.2)
  })
  it.each([600, 1200, 2400])('whatever the gravity: %d', (gravity) => {
    expect(Math.abs(peak(stage({ gravity, fallSpeed: 2000 })) - 72)).toBeLessThan(0.6)
  })
  it('lasts 42 steps and crosses 125 px at full speed', () => {
    const play = stage().step(20, ['right'])
    const [from, start] = [play.one('Swab').x, play.world.step]
    play.step(60, ['right', 'action1'])
    const [landed] = play.steps('platformWalker.lands')
    expect((landed as number) - start).toBe(42)
    play.step(0)
    const crossed = ((landed as number) - start) * 3
    expect(crossed).toBe(126)
    expect(play.one('Swab').x - from).toBeCloseTo(180, 0)
  })
  it('raises "jumps" once and "lands" once, in the steps when they happen', () => {
    const play = stage().step(80, ['action1'])
    expect(play.steps('platformWalker.jumps')).toEqual([1])
    expect(play.steps('platformWalker.lands')).toEqual([42])
  })
  it('tells rules whether it is on the ground, rising or falling', () => {
    const play = stage().step()
    const says = () => ({ ...play.trait('Swab', 'platformWalker').readings })
    expect(says()).toEqual({ isOnGround: true, isRising: false, isFalling: false })
    play.step(5, ['action1'])
    expect(says()).toEqual({ isOnGround: false, isRising: true, isFalling: false })
    play.step(25, ['action1'])
    expect(says()).toEqual({ isOnGround: false, isRising: false, isFalling: true })
    play.rule((world) => setTrait(world, play.one('Swab'), 'platformWalker', false)).step()
    expect(says()).toEqual({})
  })
  it('letting go early cuts it short, once, unless that is off', () => {
    const full = peak(stage())
    const tap = peak(stage(), 1)
    const half = peak(stage(), 8)
    expect(tap).toBeLessThan(25)
    expect(half).toBeGreaterThan(tap + 15)
    expect(half).toBeLessThan(full - 10)
    expect(peak(stage({ shortHop: false }), 1)).toBeCloseTo(full, 5)
    const play = stage().step(3, ['action1'])
    const speed = play.one('Swab').vy
    expect(play.step().one('Swab').vy).toBeCloseTo(speed * 0.45 + 20)
    const now = play.one('Swab').vy
    expect(play.step(1, ['action1']).step().one('Swab').vy).toBeCloseTo(now + 40)
  })
  it('stops rising at a ceiling and falls at once', () => {
    const play = stage(
      {},
      {
        copies: [
          ['Swab', 300, 200],
          ['Floor', 300, 200],
          ['Roof', 300, 150],
        ],
      },
    )
    let top = 200
    let after = 1
    for (let i = 0; i < 20; i++) {
      play.step(1, ['action1'])
      if (play.one('Swab').y === 174) after = play.one('Swab').vy
      top = Math.min(top, play.one('Swab').y)
    }
    expect([top, after]).toEqual([174, 0])
  })
  it('never falls faster than its limit', () => {
    const fastest = (fallSpeed?: number) => {
      const play = stage(fallSpeed === undefined ? {} : { fallSpeed }, { copies: [['Swab', 300, 0]] })
      const from = play.step(60).one('Swab').y
      return [play.one('Swab').vy, play.step(6).one('Swab').y - from]
    }
    expect(fastest()).toEqual([600, 60])
    expect(fastest(120)).toEqual([120, 12])
  })
  it('extra jumps work in the air, that many times, and again after landing', () => {
    const jumps = (extraJumps: number) => {
      const play = stage({ extraJumps })
      for (let i = 0; i < 5; i++) play.step(8, ['action1']).step(2)
      const first = play.steps('platformWalker.jumps').length
      play.step(90).step(8, ['action1']).step(2).step(8, ['action1'])
      return [first, play.steps('platformWalker.jumps').length - first]
    }
    expect([0, 1, 2].map(jumps)).toEqual([
      [2, 1],
      [2, 2],
      [3, 2],
    ])
  })
  it('one press gives one jump', () => {
    expect(stage().step(200, ['action1']).steps('platformWalker.jumps')).toHaveLength(1)
  })
  it('a rule can make it jump, even in the air and whoever controls it', () => {
    const play = stage({ controlledBy: 'rules' }).step(3)
    const ask = () =>
      play.rule((world) => play.trait('Swab', 'platformWalker').requests.push('jump') && world)
    ask()
    play.step(10)
    ask()
    expect(play.step().one('Swab').vy).toBeCloseTo(-Math.sqrt(2 * 1200 * 72) + 20)
    play.step(3)
    expect(play.one('Swab').vy).toBeCloseTo(-Math.sqrt(2 * 1200 * 72) + 80)
    expect(play.steps('platformWalker.jumps')).toHaveLength(2)
  })
})

describe('the forgiving touches', () => {
  /** Runs off the floor's edge, then presses Jump so many steps after the first step in the air. */
  const late = (steps: number, settings: Settings = {}) => {
    const play = stage(settings, {
      copies: [
        ['Swab', 780, 200],
        ['Floor', 300, 200],
      ],
    })
    while (play.step(1, ['right']).one('Swab').support !== null);
    play.step(steps - 1, ['right']).step(1, ['right', 'action1'])
    return play.steps('platformWalker.jumps').length
  }
  it('a jump works for 6 steps after an edge, and not for 7', () => {
    expect([1, 6, 7].map((n) => late(n))).toEqual([1, 1, 0])
    expect([12, 13].map((n) => late(n, { coyoteTime: 0.2 }))).toEqual([1, 0])
    expect(late(1, { coyoteTime: 0 })).toBe(0)
  })
  it('but a jump ends that time', () => {
    const play = stage().step(2, ['action1']).step(1).step(2, ['action1'])
    expect(play.steps('platformWalker.jumps')).toHaveLength(1)
  })
  /** Presses so many steps before the step of landing. */
  const early = (steps: number, settings: Settings = {}, held = 1) => {
    const falling = () =>
      stage(settings, {
        copies: [
          ['Swab', 300, 120],
          ['Floor', 300, 200],
        ],
      })
    const lands = falling().step(60).steps('platformWalker.lands')[0] as number
    const play = falling().step(lands - steps - 1)
    play.step(held, ['action1']).step(20)
    return play.steps('platformWalker.jumps').map((step) => step - lands)
  }
  it('a press up to 6 steps before landing jumps on landing, and not 7', () => {
    expect([0, 1, 6, 7].map((n) => early(n))).toEqual([[1], [1], [1], []])
    expect([12, 13].map((n) => early(n, { jumpBuffer: 0.2 }))).toEqual([[1], []])
    expect([0, 1].map((n) => early(n, { jumpBuffer: 0 }))).toEqual([[1], []])
  })
  it('one early press gives one jump', () => {
    expect(early(3, {}, 80)).toHaveLength(1)
  })
})

describe('standing', () => {
  it('put on a floor it stands from the start, and does not land', () => {
    const play = stage().step(5)
    expect(play.steps('platformWalker.lands')).toEqual([])
    expect(play.one('Swab').support).toEqual({ kind: 'copy', serial: 2 })
    expect(stage().step(1, ['action1']).steps('platformWalker.jumps')).toEqual([1])
  })
  it('falls when the floor goes', () => {
    const play = stage()
      .step(3)
      .rule((world, p) => removeCopy(world, p.one('Floor')))
    play.step(10)
    expect(play.one('Swab').y).toBeGreaterThan(205)
    expect(play.trait('Swab', 'platformWalker').readings.isOnGround).toBe(false)
  })
  it('stands on tiles', () => {
    const play = stage({}, { copies: [['Swab', 48, 60]], tiles: ['....', '....', '....', '####'] })
    play.step(60)
    expect(play.one('Swab').y).toBe(96)
    expect(play.one('Swab').support?.kind).toBe('tile')
  })
})

describe('ledges', () => {
  const copies: RoomPlan['copies'] = [
    ['Swab', 300, 150],
    ['Ledge', 300, 150],
    ['Floor', 300, 200],
  ]
  it('hold it from above and let it through from below', () => {
    const play = stage(
      {},
      {
        copies: [
          ['Swab', 300, 200],
          ['Ledge', 300, 150],
          ['Floor', 300, 200],
        ],
      },
    )
    play.step(60, ['action1'])
    expect(play.one('Swab').y).toBe(150)
  })
  it('Down and Jump drops through, without a jump, and Down alone does not', () => {
    const play = stage({}, { copies }).step(10, ['down'])
    expect(play.one('Swab').y).toBe(150)
    play.step(1).step(40, ['down', 'action1'])
    expect(play.one('Swab').y).toBe(200)
    expect(play.steps('platformWalker.jumps')).toEqual([])
    expect(play.trait('Swab', 'platformWalker').memory.dropping).toBe(0)
    expect(play.step(1).step(60, ['action1']).one('Swab').y).toBe(150)
  })
  it('jumps instead if the ledge does not allow it, or it is a floor', () => {
    const things = {
      Ledge: { traits: { oneWayLedge: { dropThrough: false } }, box: [-60, 0, 120, 8] },
    } as const
    const kept = stage({}, { copies, things: things as never })
      .step(3)
      .step(1, ['down', 'action1'])
    expect(kept.steps('platformWalker.jumps')).toHaveLength(1)
    const floor = stage().step(3).step(1, ['down', 'action1'])
    expect(floor.steps('platformWalker.jumps')).toHaveLength(1)
  })
  it('drops through the first and the last tile of a layer', () => {
    for (const x of [10, 118]) {
      const tiles = ['....', '....', '----', '....', '####']
      const play = stage({}, { copies: [['Swab', x, 64]], tiles })
        .step(3)
        .step(1, ['down', 'action1'])
      expect(play.step(60).one('Swab').y).toBe(128)
    }
  })
  it('drops through a row of ledge tiles while walking, on to the next row', () => {
    const tiles = ['......', '......', '------', '------', '######']
    const play = stage({}, { copies: [['Swab', 40, 64]], tiles })
    play.step(3).step(1, ['down', 'action1', 'right'])
    let steps = 0
    while (play.step(1, ['right']).one('Swab').support === null && steps < 60) steps++
    expect(play.one('Swab').y).toBe(96)
    expect(steps).toBeGreaterThan(5)
  })
})

describe('patrol', () => {
  const patrol = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
    stage({ controlledBy: 'patrol', topSpeed: 60, ...settings }, more)
  /** How far left and right it gets. */
  const range = (play: Play, steps = 1200) => {
    const seen: number[] = []
    for (let i = 0; i < steps; i++) seen.push(play.step().one('Swab').x)
    return [Math.min(...seen), Math.max(...seen)] as [number, number]
  }
  const Plank = { traits: { solid: {} }, box: [-60, 0, 120, 10] } as ThingPlan
  it('turns before its front foot passes an edge, on both sides', () => {
    const play = patrol(
      {},
      {
        things: { Plank },
        copies: [
          ['Swab', 300, 200],
          ['Plank', 300, 200],
        ],
      },
    )
    const [low, high] = range(play)
    expect(low).toBeGreaterThanOrEqual(248)
    expect(low).toBeLessThan(250)
    expect(high).toBeLessThanOrEqual(352)
    expect(high).toBeGreaterThan(350)
  })
  it('walks off if it is told to', () => {
    const play = patrol(
      { turnAtEdges: false },
      {
        things: { Plank },
        copies: [
          ['Swab', 300, 200],
          ['Plank', 300, 200],
        ],
      },
    )
    expect(play.step(200).one('Swab').y).toBeGreaterThan(300)
  })
  it('turns at walls', () => {
    const play = patrol(
      {},
      {
        copies: [
          ['Swab', 300, 200],
          ['Floor', 300, 200],
          ['Wall', 340, 200],
          ['Wall', 208, 200],
        ],
      },
    )
    const [low, high] = range(play)
    expect([low, high]).toEqual([248, 332])
  })
  it('starts the way it faces', () => {
    const copies: RoomPlan['copies'] = [
      ['Swab', 300, 200, { facing: 180 }],
      ['Floor', 300, 200],
    ]
    expect(patrol({}, { copies }).step(30).one('Swab').vx).toBe(-60)
    expect(patrol().step(30).one('Swab').vx).toBe(60)
  })
  it('stands still on something too narrow', () => {
    const things = { Post: { traits: { solid: {} }, box: [-3, 0, 6, 10] } as ThingPlan }
    const play = patrol(
      {},
      {
        things,
        copies: [
          ['Swab', 300, 200],
          ['Post', 300, 200],
        ],
      },
    )
    expect(range(play, 100)).toEqual([300, 300])
  })
  it('turns at walls on both sides', () => {
    for (const turnAtEdges of [true, false]) {
      const play = patrol(
        { turnAtEdges },
        {
          copies: [
            ['Swab', 300, 200],
            ['Floor', 300, 200],
            ['Wall', 330, 200],
            ['Wall', 218, 200],
          ],
        },
      )
      expect(range(play, 400)).toEqual([258, 322])
      expect(play.step(400) && range(play, 400)).toEqual([258, 322])
    }
  })
  it('looks ahead without touching anything there', () => {
    const play = patrol(
      {},
      {
        copies: [
          ['Swab', 300, 200],
          ['Floor', 300, 200],
          ['Wall', 330, 200],
        ],
      },
    ).step(5)
    expect(play.world.hits.map(({ side }) => side)).toEqual([90])
  })
  it('hears no keys', () => {
    expect(patrol().step(30, ['left', 'action1']).one('Swab').vx).toBe(60)
    expect(patrol().step(30, ['action1']).steps('platformWalker.jumps')).toEqual([])
  })
})

describe('launch, stop and settings', () => {
  it('a launch is used in full for one step, then it slows; keys do not count in that step', () => {
    const play = stage().step(3)
    play.rule((world) => launch(world, play.one('Swab'), 0, 600))
    const from = play.one('Swab').x
    play.step(1, ['left'])
    expect(play.one('Swab').x - from).toBe(10)
    expect(play.one('Swab').support).not.toBeNull()
    expect(play.step().one('Swab').vx).toBeCloseTo(600 - 1600 / 60)
    expect(play.steps('platformWalker.lands')).toEqual([])
  })
  it('over top speed it slows down and is not cut, even with the key held', () => {
    const play = stage().step(3)
    play.rule((world) => launch(world, play.one('Swab'), 0, 400)).step(1)
    expect(play.step(1, ['right']).one('Swab').vx).toBeCloseTo(400 - 1600 / 60)
    expect(play.step(60, ['right']).one('Swab').vx).toBe(180)
  })
  it('a launch upward leaves the ground and cannot be cut short or jumped from', () => {
    const play = stage().step(3)
    play.rule((world) => launch(world, play.one('Swab'), 270, 300)).step(1)
    expect(play.one('Swab').y).toBe(195)
    play.step(1)
    expect(play.one('Swab').vy).toBe(-280)
    play.step(1, ['action1'])
    expect(play.steps('platformWalker.jumps')).toEqual([])
  })
  it('stop holds it for a step, in the air too', () => {
    const play = stage().step(10, ['action1', 'right'])
    play.rule((world) => stop(world, play.one('Swab')), ['action1', 'right'])
    const { x, y } = play.one('Swab')
    play.step(1, ['action1', 'right'])
    expect([play.one('Swab').x, play.one('Swab').y]).toEqual([x, y])
    expect(play.step(5).one('Swab').y).toBeGreaterThan(y)
  })
  it('settings changed by rule act in the next step', () => {
    const play = stage().step(20, ['right'])
    play.rule((world) => setSetting(world, play.one('Swab'), 'platformWalker', 'topSpeed', 60), ['right'])
    expect(play.one('Swab').vx).toBe(180)
    expect(play.step(1, ['right']).one('Swab').vx).toBeCloseTo(180 - 1600 / 60)
    expect(play.step(20, ['right']).one('Swab').vx).toBe(60)
  })
  it('launched down faster than it may fall, it slows by its gravity', () => {
    const play = stage({}, { copies: [['Swab', 300, -3000]] }).step(3)
    play.rule((world, p) => launch(world, p.one('Swab'), 90, 900)).step(1)
    expect([play.step(1).one('Swab').vy, play.step(1).one('Swab').vy]).toEqual([880, 860])
    expect(play.step(60).one('Swab').vy).toBe(600)
  })
  it('a move by rule is no landing by itself', () => {
    const play = stage()
      .step(3)
      .rule((world, p) => moveTo(world, p.one('Swab'), 320, 200))
    play.step(3)
    expect(play.steps('platformWalker.lands')).toEqual([])
    expect(findCopy(play.world, 1)?.x).toBe(320)
  })
})
