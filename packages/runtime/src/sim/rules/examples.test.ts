// The worked examples of spec 02 section 8, by their numbers. Contacts are given by hand unless the example says
// otherwise.
import type { Expr, Rule, SceneView } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { drawOrder, pickAt, toGround, toScreen } from '../../view/index.ts'
import { bodyOf, launch, nearestFacing, raise, removeAtEnd, type World } from '../core/index.ts'
import {
  act,
  add,
  anyOf,
  compare,
  create,
  each,
  f,
  type GameWords,
  isTouching,
  not,
  once,
  play,
  pressed,
  R,
  remove,
  rule,
  set,
  touches,
  V,
  when,
} from './kit.test.ts'

const B = R('bubble')
const K = R('crab')
const crab = { values: { v_health: 3, v_points: 5, v_one: 1, v_mark: 0, v_seen: 0 } }
const bubble = { values: { v_power: 1 } }
const splash = {}
const values = { v_score: 0, v_a: 0, v_b: 0 }
const beach = (more: Partial<GameWords>): GameWords => ({
  things: { bubble, crab, splash, shield: { values: { v_on: true } }, diver: {}, gull: {} },
  values,
  ...more,
})
const ISO: SceneView = { kind: 'isometric', tile: { width: 32, height: 32 } }
/** V's work has landed. */
const isometric = toScreen(ISO, { x: 100, y: 40 }, 20).x === 60

describe('worked examples', () => {
  it('1: only the Crab that was hit goes', async () => {
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['b2', 'bubble'],
          ['c1', 'crab'],
          ['c2', 'crab'],
          ['c3', 'crab'],
        ],
        rules: [rule([touches(B, K)], [remove(K)])],
      }),
    )
    game.step({ contacts: [['b1', 'c2']] })
    expect(game.names()).toBe('b1 b2 c1 c3')
  })
  it('2: a Thing nobody narrowed means every one', async () => {
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab'],
          ['c2', 'crab'],
        ],
        rules: [rule([pressed()], [remove(K)])],
      }),
    )
    game.step({ held: ['fire'] })
    expect(game.names()).toBe('b1')
  })
  it('3: pairs stay linked', async () => {
    const power = (v_power: number) => ({ values: { v_power } })
    const tough = { values: { v_health: 10 } }
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble', power(1)],
          ['b2', 'bubble', power(3)],
          ['b3', 'bubble', power(5)],
          ['c1', 'crab', tough],
          ['c2', 'crab', tough],
        ],
        rules: [
          rule(
            [touches(B, K)],
            [act('value.take', { amount: f('[t_bubble.v_power]'), value: V('v_health', K) })],
          ),
        ],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b2', 'c1'],
        ['b3', 'c2'],
      ],
    })
    expect([game.copy('c1').values.v_health, game.copy('c2').values.v_health]).toEqual([6, 5])
  })
  it.each<[string, Expr, Partial<Rule>, number]>([
    ['a: a plain number, once', 10, {}, 10],
    ["b: Crab's Points, for each picked", f('[t_crab.v_points]'), {}, 12],
    ['c: inside "for each"', 10, each('crab'), 20],
    ['d: times the number picked', f('10 * picked([t_crab])'), {}, 20],
  ])('4%s', async (_, amount, more, score) => {
    const points = (v_points: number) => ({ values: { v_points } })
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab', points(5)],
          ['c2', 'crab', points(7)],
          ['c3', 'crab', points(100)],
        ],
        rules: [rule([touches(B, K)], [add(amount, 'v_score')], more)],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b1', 'c2'],
      ],
    })
    expect(game.value('v_score')).toBe(score)
  })
  it.each<[string, Rule, string, number]>([
    ['a: both balls', rule([touches(R('ball'), R('ball', 'other'))], [remove(R('ball'))]), 'c', 0],
    [
      'b: for each Ball, once for the pair',
      rule(
        [touches(R('ball'), R('ball', 'other'))],
        [add(f('[t_ball~other.v_size]'), 'v_size', R('ball')), remove(R('ball', 'other'))],
        each('ball'),
      ),
      'a c',
      3,
    ],
    [
      'c: the smaller',
      rule(
        [
          touches(R('ball'), R('ball', 'other')),
          compare(f('[t_ball.v_size]'), '<', f('[t_ball~other.v_size]')),
        ],
        [remove(R('ball'))],
      ),
      'b c',
      0,
    ],
  ])('5%s', async (_, only, names, size) => {
    const ball = (v_size: number) => ({ values: { v_size } })
    const game = await play({
      things: { ball: { values: { v_size: 0 } } },
      copies: [
        ['a', 'ball', ball(1)],
        ['b', 'ball', ball(2)],
        ['c', 'ball', ball(4)],
      ],
      rules: [only],
    })
    game.step({ contacts: [['a', 'b']] })
    expect(game.names()).toBe(names)
    if (size > 0) expect(game.copy('a').values.v_size).toBe(size)
  })
  it.each<[string, boolean, boolean, string]>([
    ['a: Crabs touching none go', false, true, 'c1 c3 s1 s2'],
    ['b: only Shields that are on count', true, true, 'c1 s1 s2'],
    ['c: with no Shield, every Crab goes', false, false, ''],
  ])('6%s', async (_, onOnly, shields, names) => {
    const S = R('shield')
    const on = compare(f('[t_shield.v_on]'), '=', true)
    const game = await play(
      beach({
        copies: [
          ['c1', 'crab'],
          ['c2', 'crab'],
          ['c3', 'crab'],
          ...(shields
            ? ([
                ['s1', 'shield'],
                ['s2', 'shield', { values: { v_on: false } }],
              ] as NonNullable<GameWords['copies']>)
            : []),
        ],
        rules: [rule([...(onOnly ? [on] : []), not(isTouching(K, S))], [remove(K)])],
      }),
    )
    game.step({
      contacts: shields
        ? [
            ['c1', 's1'],
            ['c3', 's2'],
          ]
        : [],
    })
    expect(game.names()).toBe(names)
  })
  it.each([
    [true, 'c3 s1'],
    [false, 'c2 c3'],
  ])('7: any of, with a Shield: %s', async (shield, names) => {
    const health = (v_health: number) => ({ values: { v_health } })
    const game = await play(
      beach({
        copies: [
          ['c1', 'crab', health(0)],
          ['c2', 'crab', health(9)],
          ['c3', 'crab', health(9)],
          ...(shield ? ([['s1', 'shield']] as NonNullable<GameWords['copies']>) : []),
        ],
        rules: [
          rule([anyOf([compare(f('[t_crab.v_health]'), '<=', 0)], [touches(K, R('shield'))])], [remove(K)]),
        ],
      }),
    )
    game.step({ contacts: shield ? [['c2', 's1']] : [] })
    expect(game.names()).toBe(names)
  })
  const G = R('g_baddies')
  it.each<[string, Rule, [string, string][], string]>([
    [
      'a: the Group',
      rule([touches(B, G)], [remove(G)]),
      [
        ['b1', 'c1'],
        ['b1', 'g1'],
      ],
      'b1 c2 g2',
    ],
    [
      'b: its Crabs',
      rule([touches(B, G)], [remove(K)]),
      [
        ['b1', 'c1'],
        ['b1', 'g1'],
      ],
      'b1 c2 g1 g2',
    ],
    ['c: no Crab among them', rule([touches(B, G)], [remove(K)]), [['b1', 'g1']], 'b1 c1 c2 g1 g2'],
    ['d: a member and the Group', rule([touches(G, K)], [remove(G)]), [['g1', 'c1']], 'b1 c1 c2 g2'],
  ])('8%s', async (_, only, contacts, names) => {
    const game = await play(
      beach({
        groups: { g_baddies: { things: ['crab', 'gull'] } },
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab'],
          ['c2', 'crab'],
          ['g1', 'gull'],
          ['g2', 'gull'],
        ],
        rules: [only],
      }),
    )
    game.step({ contacts })
    expect(game.names()).toBe(names)
  })
  it('34: a Group keeps its own slot when one of its members is named first', async () => {
    const game = await play(
      beach({
        groups: { g_baddies: { things: ['crab', 'gull'] } },
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab'],
          ['c2', 'crab'],
          ['c3', 'crab'],
          ['g1', 'gull'],
          ['g2', 'gull'],
        ],
        rules: [rule([touches(B, G), touches(K, G)], [remove(K)])],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b1', 'g1'],
        ['c2', 'g1'],
        ['c3', 'g2'],
      ],
    })
    expect(game.names()).toBe('b1 c1 c3 g1 g2')
  })
  it('9: a removed Copy can be read by its own rule, and is gone for the next', async () => {
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab', { x: 50 }],
        ],
        rules: [
          rule([touches(B, K)], [remove(K), create('splash', K)]),
          rule([touches(B, K)], [add(10, 'v_score')]),
          rule([when('copy.noneLeft', { who: K })], [add(1, 'v_a')]),
        ],
      }),
    )
    game.step({ contacts: [['b1', 'c1']] })
    expect(game.of('splash').map((copy) => copy.x)).toEqual([50])
    expect([game.names(), game.value('v_score'), game.value('v_a')]).toEqual(['b1 splash 3', 0, 1])
  })
  it('10: a Rock breaks in two', async () => {
    const rock = R('rock')
    const half = set('v_mass', f('[t_rock.v_mass] / 2'), R('rock', 'new'))
    const mass = (x: number, v_mass: number) => ({ x, values: { v_mass } })
    const game = await play({
      things: { bubble, rock: { values: { v_mass: 1 } } },
      values,
      copies: [
        ['b1', 'bubble'],
        ['r1', 'rock', mass(5, 8)],
        ['r2', 'rock', mass(9, 4)],
        ['r3', 'rock', mass(0, 2)],
      ],
      rules: [
        rule(
          [touches(B, rock)],
          [
            remove(rock),
            create('rock', rock, { dx: -1 }),
            half,
            create('rock', rock, { dx: 1 }),
            { ...half, id: 'x_h2' },
          ],
        ),
        rule([compare(f('[t_rock.v_mass]'), '=', 4)], [add(f('picked([t_rock])'), 'v_a')]),
        rule([touches(B, rock)], [add(1, 'v_b')]),
      ],
    })
    game.step({
      contacts: [
        ['b1', 'r1'],
        ['b1', 'r2'],
      ],
    })
    expect(game.of('rock').map((copy) => [copy.x, copy.values.v_mass])).toEqual([
      [0, 2],
      [4, 4],
      [8, 2],
      [6, 4],
      [10, 2],
    ])
    expect([game.value('v_a'), game.value('v_b')]).toEqual([2, 0])
  })
  it('11: starts touching, is touching, once, and for each', async () => {
    const D = R('diver')
    const game = await play(
      beach({
        copies: [
          ['d', 'diver'],
          ['c1', 'crab'],
          ['c2', 'crab'],
        ],
        values: { v_a: 0, v_b: 0, v_c: 0, v_d: 0 },
        rules: [
          rule([touches(D, K)], [add(1, 'v_a')]),
          rule([isTouching(D, K)], [add(1, 'v_b')]),
          rule([isTouching(D, K)], [add(1, 'v_c')], once),
          rule([isTouching(D, K)], [add(f('[t_crab.v_one]'), 'v_d')]),
        ],
      }),
    )
    const after: string[] = []
    for (const crabs of [['c1'], ['c1'], ['c1', 'c2'], [], ['c1']]) {
      game.step({ contacts: crabs.map((name) => ['d', name]) })
      after.push(['v_a', 'v_b', 'v_c', 'v_d'].map((id) => game.value(id)).join(''))
    }
    expect(after).toEqual(['1111', '1212', '2324', '2324', '3435'])
  })
  const every = when('time.every', { seconds: 0.5 })
  const alarm = compare(f('[v_alarm]'), '=', 1)
  it.each<[string, Rule['when'], number[]]>([
    ['alone', [every], [30, 60, 90]],
    ['before another', [every, alarm], [60, 90]],
    ['after another', [alarm, every], [60, 90]],
  ])('12: every half second, %s', async (_, conditions, steps) => {
    const game = await play({
      things: {},
      values: { v_alarm: 0, v_count: 0 },
      rules: [rule(conditions, [add(1, 'v_count')])],
    })
    const fired: number[] = []
    for (let i = 0; i <= 95; i++) {
      const before = i === 0 ? 0 : game.value('v_count')
      game.step({
        before: (world) => {
          if (i === 45) world.projectValues.v_alarm = 1
        },
      })
      if (game.value('v_count') !== before) fired.push(i)
    }
    expect(fired).toEqual(steps)
  })
  it('13: nested rules start from the picks of their parent', async () => {
    const weak = compare(f('[t_crab.v_health]'), '<=', 0)
    const health = (v_health: number) => ({ values: { v_health } })
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['c1', 'crab', health(1)],
          ['c2', 'crab', health(5)],
          ['c3', 'crab', health(0)],
        ],
        rules: [
          rule([touches(B, K)], [act('value.take', { amount: 1, value: V('v_health', K) })], {
            rules: [
              rule([weak], [remove(K), add(10, 'v_score')]),
              rule([], [add(f('[t_crab.v_one]'), 'v_a')]),
              rule([{ ...weak, id: 'x_w2' }], [add(1000, 'v_score')]),
            ],
          }),
        ],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b1', 'c2'],
      ],
    })
    expect(game.names()).toBe('b1 c2 c3')
    expect([game.copy('c2').values.v_health, game.copy('c3').values.v_health]).toEqual([4, 0])
    expect([game.value('v_score'), game.value('v_a')]).toEqual([10, 2])
  })
  it('14: shared rules first, and the last scene asked for wins', async () => {
    const go = (scene: string) => act('scene.go', { scene })
    const game = await play({
      things: {},
      values,
      scenes: [{ useSharedRules: false }, { useSharedRules: false }],
      shared: [rule([], [set('v_a', 1), go('s_2'), set('v_score', 5)])],
      rules: [rule([compare(f('[v_score]'), '=', 5)], [set('v_a', 2), go('s_3')]), rule([], [add(1, 'v_a')])],
    })
    game.step()
    expect(game.value('v_a')).toBe(3)
    game.step()
    expect(game.world().scene).toBe('s_3')
  })
  it.each<[string, Partial<Rule>, string]>([
    ['a: all three go', {}, ''],
    ['b: for each Bubble, the second finds its Crab gone', each('bubble'), 'b2'],
  ])('15%s', async (_, more, names) => {
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['b2', 'bubble'],
          ['c1', 'crab'],
        ],
        rules: [rule([touches(B, K)], [remove(B), remove(K), add(10, 'v_score')], more)],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b2', 'c1'],
      ],
    })
    expect([game.names(), game.value('v_score')]).toEqual([names, 10])
  })
  it('16: a target is the nearest, a formula reads the first', async () => {
    const game = await play(
      beach({
        copies: [
          ['d1', 'diver', { x: 100 }],
          ['d2', 'diver', { x: 0 }],
          ['c1', 'crab', { x: 10 }],
          ['c2', 'crab', { x: 90 }],
        ],
        rules: [
          rule([], [act('copy.pointAt', { who: K, target: R('diver') }), set('v_seen', f('[t_diver.x]'), K)]),
        ],
      }),
    )
    game.step()
    expect([game.copy('c1').angle, game.copy('c2').angle]).toEqual([180, 0])
    expect([game.copy('c1').values.v_seen, game.copy('c2').values.v_seen]).toEqual([100, 100])
  })
  it('17: rules that mention something deleted are skipped whole', async () => {
    const gate = R('gate')
    const game = await play(
      beach({
        copies: [['c1', 'crab']],
        unfinished: true,
        rules: [
          rule([not(isTouching(K, gate))], [remove(K)]),
          rule([], [add(1, 'v_score'), remove(gate)]),
          rule([], [add(2, 'v_score')]),
        ],
      }),
    )
    game.step()
    expect([game.names(), game.value('v_score')]).toEqual(['c1', 2])
    expect(game.said).toEqual([])
  })
  it('18: outside on the left, and kept inside', async () => {
    const game = await play(
      beach({
        things: { crab: { size: [20, 20] }, diver: { size: [20, 20] } },
        copies: [
          ['left', 'crab', { x: -10 }],
          ['right', 'crab', { x: 650 }],
          ['partly', 'crab', { x: 638 }],
          ['d', 'diver', { x: -300 }],
        ],
        rules: [
          rule([when('copy.isOutside', { who: K, side: 180 })], [remove(K)]),
          rule([], [act('copy.keepInside', { who: R('diver') })]),
        ],
      }),
    )
    game.step()
    expect(game.names()).toBe('right partly d')
    expect(game.copy('d').x).toBe(10)
  })
  // Part (b): 03 section 6 refuses Solid beside a Chaser, to rules too.
  it.each([
    ['cameraTarget', 'chaser'],
    ['solid', 'pathFollower'],
  ])('19: switching movers by distance, with %s', async (other, near1) => {
    const near = when('copy.isNear', { a: R('lantern'), distance: 100, b: R('shadow') })
    const to = (trait: string) => act('trait.on', { trait, who: R('lantern') })
    const game = await play({
      things: { lantern: { traits: { pathFollower: {}, chaser: { on: false }, [other]: {} } }, shadow: {} },
      copies: [
        ['l1', 'lantern', { x: 50 }],
        ['l2', 'lantern', { x: 550 }],
        ['s', 'shadow', { x: 100 }],
      ],
      rules: [rule([near], [to('chaser')]), rule([{ ...not(near), id: 'x_far' }], [to('pathFollower')])],
    })
    const on = (name: string) =>
      game
        .copy(name)
        .traits.filter((trait) => trait.on)
        .map((trait) => trait.type)
    game.step()
    expect([on('l1'), on('l2')]).toEqual([
      [near1, other],
      ['pathFollower', other],
    ])
    expect(game.said.map(({ code }) => code)).toEqual(other === 'solid' ? ['traitRefused'] : [])
    game.step({
      before: (world) => {
        const [first] = world.copies
        if (first) first.x = 500
      },
    })
    expect(on('l1')).toEqual(['pathFollower', other])
  })
  it.each<[string, boolean]>([
    ['it can still be matched, read and counted', false],
    ['turning Fades off saves it', true],
  ])('20: time is up; %s', async (_, save) => {
    const S = R('splash')
    const up = when('fades.timeUp', { who: S })
    const game = await play({
      things: { splash: { traits: { fades: { start: 'afterTime', after: 1 } } }, leaf: {} },
      values: { v_n: 0 },
      copies: [
        ['e1', 'splash', { x: 7 }],
        ['e2', 'splash'],
      ],
      rules: [
        rule(
          [up],
          save
            ? [act('trait.off', { trait: 'fades', who: S })]
            : [create('leaf', S), set('v_n', f('count([t_splash])'))],
        ),
      ],
    })
    game.step({
      before: (world) => {
        const [first] = world.copies
        if (!first) return
        raise(world, 'fades.timeUp', first)
        removeAtEnd(world, first, 'fades')
      },
    })
    if (save) expect(game.names()).toBe('e1 e2')
    else {
      expect(game.names()).toBe('e2 leaf 3')
      expect(game.of('leaf')[0]?.x).toBe(7)
      expect(game.value('v_n')).toBe(2)
    }
  })
  it('21: noise from next door', async () => {
    const guests = R('g_guests')
    const others = R('g_guests', 'other')
    const guest = (x: number, v_noise: number) => ({ x, values: { v_noise } })
    const game = await play({
      things: { tuba: {}, flute: {} },
      groups: { g_guests: { things: ['tuba', 'flute'], values: { v_noise: 0, v_heard: 9 } } },
      copies: [
        ['a', 'tuba', guest(0, 5)],
        ['b', 'flute', guest(50, 2)],
        ['c', 'tuba', guest(100, 5)],
      ],
      rules: [
        rule([], [set('v_heard', 0, guests)]),
        rule(
          [when('copy.isNear', { a: guests, distance: 60, b: others })],
          [add(f('[g_guests~other.v_noise]'), 'v_heard', guests)],
        ),
      ],
    })
    game.step()
    expect(['a', 'b', 'c'].map((name) => game.copy(name).values.v_heard)).toEqual([2, 10, 2])
  })
  it.each<[string, boolean, [number, number]]>([
    ['a: for the whole rule', false, [1, 0]],
    ['b: for each Crab', true, [1, 2]],
  ])('22%s, otherwise', async (_, inside, marks) => {
    const health = (v_health: number) => ({ values: { v_health } })
    const pair = [
      rule([compare(f('[t_crab.v_health]'), '<', 3)], [set('v_mark', 1, K)]),
      rule([], [set('v_mark', 2, K)], { otherwise: true }),
    ]
    const game = await play(
      beach({
        copies: [
          ['c1', 'crab', health(1)],
          ['c2', 'crab', health(9)],
        ],
        rules: inside ? [rule([], [], { ...each('crab'), rules: pair })] : pair,
      }),
    )
    game.step()
    expect(['c1', 'c2'].map((name) => game.copy(name).values.v_mark)).toEqual(marks)
  })
  it('23: at most every 0.2 seconds', async () => {
    const game = await play({
      things: {},
      values,
      rules: [
        rule([when('input.held', { control: 'i_fire' })], [add(1, 'v_a')], {
          pace: { kind: 'atMostEvery', seconds: 0.2 },
        }),
      ],
    })
    const fired: number[] = []
    for (let i = 0; i <= 30; i++) {
      const before = i === 0 ? 0 : game.value('v_a')
      game.step({ held: i >= 3 && i !== 15 ? ['fire'] : [] })
      if (game.value('v_a') !== before) fired.push(i)
    }
    expect(fired).toEqual([3, 16, 28])
  })
  it.each([
    ['nearest', 'p1 p3 ball'],
    ['furthest', 'p2 p3 ball'],
  ])('24: choose the %s', async (which, names) => {
    const P = R('player')
    const game = await play({
      things: { player: {}, ball: {} },
      copies: [
        ['p1', 'player', { x: 10 }],
        ['p2', 'player', { x: 70 }],
        ['p3', 'player', { x: 50 }],
        ['ball', 'ball', { x: 60 }],
      ],
      rules: [rule([when('pick.nearest', { which, who: P, to: R('ball') })], [remove(P)])],
    })
    game.step()
    expect(game.names()).toBe(names)
  })
})

describe('worked examples, isometric', () => {
  it.skipIf(!isometric)('25: where a ground point is drawn', () => {
    expect(toScreen(ISO, { x: 100, y: 40 }, 20)).toEqual({ x: 60, y: 50 })
    expect(toGround(ISO, { x: 60, y: 70 }, 0)).toEqual({ x: 100, y: 40 })
  })
  /** Contacts from shapes, as spec 02 section 4 has them. */
  const meet = (world: World) => {
    const before = world.contacts.touching
    const iso = world.game.project.scenes[0]?.view.kind === 'isometric'
    const touching: World['contacts']['touching'] = []
    for (const a of world.copies) {
      for (const b of world.copies) {
        const [p, q] = [bodyOf(world, a), bodyOf(world, b)]
        if (a.serial >= b.serial || !p || !q) continue
        const flat = p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1
        if (flat && (!iso || (p.z0 < q.z1 && q.z0 < p.z1)))
          touching.push({ a: a.serial, b: b.serial, time: 0, side: null })
      }
    }
    const began = touching.filter((c) => !before.some((d) => d.a === c.a && d.b === c.b))
    world.contacts = { touching, began, ended: [] }
  }
  it.each([true, false])('26: beneath a raised thing, isometric: %s', async (iso) => {
    const [S, C] = [R('shadow'), R('scenery')]
    const seen: string[] = []
    for (const height of [0, 8, 10, 63, 64]) {
      const game = await play(
        {
          things: { shadow: { tall: 40 }, scenery: { size: [64, 16], tall: 16 } },
          copies: [
            ['s', 'shadow', { height }],
            ['a', 'scenery', { x: 104, height: 48 }],
          ],
          values,
          isometric: iso,
          rules: [
            rule([isTouching(S, C)], [set('v_a', 1)]),
            rule([when('copy.isBeneath', { a: S, b: C })], [set('v_b', 1)]),
          ],
        },
        { findContacts: meet },
      )
      game.step()
      seen.push(`${game.value('v_a') ? 'A' : ''}${game.value('v_b') ? 'B' : ''}`)
    }
    expect(seen).toEqual(iso ? ['B', 'B', 'A', 'A', ''] : ['A', 'A', 'A', 'A', 'A'])
  })
  it('27: a hop over a cable', async () => {
    const [S, C] = [R('shadow'), R('cable')]
    let highest = 0
    // Spec 03 section 7: up at the launch speed, and down with gravity. The traits' own code replaces this.
    const fall = (world: World) => {
      for (const copy of world.copies) {
        if (!copy.falling) continue
        copy.height = Math.round((copy.height + copy.vh / 60 - 1200 / 7200) * 1024) / 1024
        copy.vh -= 20
        highest = Math.max(highest, copy.height)
        if (copy.height > 0) continue
        copy.height = 0
        copy.falling = false
        raise(world, 'copy.lands', copy)
      }
    }
    const game = await play(
      {
        things: { shadow: { tall: 40 }, cable: { size: [200, 8], tall: 6 } },
        copies: [
          ['s', 'shadow'],
          ['k', 'cable'],
        ],
        values: { v_is: 0, v_starts: 0, v_lands: 0 },
        isometric: true,
        rules: [
          rule([pressed('jump')], [act('copy.hop', { who: S, height: 24 })]),
          rule([isTouching(S, C)], [add(1, 'v_is')]),
          rule([touches(S, C)], [add(1, 'v_starts')]),
          rule([when('copy.lands', { who: S })], [add(1, 'v_lands')]),
        ],
      },
      { findContacts: meet, moveCopies: fall },
    )
    const steps: Record<string, number[]> = { v_is: [], v_starts: [], v_lands: [] }
    for (let i = 0; i <= 31; i++) {
      const before = i === 0 ? null : { ...game.world().projectValues }
      game.step({ held: i === 0 || i === 5 ? ['jump'] : [] })
      for (const [id, list] of Object.entries(steps)) if (game.value(id) !== (before?.[id] ?? 0)) list.push(i)
    }
    expect(steps).toEqual({
      v_is: [0, 1, 23, 24, 25, 26, 27, 28, 29, 30, 31],
      v_starts: [0, 23],
      v_lands: [24],
    })
    expect(highest).toBeCloseTo(24, 1)
    expect(game.copy('s').height).toBe(0)
  })
  it('28: who a Lantern faces', async () => {
    const S = R('shadow')
    const game = await play({
      things: { lantern: {}, shadow: {} },
      isometric: true,
      copies: [
        ['l', 'lantern', { x: 100, y: 100 }],
        ['ahead', 'shadow', { x: 180, y: 120 }],
        ['behind', 'shadow', { x: 20, y: 100 }],
        ['beside', 'shadow', { x: 100, y: 180 }],
      ],
      rules: [rule([when('copy.isFacingCopy', { a: R('lantern'), b: S, degrees: 45 })], [remove(S)])],
    })
    game.step()
    expect(game.names()).toBe('l behind beside')
  })
  it('29: the facing for moving by (1, 1), which rules then read', async () => {
    expect([0, 90, 180].map((now) => nearestFacing(90, 45, now))).toEqual([0, 90, 90])
    expect(nearestFacing(45, 45, 0)).toBe(45)
    const game = await play({
      things: { crab },
      copies: [['c1', 'crab']],
      values: { v_way: 0, v_still: 0 },
      rules: [rule([], [set('v_way', f('[t_crab.facing]'))])],
    })
    game.step({ before: (world) => world.copies[0] && launch(world, world.copies[0], 45, 60) })
    expect(game.value('v_way')).toBe(45)
    game.step({ before: (world) => world.copies[0] && launch(world, world.copies[0], 200, 0) })
    expect(game.value('v_way')).toBe(45)
  })
  it.skipIf(!isometric)('30: which points of the screen press a tall Copy', async () => {
    const points: [number, number, boolean][] = [
      [0, 60, true],
      [0, 53, true],
      [0, 51, false],
      [0, 107, true],
      [0, 109, false],
      [15, 80, true],
      [17, 80, false],
    ]
    const hits: boolean[] = []
    for (const [x, y] of points) {
      const game = await play({
        things: { shadow: { tall: 40 } },
        copies: [['s', 'shadow', { x: 100, y: 100 }]],
        isometric: true,
        rules: [rule([when('pointer.presses', { who: R('shadow') })], [remove(R('shadow'))])],
      })
      game.step()
      const { camera } = game.world()
      // From the picture to the view, whose centre is the camera.
      game.step({ pointer: { x: x - camera.x + 320, y: y - camera.y + 180, down: true } })
      hits.push(game.names() === '')
    }
    expect(hits).toEqual(points.map(([, , hit]) => hit))
    expect([typeof pickAt, typeof drawOrder]).toEqual(['function', 'function'])
  })
})

describe('worked examples, pointer and removal', () => {
  it.each<[string, { x: number; y: number }, [number, number]]>([
    ['a: on a Crab', { x: 100, y: 100 }, [1, 0]],
    ['b: on nothing', { x: 400, y: 300 }, [0, 1]],
  ])('31%s', async (_, at, counts) => {
    const over = (who: string) => when('pointer.isOverNone', { who: R(who) })
    const game = await play(
      beach({
        copies: [
          ['c1', 'crab'],
          ['c2', 'crab', { x: 200 }],
        ],
        rules: [
          rule([when('pointer.presses', { who: K })], [add(1, 'v_a')]),
          rule([when('pointer.pressed'), over('crab'), over('gull')], [add(1, 'v_b')]),
        ],
      }),
    )
    game.step({ pointer: { ...at, down: true } })
    game.step({ pointer: { ...at, down: true } })
    expect([game.value('v_a'), game.value('v_b')]).toEqual(counts)
  })
  it('32: removing a Copy is not "stops touching"', async () => {
    const game = await play(
      beach({
        copies: [
          ['b1', 'bubble'],
          ['b2', 'bubble'],
          ['c1', 'crab', { x: 1 }],
          ['c2', 'crab', { x: 2 }],
        ],
        rules: [
          rule([when('copy.stopsTouching', { a: B, b: K })], [remove(B)]),
          rule([compare(f('[scene.time]'), '>', 0), compare(f('[t_crab.x]'), '=', 1)], [remove(K)]),
        ],
      }),
    )
    game.step({
      contacts: [
        ['b1', 'c1'],
        ['b2', 'c2'],
      ],
    })
    game.step({ contacts: [['b1', 'c1']] })
    game.step({ contacts: [] })
    expect(game.names()).toBe('b1 c2')
  })
})
