// The matcher against the definition in spec 02 section 7, which tries every combination. The definition is written out
// here in the plainest way, over one table of whole matches, and shares no code with match.ts.
import { type AnyOf, type Condition, isAnyOf, type ThingRef } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { direction, type ReadCopy, raise, turnBetween, type World } from '../core/index.ts'
import { booksOf, type RunnableRule } from './compile.ts'
import {
  act,
  add,
  anyOf,
  compare,
  create,
  f,
  type GameWords,
  isTouching,
  not,
  play,
  R,
  remove,
  rule,
  set,
  touches,
  when,
} from './kit.test.ts'
import { match } from './match.ts'
import { offerPairs } from './nearby.ts'
import { Run } from './run.ts'
import { joinTables, type Picked } from './tables.ts'

// ---- The definition

type Match = ReadonlyMap<string, ReadCopy>
interface Whole {
  rows: Match[]
  /** Which slots were ever mentioned together. */
  links: string[][]
}
const keyOf = (ref: ThingRef) => (ref.as ? `${ref.ref}~${ref.as}` : ref.ref)
const GROUP = ['t_crab', 't_gull']
const isOne = (copy: ReadCopy, ref: string) =>
  ref === 'g_baddies'
    ? GROUP.includes(copy.thing)
    : ref === 'any_solid'
      ? copy.traits.some((trait) => trait.type === 'solid' && trait.on)
      : copy.thing === ref
/** The Things a condition mentions, in order. Formulas in this test are only ever `[name.v_n]` and the like. */
function mentioned(condition: Condition): ThingRef[] {
  const out: ThingRef[] = []
  const params = condition.with
  const order = { 'copy.isNear': ['a', 'distance', 'b'], 'value.compare': ['left', 'right'] }[
    condition.test ?? ''
  ]
  for (const name of order ?? Object.keys(params)) {
    const param = params[name]
    if (typeof param !== 'object' || param === null) continue
    if ('ref' in param) out.push(param)
    else if ('f' in param) {
      const [, ref, as] = /\[(\w+)(?:~(\w+))?/.exec(param.f) ?? []
      out.push({ ref, ...(as ? { as } : {}) } as ThingRef)
    }
  }
  return out.filter((ref, i) => out.findIndex((other) => keyOf(other) === keyOf(ref)) === i)
}
function holds(world: World, { test, with: params }: Condition, cells: Match): boolean {
  const at = (name: string) => cells.get(keyOf(params[name] as ThingRef)) as ReadCopy
  const number = (name: string) => {
    const param = params[name]
    if (typeof param === 'number') return param
    const [, ref = '', as] = /\[(\w+)(?:~(\w+))?/.exec((param as { f: string }).f) ?? []
    const n = cells.get(as ? `${ref}~${as}` : ref)?.values.v_n as number
    return (param as { f: string }).f.endsWith('* 20') ? n * 20 : n
  }
  const pairs = (kind: 'began' | 'touching' | 'ended') => {
    const [a, b] = [at('a').serial, at('b').serial]
    return world.contacts[kind].some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))
  }
  switch (test) {
    case 'copy.touches':
      return pairs('began')
    case 'copy.isTouching':
      return pairs('touching')
    case 'copy.stopsTouching':
      return pairs('ended')
    case 'copy.isNear': {
      const [a, b, far] = [at('a'), at('b'), number('distance')]
      return a.layer === b.layer && far >= 0 && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= far * far
    }
    case 'copy.isFacingCopy': {
      const [a, b] = [at('a'), at('b')]
      if (a.layer !== b.layer) return false
      if (a.x === b.x && a.y === b.y) return true
      return turnBetween(direction(b.x - a.x, b.y - a.y), a.facing) <= number('degrees')
    }
    case 'value.compare': {
      const [left, right] = [number('left'), number('right')]
      return params.op === '=' ? left === right : params.op === '<' ? left < right : left >= right
    }
    case 'copy.appears':
      return world.moments.some(({ id, copy }) => id === 'copy.appears' && copy === at('who').serial)
    case 'copy.isMoving':
      return at('who').vx !== 0
    default:
      throw new Error(`${test} is not in the definition.`)
  }
}
const same = (a: Match, b: Match) => [...a].every(([key, copy]) => b.get(key) === copy)
const uniq = (rows: Match[]) => rows.filter((row, i) => rows.findIndex((other) => same(row, other)) === i)

function define(world: World, step: Condition | AnyOf, before: Whole): Whole | null {
  const living = (ref: string) => world.copies.filter((copy) => !copy.removed && isOne(copy, ref))
  const slots = [...new Set(before.links.flat())]
  if (isAnyOf(step)) {
    const ends = step.any
      .map((branch) => branch.filter((condition) => !condition.off))
      .filter((branch) => branch.length > 0)
      .map((branch) => {
        const opened = new Set(slots)
        let now: Whole | null = before
        for (const condition of branch) {
          for (const { key } of resolve(condition, [...opened]).filter((_, i) => i === 0 || !condition.not))
            opened.add(key)
          now &&= define(world, condition, now)
        }
        return { now, opened }
      })
    if (ends.every(({ now }) => now === null)) return null
    const kept = [...new Set(ends.flatMap(({ opened }) => [...opened]))].filter((key) =>
      ends.every(({ opened }) => opened.has(key)),
    )
    const rows = ends.flatMap(({ now }) => now?.rows ?? [])
    const slim = rows.map((row) => new Map([...row].filter(([key]) => kept.includes(key))))
    const live = ends.flatMap(({ now }) => (now ? [now] : []))
    // Untouched in every branch that was true: still a set of its own.
    const still = before.links.filter((link) =>
      live.every(({ links, rows: end }) => {
        const has = (key: Match) => link.map((slot) => key.get(slot)?.serial).join()
        return (
          links.some((other) => other.join() === link.join()) &&
          new Set(end.map(has)).size === new Set(before.rows.map(has)).size
        )
      }),
    )
    const rest = kept.filter((key) => !still.some((link) => link.includes(key)))
    return { rows: uniq(slim), links: [...still, ...(rest.length > 0 ? [rest] : [])] }
  }
  const mentions = resolve(step, slots)
  const [first] = mentions
  if (!first) return holds(world, step, new Map()) !== (step.not === true) ? before : null
  const fits = (copy: ReadCopy | undefined, { only }: Mentioned) =>
    copy !== undefined && !copy.removed && (only === undefined || copy.thing === only)
  const open = (rows: Match[], { key, ref }: Mentioned) =>
    rows.flatMap((row) =>
      row.has(key) ? [row] : living(ref.ref).map((copy) => new Map([...row, [key, copy]])),
    )
  const linkedTo = (key: string) => before.links.find((link) => link.includes(key)) ?? []
  const cellsOf = (copies: ReadCopy[]): Match =>
    new Map(mentions.map(({ ref }, i) => [keyOf(ref), copies[i] as ReadCopy]))
  const differ = (copies: (ReadCopy | undefined)[]) => new Set(copies).size === copies.length
  let rows: Match[]
  let links = before.links
  if (step.not) {
    rows = open(before.rows, first).filter((row) => {
      if (!fits(row.get(first.key), first)) return false
      let combos: ReadCopy[][] = [[row.get(first.key) as ReadCopy]]
      for (const other of mentions.slice(1)) {
        const from = linkedTo(first.key).includes(other.key)
          ? [row.get(other.key) as ReadCopy]
          : slots.includes(other.key)
            ? before.rows.map((r) => r.get(other.key) as ReadCopy)
            : living(other.ref.ref)
        const able = from.filter((copy) => fits(copy, other))
        combos = combos.flatMap((combo) => able.map((copy) => [...combo, copy]))
      }
      return !combos.some((combo) => differ(combo) && holds(world, step, cellsOf(combo)))
    })
    if (!slots.includes(first.key)) links = [...links, [first.key]]
  } else {
    rows = mentions.reduce(open, before.rows)
    const copiesOf = (row: Match) => mentions.map(({ key }) => row.get(key) as ReadCopy)
    rows = rows.filter((row) => mentions.every((m) => fits(row.get(m.key), m)) && differ(copiesOf(row)))
    if (step.test === 'pick.nearest') {
      const far = (row: Match) => {
        const [who, to] = copiesOf(row) as [ReadCopy, ReadCopy]
        return (who.x - to.x) ** 2 + (who.y - to.y) ** 2
      }
      const sign = step.with.which === 'furthest' ? -1 : 1
      rows = rows.filter((row) => {
        const [who, to] = copiesOf(row) as [ReadCopy, ReadCopy]
        const rivals = rows.filter((other) => copiesOf(other)[1] === to)
        return rivals.every((other) => {
          const gap = sign * (far(other) - far(row))
          return gap > 0 || (gap === 0 && (copiesOf(other)[0]?.serial ?? 0) >= who.serial)
        })
      })
    } else rows = rows.filter((row) => holds(world, step, cellsOf(copiesOf(row))))
    const keys = mentions.map(({ key }) => key)
    const joined = links.filter((link) => link.some((key) => keys.includes(key)))
    links = [...links.filter((link) => !joined.includes(link)), [...new Set([...joined.flat(), ...keys])]]
  }
  return rows.length === 0 ? null : { rows: uniq(rows), links }
}
interface Mentioned {
  ref: ThingRef
  key: string
  only?: string
}
/** "Finding a slot": its own; else, for a member, the Group's unless another mention has that. */
function resolve(condition: Condition, slots: string[]): Mentioned[] {
  const refs = mentioned(condition)
  const taken = refs.map(keyOf).filter((key) => slots.includes(key))
  return refs.map((ref) => {
    const own = keyOf(ref)
    if (slots.includes(own)) return { ref, key: own }
    if (!ref.as && GROUP.includes(ref.ref) && slots.includes('g_baddies') && !taken.includes('g_baddies')) {
      taken.push('g_baddies')
      return { ref, key: 'g_baddies', only: ref.ref }
    }
    return { ref, key: own }
  })
}

// ---- Both, on made-up rules

const refs = fc.constantFrom(
  R('crab'),
  R('gull'),
  R('ball'),
  R('crab', 'other'),
  R('g_baddies'),
  R('any_solid'),
)
const n = (ref: ThingRef, more = '') => f(`[${keyOf(ref)}.v_n]${more}`)
const two = fc.tuple(refs, refs).filter(([a, b]) => keyOf(a) !== keyOf(b))
const single = fc.oneof(
  fc
    .tuple(two, fc.constantFrom('copy.touches', 'copy.isTouching', 'copy.stopsTouching'))
    .map(([[a, b], test]) => when(test, { a, b })),
  fc
    .tuple(two, fc.constantFrom(0, 25, 60))
    .map(([[a, b], distance]) => when('copy.isNear', { a, distance, b })),
  fc.tuple(two, refs).map(([[a, b], by]) => when('copy.isNear', { a, distance: n(by, ' * 20'), b })),
  two.map(([a, b]) => when('copy.isFacingCopy', { a, b, degrees: 50 })),
  fc.tuple(two, fc.constantFrom('=', '<', '>=')).map(([[a, b], op]) => compare(n(a), op, n(b))),
  fc.tuple(refs, fc.integer({ min: 0, max: 3 })).map(([a, k]) => compare(n(a), '>=', k)),
  refs.map((who) => when('copy.appears', { who })),
  refs.map((who) => when('copy.isMoving', { who })),
  fc
    .tuple(two, fc.constantFrom('nearest', 'furthest'))
    .map(([[who, to], which]) => when('pick.nearest', { which, who, to })),
)
const NOT = ['copy.isTouching', 'copy.isNear', 'copy.isFacingCopy', 'copy.isMoving']
const maybeNot = fc
  .tuple(single, fc.boolean())
  .map(([one, no]) => (no && NOT.includes(one.test ?? '') ? not(one) : one))
const step = fc.oneof(
  { weight: 4, arbitrary: maybeNot },
  {
    weight: 1,
    arbitrary: fc
      .array(fc.array(maybeNot, { minLength: 1, maxLength: 2 }), { minLength: 1, maxLength: 3 })
      .map((branches) => anyOf(...branches)),
  },
)
const NAMES = ['p', 'q', 'r', 's', 't', 'u', 'v']
const copy = fc.record({
  thing: fc.constantFrom('crab', 'gull', 'ball'),
  x: fc.constantFrom(0, 20, 40, 60),
  y: fc.constantFrom(0, 20),
  solid: fc.boolean(),
  v_n: fc.integer({ min: 0, max: 3 }),
  removed: fc.boolean(),
  moving: fc.boolean(),
  facing: fc.constantFrom(0, 90, 180),
})
const pair = fc.tuple(fc.constantFrom(...NAMES), fc.constantFrom(...NAMES)).filter(([a, b]) => a !== b)

const show = (rows: Match[], keys: string[]) =>
  rows.map((row) => keys.map((key) => row.get(key)?.serial).join()).sort()
function ofPicked(run: Run, picked: Picked): { rows: string[]; keys: string[] } {
  // Nothing has been picked: one match, of nobody.
  if (picked.length === 0) return { rows: [''], keys: [] }
  const joined = joinTables(run, picked)
  const keys = [...joined.keys].sort()
  const rows = Array.from({ length: joined.size }, (_, row) =>
    keys.map((key) => joined.cols[joined.keys.indexOf(key)]?.[row]?.serial).join(),
  )
  // The same match twice would cost twice as much.
  expect(new Set(rows).size).toBe(rows.length)
  return { rows: rows.sort(), keys }
}

describe('match', () => {
  it('gives what the definition gives', async () => {
    let compared = 0
    let survived = 0
    await fc.assert(
      fc.asyncProperty(
        fc.array(copy, { minLength: 1, maxLength: 7 }),
        fc.array(pair, { maxLength: 6 }),
        fc.array(pair, { maxLength: 6 }),
        fc.array(step, { minLength: 1, maxLength: 4 }),
        async (copies, first, second, steps) => {
          const words: GameWords = {
            things: Object.fromEntries(
              ['crab', 'gull', 'ball'].map((name) => [name, { traits: { solid: { on: true } } }]),
            ),
            groups: {
              g_baddies: { things: ['crab', 'gull'] },
              g_all: { things: ['crab', 'gull', 'ball'], values: { v_n: 0 } },
            },
            copies: copies.map(({ thing, x, y, v_n }, i) => [
              NAMES[i] as string,
              thing,
              { x, y, values: { v_n } },
            ]),
            rules: [rule(steps, [act('sound.stopAll')])],
          }
          const known = (list: [string, string][]) =>
            list.filter((names) => names.every((name) => NAMES.indexOf(name) < copies.length))
          let error: unknown = null
          const compareBoth = (world: World) => {
            const [compiled] = booksOf(world.game, world.scene).at(-1)?.lists[0] ?? []
            if (compiled?.kind !== 'rule') throw new Error('It was skipped.')
            const run = new Run(world)
            run.begin(false)
            run.beginTop('r_test')
            let mine: Picked | null = []
            let theirs: Whole | null = { rows: [new Map()], links: [] }
            for (const [i, test] of (compiled as RunnableRule).when.entries()) {
              const words = steps[i] as Condition | AnyOf
              mine = match(run, test, mine as Picked)
              theirs = define(world, words, theirs as Whole)
              compared++
              expect(mine === null).toBe(theirs === null)
              if (!mine || !theirs) return
              survived++
              const { rows, keys } = ofPicked(run, mine)
              expect(keys).toEqual(theirs.links.flat().sort())
              expect(rows).toEqual([...new Set(show(theirs.rows, keys))].sort())
            }
          }
          const game = await play(words)
          game.step({
            contacts: known(first),
            before: (world) => {
              world.copies.forEach((c, i) => {
                const { solid, moving, facing } = copies[i] as (typeof copies)[number]
                const [trait] = c.traits
                if (trait) trait.on = solid
                c.vx = moving ? 5 : 0
                c.facing = facing
              })
            },
          })
          game.step({
            contacts: known(second),
            before: (world) => {
              world.copies.forEach((c, i) => {
                if (i % 2 === 0) raise(world, 'copy.appears', c)
                c.removed = copies[i]?.removed === true && i % 3 === 0
              })
              try {
                compareBoth(world)
              } catch (fault) {
                error = fault
              }
              for (const c of world.copies) c.removed = false
            },
          })
          if (error) throw error
        },
      ),
      { numRuns: 1500 },
    )
    // Otherwise it says little.
    expect(compared).toBeGreaterThan(2000)
    expect(survived).toBeGreaterThan(700)
  }, 60_000)
})

describe('offerPairs', () => {
  const at = (serial: number, x: number, y: number) => ({ serial, x, y }) as ReadCopy
  it('offers every pair within reach, in order, by any road', async () => {
    const place = fc.tuple(fc.integer({ min: -400, max: 400 }), fc.integer({ min: -400, max: 400 }))
    const list = fc.array(place, { minLength: 17, maxLength: 40 })
    await fc.assert(
      fc.property(list, list, fc.integer({ min: 0, max: 200 }), (as, bs, reach) => {
        const [first, second] = [
          as.map(([x, y], i) => at(i + 1, x, y)),
          bs.map(([x, y], i) => at(i + 100, x, y)),
        ]
        const close = (a: ReadCopy, b: ReadCopy) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= reach * reach
        const got: string[] = []
        let paid = 0
        let offered = 0
        offerPairs(
          first,
          second,
          reach,
          (pairs) => {
            paid += pairs
          },
          (a, b) => {
            offered++
            if (close(a, b)) got.push(`${a.serial} ${b.serial}`)
          },
        )
        const all = first.flatMap((a) =>
          second.filter((b) => close(a, b)).map((b) => `${a.serial} ${b.serial}`),
        )
        expect(got).toEqual(all)
        expect(paid).toBeGreaterThanOrEqual(offered)
      }),
    )
  })
  it('leaves out pairs that are far apart', () => {
    const many = (from: number) => Array.from({ length: 100 }, (_, i) => at(from + i, i * 100, 0))
    let offered = 0
    offerPairs(
      many(1),
      many(1000),
      50,
      () => {},
      () => offered++,
    )
    expect(offered).toBe(100)
  })
  it('copes with places at the end of the world', () => {
    const many = (from: number) =>
      Array.from({ length: 20 }, (_, i) => at(from + i, i % 2 ? 1e300 : -1e300, 1e200))
    let offered = 0
    offerPairs(
      many(1),
      many(100),
      10,
      () => {},
      () => offered++,
    )
    expect(offered).toBe(200)
  })
})

describe('what a rule picks, by hand', () => {
  const things = { crab: { values: { v_n: 0 } }, gull: {}, ball: {} }
  it.each([400, -420])('over finds shapes that reach far from their anchors, at %s', async (x) => {
    const box = { kind: 'box', x, y: 0, w: 20, h: 20 } as const
    const row = (thing: string, from: number, height = 0) =>
      Array.from({ length: 20 }, (_, i): [string, string, object] => [
        `${thing}${i}`,
        thing,
        { x: from + i * 40, y: 0, height },
      ])
    const game = await play({
      things: { roof: { shape: box, tall: 10 }, cat: { tall: 10 } },
      isometric: true,
      copies: [...row('roof', 0, 50), ...row('cat', x + 10)],
      rules: [rule([when('copy.isOver', { a: R('roof'), b: R('cat') })], [remove(R('cat'))])],
    })
    game.step()
    expect(game.of('cat')).toEqual([])
  })
  it('the nearest one, but never on a layer that is a world of its own', async () => {
    const base = { opacity: 100, visible: true, parallax: { x: 1, y: 1 } }
    const game = await play({
      things,
      layers: [
        { ...base, id: 'l_main', name: 'Main', fixed: false },
        { ...base, id: 'l_top', name: 'Top', fixed: true },
      ],
      copies: [
        ['b', 'ball', { x: 0 }],
        ['c1', 'crab', { x: 10, layer: 'l_top' }],
        ['c2', 'crab', { x: 90 }],
      ],
      rules: [
        rule(
          [when('pick.nearest', { which: 'nearest', who: R('crab'), to: R('ball') })],
          [remove(R('crab'))],
        ),
      ],
    })
    game.step()
    expect(game.names()).toBe('b c1')
  })
  it('a slot that only some branches open goes back to every', async () => {
    const game = await play({
      things,
      copies: [
        ['b', 'ball'],
        ['c1', 'crab'],
        ['c2', 'crab'],
        ['g', 'gull'],
      ],
      values: { v_a: 0 },
      rules: [
        rule(
          [anyOf([touches(R('ball'), R('crab'))], [touches(R('ball'), R('gull'))])],
          [set('v_a', f('picked([t_crab])')), remove(R('ball'))],
        ),
      ],
    })
    game.step({ contacts: [['b', 'c1']] })
    expect([game.value('v_a'), game.names()]).toEqual([2, 'c1 c2 g'])
  })
  it('"any of" with every condition off is not there; with one branch off, that branch is not', async () => {
    const off = (condition: Condition): Condition => ({ ...condition, off: true })
    const never = compare(1, '=', 2)
    const always = compare(1, '=', 1)
    const game = await play({
      things,
      values: { v_a: 0, v_b: 0, v_c: 0, v_d: 0 },
      rules: [
        rule([anyOf([off(always)]), compare(3, '=', 3)], [add(1, 'v_a')]),
        rule([anyOf([off(always)], [never])], [add(1, 'v_b')]),
        rule([off(always)], [add(1, 'v_c')]),
        rule([anyOf([off(always)])], [add(1, 'v_d')]),
      ],
      unfinished: true,
    })
    game.step()
    // A rule whose conditions are all off never runs: otherwise switching them off would make it run all the time.
    expect(['v_a', 'v_b', 'v_c', 'v_d'].map(game.value)).toEqual([1, 0, 0, 0])
  })
  it('makes one new Copy for each match, and links it', async () => {
    const game = await play({
      things: { ...things, crab: {}, splash: {} },
      groups: { g_all: { things: ['crab', 'splash'], values: { v_n: 0 } } },
      copies: [
        ['c1', 'crab', { values: { v_n: 4 } }],
        ['c2', 'crab', { values: { v_n: 6 } }],
        ['c3', 'crab', { values: { v_n: 9 } }],
        ['b1', 'ball'],
        ['b2', 'ball'],
      ],
      rules: [
        rule(
          [isTouching(R('crab'), R('ball'))],
          [
            create('splash', R('crab')),
            set('v_n', f('[t_crab.v_n]'), R('splash', 'new')),
            // A plain mention means the new one too.
            act('copy.moveTo', { who: R('splash'), x: f('[t_crab.v_n]'), y: 0 }),
          ],
        ),
      ],
    })
    game.step({
      contacts: [
        ['c1', 'b1'],
        ['c1', 'b2'],
        ['c2', 'b2'],
      ],
    })
    expect(game.of('splash').map((c) => [c.values.v_n, c.x])).toEqual([
      [4, 4],
      [6, 6],
    ])
  })
})
