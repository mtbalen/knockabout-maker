// Every condition of the catalogue, by example: spec 02 sections 9 and 12.
import { CONDITION_BY_ID, type Condition, type LookId } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { launch, type ReadCopy, raise, setHeight, turnTo, type World } from '../core/index.ts'
import { CONDITION_DEFS } from './conditions.ts'
import {
  act,
  add,
  compare,
  each,
  f,
  type GameWords,
  look,
  not,
  play,
  R,
  rule,
  type StepWords,
  V,
  when,
} from './kit.test.ts'

const crab = R('crab')
const four = Array.from({ length: 4 }, (_, i): [string, string, object] => [
  `c${i + 1}`,
  'crab',
  { x: 100 * (i + 1) },
])
const things = { crab: { values: { v_n: 0, v_hit: 0, v_open: false } }, gull: {}, shield: {} }
type Copies = World['copies'][number][]
/** Which Crabs a condition picks. The names are read from a mark that the rule leaves on them. */
async function picks(
  condition: Condition,
  words: Partial<GameWords> = {},
  setUp: (world: World, copies: Copies) => void = () => {},
  step: StepWords = {},
): Promise<string> {
  const mark = act('copy.setProperty', { who: crab, property: 'z', to: 77 })
  const game = await play({ things, copies: four, rules: [rule([condition], [mark])], ...words })
  game.step({ ...step, before: (world) => setUp(world, [...world.copies]) })
  const marked = game.world().copies.filter((copy) => copy.z === 77)
  return marked.map((copy) => copy.placement?.slice(2)).join(' ')
}
/** The steps in which a condition with no Copies is true. */
async function fires(
  condition: Condition,
  steps: StepWords[],
  words: Partial<GameWords> = {},
): Promise<number[]> {
  const game = await play({
    things,
    values: { v_count: 0 },
    rules: [rule([condition], [add(1, 'v_count')])],
    ...words,
  })
  let before: unknown = 0
  return steps.flatMap((step, i) => {
    game.step(step)
    const now = game.value('v_count')
    const fired = now !== before
    before = now
    return fired ? [i] : []
  })
}
const wait = (count: number): StepWords[] => Array.from({ length: count }, () => ({}))

it('has a test for every condition there is', () => {
  expect([...CONDITION_BY_ID.keys()].filter((id) => !CONDITION_DEFS[id])).toEqual([])
})

describe('scene, time and timers', () => {
  it('the scene starts, and always', async () => {
    expect(await fires(when('scene.starts'), wait(4))).toEqual([0])
    expect(await fires(when('always'), wait(3))).toEqual([0, 1, 2])
  })
  it('every N seconds rounds to whole steps, one at least, and never fires at 0', async () => {
    expect(await fires(when('time.every', { seconds: 0 }), wait(4))).toEqual([1, 2, 3])
    expect(await fires(when('time.every', { seconds: 0.041 }), wait(7))).toEqual([2, 4, 6])
  })
  it('every N seconds reads its formula at the start of each step', async () => {
    // 6 steps at first. From step 7 on, 2: so the one after 6 comes at 8.
    const seconds = f('if([scene.time] < 0.11, 0.1, 2 / 60)')
    expect(await fires(when('time.every', { seconds }), wait(14))).toEqual([6, 8, 10, 12])
  })
  it('every N seconds never catches up', async () => {
    // Shortened to 2 steps when 9 have gone by: it fires at once, once, and then every 2.
    const seconds = f('if([scene.time] < 0.149, 10, 2 / 60)')
    expect(await fires(when('time.every', { seconds }), wait(14))).toEqual([9, 11, 13])
  })
  it('two clocks do not disturb each other, inside "any of" and nested rules too', async () => {
    const every = (seconds: number) => when('time.every', { seconds })
    const game = await play({
      things,
      values: { v_a: 0, v_b: 0 },
      rules: [
        rule([{ id: 'x_any', any: [[every(0.05)], [every(0.1)]] }], [add(1, 'v_a')]),
        rule([], [], { rules: [rule([every(0.1)], [add(1, 'v_b')])] }),
      ],
    })
    game.steps(13)
    expect([game.value('v_a'), game.value('v_b')]).toEqual([4, 2])
  })
  it("every N seconds of a Copy's life", async () => {
    const life = when('copy.every', { who: crab, seconds: f('[t_crab.v_n]') })
    const game = await play({
      things,
      copies: [
        ['c1', 'crab', { values: { v_n: 0.05 } }],
        ['c2', 'crab', { values: { v_n: 0 } }],
      ],
      rules: [rule([life], [add(1, 'v_hit', crab)])],
    })
    game.step()
    expect(game.copy('c2').values.v_hit).toBe(0)
    game.steps(6)
    expect([game.copy('c1').values.v_hit, game.copy('c2').values.v_hit]).toEqual([2, 6])
  })
  it('timers: running, and finished', async () => {
    const start = rule([when('scene.starts')], [act('timer.start', { name: 'Tide', seconds: 0.05 })])
    const words = (test: string, name = 'Tide', no = false) => {
      const condition = when(test, { name })
      return { rules: [start, rule([no ? not(condition) : condition], [add(1, 'v_count')])] }
    }
    const none = when('always')
    expect(await fires(none, wait(6), words('timer.isRunning'))).toEqual([0, 1, 2])
    expect(await fires(none, wait(6), words('timer.isRunning', 'Tide', true))).toEqual([3, 4, 5])
    expect(await fires(none, wait(6), words('timer.finishes'))).toEqual([3])
    expect(await fires(none, wait(6), words('timer.finishes', 'tide'))).toEqual([])
  })
  it("a Copy's timers", async () => {
    const start = rule(
      [when('scene.starts'), compare(f('[t_crab.x]'), '<', 250)],
      [act('copy.startTimer', { who: crab, name: 'Nap', seconds: 0.05 })],
    )
    const count = (test: string, value: string) =>
      rule([when(test, { who: crab, name: 'Nap' })], [add(1, value, crab)])
    const game = await play({
      things,
      copies: four,
      rules: [start, count('copy.timerIsRunning', 'v_n'), count('copy.timerFinishes', 'v_hit')],
    })
    game.steps(6)
    expect(game.of('crab').map((c) => [c.values.v_n, c.values.v_hit])).toEqual([
      [3, 1],
      [3, 1],
      [0, 0],
      [0, 0],
    ])
  })
})

describe('the player', () => {
  const press = [{}, { held: ['fire'] }, { held: ['fire'] }, {}, {}]
  it.each([
    ['input.pressed', [1]],
    ['input.held', [1, 2]],
    ['input.released', [3]],
  ])('%s', async (id, expected) => {
    expect(await fires(when(id, { control: 'i_fire' }), press)).toEqual(expected)
    expect(await fires(when(id, { control: 'i_jump' }), press)).toEqual([])
  })
  it.each([
    ['keyboard', [0, 4]],
    ['gamepad', [1]],
    ['touch', [2]],
    ['mouse', [3]],
  ])('is using: %s', async (device, expected) => {
    const steps: StepWords[] = [{}, { device: 'gamepad' }, { device: 'touch' }, { device: 'mouse' }, {}]
    expect(await fires(when('input.device', { device }), steps)).toEqual(expected)
    const others = [0, 1, 2, 3, 4].filter((step) => !expected.includes(step))
    expect(await fires(not(when('input.device', { device })), steps)).toEqual(others)
  })
  it('a control is not held', async () => {
    expect(await fires(not(when('input.held', { control: 'i_fire' })), press)).toEqual([0, 3, 4])
  })
  it.each([
    ['pointer.pressed', [1]],
    ['pointer.held', [1, 2]],
    ['pointer.released', [3]],
  ])('%s', async (id, expected) => {
    const at = { x: 300, y: 300 }
    const down = { pointer: { ...at, down: true } }
    expect(await fires(when(id), [{ pointer: at }, down, down, { pointer: at }, { pointer: at }])).toEqual(
      expected,
    )
  })
  const at = (x: number, down = true): StepWords => ({ pointer: { x, y: 100, down } })
  it('the pointer presses and is over only the front visible Copy, whatever Thing it is', async () => {
    const presses = when('pointer.presses', { who: crab })
    const over = when('pointer.isOver', { who: crab })
    expect(await picks(presses, {}, undefined, at(200))).toBe('c2')
    expect(await picks(presses, {}, undefined, at(200, false))).toBe('')
    expect(await picks(over, {}, undefined, at(200, false))).toBe('c2')
    expect(await picks(over, {}, undefined, at(250))).toBe('')
    const covered = { copies: [...four, ['g', 'gull', { x: 200 }]] as GameWords['copies'] } as GameWords
    expect(await picks(over, covered, undefined, at(200))).toBe('')
  })
  it('hidden Copies are not under the pointer', async () => {
    const game = await play({
      things,
      copies: [
        ['c', 'crab'],
        ['g', 'gull'],
      ],
      rules: [
        rule([when('scene.starts')], [act('copy.hide', { who: R('gull') })]),
        rule([when('pointer.presses', { who: crab })], [act('copy.remove', { who: crab })]),
      ],
    })
    game.step()
    game.step(at(100))
    expect(game.names()).toBe('g')
  })
  it('what is under the pointer is fixed for the step', async () => {
    const pressed = when('pointer.presses', { who: crab })
    const game = await play({
      things,
      copies: four,
      values: { v_a: 0 },
      rules: [
        rule([pressed], [act('copy.moveBy', { who: crab, dx: 0, dy: 200 })]),
        rule([{ ...pressed, id: 'x_again' }], [add(1, 'v_a')]),
      ],
    })
    game.step(at(200))
    expect([game.value('v_a'), game.copy('c2').y]).toEqual([1, 300])
  })
  it('"not over any" counts only the picked ones, if some were picked', async () => {
    const none = when('pointer.isOverNone', { who: crab })
    const left = compare(f('[t_crab.x]'), '<', 150)
    const game = await play({
      things,
      copies: four,
      values: { v_a: 0, v_b: 0, v_c: 0 },
      rules: [
        rule([none], [add(1, 'v_a')]),
        rule([left, { ...none, id: 'x_1' }], [add(1, 'v_b')]),
        rule([when('pointer.isOverNone', { who: R('gull') })], [add(1, 'v_c')]),
      ],
    })
    game.step(at(200))
    expect(['v_a', 'v_b', 'v_c'].map(game.value)).toEqual([0, 1, 1])
    game.step(at(100))
    expect(['v_a', 'v_b', 'v_c'].map(game.value)).toEqual([0, 1, 2])
  })
  it('a button is pressed', async () => {
    const pressed = when('button.pressed', { who: crab })
    expect(await picks(pressed, {}, (world, [, second]) => raise(world, 'button.pressed', second))).toBe('c2')
  })
})

describe('contact and place', () => {
  it('stops touching, and only then', async () => {
    const stops = when('copy.stopsTouching', { a: crab, b: R('gull') })
    const game = await play({
      things,
      copies: [...four, ['g', 'gull']],
      rules: [rule([stops], [add(1, 'v_hit', crab)])],
    })
    game.step({
      contacts: [
        ['c1', 'g'],
        ['c2', 'g'],
      ],
    })
    game.step({ contacts: [['c1', 'g']] })
    game.step()
    expect(game.of('crab').map((c) => c.values.v_hit)).toEqual([0, 1, 0, 0])
  })
  it('near includes the exact distance, and ignores height', async () => {
    const near = (distance: number) => when('copy.isNear', { a: crab, distance, b: R('gull') })
    const words = { copies: [...four, ['g', 'gull', { x: 100, y: 180 }]] as GameWords['copies'] } as GameWords
    expect(await picks(near(80), words)).toBe('c1')
    expect(await picks(near(79.99), words)).toBe('')
    expect(
      await picks(near(80), { ...words, isometric: true }, (world, [c]) => c && setHeight(world, c, 500)),
    ).toBe('c1')
    expect(await picks(not(near(80)), words)).toBe('c2 c3 c4')
    expect(await picks(near(-80), words)).toBe('')
  })
  it('a Copy on a fixed layer is not near one in the scene', async () => {
    const base = { opacity: 100, visible: true, parallax: { x: 1, y: 1 } }
    const layers = [
      { ...base, id: 'l_main', name: 'Main', fixed: false },
      { ...base, id: 'l_top', name: 'Top', fixed: true },
    ]
    const words = (layer: string): Partial<GameWords> => ({
      layers,
      copies: [...four, ['g', 'gull', { layer }]],
    })
    const near = when('copy.isNear', { a: crab, distance: 50, b: R('gull') })
    const facing = when('copy.isFacingCopy', { a: crab, b: R('gull'), degrees: 180 })
    expect(await picks(near, words('l_main'))).toBe('c1')
    expect(await picks(near, words('l_top'))).toBe('')
    expect(await picks(facing, words('l_main'))).toBe('c1 c2 c3 c4')
    expect(await picks(facing, words('l_top'))).toBe('')
  })
  // 16 by 16, in a scene of 640 by 360.
  const edges: [number, number][] = [
    [-9, 100],
    [-8, 100],
    [8, 100],
    [9, 100],
    [632, 100],
    [648, 100],
    [100, -9],
    [100, 8],
    [100, 352],
    [100, 369],
  ]
  const placed = edges.map(([x, y], i): [string, string, object] => [`${i}`, 'crab', { x, y }])
  it.each([
    ['copy.isOutside', 'any', '0 1 5 6 9'],
    ['copy.isOutside', 180, '0 1'],
    ['copy.isOutside', 0, '5'],
    ['copy.isOutside', 270, '6'],
    ['copy.isOutside', 90, '9'],
    ['copy.isAtEdge', 'any', '2 4 7 8'],
    ['copy.isAtEdge', 180, '2'],
    ['copy.isAtEdge', 0, '4'],
    ['copy.isAtEdge', 270, '7'],
    ['copy.isAtEdge', 90, '8'],
  ])('%s on side %s', async (id, side, expected) => {
    expect(await picks(when(id, { who: crab, side }), { copies: placed })).toBe(expected)
  })
  it('on screen', async () => {
    const on = when('copy.isOnScreen', { who: crab })
    expect(await picks(on, { copies: placed })).toBe('2 3 4 7 8')
    expect(await picks(not(on), { copies: placed })).toBe('0 1 5 6 9')
  })
  it('is moving, either way', async () => {
    const moving = when('copy.isMoving', { who: crab })
    const push = (world: World, [a, b, c]: Copies) => {
      if (a) launch(world, a, 0, 50)
      if (b) launch(world, b, 90, 50)
      if (c) launch(world, c, 0, 0)
    }
    expect(await picks(moving, {}, push)).toBe('c1 c2')
    expect(await picks(not(moving), {}, push)).toBe('c3 c4')
  })
})

describe('direction and height', () => {
  const drawn = (facings: number) => ({ things: { crab: { looks: [look('crab', 'Usual', facings)] } } })
  it('is facing rounds the direction to the facings that the Look has', async () => {
    const facing = (direction: number) => when('copy.isFacing', { who: crab, direction })
    const turn = (world: World, copies: Copies) => {
      for (const [i, copy] of copies.entries()) turnTo(world, copy, i * 45)
    }
    expect(await picks(facing(45), drawn(8), turn)).toBe('c2')
    expect(await picks(facing(60), drawn(8), turn)).toBe('c2')
    expect(await picks(facing(-270), drawn(8), turn)).toBe('c3')
    expect(await picks(not(facing(45)), drawn(8), turn)).toBe('c1 c3 c4')
  })
  it('is facing another, within so many degrees either side', async () => {
    const words: Partial<GameWords> = {
      copies: [
        ['c1', 'crab', { x: 0, y: 0 }],
        ['g', 'gull', { x: 100, y: 100 }],
      ],
    }
    const facing = (degrees: number) => when('copy.isFacingCopy', { a: crab, b: R('gull'), degrees })
    expect(await picks(facing(45), words)).toBe('c1')
    expect(await picks(facing(44), words)).toBe('')
    expect(await picks(not(facing(44)), words)).toBe('c1')
    // At the same place, it faces it whatever way it looks.
    const same = {
      copies: [
        ['c1', 'crab'],
        ['g', 'gull'],
      ],
    } as unknown as GameWords
    expect(await picks(facing(0), same)).toBe('c1')
  })
  it('over and beneath need footprints that overlap, and are never true in a flat scene', async () => {
    const at = (gull: object, isometric = true): Partial<GameWords> => ({
      isometric,
      copies: [
        ['c1', 'crab', { height: 16 }],
        ['g', 'gull', gull],
      ],
    })
    const over = when('copy.isOver', { a: crab, b: R('gull') })
    expect(await picks(over, at({ x: 115 }))).toBe('c1')
    expect(await picks(over, at({ x: 116 }))).toBe('')
    expect(await picks(over, at({ height: 1 }))).toBe('')
    expect(await picks(over, at({}, false))).toBe('')
    expect(await picks(not(over), at({ x: 116 }))).toBe('c1')
    const beneath = when('copy.isBeneath', { a: crab, b: R('gull') })
    expect(await picks(beneath, at({ height: 32 }))).toBe('c1')
    expect(await picks(beneath, at({ height: 31 }))).toBe('')
  })
  it('over goes by the shape, round or not', async () => {
    const circle = { kind: 'circle', x: 0, y: 0, r: 8 } as const
    const words = (x: number, y: number, second: object = {}): Partial<GameWords> => ({
      isometric: true,
      things: { ...things, crab: { ...things.crab, shape: circle }, gull: second },
      copies: [
        ['c1', 'crab', { height: 50 }],
        ['g', 'gull', { x: 100 + x, y: 100 + y }],
      ],
    })
    const over = when('copy.isOver', { a: crab, b: R('gull') })
    // The corner of the box is (8, 8) from its centre: 14,14 leaves (6, 6), which is nearer than 8 is not.
    expect(await picks(over, words(13, 13))).toBe('c1')
    expect(await picks(over, words(14, 14))).toBe('')
    expect(await picks(over, words(11, 11, { shape: circle }))).toBe('c1')
    expect(await picks(over, words(12, 12, { shape: circle }))).toBe('')
  })
  it('in the air, and lands', async () => {
    const air = when('copy.isInAir', { who: crab })
    const fly = (_: World, [, second]: Copies) => {
      if (second) second.falling = true
    }
    expect(await picks(air, {}, fly)).toBe('c2')
    expect(await picks(not(air), {}, fly)).toBe('c1 c3 c4')
    const lands = when('copy.lands', { who: crab })
    expect(await picks(lands, {}, (world, [, , third]) => raise(world, 'copy.lands', third))).toBe('c3')
  })
})

describe('Values, numbers, Copies and Looks', () => {
  it.each([
    ['=', '2'],
    ['!=', '1 3'],
    ['<', '1'],
    ['<=', '1 2'],
    ['>', '3'],
    ['>=', '2 3'],
  ])('compare: %s', async (op, expected) => {
    const copies = [1, 2, 3].map((v_n): [string, string, object] => [`${v_n}`, 'crab', { values: { v_n } }])
    expect(await picks(compare(f('[t_crab.v_n]'), op, 2), { copies })).toBe(expected)
  })
  it('is yes and is no, for the project and for Copies', async () => {
    const mine = when('value.isYes', { value: V('v_open', crab) })
    const open = (_: World, [first]: Copies) => {
      if (first) first.values.v_open = true
    }
    expect(await picks(mine, {}, open)).toBe('c1')
    expect(await picks(not(mine), {}, open)).toBe('c2 c3 c4')
    const words = { values: { v_count: 0, v_door: true } }
    expect(await fires(when('value.isYes', { value: V('v_door') }), wait(2), words)).toEqual([0, 1])
    expect(await fires(not(when('value.isYes', { value: V('v_door') })), wait(2), words)).toEqual([])
    const shut = { values: { v_count: 0, v_door: false } }
    expect(await fires(when('value.isYes', { value: V('v_door') }), wait(2), shut)).toEqual([])
    expect(await fires(not(when('value.isYes', { value: V('v_door') })), wait(2), shut)).toEqual([0, 1])
  })
  it('none left looks at every living one, picked or not', async () => {
    const none = when('copy.noneLeft', { who: crab })
    const game = await play({
      things,
      copies: four,
      values: { v_a: 0, v_b: 0 },
      rules: [
        rule([compare(f('[t_crab.x]'), '<', 150)], [act('copy.remove', { who: crab })], {
          rules: [rule([none], [add(1, 'v_a')]), rule([not({ ...none, id: 'x_2' })], [add(1, 'v_b')])],
        }),
      ],
    })
    game.step()
    expect([game.value('v_a'), game.value('v_b')]).toEqual([0, 1])
  })
  it('chance: never at 0, always at 100, half the time at 50, and drawn once for a rule', async () => {
    const steps = wait(400)
    expect(await fires(when('random.chance', { percent: 0 }), steps)).toEqual([])
    expect((await fires(when('random.chance', { percent: 100 }), steps)).length).toBe(400)
    const half = (await fires(when('random.chance', { percent: 50 }), steps)).length
    expect(half).toBeGreaterThan(160)
    expect(half).toBeLessThan(240)
    // All of them or none, except inside "for each".
    const chance = () => when('random.chance', { percent: 50 })
    const all: number[] = []
    const single: number[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const mark = () => add(1, 'v_hit', crab)
      const count = async (rules: GameWords['rules']) => {
        const game = await play({ things, copies: four, rules: rules ?? [], seed })
        game.step()
        return game.of('crab').filter((c) => c.values.v_hit === 1).length
      }
      all.push(await count([rule([chance()], [mark()])]))
      single.push(await count([rule([], [], { ...each('crab'), rules: [rule([chance()], [mark()])] })]))
    }
    expect([...new Set(all)].sort()).toEqual([0, 4])
    expect(new Set(single).size).toBeGreaterThan(2)
  })
  it('a rule that has stopped draws no more', async () => {
    const chance = when('random.chance', { percent: 50 })
    const draws = async (conditions: Condition[]) => {
      const game = await play({ things, rules: [rule(conditions, [act('sound.stopAll')])] })
      game.step()
      return JSON.stringify(game.world().randomRules)
    }
    expect(await draws([compare(1, '=', 2), chance])).toBe(await draws([compare(1, '=', 2)]))
    expect(await draws([compare(1, '=', 1), chance])).not.toBe(await draws([compare(1, '=', 1)]))
  })
  it('appears: placed Copies in the first step, others in the step after they were made', async () => {
    const appears = when('copy.appears', { who: crab })
    const game = await play({
      things,
      copies: [['c1', 'crab']],
      rules: [
        rule([appears], [add(1, 'v_hit', crab)]),
        rule([when('scene.starts')], [act('copy.createAt', { thing: 't_crab', x: 1, y: 1 })]),
      ],
    })
    const hits = () => game.of('crab').map((c) => c.values.v_hit)
    game.step()
    expect(hits()).toEqual([1, 0])
    game.steps(3)
    expect(hits()).toEqual([1, 1])
  })
  const wave = (name: string) => [look(name), look(name, 'Wave')]
  const both: Partial<GameWords> = {
    things: { crab: { looks: wave('crab') }, gull: { looks: wave('gull') } },
    groups: { g_all: { things: ['crab', 'gull'] } },
  }
  it('is showing a Look; for a Group, by its name', async () => {
    const words: GameWords = {
      ...(both as GameWords),
      copies: [
        ['c1', 'crab'],
        ['c2', 'crab'],
        ['g1', 'gull'],
        ['g2', 'gull'],
      ],
      rules: [
        rule(
          [when('look.is', { who: R('g_all'), look: 'k_crab_wave' })],
          [act('copy.remove', { who: R('g_all') })],
        ),
      ],
    }
    const game = await play(words)
    game.step({
      before: (world) => {
        for (const copy of world.copies)
          if (/2$/.test(copy.placement ?? '')) copy.look = copy.look?.replace('usual', 'wave') as LookId
      },
    })
    expect(game.names()).toBe('c1 g1')
    const is = when('look.is', { who: crab, look: 'k_crab_wave' })
    expect(await picks(is, both)).toBe('')
    expect(await picks(not(is), both)).toBe('c1 c2 c3 c4')
  })
  it('finishes showing a Look, even if an earlier rule has already shown another', async () => {
    const done = () => when('look.finishes', { who: crab, look: 'k_crab_wave' })
    const show = act('look.show', { who: crab, look: 'k_crab_usual' })
    const game = await play({
      ...(both as GameWords),
      copies: four,
      values: { v_a: 0 },
      rules: [rule([done()], [show]), rule([done()], [add(f('[t_crab.x]'), 'v_a')])],
    })
    game.step({
      before: (world) => {
        const [first, second] = world.copies
        // What it shows by now says nothing: the moment names the Look.
        if (second) second.look = 'k_crab_wave'
        raise(world, 'look.finishes', first as ReadCopy, 'k_crab_wave')
        // It finished some other Look.
        raise(world, 'look.finishes', second as ReadCopy, 'k_crab_usual')
      },
    })
    expect(game.value('v_a')).toBe(100)
  })
  it('shows the last Look that rules of one step show, and that one plays on', async () => {
    const show = (name: string) => act('look.show', { who: crab, look: `k_crab_${name}` })
    const is = (name: string) => when('look.is', { who: crab, look: `k_crab_${name}` })
    const game = await play({
      ...(both as GameWords),
      copies: [['c1', 'crab']],
      values: { v_a: 0, v_b: 0 },
      // "Everybody who moves shows Run. The one with the ball shows Carry."
      rules: [
        rule([], [show('usual')]),
        rule([is('usual')], [add(1, 'v_a')]),
        rule([], [show('wave')]),
        rule([is('wave')], [add(1, 'v_b')]),
      ],
    })
    game.steps(10)
    // It took up Wave in the first step, and has shown it since. The rules between saw the other.
    expect(game.copy('c1')).toMatchObject({ look: 'k_crab_wave', lookStep: 9 })
    expect([game.value('v_a'), game.value('v_b')]).toEqual([10, 10])
    // A step kept and taken up again goes the same way.
    const kept = game.runtime.snapshot()
    game.steps(5)
    const hash = game.runtime.hash()
    game.runtime.restore(kept)
    game.steps(5)
    expect([game.runtime.hash(), game.copy('c1').lookStep]).toEqual([hash, 14])
  })
  it('a Look starts again only if told to, and plays at the speed it is given', async () => {
    const show = (more = {}) => act('look.show', { who: crab, look: 'k_crab_usual', ...more })
    const after = async (...does: ReturnType<typeof act>[]) => {
      const at = rule([when('time.every', { seconds: 0.1 })], does)
      const game = await play({ ...(both as GameWords), copies: [['c1', 'crab']], rules: [at] })
      game.steps(9)
      const info = game.runtime.inspect().copies[0]
      return [game.copy('c1').lookStep, info?.lookSpeed]
    }
    expect(await after(show())).toEqual([8, 100])
    expect(await after(show({ start: 'unlessShown' }))).toEqual([8, 100])
    expect(await after(show({ start: 'fromTheBeginning' }))).toEqual([2, 100])
    expect(await after(act('look.speed', { who: crab, speed: 300 }))).toEqual([12, 300])
    expect(await after(act('look.speed', { who: crab, speed: f('0 / 1') }))).toEqual([6, 0])
    expect(await after(act('look.speed', { who: crab }))).toEqual([9, 150])
  })
  it('its juice lands only when something changed', async () => {
    const loud = { juice: { preset: 'hit', strength: 1 } } as const
    const cues = async (does: ReturnType<typeof act>) => {
      const game = await play({ ...(both as GameWords), copies: [['c1', 'crab']], rules: [rule([], [does])] })
      game.steps(3)
      return game.world().juiceCues.length
    }
    expect(await cues(act('look.speed', { who: crab, speed: 80 }, loud))).toBe(0)
    expect(await cues(act('look.show', { who: crab, look: 'k_crab_usual' }, loud))).toBe(0)
    const again = { who: crab, look: 'k_crab_usual', start: 'fromTheBeginning' }
    expect(await cues(act('look.show', again, loud))).toBe(1)
  })
  it('a trait is on', async () => {
    const words = { things: { ...things, crab: { ...things.crab, traits: { solid: {} } } } }
    const on = (trait: string) => when('trait.isOn', { trait, who: crab })
    const off = (_: World, [first]: Copies) => {
      const [trait] = first?.traits ?? []
      if (trait) trait.on = false
    }
    expect(await picks(on('solid'), words, off)).toBe('c2 c3 c4')
    expect(await picks(not(on('solid')), words, off)).toBe('c1')
    expect(await picks(on('bouncer'), words)).toBe('')
  })
})

describe("traits' own conditions", () => {
  const ids = [...CONDITION_BY_ID.values()].filter(({ words: _, id }) => /^[a-z]+([A-Z]\w+)?\./.test(id))
  const own = ids.filter(({ id }) =>
    /^(platformWalker|projectile|bouncer|pathFollower|chaser|car|draggable|screenWrap|fades)\./.test(id),
  )
  const ongoing = own.filter(({ kind }) => kind === 'ongoing').map(({ id }) => id)
  const moments = own.filter(({ kind }) => kind === 'moment').map(({ id }) => id)
  const words = (id: string) => ({
    things: { ...things, crab: { ...things.crab, traits: { [id.split('.')[0] as string]: {} } } },
  })
  it('there are some of both', () => expect([ongoing.length, moments.length]).toEqual([8, 13]))
  it.each(ongoing)('%s reads what the trait says, while it is on', async (id) => {
    const say = (_: World, copies: Copies) => {
      copies.forEach((copy, i) => {
        const [trait] = copy.traits
        if (!trait) return
        trait.on = i !== 1
        trait.readings = { [id.split('.')[1] as string]: i < 3 && i !== 2 }
      })
    }
    expect(await picks(when(id, { who: crab }), words(id), say)).toBe('c1')
  })
  it.each(moments)('%s picks whom the moment names', async (id) => {
    const say = (world: World, [, , third]: Copies) => raise(world, id, third)
    expect(await picks(when(id, { who: crab }), words(id), say)).toBe('c3')
  })
  it("a side: the scene's edge that was hit", async () => {
    const hits = (side: string | number) => when('bouncer.hitsEdge', { who: crab, side })
    const say = (world: World, [first, second]: Copies) => {
      raise(world, 'bouncer.hitsEdge', first, '', 0)
      raise(world, 'bouncer.hitsEdge', second, '', 180)
    }
    const all = words('bouncer.hitsEdge')
    expect(await picks(hits(0), all, say)).toBe('c1')
    expect(await picks(hits(180), all, say)).toBe('c2')
    expect(await picks(hits('any'), all, say)).toBe('c1 c2')
  })
})
