// Every action of the catalogue, by example: spec 02 sections 6, 10 and 12, and where juice lands: spec 07.
import { ACTION_BY_ID, type Action, type Juice, type Layer } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { endGame, launch, removeAtEnd, turnTo, type World } from '../core/index.ts'
import { ACTION_DEFS } from './actions.ts'
import {
  act,
  add,
  compare,
  create,
  each,
  f,
  type GameWords,
  hit,
  isTouching,
  look,
  type Played,
  play,
  R,
  remove,
  rule,
  set,
  V,
  when,
} from './kit.test.ts'

const crab = R('crab')
const gull = R('gull')
const things = { crab: { values: { v_n: 0 } }, gull: {}, splash: { values: { v_m: 0 } } }
/** One Crab at 100, 100 and a Gull at 200, 100, unless it says otherwise. One step. */
async function one(
  actions: Action[],
  words: Partial<GameWords> = {},
  setUp?: (world: World) => void,
): Promise<Played> {
  const game = await play({
    things,
    copies: [
      ['c', 'crab'],
      ['g', 'gull', { x: 200 }],
    ],
    rules: [rule([], actions)],
    ...words,
  })
  game.step(setUp ? { before: setUp } : {})
  return game
}
const base = { opacity: 100, visible: true, parallax: { x: 1, y: 1 }, fixed: false }
const layer = (id: string, more: Partial<Layer> = {}): Layer => ({
  ...base,
  id: `l_${id}`,
  name: id,
  ...more,
})

it('has something for every action there is', () => {
  expect([...ACTION_BY_ID.keys()].filter((id) => !ACTION_DEFS[id])).toEqual([])
})

it('an action about a Baddie that reads from a Crab is done for the Baddies that are Crabs, each with its own', async () => {
  const kinds = { crab: { values: { v_k: 0 } }, gull: { values: { v_k: 0 } } }
  const game = await one(
    [],
    {
      things: kinds,
      groups: { g_all: { things: ['crab', 'gull'], values: { v_n: 1 } } },
      copies: [
        ['a', 'gull'],
        ['b', 'crab'],
        ['c', 'crab'],
      ],
      rules: [rule([compare(f('[g_all.v_n]'), '>', 0)], [add(f('[t_crab.v_k]'), 'v_n', R('g_all'))])],
    },
    (world) => {
      world.copies.forEach((copy, i) => {
        copy.values.v_k = 10 * (i + 1)
      })
    },
  )
  expect(['a', 'b', 'c'].map((name) => game.copy(name).values.v_n)).toEqual([1, 21, 31])
})
it('formulas read the Values of the scene and those of the game, each from its place', async () => {
  const game = await one([set('v_sum', f('[v_tide] * 10 + [v_score]'))], {
    values: { v_score: 3, v_sum: 0 },
    sceneValues: { v_tide: 4 },
  })
  expect(game.value('v_sum')).toBe(43)
})

describe('create and remove', () => {
  const layers = [layer('back'), layer('main'), layer('top', { fixed: true })]
  it("on the layer and at the height of the Copy it is made at, moved, and in front along that Copy's facing", async () => {
    const place = { dx: 3, dy: 4, ahead: 10 }
    const game = await one(
      [create('splash', crab, place)],
      {
        layers,
        things: { ...things, crab: { looks: [look('crab', 'Usual', 8)] } },
        copies: [['c', 'crab', { layer: 'l_back', height: 9 }]],
      },
      (world) => world.copies[0] && turnTo(world, world.copies[0], 100),
    )
    expect(game.of('splash')).toMatchObject([{ x: 103, y: 114, layer: 'l_back', height: 9 }])
  })
  it('for every one, if none was picked; and for each different one, if some were', async () => {
    const many: GameWords['copies'] = [
      ['c1', 'crab'],
      ['c2', 'crab', { x: 1 }],
    ]
    expect((await one([create('splash', crab)], { copies: many })).of('splash').length).toBe(2)
  })
  it.each([
    ['the layer given', 'l_back', 'l_back'],
    ['the one where the Thing was first placed', null, 'l_top'],
  ])('at a position, on %s', async (_, given, expected) => {
    const game = await one([act('copy.createAt', { thing: 't_gull', x: 5, y: 6, layer: given })], {
      layers,
      copies: [['g', 'gull', { layer: 'l_top' }]],
    })
    expect(game.of('gull')[1]).toMatchObject({ x: 5, y: 6, layer: expected, height: 0 })
  })
  it('a Thing that was never placed goes on the front ground layer, not on a fixed one', async () => {
    const game = await one([act('copy.createAt', { thing: 't_gull', x: 5, y: 6 })], { layers, copies: [] })
    expect(game.of('gull')[0]?.layer).toBe('l_main')
  })
  it('only the first Copy placed counts, and only in this scene', async () => {
    const copies: GameWords['copies'] = [
      ['c', 'crab', { layer: 'l_top' }],
      ['g1', 'gull', { layer: 'l_back' }],
      ['g2', 'gull', { layer: 'l_top' }],
    ]
    const game = await one([act('copy.createAt', { thing: 't_gull', x: 5, y: 6 })], { layers, copies })
    expect(game.of('gull')[2]?.layer).toBe('l_back')
  })
  it('one of a Group, by chance', async () => {
    const seen = new Set<string>()
    for (let seed = 0; seed < 20; seed++) {
      const game = await one(
        [create('g_all', gull), act('copy.moveTo', { who: R('g_all', 'new'), x: 7, y: 7 })],
        {
          groups: { g_all: { things: ['crab', 'splash'] } },
          copies: [['g', 'gull']],
          seed,
        },
      )
      const [, made] = game.world().copies
      seen.add(made?.thing ?? '')
      expect([made?.x, game.copy('g').x]).toEqual([7, 100])
    }
    expect([...seen].sort()).toEqual(['t_crab', 't_splash'])
  })
  it('a second one of the same Thing takes the place of the first', async () => {
    const at = (x: number) => act('copy.moveTo', { who: R('splash', 'new'), x, y: 0 })
    const game = await one([create('splash', crab), at(1), create('splash', crab), at(2)])
    expect(game.of('splash').map((c) => c.x)).toEqual([1, 2])
  })
  it('remove counts once, however often', async () => {
    const game = await one([remove(crab), remove(crab), add(f('count([t_crab])'), 'v_a')], {
      values: { v_a: 5 },
    })
    expect([game.names(), game.value('v_a')]).toEqual(['g', 5])
  })
  it('writing to a removed Copy does nothing', async () => {
    const game = await play({
      things: { crab: { ...things.crab, traits: { fades: { fadeOut: 1 } } }, gull: {} },
      copies: [['c', 'crab']],
      values: { v_x: 0 },
      rules: [
        rule(
          [compare(f('[t_crab.x]'), '>', 0)],
          [
            remove(crab),
            act('copy.moveTo', { who: crab, x: 5, y: 5 }),
            set('v_n', 9, crab),
            act('copy.startTimer', { who: crab, name: 'Nap', seconds: 1 }),
            set('v_x', f('[t_crab.x] + [t_crab.v_n]')),
          ],
        ),
      ],
    })
    let timers = -1
    game.step({
      before: (world) => {
        const [c] = world.copies
        if (c) timers = c.timers.length
      },
    })
    expect([game.value('v_x'), timers]).toEqual([100, 0])
  })
})

describe('place, aim and launch', () => {
  const at = async (action: Action, words: Partial<GameWords> = {}, setUp?: (world: World) => void) => {
    const { x, y } = (await one([action], words, setUp)).copy('c')
    return [x, y]
  }
  it('moves', async () => {
    expect(await at(act('copy.moveTo', { who: crab, x: 3, y: 4 }))).toEqual([3, 4])
    expect(await at(act('copy.moveBy', { who: crab, dx: 3, dy: -4 }))).toEqual([103, 96])
    expect(await at(act('copy.moveToCopy', { who: crab, target: gull }))).toEqual([200, 100])
    expect(await at(act('copy.moveToCopy', { who: crab, target: gull, ahead: 5 }))).toEqual([205, 100])
    expect(await at(act('copy.keepInside', { who: crab }), { copies: [['c', 'crab', { x: -50 }]] })).toEqual([
      8, 100,
    ])
  })
  it('sends home', async () => {
    const game = await play({
      things,
      copies: [['c', 'crab']],
      rules: [rule([compare(f('[scene.time]'), '>', 0)], [act('copy.sendHome', { who: crab })])],
    })
    game.step()
    game.step({ before: (world) => world.copies[0] && launch(world, world.copies[0], 0, 100) })
    expect(game.copy('c')).toMatchObject({ x: 100, y: 100, vx: 0 })
  })
  const south = {
    copies: [
      ['c', 'crab'],
      ['g', 'gull', { y: 200 }],
    ] as unknown as NonNullable<GameWords['copies']>,
  }
  it('points and turns, without changing movement', async () => {
    for (const action of [
      act('copy.pointAt', { who: crab, target: gull }),
      act('copy.pointAtPosition', { who: crab, x: 100, y: 101 }),
      act('copy.turn', { who: crab, direction: 90 }),
    ]) {
      const game = await one(
        [action],
        south,
        (world) => world.copies[0] && launch(world, world.copies[0], 0, 100),
      )
      expect(game.copy('c')).toMatchObject({ angle: 90, direction: 0, vx: 100, vy: 0 })
    }
  })
  it('launches', async () => {
    const speedOf = async (action: Action) => {
      const { vx, vy, direction, angle } = (await one([action], south)).copy('c')
      return [vx, vy, direction, angle].map(Math.round)
    }
    expect(await speedOf(act('copy.launch', { who: crab, direction: 180, speed: 50 }))).toEqual([
      -50, 0, 180, 180,
    ])
    const to = (way: string) => act('copy.launchTowards', { who: crab, way, target: gull, speed: 50 })
    expect(await speedOf(to('towards'))).toEqual([0, 50, 90, 90])
    expect(await speedOf(to('away'))).toEqual([0, -50, 270, 270])
    expect(await speedOf(act('copy.launchTo', { who: crab, x: 0, y: 100, speed: 50 }))).toEqual([
      -50, 0, 180, 180,
    ])
  })
  it('at its own position: pointing does nothing, and a launch stops it but keeps its direction', async () => {
    const here = {
      copies: [
        ['c', 'crab'],
        ['g', 'gull'],
      ] as unknown as NonNullable<GameWords['copies']>,
    }
    const moving = (world: World) => {
      const [c] = world.copies
      if (c) launch(world, c, 90, 100)
    }
    for (const action of [
      act('copy.pointAt', { who: crab, target: gull }),
      act('copy.pointAtPosition', { who: crab, x: 100, y: 100 }),
    ]) {
      const game = await one([action], here, moving)
      expect([game.copy('c').angle, Math.round(game.copy('c').vy)]).toEqual([90, 100])
    }
    for (const action of [
      act('copy.launchTo', { who: crab, x: 100, y: 100, speed: 60 }),
      act('copy.launchTowards', { who: crab, way: 'away', target: gull, speed: 60 }),
    ]) {
      expect((await one([action], here, moving)).copy('c')).toMatchObject({ vx: 0, vy: 0, direction: 90 })
    }
  })
  it('stops', async () => {
    const game = await one(
      [act('copy.stop', { who: crab })],
      {},
      (world) => world.copies[0] && launch(world, world.copies[0], 0, 100),
    )
    expect(game.copy('c').vx).toBe(0)
  })
})

describe('whom an action aims at', () => {
  const aim = act('copy.moveToCopy', { who: crab, target: gull })
  it('nobody there: it does nothing, and has no juice', async () => {
    const game = await one([{ ...aim, juice: hit }], { copies: [['c', 'crab']] })
    expect([game.copy('c').x, game.world().juiceCues.length]).toEqual([100, 0])
  })
  it('never itself, and the lowest serial of two as near', async () => {
    const other = act('copy.moveToCopy', { who: crab, target: crab })
    const game = await one([other], {
      copies: [
        ['a', 'crab', { x: 0 }],
        ['b', 'crab', { x: 50 }],
        ['c', 'crab', { x: 100 }],
      ],
    })
    // a goes to b. Then b's nearest is a, already there; and c's are both.
    expect(game.of('crab').map((c) => c.x)).toEqual([50, 50, 50])
  })
  it('of two as near, the lowest serial', async () => {
    const game = await one([aim], {
      copies: [
        ['c', 'crab'],
        ['g1', 'gull', { x: 110 }],
        ['g2', 'gull', { x: 90 }],
      ],
    })
    expect(game.copy('c').x).toBe(110)
  })
  it('one linked to it, not the nearest of all', async () => {
    const game = await play({
      things,
      copies: [
        ['c1', 'crab', { x: 0 }],
        ['c2', 'crab', { x: 100 }],
        ['g1', 'gull', { x: 90 }],
        ['g2', 'gull', { x: 300 }],
        ['g3', 'gull', { x: 280 }],
      ],
      rules: [rule([isTouching(crab, gull)], [aim])],
    })
    game.step({
      contacts: [
        ['c1', 'g2'],
        ['c1', 'g3'],
        ['c2', 'g1'],
      ],
    })
    expect(game.of('crab').map((c) => c.x)).toEqual([280, 90])
  })
  it('any picked one, if the two were never mentioned together', async () => {
    const game = await one([aim], {
      copies: [
        ['c', 'crab'],
        ['g1', 'gull', { x: 110 }],
        ['g2', 'gull', { x: 500 }],
      ],
      rules: [rule([compare(f('[t_crab.x]'), '>', 0), compare(f('[t_gull.x]'), '>', 400)], [aim])],
    })
    expect(game.copy('c').x).toBe(500)
  })
  it('nobody on a fixed layer, unless both are on one', async () => {
    const layers = [layer('main'), layer('top', { fixed: true })]
    const top = { layer: 'l_top' }
    const game = async (mine: object) =>
      (
        await one([aim], {
          layers,
          copies: [
            ['c', 'crab', mine],
            ['g', 'gull', { x: 200, ...top }],
          ],
        })
      ).copy('c').x
    expect([await game({}), await game(top)]).toEqual([100, 200])
  })
  it('a target adds no runs, and is chosen afresh for each run', async () => {
    const game = await one([aim, { ...aim, id: 'x_2' }], {
      copies: [
        ['c1', 'crab', { x: 0 }],
        ['c2', 'crab', { x: 400 }],
        ['g1', 'gull', { x: 10 }],
        ['g2', 'gull', { x: 390 }],
      ],
    })
    expect(game.of('crab').map((c) => c.x)).toEqual([10, 390])
  })
})

describe('how often, and in which order', () => {
  it('by serial of the first Copy mentioned, then of the second', async () => {
    const game = await play({
      things,
      copies: [
        ['g2', 'gull', { x: 2 }],
        ['c1', 'crab', { x: 1 }],
        ['g4', 'gull', { x: 4 }],
        ['c3', 'crab', { x: 3 }],
      ],
      values: { v_text: '' },
      rules: [
        rule(
          [isTouching(crab, gull)],
          [
            set('v_text', f('[v_text] & [t_crab.x] & [t_gull.x] & " "')),
            set('v_text', f('[v_text] & [t_gull.x] & " "')),
          ],
        ),
      ],
    })
    game.step({
      contacts: [
        ['c3', 'g4'],
        ['c3', 'g2'],
        ['c1', 'g4'],
        ['c1', 'g2'],
      ],
    })
    expect(game.value('v_text')).toBe('12 14 32 34 2 4 ')
  })
  it('that order holds whatever the order of the matches', async () => {
    const game = await play({
      things,
      copies: [
        ['c1', 'crab', { x: 1 }],
        ['c2', 'crab', { x: 2 }],
        ['g3', 'gull', { x: 3 }],
        ['g4', 'gull', { x: 4 }],
      ],
      values: { v_text: '' },
      rules: [
        rule(
          [isTouching(crab, gull)],
          [
            set('v_text', f('[v_text] & [t_gull.x] & [t_crab.x] & " "')),
            set('v_text', f('[v_text] & [t_gull.x] & " "')),
          ],
        ),
      ],
    })
    game.step({
      contacts: [
        ['c1', 'g4'],
        ['c2', 'g3'],
      ],
    })
    expect(game.value('v_text')).toBe('32 41 3 4 ')
  })
  it('a new Copy counts at once, though the rule has already looked at that Thing', async () => {
    const count = add(f('count([t_gull])'), 'v_a')
    const game = await one([count, create('gull', crab), { ...count, id: 'x_again' }], { values: { v_a: 0 } })
    expect(game.value('v_a')).toBeGreaterThan(2)
  })
  it('two subjects nobody narrowed: every pair; and a formula about one nobody narrowed reads the first', async () => {
    const game = await one([add(f('[t_gull.x]'), 'v_n', crab)], {
      copies: [
        ['c1', 'crab'],
        ['c2', 'crab'],
        ['g1', 'gull', { x: 7 }],
        ['g2', 'gull', { x: 9 }],
      ],
    })
    expect(game.of('crab').map((c) => c.values.v_n)).toEqual([7, 7])
  })
  it('all of one action, then all of the next', async () => {
    const game = await one(
      [set('v_n', f('count([t_gull])'), crab), remove(gull), add(f('count([t_gull])'), 'v_n', crab)],
      {
        copies: [
          ['c1', 'crab'],
          ['c2', 'crab'],
          ['g', 'gull'],
        ],
      },
    )
    expect(game.of('crab').map((c) => c.values.v_n)).toEqual([1, 1])
  })
  it('an action made for no one: "every" with nobody there', async () => {
    const game = await one([remove(gull), add(1, 'v_a')], { copies: [], values: { v_a: 0 } })
    expect(game.value('v_a')).toBe(1)
  })
  it('a member of a picked Group: only those of that Thing', async () => {
    const all = R('g_all')
    const words: Partial<GameWords> = {
      groups: { g_all: { things: ['crab', 'gull'] } },
      copies: [
        ['c1', 'crab'],
        ['c2', 'crab', { x: 300 }],
        ['g1', 'gull'],
      ],
      values: { v_a: 0 },
      rules: [
        rule(
          [compare(f('[g_all.x]'), '<', 200)],
          [add(f('[t_crab.x]'), 'v_a'), add(f('1000 * picked([t_crab])'), 'v_a')],
          {
            rules: [rule([], [remove(all)], { loop: { kind: 'each', of: crab } })],
          },
        ),
      ],
    }
    const game = await one([], words)
    expect([game.value('v_a'), game.names()]).toEqual([1100, 'c2 g1'])
  })
})

describe('heights, Looks and properties', () => {
  it('sets, changes, hops and drops', async () => {
    const iso = {
      isometric: true,
      copies: [['c', 'crab', { height: 10 }]] as NonNullable<GameWords['copies']>,
    }
    const set = act('copy.setHeight', { who: crab, height: 48 })
    expect((await one([set], iso)).copy('c').height).toBe(48)
    expect((await one([act('copy.changeHeight', { who: crab, by: 8 })], iso)).copy('c').height).toBe(18)
    expect(
      (await one([act('copy.setHeight', { who: crab, height: 48, seconds: 1 })], iso)).copy('c').heightMove,
    ).toMatchObject({ to: 48, n: 60 })
    expect((await one([act('copy.hop', { who: crab, height: 24 })], iso)).copy('c')).toMatchObject({
      falling: true,
      vh: 240,
    })
    expect((await one([act('copy.drop', { who: crab })], iso)).copy('c')).toMatchObject({
      falling: true,
      vh: 0,
    })
  })
  it('shows, hides, and shows a Look of the same name for a Group', async () => {
    const wave = (name: string) => ({ looks: [look(name), look(name, 'Wave')] })
    const game = await one(
      [act('look.show', { look: 'k_crab_wave', who: R('g_all') }), act('copy.hide', { who: crab })],
      {
        things: { crab: wave('crab'), gull: wave('gull'), splash: {} },
        groups: { g_all: { things: ['crab', 'gull', 'splash'] } },
        copies: [
          ['c', 'crab'],
          ['g', 'gull'],
          ['s', 'splash'],
        ],
      },
    )
    expect(game.world().copies.map((c) => [c.look, c.visible])).toEqual([
      ['k_crab_wave', false],
      ['k_gull_wave', true],
      ['k_splash_usual', true],
    ])
    const shown = await one([act('copy.hide', { who: crab }), act('copy.show', { who: crab })])
    expect(shown.copy('c').visible).toBe(true)
  })
  it.each([
    ['x', 5, { x: 5 }],
    ['y', 5, { y: 5 }],
    ['angle', 90, { angle: 90 }],
    ['size', 150, { size: 150 }],
    ['opacity', 150, { opacity: 100 }],
    ['fill', -5, { fill: 0 }],
    ['z', -3, { z: -3 }],
    ['speedX', 5, { vx: 5 }],
    ['speedY', 5, { vy: 5 }],
    ['flipX', true, { flipX: true }],
    ['flipY', true, { flipY: true }],
  ])('sets %s', async (property, to, expected) => {
    expect((await one([act('copy.setProperty', { who: crab, property, to })])).copy('c')).toMatchObject(
      expected,
    )
  })
  it.each([
    ['x', 105],
    ['y', 105],
    ['angle', 5],
    ['size', 105],
    ['opacity', 100],
    ['fill', 100],
    ['z', 5],
    ['speedX', 5],
    ['speedY', 5],
  ])('changes %s', async (property, expected) => {
    const key = { speedX: 'vx', speedY: 'vy' }[property] ?? property
    const game = await one([act('copy.changeProperty', { who: crab, property, by: 5 })])
    expect(game.copy('c')).toMatchObject({ [key]: expected })
  })
  it('changes from what the Copy is, not from the other axis', async () => {
    const moved = await one([act('copy.changeProperty', { who: crab, property: 'x', by: 5 })], {
      copies: [['c', 'crab', { x: 100, y: 200 }]],
    })
    expect(moved.copy('c').x).toBe(105)
    const launched = await one(
      [act('copy.changeProperty', { who: crab, property: 'speedX', by: 5 })],
      {},
      (world) => world.copies[0] && launch(world, world.copies[0], 0, 100),
    )
    expect(launched.copy('c').vx).toBe(105)
  })
  it('to the front and to the back', async () => {
    const same = {
      copies: [
        ['c', 'crab'],
        ['g', 'gull'],
        ['s', 'splash'],
      ] as unknown as NonNullable<GameWords['copies']>,
    }
    expect((await one([act('copy.toFront', { who: crab })], same)).copy('c').z).toBeGreaterThan(0)
    expect((await one([act('copy.toBack', { who: crab })], same)).copy('c').z).toBeLessThan(0)
  })
  it('text, for text Things only', async () => {
    const make = (name: string) => act('text.set', { who: R(name), text: f('"Score " & 1 + 1') })
    const game = await one(
      [
        { ...make('sign'), juice: hit },
        { ...make('crab'), juice: hit },
      ],
      {
        things: { crab: {}, sign: { text: 'Hello' } },
        copies: [
          ['c', 'crab'],
          ['s', 'sign'],
        ],
      },
    )
    expect([game.copy('s').shownText, game.copy('c').text]).toEqual(['Score 2', null])
    expect(game.world().juiceCues.map((cue) => cue.copy)).toEqual([2])
  })
})

describe('Values, timers and traits', () => {
  it('changes Values of the project, the scene and Copies', async () => {
    const take = (amount: number, value: string) => act('value.take', { amount, value: V(value) })
    const flip = (value: string) => act('value.flip', { value: V(value) })
    const game = await one(
      [add(3, 'v_a'), take(1, 'v_b'), flip('v_c'), flip('v_d'), set('v_t', 'hi'), add(2, 'v_n', crab)],
      {
        values: { v_a: 1, v_c: false, v_t: '' },
        sceneValues: { v_b: 1, v_d: true },
      },
    )
    expect(['v_a', 'v_b', 'v_c', 'v_d', 'v_t'].map(game.value)).toEqual([4, 0, true, false, 'hi'])
    expect(game.copy('c').values.v_n).toBe(2)
  })
  it('a Group may hold Copies without the Value: nothing happens to them', async () => {
    const game = await one([{ ...add(2, 'v_n', R('g_all')), juice: hit }], {
      groups: { g_all: { things: ['crab', 'gull'] } },
      things: { crab: {}, gull: {} },
      unfinished: true,
      edit: (project) => {
        for (const thing of project.things)
          if (thing.id === 't_crab') thing.values = [{ id: 'v_n', name: 'n', type: 'number', start: 0 }]
      },
    })
    expect(Object.hasOwn(game.copy('g').values, 'v_n')).toBe(false)
  })
  it('starts, restarts and stops timers', async () => {
    const start = (seconds: number) => act('timer.start', { name: 'Tide', seconds })
    const mine = (seconds: number) => act('copy.startTimer', { who: crab, name: 'Nap', seconds })
    const both = await one([start(1), start(2), mine(1), mine(0)])
    expect(both.world().timers).toEqual([{ name: 'Tide', left: 120 }])
    expect(both.copy('c').timers).toEqual([{ name: 'Nap', left: 1 }])
    const none = await one([
      start(1),
      act('timer.stop', { name: 'Tide' }),
      mine(1),
      act('copy.stopTimer', { who: crab, name: 'Nap' }),
    ])
    expect([none.world().timers, none.copy('c').timers]).toEqual([[], []])
    const other = await one([
      start(1),
      act('timer.stop', { name: 'tide' }),
      mine(1),
      act('copy.stopTimer', { who: crab, name: 'nap' }),
    ])
    expect([other.world().timers.length, other.copy('c').timers.length]).toEqual([1, 1])
  })
  const withTraits = {
    things: {
      ...things,
      crab: {
        traits: {
          cameraTarget: { on: false },
          bouncer: {},
          chaser: { on: false },
          fades: { start: 'afterTime', after: 9 },
        },
      },
    },
  }
  it('traits on, off, and their settings', async () => {
    const on = (trait: string) => act('trait.on', { trait, who: crab })
    const game = await one(
      [
        on('cameraTarget'),
        on('chaser'),
        act('trait.off', { trait: 'fades', who: crab }),
        act('trait.set', { trait: 'bouncer', setting: 'speed', who: crab, to: 77 }),
      ],
      withTraits,
    )
    expect(game.copy('c').traits.map((t) => [t.type, t.on])).toEqual([
      ['cameraTarget', true],
      ['bouncer', false],
      ['chaser', true],
      ['fades', false],
    ])
    expect(game.copy('c').traits[1]?.settings.speed).toBe(77)
  })
  it('trait.set to the value it already has lands no juice', async () => {
    const game = await one(
      [{ ...act('trait.set', { trait: 'bouncer', setting: 'speed', who: crab, to: 200 }), juice: hit }],
      withTraits,
    )
    expect(game.world().juiceCues).toEqual([])
  })
  it('asking a trait that is off lands no juice', async () => {
    const game = await one(
      [
        act('trait.off', { trait: 'fades', who: crab }),
        { ...act('fades.restart', { who: crab }), juice: hit },
      ],
      withTraits,
    )
    expect(game.world().juiceCues).toEqual([])
  })
  it('asks a trait to act: only one that is on', async () => {
    const restart = act('fades.restart', { who: crab })
    const asked = async (actions: Action[]) => {
      const game = await one(
        actions,
        withTraits,
        (world) => world.copies[0] && removeAtEnd(world, world.copies[0], 'fades'),
      )
      const c = game.world().copies.find((copy) => copy.thing === 't_crab')
      return c?.traits.find((t) => t.type === 'fades')?.requests
    }
    expect(await asked([restart])).toEqual(['restart'])
    // Switched off, it saves the Copy too, but nothing is asked.
    expect(await asked([act('trait.off', { trait: 'fades', who: crab }), restart])).toEqual([])
  })
  it('drives a Car, towards a target or a position, if it is a Car now', async () => {
    const drive = async (action: Action, on = true) => {
      const game = await play({
        things: { ...things, crab: { traits: { car: { on } } } },
        copies: [
          ['c', 'crab'],
          ['g', 'gull', { y: 200 }],
        ],
        rules: [rule([], [{ ...action, juice: hit }])],
      })
      game.step()
      return [game.copy('c').car?.drive ?? null, game.world().juiceCues.length]
    }
    const towards = act('car.driveTowards', { who: crab, target: gull, power: 60 })
    expect(await drive(towards)).toEqual([{ angle: 90, power: 60 }, 1])
    expect(await drive(act('car.driveTo', { who: crab, x: 0, y: 100, power: 200 }))).toEqual([
      { angle: 180, power: 100 },
      1,
    ])
    expect(await drive(towards, false)).toEqual([null, 0])
  })
})

describe('sound, scene and game', () => {
  const sounds: Partial<GameWords> = {
    edit: (project) => {
      const about = {
        bytes: 1,
        author: 'Ann',
        sourceUrl: '',
        licence: 'CC0-1.0',
        origin: 'import',
        seconds: 1,
      }
      const asset = { ...about, file: `assets/${'a'.repeat(64)}.mp3` }
      const made = { ...asset, kind: 'sound', name: 'Pop', id: 'a_pop' }
      project.assets = [
        ...project.assets,
        made,
        { ...made, kind: 'music', id: 'a_tune' },
      ] as typeof project.assets
    },
    unfinished: true,
  }
  it('cues', async () => {
    const game = await one(
      [
        act('sound.play', { sound: 'a_pop', volume: 40 }),
        act('sound.stopAll'),
        act('music.play', { music: 'a_tune' }),
        act('music.setVolume', { volume: 30 }),
        act('camera.shake', { strength: 6, seconds: 0.5 }),
        act('effect.burst', { preset: 'confetti', at: crab }),
      ],
      sounds,
    )
    expect(game.world().cues).toEqual([
      { kind: 'sound', sound: 'a_pop', volume: 40 },
      { kind: 'stopSounds' },
      { kind: 'shake', strength: 6, seconds: 0.5 },
      { kind: 'burst', preset: 'confetti', copy: 1, x: 100, y: 100, height: 0 },
    ])
    expect(game.world().music).toEqual({ track: 'a_tune', since: 0, volume: 30 })
    expect(
      (await one([act('music.play', { music: 'a_tune' }), act('music.stop')], sounds)).world().music.track,
    ).toBe(null)
  })
  it('without a sound chosen the rule goes on in its order, and music that plays goes on', async () => {
    const game = await one(
      [
        act('music.play', { music: 'a_tune' }),
        add(1, 'v_a'),
        act('sound.play'),
        act('music.play', { music: null }),
        act('sound.play', { sound: 'a_pop', volume: 40 }),
        add(2, 'v_a'),
      ],
      { ...sounds, values: { v_a: 0 } },
    )
    expect(game.world().cues).toEqual([{ kind: 'sound', sound: 'a_pop', volume: 40 }])
    expect(game.world().music.track).toBe('a_tune')
    expect(game.value('v_a')).toBe(3)
  })
  const after = async (action: Action) => {
    const game = await play({
      things,
      values: { v_a: 0, v_kept: 0 },
      saved: ['v_kept'],
      scenes: [{}, {}],
      rules: [rule([compare(f('[v_a]'), '<', 2)], [add(1, 'v_a'), add(1, 'v_kept'), action])],
    })
    game.step()
    const { events } = game
    game.step()
    return [game.world().scene, game.value('v_a'), game.value('v_kept'), events.length]
  }
  it('changes scenes, keeps Values, and starts again', async () => {
    expect(await after(act('scene.go', { scene: 's_3' }))).toEqual(['s_3', 1, 1, 1])
    expect(await after(act('scene.next'))).toEqual(['s_2', 1, 1, 1])
    expect(await after(act('scene.restart'))).toEqual(['s_first', 2, 2, 2])
    expect(await after(act('game.restart'))).toEqual(['s_first', 1, 2, 2])
    expect(await after(act('saved.forget'))).toEqual(['s_first', 2, 0, 2])
  })
  it('ends the game: the first in a step counts, and the step is finished', async () => {
    const end = (result: string, words?: Action['with'][string]) =>
      act('game.end', { result, ...(words === undefined ? {} : { words }) })
    const ended = async (...actions: Action[]) => {
      const game = await play({ things, values: { v_a: 2 }, rules: [rule([], [...actions, add(1, 'v_a')])] })
      game.step()
      expect(game.value('v_a')).toBeGreaterThan(2)
      return game.world().ended
    }
    expect(await ended()).toBeNull()
    expect(await ended(end('won'))).toEqual({ result: 'won', words: 'You win!' })
    expect(await ended(end('lost'))).toEqual({ result: 'lost', words: 'Game over' })
    expect(await ended(end('neither', null))).toEqual({ result: 'neither', words: 'The end' })
    expect(await ended(end('lost', '  '))).toEqual({ result: 'lost', words: 'Game over' })
    expect(await ended(end('won', f('"You have " & [v_a]')), add(5, 'v_a'), end('lost', 'No'))).toEqual({
      ...{ result: 'won', words: 'You have 2' },
    })
    const game = await play({ things })
    game.step()
    endGame(game.world(), 'won', 'a'.repeat(10_001))
    expect(game.world().ended?.words).toHaveLength(10_000)
  })
  it('a second end in a step has no juice', async () => {
    const juice: Juice = { preset: 'hit', strength: 1 }
    const twice = [
      act('game.end', { result: 'won' }, { juice }),
      act('game.end', { result: 'lost' }, { juice }),
    ]
    const game = await one(twice)
    expect(game.world().juiceCues).toHaveLength(1)
  })
  it('a restarted scene really begins again', async () => {
    const game = await play({
      things,
      copies: [['c', 'crab']],
      values: { v_starts: 0 },
      rules: [
        rule([when('scene.starts')], [add(1, 'v_starts')]),
        rule([when('copy.noneLeft', { who: crab })], [act('scene.restart')]),
        rule([compare(f('[scene.time]'), '>', 0.02)], [remove(crab)]),
      ],
    })
    game.steps(5)
    expect([game.value('v_starts'), game.names(), game.world().sceneStep]).toEqual([2, 'c', 0])
  })
})

describe('juice', () => {
  const landings = (game: Played) => game.world().juiceCues.map(({ copy }) => copy)
  const j = (action: Action, more: Partial<Juice> = {}): Action => ({ ...action, juice: { ...hit, ...more } })
  const two: Partial<GameWords> = {
    copies: [
      ['c1', 'crab'],
      ['c2', 'crab'],
      ['g', 'gull'],
    ],
    values: { v_a: 0 },
  }
  it('lands on the subject, the new Copy, each picked Copy of "on", or the screen', async () => {
    expect(landings(await one([j(act('copy.hide', { who: crab }))], two))).toEqual([1, 2])
    expect(landings(await one([j(create('splash', crab))], two))).toEqual([4, 5])
    expect(landings(await one([j(add(1, 'v_n', crab))], two))).toEqual([1, 2])
    expect(landings(await one([j(add(1, 'v_a'), { on: crab })], two))).toEqual([1, 2])
    expect(landings(await one([j(add(1, 'v_a'))], two))).toEqual([null])
    expect(landings(await one([j(act('juice.play', { who: gull }))], two))).toEqual([3])
  })
  it('lands only where something was done', async () => {
    const nothing = [
      act('copy.show', { who: crab }),
      act('look.show', { who: crab, look: 'k_crab_usual' }),
      act('copy.keepInside', { who: crab }),
      add(0, 'v_n', crab),
      act('copy.setProperty', { who: crab, property: 'size', to: 100 }),
      act('copy.changeProperty', { who: crab, property: 'opacity', by: 5 }),
      act('copy.hop', { who: crab, height: 20 }),
      act('copy.drop', { who: crab }),
      act('copy.stopTimer', { who: crab, name: 'Nap' }),
      act('trait.on', { trait: 'solid', who: crab }),
      act('timer.stop', { name: 'Tide' }),
      act('speech.close'),
      set('v_a', 0),
    ]
    for (const action of nothing) {
      const words = { ...two, things: { ...things, crab: { ...things.crab, traits: { solid: {} } } } }
      expect([action.act, landings(await one([j(action)], words))]).toEqual([action.act, []])
    }
  })
  it('not on a Copy that has gone', async () => {
    const game = await one([], {
      ...two,
      rules: [
        rule(
          [compare(f('[t_crab.x]'), '>', 0)],
          [remove(crab), j(act('copy.moveBy', { who: crab, dx: 1, dy: 1 })), j(add(1, 'v_n', crab))],
        ),
      ],
    })
    expect(landings(game)).toEqual([])
  })
  it('keepInside lands when only one axis is clamped', async () => {
    const game = await one([j(act('copy.keepInside', { who: crab }))], {
      copies: [['c', 'crab', { x: -50 }]],
    })
    expect(landings(game)).toEqual([1])
  })
  it('once for a Copy in a step, however often the action ran, and never changes how often it runs', async () => {
    const game = await play({
      things,
      ...two,
      rules: [
        rule([], [], {
          loop: { kind: 'repeat', times: 3 },
          rules: [rule([], [j(add(1, 'v_a'), { on: crab })])],
        }),
      ],
    })
    game.step()
    expect([landings(game), game.value('v_a')]).toEqual([[1, 2], 3])
    game.step()
    expect(landings(game)).toEqual([1, 2])
  })
  it('stops at 64 in a step, and the rule carries on', async () => {
    const many = Array.from({ length: 80 }, (_, i): [string, string] => [`c${i}`, 'crab'])
    const game = await one([j(add(1, 'v_n', crab))], { copies: many })
    expect([landings(game).length, game.copy('c79').values.v_n, game.said]).toEqual([64, 1, []])
  })
  it('on a picked Group member only', async () => {
    const game = await one([], {
      copies: [
        ['c1', 'crab'],
        ['c2', 'crab', { x: 300 }],
        ['g', 'gull'],
      ],
      groups: { g_all: { things: ['crab', 'gull'] } },
      values: { v_a: 0 },
      rules: [rule([compare(f('[g_all.x]'), '<', 200)], [j(add(1, 'v_a'), { on: crab })])],
    })
    expect(landings(game)).toEqual([1])
  })
})

describe('loops', () => {
  it('for each: by serial, with the number of the pass, leaving out those that have gone', async () => {
    const game = await play({
      things,
      copies: [1, 2, 3, 4].map((n): [string, string, object] => [`c${n}`, 'crab', { x: n * 10 }]),
      values: { v_text: '' },
      rules: [
        rule([], [set('v_text', f('[v_text] & [loop.index] & ":" & [t_crab.x] & " "'))], {
          ...each('crab'),
          rules: [
            // The first pass removes the second Crab.
            rule(
              [compare(f('[t_crab.x]'), '=', 10), compare(f('[t_crab~other.x]'), '=', 20)],
              [remove(R('crab', 'other'))],
            ),
          ],
        }),
      ],
    })
    game.step()
    expect(game.value('v_text')).toBe('1:10 2:30 3:40 ')
  })
  it('for each: what one pass removes is gone from the other picks too', async () => {
    const game = await one([], {
      copies: [
        ['c1', 'crab', { x: 1 }],
        ['c2', 'crab', { x: 2 }],
        ['g1', 'gull', { x: 10 }],
        ['g2', 'gull', { x: 20 }],
      ],
      values: { v_text: '' },
      rules: [
        rule([compare(f('[t_gull.x]'), '>', 0)], [set('v_text', f('[v_text] & picked([t_gull]) & " "'))], {
          ...each('crab'),
          rules: [rule([compare(f('[t_gull.x]'), '=', 10)], [remove(gull)])],
        }),
      ],
    })
    expect(game.value('v_text')).toBe('2 1 ')
  })
  it('a change is put down to the rule that made it, in a second pass too', async () => {
    const parent = rule([], [add(1, 'v_n', crab)], {
      loop: { kind: 'repeat', times: 2 },
      rules: [rule([compare(f('[loop.index]'), '=', 1)], [add(1, 'v_n', crab)])],
    })
    expect((await one([], { rules: [parent] })).copy('c').lastRule).toBe(parent.id)
  })
  it('for each picked one, with only its own matches', async () => {
    const game = await play({
      things,
      copies: [
        ['c1', 'crab'],
        ['c2', 'crab'],
        ['g1', 'gull', { x: 1 }],
        ['g2', 'gull', { x: 2 }],
        ['g3', 'gull', { x: 4 }],
      ],
      rules: [rule([isTouching(crab, gull)], [add(f('[t_gull.x]'), 'v_n', crab)], each('crab'))],
    })
    game.step({
      contacts: [
        ['c1', 'g1'],
        ['c1', 'g3'],
        ['c2', 'g2'],
      ],
    })
    expect(game.of('crab').map((c) => c.values.v_n)).toEqual([5, 2])
  })
  it('repeats the whole part of its number, at least 0, and nested loops keep their own number', async () => {
    const count = async (times: number | string) => {
      const loop = { kind: 'repeat' as const, times: typeof times === 'number' ? times : f(times) }
      const game = await one([], {
        values: { v_a: 0, v_b: 0 },
        rules: [
          rule([], [add(1, 'v_a')], {
            loop,
            rules: [
              rule([], [], {
                loop: { kind: 'repeat', times: 2 },
                rules: [rule([], [add(f('[loop.index]'), 'v_b')])],
              }),
              rule([], [add(f('100 * [loop.index]'), 'v_b')]),
            ],
          }),
        ],
      })
      return [game.value('v_a'), game.value('v_b')]
    }
    expect(await count(2.9)).toEqual([2, 306])
    expect(await count(-3)).toEqual([0, 0])
    expect(await count('[t_gull.x] / 100')).toEqual([2, 306])
  })
  it('what one pass or nested rule picks does not reach the next', async () => {
    const game = await one([], {
      copies: [
        ['c1', 'crab', { x: 1 }],
        ['c2', 'crab', { x: 2 }],
      ],
      values: { v_a: 0 },
      rules: [
        rule([], [], {
          loop: { kind: 'repeat', times: 2 },
          rules: [
            rule([compare(f('[t_crab.x]'), '=', 1)], [add(1, 'v_a')]),
            rule([], [add(f('10 * picked([t_crab])'), 'v_a')]),
          ],
        }),
      ],
    })
    expect(game.value('v_a')).toBe(42)
  })
})
