// Example 33 of spec 02 section 8, with the real rules, contacts and traits.
import type { Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { noInput } from '../core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../core/step.ts'
import { room } from './testing.ts'

type When = Rule['when']
type Do = Rule['do']
function play(giveHeight: boolean) {
  const project = room({
    view: 'isometric',
    paths: {
      east: [
        [0, 0],
        [120, 0],
      ],
    },
    things: {
      Lift: {
        traits: { solid: {}, pathFollower: { path: 'h_east', speed: 60 } },
        box: [-48, -32, 96, 64],
        tall: 16,
      },
      Crate: { box: [-16, -16, 32, 32], tall: 32 },
    },
    copies: [
      ['Lift', 100, 100],
      ['Crate', 80, 100, { height: 16 }],
      ['Crate', 120, 100, { height: 17 }],
    ],
  })
  for (const thing of project.things) {
    if (thing.id === 't_crate') thing.values = [{ id: 'v_notes', name: 'Notes', type: 'number', start: 0 }]
  }
  let ids = 0
  const rule = (when: [string, object][], acts: [string, object][]): Rule => ({
    kind: 'rule',
    id: `r_${++ids}`,
    when: when.map(([test, params]) => ({ id: `x_${++ids}`, test, with: params })) as When,
    do: acts.map(([act, params]) => ({ id: `x_${++ids}`, act, with: params })) as Do,
  })
  const [crate, lift] = [{ ref: 't_crate' }, { ref: 't_lift' }]
  project.scenes[0]!.rules.items = [
    rule(
      [['copy.isTouching', { a: crate, b: lift }]],
      [['value.add', { value: { value: 'v_notes', of: crate }, amount: 1 }]],
    ),
    rule([['time.every', { seconds: 1 }]], [['copy.remove', { who: lift }]]),
    ...(giveHeight
      ? [rule([['scene.starts', {}]], [['copy.setHeight', { who: crate, height: 16, seconds: 0 }]])]
      : []),
  ]
  const world = newWorld(newGame(project), { seed: 1 })
  const lands: [number, number | null][] = []
  const phases = standardPhases().map((phase) =>
    phase.name !== 'runRules'
      ? phase
      : {
          ...phase,
          run: (...args: Parameters<typeof phase.run>) => {
            for (const { id, copy } of world.moments) if (id === 'copy.lands') lands.push([world.step, copy])
            phase.run(...args)
          },
        },
  )
  const step = (count: number) => {
    for (let i = 0; i < count; i++) stepWorld(world, noInput(), phases)
  }
  /** x, height and notes of c1 and c2. */
  const crates = () =>
    world.copies
      .filter(({ thing }) => thing === 't_crate')
      .map(({ x, height, values }) => [x, height, values.v_notes])
  return { world, step, crates, lands }
}

describe('worked example 33', () => {
  it('a: a crate exactly on the lift rides it, one 1 px higher does not', () => {
    const { world, step, crates, lands } = play(false)
    step(1)
    expect(crates()).toEqual([
      [80, 16, 1],
      [120, 17, 0],
    ])
    step(60)
    expect(world.step).toBe(60)
    expect(crates()).toEqual([
      [140, 16, 61],
      [120, 17, 0],
    ])
    expect([world.copies.length, lands]).toEqual([2, []])
    step(60)
    expect(crates()).toEqual([
      [140, 0, 61],
      [120, 17, 0],
    ])
    expect(lands.map(([, copy]) => copy)).toEqual([2])
  })
  it('b: a rule that sets the height puts both on it', () => {
    const { step, crates, lands } = play(true)
    step(1)
    expect(crates()).toEqual([
      [80, 16, 1],
      [120, 16, 0],
    ])
    step(1)
    expect(crates().map(([, , notes]) => notes)).toEqual([2, 1])
    step(59)
    expect(crates()).toEqual([
      [140, 16, 61],
      [180, 16, 60],
    ])
    expect(lands).toEqual([])
    step(60)
    expect(crates()).toEqual([
      [140, 0, 61],
      [180, 0, 60],
    ])
    expect(lands.map(([, copy]) => copy)).toEqual([2, 3])
  })
})
