// What rules remember from step to step, what they tell the editor, and what a live edit does to them.
import type { ProjectDoc, Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { raise } from '../core/index.ts'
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
  projectOf,
  R,
  remove,
  rule,
  set,
  touches,
  when,
} from './kit.test.ts'

const crab = R('crab')
const gull = R('gull')
const things = { crab: { values: { v_n: 0 } }, gull: {}, nut: {} }
const copies: NonNullable<GameWords['copies']> = [
  ['c1', 'crab'],
  ['c2', 'crab', { x: 200 }],
  ['g', 'gull', { x: 300 }],
]

describe('pace', () => {
  const atMost = (seconds: number | string): Partial<Rule> => ({
    pace: { kind: 'atMostEvery', seconds: typeof seconds === 'number' ? seconds : f(seconds) },
  })
  const hits = (game: { of: (thing: string) => { values: Record<string, unknown> }[] }) =>
    game.of('crab').map((c) => c.values.v_n)
  it('once: a match that went away for a step may run again', async () => {
    const game = await play({
      things,
      copies,
      rules: [rule([isTouching(crab, gull)], [add(1, 'v_n', crab)], once)],
    })
    const seen: unknown[] = []
    for (const crabs of [['c1'], ['c1', 'c2'], ['c2'], ['c1', 'c2'], ['c1', 'c2']]) {
      game.step({ contacts: crabs.map((name) => [name, 'g']) })
      seen.push(hits(game).join())
    }
    expect(seen).toEqual(['1,0', '1,1', '1,1', '2,1', '2,1'])
  })
  it('at most every: each match has its own clock', async () => {
    const game = await play({
      things,
      copies,
      rules: [rule([isTouching(crab, gull)], [add(1, 'v_n', crab)], atMost(0.05))],
    })
    const seen: string[] = []
    for (const crabs of [['c1'], ['c1', 'c2'], ['c1', 'c2'], ['c1', 'c2'], ['c1', 'c2'], [], [], ['c2']]) {
      game.step({ contacts: crabs.map((name) => [name, 'g']) })
      seen.push(hits(game).join())
    }
    expect(seen).toEqual(['1,0', '1,1', '1,1', '2,1', '2,2', '2,2', '2,2', '2,3'])
  })
  it('at most every 0 seconds holds nothing back', async () => {
    const game = await play({ things, copies, rules: [rule([], [add(1, 'v_n', crab)], atMost(0))] })
    game.steps(3)
    expect(hits(game)).toEqual([3, 3])
  })
  it('a nested rule has the picks of its parent in its key', async () => {
    const inner = rule([compare(f('[v_go]'), '=', 1)], [add(1, 'v_n', crab)], once)
    const game = await play({
      things,
      copies,
      values: { v_go: 1 },
      rules: [rule([], [], { ...each('crab'), rules: [inner] })],
    })
    game.steps(3)
    expect(hits(game)).toEqual([1, 1])
  })
  it('forgets what no longer holds anything back, and all of it when the scene ends', async () => {
    const at = compare(f('[scene.time]'), '<', 0.04)
    const game = await play({
      things,
      copies,
      values: { v_a: 0 },
      rules: [
        rule([at, isTouching(crab, gull)], [add(1, 'v_n', crab)], once),
        rule([at], [add(1, 'v_a')], atMost(0.1)),
        rule([when('time.every', { seconds: 0.2 })], [act('scene.restart')]),
      ],
    })
    game.step({ contacts: [['c1', 'g']] })
    expect(Object.keys(game.world().pace).length).toBe(2)
    game.steps(8)
    expect(game.world().pace).toEqual({})
    game.steps(5)
    expect([game.world().sceneStep, game.value('v_a')]).toEqual([0, 2])
  })
  it('forgets single matches as soon as their time is up', async () => {
    const paced = rule([isTouching(crab, gull)], [add(1, 'v_n', crab)], atMost(0.05))
    const game = await play({ things, copies, rules: [paced] })
    game.step({ contacts: [['c1', 'g']] })
    game.steps(2, { contacts: [] })
    game.step({ contacts: [['c2', 'g']] })
    game.step({ contacts: [] })
    expect(Object.keys(game.world().pace[paced.id] ?? {}).length).toBe(1)
  })
  it('is held back per match even when one rule has very many', async () => {
    const many = Array.from({ length: 300 }, (_, i): [string, string] => [`c${i}`, 'crab'])
    const game = await play({
      things,
      copies: many,
      rules: [rule([compare(f('[t_crab.v_n]'), '>=', 0)], [add(1, 'v_n', crab)], once)],
    })
    game.steps(4)
    expect(new Set(hits(game))).toEqual(new Set([1]))
  })
})

describe('text Things', () => {
  it('keep themselves up to date, and mean themselves by their own name', async () => {
    const game = await play({
      things: {
        crab: things.crab,
        sign: {
          text: f('[t_sign.v_label] & ": " & [v_score] & " " & [t_crab.v_n]'),
          values: { v_label: 'Score' },
        },
        plain: { text: 'Hello' },
      },
      copies: [
        ['s1', 'sign'],
        ['s2', 'sign', { values: { v_label: 'Points' } }],
        ['p', 'plain'],
        ['c1', 'crab', { values: { v_n: 7 } }],
        ['c2', 'crab', { values: { v_n: 9 } }],
      ],
      values: { v_score: 0 },
      rules: [rule([], [add(1.5, 'v_score')])],
    })
    game.steps(2)
    const shown = ['s1', 's2', 'p', 'c1'].map((name) => game.copy(name).shownText)
    expect(shown).toEqual(['Score: 3 7', 'Points: 3 7', 'Hello', ''])
  })
  it('one whose formula cannot be used shows nothing', async () => {
    const game = await play({
      things: { sign: { text: f('1 +') } },
      copies: [['s', 'sign']],
      unfinished: true,
    })
    game.step()
    expect(game.copy('s').shownText).toBe('')
  })
})

describe('saved Values', () => {
  it('are told to the host when they change, and only then', async () => {
    const game = await play({
      things,
      values: { v_best: 0, v_score: 0 },
      saved: ['v_best'],
      rules: [
        rule([], [add(1, 'v_score')]),
        rule([compare(f('[v_score]'), '=', 2)], [set('v_best', f('[v_score]'))]),
      ],
    })
    game.step()
    expect(game.events).toEqual([])
    game.steps(3)
    expect([game.events, game.value('v_best')]).toEqual([['saved'], 2])
  })
})

describe('trace', () => {
  const words = (rules: Rule[], more: Partial<GameWords> = {}): GameWords => ({
    things,
    copies,
    values: { v_a: 0 },
    rules,
    ...more,
  })
  async function trace(words: GameWords, level: 'rules' | 'detail', step = {}) {
    const game = await play(words)
    const ruleIds = (words.rules ?? []).flatMap((item) =>
      item.kind === 'rule' ? [item.id, ...(item.rules ?? []).map((r) => r.id)] : [],
    )
    game.runtime.trace({ level, ruleIds })
    game.step(step)
    return game.runtime.readTrace(0)[0]?.rules ?? []
  }
  it('off: nothing', async () => {
    const game = await play(words([rule([], [add(1, 'v_a')])]))
    game.step()
    expect(game.world().trace).toEqual([])
  })
  it('rules: those that fired, once each, with all they picked', async () => {
    const left = rule([compare(f('[t_crab.x]'), '<', 150)], [remove(crab)])
    const loop = rule([compare(f('[t_gull.x]'), '>', 0)], [], {
      ...each('crab'),
      rules: [rule([compare(f('[t_crab.x]'), '>', 0)], [add(1, 'v_a')])],
    })
    const nested = loop.rules?.[0]?.id
    const none = rule([compare(1, '=', 2)], [])
    const got = await trace(words([loop, none, left]), 'rules')
    expect(got).toEqual([
      { rule: loop.id, fired: true, failed: null, picked: [{ slot: 't_gull', copies: [3] }] },
      {
        rule: nested,
        fired: true,
        failed: null,
        picked: [
          { slot: 't_gull', copies: [3] },
          { slot: 't_crab', copies: [1, 2] },
        ],
      },
      { rule: left.id, fired: true, failed: null, picked: [{ slot: 't_crab', copies: [1] }] },
    ])
  })
  it('detail: the first condition that failed, with live values and numbers', async () => {
    const first = compare(f('[t_crab.x]'), '<', 150)
    const second = compare(f('[v_a] + 2'), '>', 7)
    const one = rule([first, second], [])
    expect(await trace(words([one]), 'detail')).toEqual([
      {
        rule: one.id,
        fired: false,
        picked: [],
        failed: { step: second.id, values: { left: 2, right: 7 }, count: 0 },
      },
    ])
    const touching = isTouching(crab, gull)
    const [entry] = await trace(words([rule([first, touching], [])]), 'detail')
    expect(entry?.failed).toMatchObject({
      step: touching.id,
      values: { t_crab: 1, t_gull: 1, missed: 'footprints', by: 184, a: 1, b: 3 },
    })
  })
  it('detail: which came nearest, and whether it was the height that missed', async () => {
    const near = when('copy.isNear', { a: crab, distance: 60, b: gull })
    const [entry] = await trace(words([rule([near], [])]), 'detail')
    expect(entry?.failed?.values).toEqual({ t_crab: 2, t_gull: 1, distance: 60, a: 2, b: 3, apart: 100 })
    const high: GameWords = {
      ...words([rule([isTouching(crab, gull)], [])]),
      isometric: true,
      copies: [
        ['c', 'crab'],
        ['g', 'gull', { height: 20 }],
      ],
    }
    const [over] = await trace(high, 'detail')
    expect(over?.failed?.values).toMatchObject({ missed: 'heights', by: 4 })
  })
  describe.each([false, true])(
    'detail: whether the nearest pair is outside the scene, isometric: %s',
    (isometric) => {
      const outside = async (a: object, b: object, more: Partial<GameWords> = {}, near = false) => {
        const step = near ? when('copy.isNear', { a: crab, distance: 1, b: gull }) : isTouching(crab, gull)
        const [entry] = await trace(
          {
            ...words([rule([step], [])]),
            isometric,
            copies: [
              ['c', 'crab', a],
              ['g', 'gull', b],
            ],
            ...more,
          },
          'detail',
        )
        expect(entry?.failed?.values).toMatchObject({ a: 1, b: 2 })
        return entry?.failed?.values.outside
      }
      const [inside, out] = [
        { x: 100, y: 100 },
        { x: -100, y: 100 },
      ]
      it('one, the other, both or neither', async () => {
        expect(await outside(inside, { x: 300, y: 100 })).toBeUndefined()
        expect(await outside(out, inside)).toBe('a')
        expect(await outside(inside, { x: 100, y: -100 })).toBe('b')
        expect(await outside(out, { x: 100, y: -100 })).toBe('both')
        expect(await outside(out, inside, {}, true)).toBe('a')
      })
      it('of the nearest pair, not of another', async () => {
        const copies: GameWords['copies'] = [
          ['far', 'crab', { x: -300, y: 100 }],
          ['c', 'crab', inside],
          ['g', 'gull', { x: 140, y: 100 }],
        ]
        const [entry] = await trace(
          { ...words([rule([isTouching(crab, gull)], [])]), isometric, copies },
          'detail',
        )
        expect(entry?.failed?.values).toMatchObject({ a: 2, b: 3 })
        expect(entry?.failed?.values).not.toHaveProperty('outside')
      })
      it('only if wholly', async () => {
        expect(await outside({ x: 0, y: 100 }, { x: 300, y: 100 })).toBeUndefined()
        expect(await outside({ x: -7, y: 100 }, { x: 300, y: 100 })).toBeUndefined()
        expect(await outside({ x: -8, y: 100 }, { x: 300, y: 100 })).toBe('a')
      })
      it('on a layer fixed to the screen, the view counts, as for the condition', async () => {
        const wide = (project: ProjectDoc, fixed: boolean) => {
          const scene = project.scenes[0]
          if (!scene?.layers[0]) return
          scene.width = project.viewSize.width + 500
          scene.layers[0].fixed = fixed
        }
        const far = { x: 900, y: 100 }
        expect(await outside(far, inside, { edit: (project) => wide(project, false) })).toBeUndefined()
        expect(await outside(far, inside, { edit: (project) => wide(project, true) })).toBe('a')
      })
      it('agrees with the condition, for that very Copy', async () => {
        for (const x of [-40, -9, -8, -7, 0]) {
          const at = { x, y: 100 }
          const game = await play({
            ...words([rule([when('copy.isOutside', { who: crab, side: 'any' })], [remove(crab)])]),
            isometric,
            copies: [['c', 'crab', at]],
          })
          game.step()
          expect(await outside(at, { x: 300, y: 100 })).toBe(game.names() === '' ? 'a' : undefined)
        }
      })
    },
  )
  it('detail: a rule that was never asked, and why', async () => {
    const yes = rule([], [])
    const list: [Rule, string][] = [
      [rule([], [], { off: true }), 'off'],
      [rule([], [], { otherwise: true }), 'chain'],
      [rule([], [remove(R('gone'))]), 'unfinished'],
      [rule([], [], { otherwise: true }), 'chain'],
      [yes, ''],
      [rule([], [], { otherwise: true }), 'otherwise'],
      [rule([{ ...compare(1, '=', 1), off: true }], []), 'allOff'],
      [rule([], [], { loop: { kind: 'repeat', times: 1e9 } }), 'budget'],
    ]
    const got = await trace(
      words(
        list.map(([r]) => r),
        { unfinished: true },
      ),
      'detail',
    )
    expect(got.map(({ rule: id, failed }) => [id, failed?.values.why ?? ''])).toEqual(
      list.map(([r, why]) => [r.id, why]),
    )
    expect(got.find(({ rule: id }) => id === yes.id)?.fired).toBe(true)
  })
  it('detail: in a loop, why it failed the first time', async () => {
    const inner = rule([compare(f('[t_crab.x]'), '>', 1000)], [])
    const got = await trace(words([rule([], [], { ...each('crab'), rules: [inner] })]), 'detail')
    expect(got.find((entry) => entry.rule === inner.id)?.failed?.values.left).toBe(100)
  })
  it('detail: held back by its pace', async () => {
    const paced = rule([], [add(1, 'v_a')], once)
    const game = await play(words([paced]))
    game.runtime.trace({ level: 'detail', ruleIds: [paced.id] })
    game.steps(2)
    expect(game.world().trace).toMatchObject([
      { fired: false, failed: { step: paced.id, values: { why: 'pace' } } },
    ])
  })
  describe('nobody', () => {
    const nobody = async (rules: Rule[], more: Partial<GameWords> = {}) =>
      (await trace(words(rules, more), 'detail')).map((entry) => entry.nobody)
    it('an action says whom it looked for in vain, and the rest say nothing', async () => {
      const [none, some, game] = [remove(R('nut')), act('copy.hide', { who: crab }), add(1, 'v_a')]
      expect(await nobody([rule([], [none, some, game])], { copies: [['c', 'crab']] })).toEqual([
        [{ step: none.id, who: 't_nut', why: 'none' }],
      ])
    })
    it('all were gone already', async () => {
      const [first, second] = [remove(gull), act('copy.hide', { who: gull })]
      expect(await nobody([rule([], [first]), rule([], [second])])).toEqual([
        undefined,
        [{ step: second.id, who: 't_gull', why: 'none' }],
      ])
      const late = act('copy.hide', { who: gull })
      const met = compare(f('[t_gull.x]'), '>', 0)
      expect(await nobody([rule([met], [remove(gull), late])])).toEqual([
        [{ step: late.id, who: 't_gull', why: 'gone' }],
      ])
    })
    it('nobody else to aim at', async () => {
      const aim = act('copy.pointAt', { who: gull, target: { ref: 't_gull', as: 'other' } })
      const [found] = await nobody([rule([], [aim])])
      expect(found).toEqual([{ step: aim.id, who: 't_gull~other', why: 'none' }])
    })
    it('a loop: nobody to go through, or one turn that found somebody', async () => {
      const empty = rule([], [add(1, 'v_a')], each('nut'))
      const low = act('copy.hide', { who: crab })
      const loop = rule([], [], { ...each('crab'), rules: [rule([], [low])] })
      expect(await nobody([empty, loop])).toEqual([
        [{ step: empty.id, who: 't_nut', why: 'none' }],
        undefined,
        undefined,
      ])
    })
    it('a repeat: one turn that found somebody is enough, first or last', async () => {
      const twice = (rules: Rule[]) => rule([], [], { loop: { kind: 'repeat', times: 2 }, rules })
      const first = twice([rule([], [remove(crab)])])
      expect(await nobody([first], { copies: [['c', 'crab']] })).toEqual([undefined, undefined])
      const last = twice([rule([], [act('copy.hide', { who: R('nut') })]), rule([], [create('nut', gull)])])
      expect(await nobody([last])).toEqual([undefined, undefined, undefined])
    })
    it('names whom it acts on, before anybody in its sums', async () => {
      const step = add(f('[t_nut.x]'), 'v_n', crab)
      expect(await nobody([rule([], [step])], { copies: [] })).toEqual([
        [{ step: step.id, who: 't_crab', why: 'none' }],
      ])
    })
    it('is told only of rules that are asked for', async () => {
      const [entry] = await trace(words([rule([], [remove(R('nut'))])]), 'rules')
      expect(entry).toEqual({ rule: entry?.rule, fired: true, picked: [], failed: null })
    })
  })
  it('only watches: play is the same with it', async () => {
    const busy = words([
      rule([when('random.chance', { percent: 50 }), compare(f('random(0, 1)'), '<', 0.5)], [add(1, 'v_a')]),
      rule([not(isTouching(crab, gull)), compare(f('[t_crab.x]'), '>', 150)], [create('gull', crab)]),
      rule(
        [anyOf([touches(crab, gull)], [when('copy.isNear', { a: crab, distance: 30, b: gull })])],
        [remove(gull), act('copy.hide', { who: gull }), remove(R('nut'))],
      ),
    ])
    const hashes = async (level: 'off' | 'rules' | 'detail') => {
      const game = await play(busy)
      const ids = (busy.rules ?? []).map((item) => item.id)
      game.runtime.trace({ level, ruleIds: ids })
      const out: string[] = []
      for (let i = 0; i < 40; i++) {
        game.step()
        out.push(game.runtime.hash())
      }
      return out
    }
    const off = await hashes('off')
    expect(await hashes('rules')).toEqual(off)
    expect(await hashes('detail')).toEqual(off)
  })
})

describe('a live edit', () => {
  const every = rule([when('time.every', { seconds: 0.1 })], [add(1, 'v_every')])
  const single = rule([], [add(1, 'v_once')], once)
  const start = (name: string) =>
    rule(
      [when('scene.starts')],
      [act('timer.start', { name, seconds: 9 }), act('copy.startTimer', { who: crab, name, seconds: 9 })],
    )
  const [tide, moon] = [start('Tide'), start('Moon')]
  const make = (rules: Rule[]): GameWords => ({ things, copies, values: { v_every: 0, v_once: 0 }, rules })
  const again = (rules: Rule[]): ProjectDoc => projectOf(make(rules))
  it('rules that are the same go on as they were', async () => {
    const game = await play(make([every, single, tide, moon]))
    game.steps(5)
    expect(game.runtime.replaceProject(again([rule([], []), single, every, tide, moon])).ok).toBe(true)
    game.steps(3)
    expect([game.value('v_every'), game.value('v_once')]).toEqual([1, 1])
    expect([game.world().timers.length, game.copy('c1').timers.length]).toEqual([2, 2])
  })
  it('changed ones begin again, and their timers stop', async () => {
    const game = await play(make([every, single, tide, moon]))
    game.steps(5)
    const changed = (one: Rule): Rule => ({ ...one, do: [...one.do, act('sound.stopAll')] })
    game.runtime.replaceProject(again([changed(every), changed(single), changed(tide), moon]))
    game.steps(1)
    // Its clock forgot when it last fired, but it still counts from the start of the scene.
    expect(game.value('v_once')).toBe(2)
    expect([
      game.world().timers.map(({ name }) => name),
      game.copy('c1').timers.map(({ name }) => name),
    ]).toEqual([['Moon'], ['Moon']])
  })
  it('a Look that the edit has deleted takes its speed with it, and others keep theirs', async () => {
    const fast = rule([when('scene.starts')], [act('look.speed', { who: crab, speed: 40 })])
    const game = await play(make([fast]))
    game.steps(5)
    game.runtime.replaceProject(again([fast, every]))
    game.step()
    expect(game.copy('c1').lookSpeed).toBe(40)
    const renamed = again([fast, every])
    for (const look of renamed.things.find(({ id }) => id === 't_crab')?.looks ?? []) look.id = 'k_fresh'
    expect(game.runtime.replaceProject(renamed).ok).toBe(true)
    game.step()
    expect(game.copy('c1')).toMatchObject({ look: 'k_fresh', lookSpeed: null })
  })
  it('a rule that was switched off for its faults gets another chance', async () => {
    const game = await play(make([single]))
    game.step({
      before: (world) => {
        world.failures = { [single.id]: { inARow: 3, off: true } }
      },
    })
    expect(game.value('v_once')).toBe(0)
    game.runtime.replaceProject(again([single]))
    game.step()
    expect(game.value('v_once')).toBe(1)
  })
})

describe('snapshots', () => {
  it('carry all that rules remember', async () => {
    const words: GameWords = {
      things,
      copies,
      values: { v_a: 0, v_b: 0 },
      rules: [
        rule(
          [when('time.every', { seconds: 0.1 })],
          [add(1, 'v_a'), act('timer.start', { name: 'Tide', seconds: 0.05 })],
        ),
        rule([when('input.held', { control: 'i_fire' })], [add(1, 'v_b')], {
          pace: { kind: 'atMostEvery', seconds: 0.07 },
        }),
        rule(
          [when('timer.finishes', { name: 'Tide' }), when('random.chance', { percent: 60 })],
          [act('speech.say', { who: gull, text: 'Hi', freeze: 'sceneCarriesOn' })],
        ),
        rule([pressed('jump')], [remove(crab)], once),
      ],
    }
    const game = await play(words)
    const input = (i: number) => ({ held: [...(i % 5 < 3 ? ['fire'] : []), ...(i === 33 ? ['jump'] : [])] })
    for (let i = 0; i < 20; i++) game.step(input(i))
    game.runtime.pause()
    const kept = game.runtime.snapshot()
    const go = () => {
      const out: string[] = []
      for (let i = 20; i < 70; i++) {
        game.step(input(i))
        out.push(game.runtime.hash())
      }
      return out
    }
    const first = go()
    game.runtime.restore(kept)
    expect(go()).toEqual(first)
  })
  it('a moment raised while the scene waits is there when it goes on', async () => {
    const game = await play({
      things,
      copies,
      values: { v_a: 0 },
      rules: [
        rule([when('scene.starts')], [act('speech.say', { who: gull, text: 'Hi' })]),
        rule([when('copy.lands', { who: gull })], [add(1, 'v_a')]),
      ],
    })
    game.step()
    game.step({ before: (world) => raise(world, 'copy.lands', world.copies[2]) })
    game.steps(9)
    game.step({ held: ['fire'] })
    game.step({ before: (world) => raise(world, 'copy.lands', world.copies[2]) })
    expect(game.value('v_a')).toBe(1)
  })
})
