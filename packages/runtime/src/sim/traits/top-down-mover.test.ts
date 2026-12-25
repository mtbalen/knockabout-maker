import { describe, expect, it } from 'vitest'
import { hop, launch, removeCopy, setHeight, setSetting, stop } from '../core/index.ts'
import { type Key, Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['topDownMover']>
const field = (settings: Settings = {}, more: Partial<RoomPlan> & { traits?: ThingPlan['traits'] } = {}) =>
  new Play(
    room({
      width: 1000,
      height: 1000,
      view: more.view ?? 'flat',
      things: {
        Tansy: { traits: { topDownMover: settings, ...more.traits }, facings: 8 },
        Crate: { traits: { solid: {} }, box: [-16, -16, 32, 32], tall: 16 },
        Post: { traits: { solid: {} }, box: [-16, -16, 32, 32], tall: 64 },
        ...more.things,
      },
      copies: more.copies ?? [['Tansy', 500, 500]],
    }),
  )
const way = (play: Play, keys: Key[], more = {}) => {
  const { vx, vy } = play.step(60, keys, more).one('Tansy')
  return [Math.round(vx * 100) / 100 + 0, Math.round(vy * 100) / 100 + 0]
}
const D = 113.14 // 160 / sqrt(2)

describe('walking', () => {
  it('reaches full speed in 8 steps and stops in 8, over 9 px', () => {
    const play = field()
    let steps = 1
    while (play.step(1, ['right']).one('Tansy').vx < 160) steps++
    expect(steps).toBe(8)
    const from = play.one('Tansy').x
    steps = 1
    while (play.step().one('Tansy').vx > 0) steps++
    expect(steps).toBe(8)
    expect(play.one('Tansy').x - from).toBeCloseTo(9.33, 1)
  })
  it('speeds follow their settings', () => {
    const play = field({ topSpeed: 90, speedUp: 600, slowDown: 300 })
    expect(play.step(1, ['down']).one('Tansy').vy).toBe(10)
    expect(play.step(30, ['down']).one('Tansy').vy).toBe(90)
    expect(play.step().one('Tansy').vy).toBe(85)
    expect(play.step(1, ['up']).one('Tansy').vy).toBe(75)
  })
  it('turns round with the stronger of its two rates, on both axes', () => {
    for (const [there, back] of [
      ['right', 'left'],
      ['down', 'up'],
    ] as const) {
      const play = field({ speedUp: 600, slowDown: 3000 }).step(60, [there]).step(1, [back])
      expect(play.one('Tansy').vx + play.one('Tansy').vy).toBe(110)
    }
  })
  it.each<[string, Key[], number[]]>([
    ['eight', ['right'], [160, 0]],
    ['eight', ['right', 'up'], [D, -D]],
    ['eight', ['left', 'down'], [-D, D]],
    ['eight', ['left', 'right', 'up'], [0, -160]],
    ['any', ['right', 'up'], [D, -D]],
    ['leftRight', ['right', 'up'], [160, 0]],
    ['leftRight', ['up'], [0, 0]],
    ['upDown', ['right', 'up'], [0, -160]],
    ['upDown', ['right'], [0, 0]],
  ])('directions %s with %s: diagonals are not faster', (directions, keys, expected) => {
    expect(way(field({ directions }), keys)).toEqual(expected)
  })
  it('in four directions the latest key wins, and the other counts again when it is let go', () => {
    const play = field({ directions: 'four' })
    expect(way(play, ['right'])).toEqual([160, 0])
    expect(way(play, ['right', 'up'])).toEqual([0, -160])
    expect(way(play, ['right'])).toEqual([160, 0])
    expect(way(play, ['up'])).toEqual([0, -160])
    expect(way(play, ['up', 'left'])).toEqual([-160, 0])
  })
  it.each<[string, [number, number], number[]]>([
    ['any', [127, 0], [160, 0]],
    ['any', [64, 0], [80.63, 0]],
    ['any', [120, 40], [151.18, 50.39]],
    ['eight', [120, 40], [159.36, 0]],
    ['eight', [90, 80], [107.26, 107.26]],
    ['four', [90, 80], [113.39, 0]],
    ['four', [80, -90], [0, -113.39]],
    ['leftRight', [64, 100], [80.63, 0]],
  ])('directions %s with the stick at %s', (directions, [x, y], expected) => {
    const seen = way(field({ directions }), [], { axes: [x, y, 0, 0] })
    expect(seen[0]).toBeCloseTo(expected[0] as number, 1)
    expect(seen[1]).toBeCloseTo(expected[1] as number, 1)
  })
  it('with eight directions a stick snaps to the nearest, all the way round', () => {
    for (let i = 0; i < 8; i++) {
      for (const off of [-20, 0, 20]) {
        const angle = ((i * 45 + off) * Math.PI) / 180
        const axes: [number, number, number, number] = [
          Math.round(127 * Math.cos(angle)),
          Math.round(127 * Math.sin(angle)),
          0,
          0,
        ]
        const { vx, vy, facing } = field().step(20, [], { axes }).one('Tansy')
        const went = Math.round((Math.atan2(vy, vx) * 180) / Math.PI + 360) % 360
        expect([i, off, went, facing]).toEqual([i, off, i * 45, i * 45])
      }
    }
  })
  it.each([
    ['player1', ['right'], 160],
    ['player1', ['right2'], 0],
    ['player2', ['right2'], 160],
    ['rules', ['right', 'right2'], 0],
  ] as const)('controlled by %s, with %s held, goes at %d', (controlledBy, keys, speed) => {
    expect(way(field({ controlledBy }), [...keys])).toEqual([speed, 0])
  })
  it('changing who controls it keeps its velocity', () => {
    const play = field().step(30, ['right'])
    play.rule(
      (world, p) => setSetting(world, p.one('Tansy'), 'topDownMover', 'controlledBy', 'rules'),
      ['right'],
    )
    expect(play.step(1, ['right']).one('Tansy').vx).toBe(140)
  })
  it('turns its picture only if it is told to', () => {
    expect(field().step(10, ['down']).one('Tansy').angle).toBe(0)
    expect(field({ turnToFace: true }).step(10, ['down']).one('Tansy').angle).toBe(90)
  })
  it.each([
    ['left', -40, 0],
    ['right', 40, 0],
    ['up', 0, -40],
    ['down', 0, 40],
  ] as const)('a wall takes away its speed to the %s', (key, dx, dy) => {
    const play = field(
      {},
      {
        copies: [
          ['Tansy', 500, 500],
          ['Post', 500 + dx, 500 + dy],
        ],
      },
    ).step(40, [key])
    expect(play.one('Tansy')).toMatchObject({ vx: 0, vy: 0, x: 500 + 0.4 * dx, y: 500 + 0.4 * dy })
  })
  it('slides along what is Solid, and faces where it wanted to go', () => {
    const play = field(
      {},
      {
        copies: [
          ['Tansy', 500, 500],
          ['Post', 540, 490],
        ],
      },
    ).step(12, ['right', 'up'])
    const { x, vx, facing } = play.one('Tansy')
    expect([x, vx, facing]).toEqual([516, 0, 315])
    expect(play.one('Tansy').y).toBeLessThan(492)
  })
})

describe('the edge of the scene', () => {
  const corner: RoomPlan['copies'] = [['Tansy', 980, 980]]
  it('holds it, unless that is off', () => {
    const at = (settings: Settings) => {
      const { x, y } = field(settings, { copies: corner }).step(40, ['right', 'down']).one('Tansy')
      return [x, y]
    }
    expect(at({})).toEqual([992, 992])
    expect(at({ keepInside: false })[0]).toBeGreaterThan(1000)
    const { x, y } = field({}, { copies: [['Tansy', 20, 20]] })
      .step(40, ['left', 'up'])
      .one('Tansy')
    expect([x, y]).toEqual([8, 8])
  })
  it('is open where Screen Wrap wraps, and only there', () => {
    const wraps = (direction: string, keys: Key[]) =>
      field({}, { traits: { screenWrap: { direction } }, copies: corner })
        .step(40, keys)
        .steps('screenWrap.wraps').length
    expect(['both', 'leftRight', 'upDown'].map((d) => [wraps(d, ['right']), wraps(d, ['down'])])).toEqual([
      [1, 1],
      [1, 0],
      [0, 1],
    ])
  })
})

describe('steering by launching', () => {
  const rules = { controlledBy: 'rules' }
  it('gives exactly the speed asked for, every step, above and below its own', () => {
    for (const speed of [30, 90, 300]) {
      const play = field(rules)
      play.rules = (world, p) => launch(world, p.one('Tansy'), 0, speed)
      play.step()
      const { x } = play.one('Tansy')
      expect((play.step(60).one('Tansy').x - x) / speed).toBeCloseTo(1, 3)
    }
  })
  it('beats keys and the stick', () => {
    const play = field()
    play.rules = (world, p) => launch(world, p.one('Tansy'), 90, 60)
    play.step().step(10, ['up', 'left'], { axes: [-127, -127, 0, 0] })
    const { vx, vy, facing, direction } = play.one('Tansy')
    expect([vx, vy, facing, direction]).toEqual([0, 60, 90, 90])
  })
  it('settles on a point without shaking', () => {
    const play = field(rules)
    play.rules = (world, p) => {
      const copy = p.one('Tansy')
      const [dx, dy] = [600 - copy.x, 560 - copy.y]
      const far = Math.hypot(dx, dy)
      launch(world, copy, far === 0 ? null : (Math.atan2(dy, dx) * 180) / Math.PI, Math.min(200, 6 * far))
    }
    let last = 200
    for (let i = 0; i < 150; i++) {
      const { x, y } = play.step().one('Tansy')
      const far = Math.hypot(600 - x, 560 - y)
      expect(far).toBeLessThanOrEqual(last)
      last = far
    }
    expect(last).toBeLessThan(0.05)
    expect(play.one('Tansy').facing).toBe(45)
  })
  it('stops at a wall', () => {
    const play = field(rules, {
      copies: [
        ['Tansy', 500, 500],
        ['Post', 560, 500],
      ],
    })
    play.rules = (world, p) => launch(world, p.one('Tansy'), 0, 300)
    expect(play.step(30).one('Tansy').x).toBe(536)
  })
  it('when launches stop, it slows at its own rate', () => {
    const play = field(rules)
      .rule((world, p) => launch(world, p.one('Tansy'), 0, 130))
      .step()
    expect(play.one('Tansy').vx).toBe(130)
    let steps = 0
    while (play.step().one('Tansy').vx > 0) steps++
    expect(steps).toBe(6)
  })
  it('over top speed it slows down and is not cut', () => {
    const play = field()
      .rule((world, p) => launch(world, p.one('Tansy'), 0, 400))
      .step()
    expect(play.step(1, ['right']).one('Tansy').vx).toBe(380)
    const icy = field({ slowDown: 60 })
      .rule((world, p) => launch(world, p.one('Tansy'), 0, 400))
      .step()
    expect(icy.step(1, ['right']).one('Tansy').vx).toBe(399)
  })
  it('stop holds it for one step against the keys', () => {
    const play = field()
      .step(20, ['right'])
      .rule((world, p) => stop(world, p.one('Tansy')), ['right'])
    expect(play.step(1, ['right']).one('Tansy').vx).toBe(0)
    expect(play.step(1, ['right']).one('Tansy').vx).toBe(20)
  })
})

describe('on the slanted ground', () => {
  const iso = (settings: Settings = {}, more = {}) => field(settings, { view: 'isometric', ...more })
  it.each<[Key[], number[]]>([
    [['up'], [-D, -D]],
    [['right'], [D, -D]],
    [['down'], [D, D]],
    [['left'], [-D, D]],
    [
      ['up', 'right'],
      [0, -160],
    ],
    [
      ['down', 'left'],
      [0, 160],
    ],
    [
      ['up', 'left'],
      [-160, 0],
    ],
    [
      ['down', 'right'],
      [160, 0],
    ],
  ])('%s follows the screen', (keys, expected) => {
    expect(way(iso(), keys)).toEqual(expected)
  })
  it('or the tiles, which gives the same places as a flat scene', () => {
    expect(way(iso({ arrowsFollow: 'tiles' }), ['up'])).toEqual([0, -160])
    const [flat, slanted] = [field(), iso({ arrowsFollow: 'tiles' })]
    for (const keys of [['up'], ['up', 'right'], ['left'], []] as Key[][]) {
      const [a, b] = [flat.step(17, keys).one('Tansy'), slanted.step(17, keys).one('Tansy')]
      expect([a.x, a.y, a.vx, a.facing]).toEqual([b.x, b.y, b.vx, b.facing])
    }
  })
  it('a stick is turned the same way', () => {
    expect(way(iso({ directions: 'any' }), [], { axes: [0, -127, 0, 0] })).toEqual([-D, -D])
  })
  it('a layer fixed to the screen is not slanted', () => {
    const play = iso({}, { copies: [['Tansy', 300, 200, { layer: 'l_fixed' }]] })
    expect(play.step(8, ['up']).one('Tansy')).toMatchObject({ vx: 0, vy: -160 })
  })
})

describe('hopping', () => {
  const iso = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
    field({ hopControl: 'i_action1', arrowsFollow: 'tiles', ...settings }, { view: 'isometric', ...more })
  const heights = (play: Play, steps: number, keys: Key[] = []) =>
    Array.from(
      { length: steps },
      (_, i) => play.step(1, i === 0 ? ['action1', ...keys] : keys).one('Tansy').height,
    )
  it('rises to 24 and lands on step 24', () => {
    const play = iso()
    const seen = heights(play, 30)
    expect(Math.max(...seen)).toBeCloseTo(24, 1)
    expect(seen.indexOf(0)).toBe(23)
    expect(play.steps('copy.lands')).toEqual([24])
  })
  it('as high as its setting says, by the control of its setting, and never in a flat scene', () => {
    expect(Math.max(...heights(iso({ hopHeight: 48 }), 40))).toBeCloseTo(48, 0)
    expect(Math.max(...heights(iso({ hopControl: 'i_action2' }), 40))).toBe(0)
    expect(Math.max(...heights(iso({ hopControl: 'off' }), 40))).toBe(0)
    expect(Math.max(...heights(field({ hopControl: 'i_action1' }), 40))).toBe(0)
  })
  it('keeps walking in the air', () => {
    const play = iso().step(20, ['right'])
    const { x } = play.one('Tansy')
    heights(play, 24, ['right'])
    expect(play.one('Tansy').x - x).toBeCloseTo(64, 0)
  })
  it('a press up to 6 steps before landing hops again, and there is no hop in the air', () => {
    const again = (early: number) => {
      const play = iso()
        .step(1, ['action1'])
        .step(22 - early)
      return play.step(1, ['action1']).step(40).steps('copy.lands').length
    }
    expect([0, 6, 7, 12].map(again)).toEqual([2, 2, 1, 1])
  })
  const crate: RoomPlan['copies'] = [
    ['Tansy', 470, 500],
    ['Crate', 500, 500],
  ]
  const climb = (play: Play) => play.step(1, ['action1', 'right']).step(17, ['right']).step(12)
  it('lands on a Solid, walks about on it, and falls off the far side', () => {
    const play = climb(iso({}, { copies: crate }))
    expect(play.one('Tansy')).toMatchObject({
      height: 16,
      falling: false,
      support: { kind: 'copy', serial: 2 },
    })
    expect(play.steps('copy.lands')).toHaveLength(1)
    play.step(40, ['right'])
    expect(play.one('Tansy').height).toBe(0)
    expect(play.steps('copy.lands')).toHaveLength(2)
    expect(play.one('Tansy').x).toBeGreaterThan(524)
  })
  it('a wall higher than the hop still blocks', () => {
    const play = iso(
      {},
      {
        copies: [
          ['Tansy', 470, 500],
          ['Post', 500, 500],
        ],
      },
    )
    expect(play.step(1, ['action1', 'right']).step(30, ['right']).one('Tansy').x).toBe(476)
  })
  it('its head against something overhead ends the rise', () => {
    const play = iso(
      {},
      {
        copies: [
          ['Tansy', 500, 500],
          ['Post', 500, 500, { height: 24 }],
        ],
      },
    )
    expect(Math.max(...heights(play, 30))).toBe(8)
    expect(play.steps('copy.lands')[0]).toBeLessThan(16)
  })
  it('rises with what it stands on, and falls when that goes', () => {
    const play = climb(iso({}, { copies: crate }))
    play.rule((world, p) => setHeight(world, p.one('Crate'), 20, 0.5)).step(30)
    expect(play.one('Tansy').height).toBe(36)
    play.rule((world, p) => removeCopy(world, p.one('Crate')))
    expect(play.step(40).one('Tansy').height).toBe(0)
  })
  it('hovering is not falling, not even after passing over a Solid of that height', () => {
    const play = iso(
      {},
      {
        copies: [
          ['Tansy', 470, 500, { height: 16 }],
          ['Crate', 520, 500],
        ],
      },
    )
    expect(play.step(60, ['right']).one('Tansy')).toMatchObject({ height: 16, falling: false })
    expect(play.one('Tansy').x).toBeGreaterThan(560)
  })
  it('placed on a Solid it rests there, and falls when it walks off', () => {
    const play = iso(
      {},
      {
        copies: [
          ['Tansy', 500, 500, { height: 16 }],
          ['Crate', 500, 500],
        ],
      },
    )
    expect(play.one('Tansy').support).toEqual({ kind: 'copy', serial: 2 })
    expect(play.step(60, ['right']).one('Tansy').height).toBe(0)
  })
  it('a hop asked for by a rule works too', () => {
    const play = iso()
      .rule((world, p) => hop(world, p.one('Tansy'), 24))
      .step(12)
    expect(play.one('Tansy').height).toBeCloseTo(24, 1)
  })
})
