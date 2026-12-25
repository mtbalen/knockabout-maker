// How long the rules take with 500 rules and 1,000 Copies. `npm test` only sees that it runs. To measure, about 15 s:
//   MEASURE=1 npx vitest run packages/runtime/src/sim/rules/speed.test.ts --silent=false
import type { Rule } from '@knockabout/model'
import { expect, it } from 'vitest'
import { runRules } from './engine.ts'
import {
  act,
  add,
  anyOf,
  compare,
  each,
  f,
  type GameWords,
  isTouching,
  not,
  once,
  play,
  pressed,
  R,
  rule,
  set,
  touches,
  V,
  when,
} from './kit.test.ts'

const STEPS = process.env.MEASURE ? 600 : 3
const KINDS = 10
const kind = (i: number) => R(`k${i % KINDS}`)
const all = R('g_all')

/** Each makes one rule; the number tells which Things it is about. 100 Copies of each of 10 Things. */
const RULES: Record<string, (i: number) => Rule> = {
  'a press nobody makes': (i) => rule([pressed()], [add(1, 'v_n', kind(i))]),
  'a Value of the project': (i) => rule([compare(f('[v_score]'), '=', -1 - i)], [set('v_score', 0)]),
  'every, with a clock': (i) =>
    rule([when('time.every', { seconds: 0.5 + (i % 7) / 10 })], [add(1, 'v_score')]),
  'starts touching': (i) =>
    rule([touches(kind(i), kind(i + 1))], [act('value.take', { amount: 1, value: V('v_n', kind(i)) })]),
  'a Value of 100 Copies': (i) =>
    rule([compare(f(`[t_k${i % KINDS}.v_n]`), '<=', -1000)], [act('copy.remove', { who: kind(i) })]),
  'outside, for 100 Copies': (i) =>
    rule([when('copy.isOutside', { who: kind(i) })], [act('copy.sendHome', { who: kind(i) })]),
  'near, 100 by 100': (i) =>
    rule(
      [when('copy.isNear', { a: kind(i), distance: 20, b: kind(i + 3) })],
      [set('v_near', true, kind(i))],
      once,
    ),
  'touching or low': (i) =>
    rule(
      [anyOf([isTouching(kind(i), kind(i + 2))], [compare(f(`[t_k${i % KINDS}.v_n]`), '<', -500)])],
      [set('v_near', false, kind(i))],
    ),
  'touching none': (i) =>
    rule(
      [not(isTouching(kind(i), kind(i + 4)))],
      [act('copy.setProperty', { who: kind(i), property: 'opacity', to: 90 })],
    ),
  'for each of a few': (i) =>
    rule([compare(f(`[t_k${i % KINDS}.x]`), '<', 60)], [], {
      ...each(`k${i % KINDS}`),
      rules: [rule([compare(f('[v_score]'), '<', 0)], [])],
    }),
}
/** A usual game has many rules of the first kinds, and few of the last. */
const SHARES = [120, 80, 30, 90, 60, 20, 10, 30, 30, 30]

function words(rules: Rule[]): GameWords {
  const shape = { size: [12, 12] as [number, number] }
  return {
    things: Object.fromEntries(Array.from({ length: KINDS }, (_, i) => [`k${i}`, shape])),
    groups: {
      g_all: { things: Array.from({ length: KINDS }, (_, i) => `k${i}`), values: { v_n: 0, v_near: false } },
    },
    copies: Array.from({ length: 1000 }, (_, i) => [
      `c${i}`,
      `k${i % KINDS}`,
      { x: 10 + ((i * 97) % 1900), y: 10 + ((i * 61) % 1000) },
    ]),
    values: { v_score: 0 },
    rules,
    edit: (project) => {
      for (const scene of project.scenes) Object.assign(scene, { width: 1920, height: 1080 })
    },
  }
}
async function measure(rules: Rule[]) {
  const taken: number[] = []
  const contacts = (step: number) =>
    Array.from({ length: 300 }, (_, i) => ({ a: 1 + ((i * 3 + step) % 996), b: 0, time: 0, side: null }))
      .map((c) => ({ ...c, b: c.a + 1 + (c.a % 4) }))
      .sort((x, y) => x.a - y.a)
      .filter((c, i, list) => c.a !== list[i - 1]?.a)
  const game = await play(words(rules), {
    // 300 pairs in contact, of which a few are new.
    findContacts: (world) => {
      const touching = contacts(Math.floor(world.step / 4))
      world.contacts = { touching, began: touching.slice(0, 30), ended: touching.slice(30, 40) }
    },
    runRules: (world, input) => {
      const start = performance.now()
      runRules(world, input)
      taken.push(performance.now() - start)
    },
  })
  game.steps(STEPS)
  expect(game.events).toEqual([])
  const sorted = taken.slice(STEPS > 100 ? 100 : 0).sort((a, b) => a - b)
  const at = (part: number) => (sorted[Math.floor(sorted.length * part)] ?? 0).toFixed(3)
  return { fastest: at(0), median: at(0.5), p99: at(0.99), max: at(0.9999) }
}

it('500 rules and 1,000 Copies', async () => {
  const kinds = Object.entries(RULES)
  const mixed = kinds.flatMap(([, make], k) => Array.from({ length: SHARES[k] ?? 0 }, (_, i) => make(i)))
  expect(mixed.length).toBe(500)
  // Every one about all 1,000 Copies: more than any game should do.
  const heavy = Array.from({ length: 50 }, (_, i) =>
    rule([compare(f('[g_all.v_n]'), '=', i + 1)], [add(1, 'v_n', all)]),
  )
  const rows: Record<string, object> = {
    '500 mixed': await measure(mixed),
    '50 about all 1,000': await measure(heavy),
  }
  for (const [name, make] of kinds)
    rows[`50 × ${name}`] = await measure(Array.from({ length: 50 }, (_, i) => make(i)))
  if (process.env.MEASURE) console.table(rows)
}, 60_000)
