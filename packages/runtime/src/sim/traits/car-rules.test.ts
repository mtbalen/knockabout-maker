// The Car through the public runtime, with real rules: spec 09 sections 6 and 7, and Millfoot of games/racing.md.
import type { Action, Condition, ProjectDoc, Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { controlBits, createRuntime, type InputFrame, noInput, type Runtime } from '../../index.ts'
import { room } from './testing.ts'
import { millfoot, POST_COUNT, RIVALS } from './testing-race.ts'

async function open(project: ProjectDoc, seed = 1): Promise<Runtime> {
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(project, { get: async () => new Blob() })
  expect(report.findings.filter(({ level }) => level !== 'warn')).toEqual([])
  runtime.on('diagnostic', ({ code }) => {
    throw new Error(code)
  })
  runtime.start({ seed })
  return runtime
}
const input = (project: ProjectDoc, keys: string[], axes: [number, number] = [0, 0]): InputFrame => {
  const bits = controlBits(project.controls)
  let held = 0
  for (const key of keys) held |= bits.get(`i_${key}`) ?? 0
  return { ...noInput(), held, axes: [...axes, 0, 0] }
}
const find = (runtime: Runtime, name: string) => {
  const copy = runtime.inspect().copies.find(({ thing }) => thing === `t_${name.toLowerCase()}`)
  if (!copy) throw new Error(`No ${name}`)
  return copy
}

describe('a race with real rules', () => {
  it('every rival gets round, past every Post in order', async () => {
    const runtime = await open(millfoot('isometric'))
    const seen = new Map(RIVALS.map((name) => [name as string, [] as number[]]))
    for (let i = 0; i < 400; i++) {
      runtime.step(10)
      for (const name of RIVALS) {
        const list = seen.get(name) as number[]
        const ahead = find(runtime, name).values.v_ahead as number
        if (list.at(-1) !== ahead) list.push(ahead)
      }
    }
    for (const [name, list] of seen) {
      expect([name, list.length > POST_COUNT * 1.5]).toEqual([name, true])
      const forward = list.slice(1).filter((n, i) => n === ((list[i] as number) % POST_COUNT) + 1)
      // A shove at a corner can put one back a Post. It finds its way again.
      expect(forward.length / (list.length - 1)).toBeGreaterThan(0.9)
    }
    // They have dug the road.
    const snow = runtime.inspect().copies.filter(({ thing }) => thing === 't_snow')
    expect(snow.filter(({ values }) => values.v_depth === 0).length).toBeGreaterThan(50)
  }, 30_000)
  it('is the same in a flat and an isometric scene, keys included', async () => {
    const places = async (view: 'flat' | 'isometric') => {
      const project = millfoot(view)
      const runtime = await open(project)
      const seen: number[][] = []
      for (const keys of [['up'], ['up', 'right'], ['up', 'left'], ['down', 'left'], ['up']]) {
        runtime.step(60, input(project, keys))
        for (const { car, x, y, vx, vy, facing } of runtime
          .inspect()
          .copies.filter(({ mover }) => mover === 'car')
          .map((copy) => ({ car: copy.thing, ...copy }))) {
          seen.push([car.length, x, y, vx, vy, facing])
        }
      }
      return seen
    }
    const flat = await places('flat')
    expect(flat).toHaveLength(25)
    expect(await places('isometric')).toEqual(flat)
  })
  it('goes on the same from a snapshot, in a slide or while backing away (12)', async () => {
    const project = millfoot('flat')
    const keys = input(project, ['up', 'left'])
    const runtime = await open(project)
    runtime.step(100, keys)
    const snapshot = JSON.parse(JSON.stringify(runtime.snapshot())) as ReturnType<Runtime['snapshot']>
    const on = () =>
      Array.from({ length: 120 }, () => {
        runtime.step(1, keys)
        return runtime.hash()
      })
    const first = on()
    runtime.restore(snapshot)
    expect(on()).toEqual(first)
    expect(new Set(first).size).toBe(120)
  })
  it('is not changed by a rolling sound (14)', async () => {
    const hashes = async (sounds: boolean) => {
      const project = millfoot('flat')
      for (const { name, looks } of sounds ? project.things : []) {
        const plays = { kind: 'bySpeed', fullSpeed: 158 } as const
        if (name === 'Lorry') looks[0]!.sound = { sound: 'a_engine', plays }
      }
      const runtime = await open(project)
      return Array.from({ length: 20 }, () => {
        runtime.step(10)
        return runtime.hash()
      })
    }
    expect(await hashes(true)).toEqual(await hashes(false))
  })
})

describe('the words for a Car', () => {
  let ids = 0
  const van = { ref: 't_van' }
  const rule = (when: [string, object, boolean?][], acts: [string, object][], more: Partial<Rule> = {}) =>
    ({
      ...{ kind: 'rule', id: `r_${++ids}` },
      when: when.map(([test, params, not]) => ({
        ...{ id: `x_${++ids}`, test, with: params as Condition['with'] },
        ...(not ? { not } : {}),
      })),
      do: acts.map(([act, params]) => ({ id: `x_${++ids}`, act, with: params as Action['with'] })),
      ...more,
    }) as Rule
  const count = (value: string): [string, object] => [
    'value.add',
    { value: { value: value, of: van }, amount: 1 },
  ]
  /** A Van, a wall to its right and a Taxi, with Values that count. */
  const street = (rules: Rule[], settings = {}) => {
    const project = room({
      ...{ width: 1000, height: 600 },
      things: {
        Van: { traits: { car: settings }, box: [-13, -13, 26, 26] },
        Taxi: { traits: { car: { controlledBy: 'rules', bumpsCars: false } }, box: [-13, -13, 26, 26] },
        Wall: { traits: { solid: {} }, box: [0, 0, 40, 600] },
      },
      copies: [
        ['Van', 300, 300],
        ['Taxi', 100, 500],
        ['Wall', 700, 0],
      ],
    })
    project.things[0]!.values = ['hits', 'slides', 'reverses', 'straight', 'way', 'speed', 'across'].map(
      (name) => ({ id: `v_${name}`, name, type: 'number', start: 0 }),
    )
    project.scenes[0]!.rules.items = rules
    return project
  }
  const reads = () => [
    rule([['car.hitsHard', { who: van }]], [count('v_hits')]),
    rule([['car.isSliding', { who: van }]], [count('v_slides')]),
    rule([['car.isReversing', { who: van }]], [count('v_reverses')]),
    rule([['car.isSliding', { who: van }, true]], [count('v_straight')]),
    rule(
      [],
      (
        [
          ['v_way', 'heading'],
          ['v_speed', 'forwardSpeed'],
          ['v_across', 'sliding'],
        ] as const
      ).map(([value, reading]) => [
        'value.set',
        { value: { value, of: van }, to: { f: `[t_van.car.${reading}]` } },
      ]),
    ),
  ]

  it('conditions and readings', async () => {
    const project = street(reads(), { gripHere: 20 })
    const runtime = await open(project)
    runtime.step(1)
    expect(find(runtime, 'Van').values).toMatchObject({ v_straight: 1, v_way: 0, v_speed: 0 })
    runtime.step(30, input(project, ['down']))
    expect(find(runtime, 'Van').values).toMatchObject({
      v_hits: 0,
      v_slides: 0,
      v_speed: expect.closeTo(-70, 0),
    })
    expect(find(runtime, 'Van').values.v_reverses).toBeGreaterThan(20)
    runtime.step(120, input(project, ['up']))
    runtime.step(25, input(project, ['up', 'right']))
    const { values } = find(runtime, 'Van')
    expect(values.v_slides).toBeGreaterThan(5)
    expect(values.v_across).toBeGreaterThan(40)
    expect(values.v_way).toBeGreaterThan(20)
  })
  it('hits something hard, once for a hit', async () => {
    const project = street(reads())
    const runtime = await open(project)
    runtime.step(180, input(project, ['up']))
    expect(find(runtime, 'Van')).toMatchObject({ x: expect.closeTo(687, 0), values: { v_hits: 1 } })
  })
  it('drives towards a target or a point, and a stick beats the wheel', async () => {
    const taxi = { ref: 't_taxi' }
    const chase = street([rule([], [['car.driveTowards', { who: taxi, target: van, power: 50 }]])])
    const runtime = await open(chase)
    runtime.step(90)
    const { x, y, vx, vy } = find(runtime, 'Taxi')
    expect(Math.hypot(vx, vy)).toBeCloseTo(100, 3)
    expect(Math.hypot(300 - x, 300 - y)).toBeLessThan(220)
    // The last one asked for in a step wins.
    const both = street([
      rule([], [['car.driveTowards', { who: taxi, target: van, power: 100 }]]),
      rule([], [['car.driveTo', { who: taxi, x: 600, y: 500, power: 100 }]]),
    ])
    const other = await open(both)
    other.step(60)
    expect(find(other, 'Taxi')).toMatchObject({ y: 500, facing: 0 })
    other.step(90, input(both, ['up'], [0, 127]))
    expect(find(other, 'Van')).toMatchObject({ facing: 90, direction: expect.closeTo(90, 0) })
  })
  it('a surface is two settings that rules change', async () => {
    const mud = street([
      rule(
        [['value.compare', { left: { f: '[t_van.x]' }, op: '>', right: 400 }]],
        [['trait.set', { who: van, trait: 'car', setting: 'speedHere', to: 40 }]],
      ),
    ])
    const runtime = await open(mud)
    runtime.step(60, input(mud, ['up']))
    const fast = find(runtime, 'Van').vx
    runtime.step(60, input(mud, ['up']))
    expect(fast).toBeGreaterThan(150)
    expect(find(runtime, 'Van').vx).toBeCloseTo(80, 6)
  })
})
