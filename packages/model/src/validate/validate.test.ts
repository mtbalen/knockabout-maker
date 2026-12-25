import { readFileSync } from 'node:fs'
import * as fc from 'fast-check'
import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import { safeJuice } from '../catalogue/index.ts'
import { decodeCells, encodeCells } from '../cells.ts'
import type { Juice, Layer, ProjectDoc, Rule } from '../document.ts'
import { isId } from '../ids.ts'
import { newProject } from '../new-project.ts'
import { lookFor, readTiles, thingsIn } from '../project-index.ts'
import { findRule } from '../rules/walk.ts'
import { act, beach, rule, when } from '../testing.ts'
import { HOSTILE } from './hostile.ts'
import { type FindingCode, migrate, readProject, validate } from './index.ts'
import { projectSchema } from './schema.ts'

const read = (name: string) => readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8')
const FIXTURES = ['tiny-moth-supper', 'flat-room', 'iso-yard']
/** What validate says, as 'level code', after changing a copy of the beach. */
function after(change: (project: ProjectDoc) => void, rules: Rule[] = []) {
  const project = beach(rules)
  change(project)
  const result = validate(project)
  return {
    result,
    project: result.ok ? result.project : null,
    said: result.findings.map((f) => `${f.level} ${f.code}`),
  }
}
const codes = (...rules: Rule[]) => after(() => {}, rules).result.findings.map((f): FindingCode => f.code)
const crab = { ref: 't_crab' }
const bubble = { ref: 't_bubble' }
const score = { value: 'v_score' }

describe('fixtures', () => {
  it.each(FIXTURES)('%s is valid, needs no repair and comes back unchanged', (name) => {
    const result = readProject(read(name))
    expect(result.findings).toEqual([])
    expect(result.ok && result.project).toEqual(JSON.parse(read(name)))
  })
  // These were saved before fadeFor, neverFades, fillFrom and fill existed. Never edit them.
  it.each(['flat-room-first', 'iso-yard-first'])('%s, an early save, opens unchanged', (name) => {
    const result = readProject(read(`saved/${name}`))
    expect(result.findings).toEqual([])
    expect(result.ok && result.project).toStrictEqual(JSON.parse(read(`saved/${name}`)))
  })
  it('the first is spec 02 section 13, word for word', () => {
    const spec = readFileSync(new URL('../../../../docs/spec/02-rules-and-model.md', import.meta.url), 'utf8')
    const json = spec.slice(spec.indexOf('## 13. ')).split('```json\n')[1]?.split('\n```')[0]
    expect(JSON.parse(read('tiny-moth-supper'))).toEqual(JSON.parse(json as string))
  })
})

describe('refuse', () => {
  it.each<[string, (p: Record<string, never> & ProjectDoc) => void, string]>([
    ['no format', (p) => Reflect.deleteProperty(p, 'format'), 'no-format'],
    ['a newer format', (p) => Object.assign(p, { format: 2 }), 'newer-format'],
    ['an unknown field', (p) => Object.assign(p.scenes[0] as object, { weather: 'rain' }), 'unknown-field'],
    [
      'whileFrozen, which has gone',
      (p) => Object.assign(p, { sharedRules: { items: [{ ...rule('r_a', [], []), whileFrozen: true }] } }),
      'unknown-field',
    ],
    ['a wrong type', (p) => Object.assign(p, { title: 7 }), 'wrong-shape'],
    ['a missing field', (p) => Reflect.deleteProperty(p, 'things'), 'wrong-shape'],
    [
      'an id with the wrong prefix',
      (p) => Object.assign(p.things[0] as object, { id: 'x_bubble' }),
      'wrong-shape',
    ],
    [
      'three facings',
      (p) => Object.assign(p.things[0]?.looks[0] as object, { facings: [null, null, null] }),
      'wrong-shape',
    ],
  ])('%s', (_, change, code) => {
    const { result } = after(change as (p: ProjectDoc) => void)
    expect(result.ok).toBe(false)
    expect(result.findings.map((f) => f.code)).toContain(code)
    expect(result.findings.every((f) => f.level === 'refuse' && f.message.length > 10)).toBe(true)
  })
  it('says where, in words', () => {
    const { result } = after((p) => Object.assign(p.scenes[0]?.copies[2] as object, { x: 'left' }))
    expect(result.findings[0]).toMatchObject({
      path: ['scenes', 0, 'copies', 2, 'x'],
      message: 'scenes[0].copies[2].x should be a number.',
    })
  })
  it('text that is not JSON, is not a project, or is hostile', () => {
    for (const source of ['', '{', 'null', '[]', '3', '"x"']) expect(readProject(source).ok).toBe(false)
    expect(readProject('{"__proto__": {"format": 1}}').findings[0]?.code).toBe('unknown-field')
    expect(readProject(`${'[1,{"a":'.repeat(60)}1${'}]'.repeat(60)}`).ok).toBe(false)
    expect(readProject(`{"a":${'['.repeat(200000)}${']'.repeat(200000)}}`).ok).toBe(false)
    expect(readProject(`{"format":1,"a":${'['.repeat(70)}${']'.repeat(70)}}`).findings[0]?.code).toBe(
      'over-limit',
    )
  })
  it('never throws on damaged projects, and a repaired project needs no more repairs', async () => {
    type Spot = { path: (string | number)[]; value: unknown }
    const spots = (value: unknown, path: (string | number)[] = []): Spot[] => [
      ...(path.length > 0 ? [{ path, value }] : []),
      ...(typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, inner]) =>
            spots(inner, [...path, Array.isArray(value) ? Number(key) : key]),
          )
        : []),
    ]
    // Ids already in use make duplicates and wrong references.
    const ids = ['t_gone', 't_tansy', 's_yard', 'h_gone', 'a_gone', 'l_main', 'v_score', 'x', '']
    /** Most damage keeps the type, or nearly every project would be refused before the repairs. */
    const damage = ({ value }: Spot): fc.Arbitrary<unknown> => {
      const wild = fc.oneof(fc.constantFrom(null, true, {}, [], { f: '[' }), fc.jsonValue())
      let same: fc.Arbitrary<unknown> = wild
      if (typeof value === 'number') {
        const odd = [0, -1, 1.5, 1e9, -0, Number.NaN, Number.POSITIVE_INFINITY]
        same = fc.oneof(fc.constantFrom(...odd), fc.double(), fc.integer({ min: -9, max: 9 }))
      } else if (typeof value === 'string') same = fc.oneof(fc.constantFrom(...ids), fc.string())
      else if (typeof value === 'boolean') same = fc.boolean()
      else if (Array.isArray(value)) {
        const lists = [
          [],
          value.slice(1),
          value.slice(0, 1),
          [...value, ...value, ...value],
          value.toReversed(),
        ]
        same = fc.constantFrom(...lists)
      }
      return fc.oneof({ weight: 12, arbitrary: same }, { weight: 1, arbitrary: wild })
    }
    let opened = 0
    let repaired = 0
    for (const name of FIXTURES) {
      const source = JSON.parse(read(name))
      // Choose a kind of field first, so that rare ones come up as often as the fields of every Copy.
      const kinds = Map.groupBy(spots(source), ({ path }) =>
        path.map((key) => (typeof key === 'number' ? '*' : key)).join('.'),
      )
      const change = fc
        .constantFrom(...kinds.values())
        .chain((some) => fc.constantFrom(...some))
        .chain((spot) => damage(spot).map((value) => ({ path: spot.path, value })))
      await fc.assert(
        fc.property(fc.array(change, { minLength: 1, maxLength: 4 }), (changes) => {
          const project = structuredClone(source)
          for (const { path, value } of changes) {
            let at = project
            for (const key of path.slice(0, -1)) at = at?.[key]
            if (typeof at === 'object' && at !== null) at[path.at(-1) as string] = structuredClone(value)
          }
          const first = validate(project)
          if (!first.ok) return
          opened++
          if (first.findings.some((f) => f.level === 'repair')) repaired++
          const again = validate(first.project)
          expect(again.ok).toBe(true)
          expect(again.findings.filter((f) => f.level === 'repair')).toEqual([])
        }),
        { numRuns: 4000 },
      )
    }
    // Otherwise the test would pass by refusing everything.
    expect(opened).toBeGreaterThan(1000)
    expect(repaired).toBeGreaterThan(300)
    // 12,000 projects: about 2 seconds here, and several times that on a CI machine.
  }, 180_000)
})

describe('faulty parts', () => {
  it('stay in the document, are left out of the index, and never stop it opening', () => {
    const source = JSON.parse(read('iso-yard'))
    source.assets[0].file = 'assets/../../x.png'
    source.assets[1].width = 5000
    source.paths[0].points[0].x = 8
    source.paths.push({ id: 'h_none', name: 'None', points: [] })
    source.scenes[0].layers[1].tiles.columns = 15
    for (let i = 0; i < 11; i++)
      source.controls.push({ id: `i_${i}`, name: `C${i}`, player: 1, keys: [], gamepad: [] })
    const result = validate(source)
    if (!result.ok) throw new Error(result.findings[0]?.message)
    expect(result.project).toEqual(source)
    const codes = new Set(result.findings.map((f) => f.code))
    expect(codes).toEqual(
      new Set(['bad-file-name', 'over-limit', 'bad-path', 'bad-tiles', 'missing-reference']),
    )
    expect(result.findings.every((f) => f.level === 'warn')).toBe(true)
    const { index } = result
    expect([index.assets.has('a_tansy'), index.assets.has('a_sweeper'), index.paths.size]).toEqual([
      false,
      false,
      0,
    ])
    expect(index.controls.size).toBe(16)
    expect(readTiles(index, result.project.scenes[0]?.layers[1] as Layer)).toBeNull()
  })
  it('says so if no control has a button on a touch screen', () => {
    const said = (change: (project: ProjectDoc) => void) => after(change).said
    const all = (touch: boolean) => (project: ProjectDoc) => {
      for (const control of project.controls) control.touch = touch
    }
    expect(said(all(false))).toEqual(['warn no-touch-buttons'])
    expect(said(all(true))).toEqual([])
    expect(
      said((project) => {
        all(false)(project)
        const last = project.controls.findLast(
          ({ player, role }) => player === 1 && !role?.match(/left|right|up|down/),
        )
        if (last) delete last.touch
      }),
    ).toEqual([])
  })
  it('says nothing of buttons for a second player, who has none', () => {
    const { said } = after((project) => {
      for (const control of project.controls) Object.assign(control, { player: 2, touch: false })
    })
    expect(said).toEqual([])
  })
  it('keeps whether a game remembers where one stopped', () => {
    const { said, project } = after((project) => {
      project.remembers = false
    })
    expect(said).toEqual([])
    expect(project?.remembers).toBe(false)
  })
  it('a strong red flash is kept but never played', () => {
    const juice: Juice = {
      preset: 'hit',
      strength: 3,
      parts: { flash: { colour: '#ff1010', seconds: 0.1 }, shake: null },
    }
    const start = when('x_w', 'scene.starts')
    const { result, said, project } = after(() => {}, [
      rule('r_a', [start], [act('x_a', 'juice.play', { who: crab }, { juice })]),
    ])
    expect(said).toEqual(['warn red-flash'])
    expect(result.ok && result.unfinished.size).toBe(0)
    expect(project && findRule(project, 'r_a')?.rule.do[0]?.juice).toEqual(juice)
    expect(safeJuice(juice).parts).toEqual({ flash: null, shake: null })
    const calm = { ...juice, parts: { flash: { colour: '#ffee88', seconds: 0.1 } } }
    expect(safeJuice(calm)).toBe(calm)
  })
})

describe('repair', () => {
  it('gives a duplicate id a new one and leaves the first alone', () => {
    const { project, said } = after((p) => Object.assign(p.things[2] as object, { id: 't_crab' }))
    expect(said).toContain('repair duplicate-id')
    expect(project?.things.map((t) => t.id)).toEqual([
      't_bubble',
      't_crab',
      't_crab_2',
      't_shield',
      't_splash',
    ])
  })
  it('of equal ids in a Rulebook, the later one from top to bottom gets the new id', () => {
    const starts = (id: string) => when(id, 'scene.starts')
    const { project, result } = after((p) => {
      p.sharedRules.items = [
        rule('r_a', [{ id: 'x_any', any: [[starts('x_a')]] }, starts('x_a')], [], {
          rules: [rule('r_b', [], [])],
        }),
        { kind: 'note', id: 'r_b', text: '' },
        { kind: 'section', id: 'r_a', name: 'S', items: [{ kind: 'note', id: 'r_a', text: '' }] },
      ]
    })
    expect(project?.sharedRules.items).toMatchObject([
      { id: 'r_a', when: [{ any: [[{ id: 'x_a' }]] }, { id: 'x_a_2' }], rules: [{ id: 'r_b' }] },
      { id: 'r_b_2' },
      { id: 'r_a_2', items: [{ id: 'r_a_3' }] },
    ])
    expect(result.findings.filter(({ level }) => level === 'repair').map(({ path }) => path)).toEqual([
      ['sharedRules', 'items', 0, 'when', 1, 'id'],
      ['sharedRules', 'items', 1, 'id'],
      ['sharedRules', 'items', 2, 'id'],
      ['sharedRules', 'items', 2, 'items', 0, 'id'],
    ])
  })
  it('clamps numbers, and replaces those that are not finite', () => {
    const { project, said } = after((p) => {
      Object.assign(p.scenes[0]?.layers[0] as object, { opacity: 400 })
      Object.assign(p.scenes[0]?.copies[0] as object, { x: Number.POSITIVE_INFINITY, height: -5 })
    })
    expect(said.sort()).toEqual(['repair not-finite', 'repair out-of-range', 'repair out-of-range'])
    expect(project?.scenes[0]?.layers[0]?.opacity).toBe(100)
    expect(project?.scenes[0]?.copies[0]).toMatchObject({ x: 0, height: 0 })
  })
  it('adds a scene, a layer and a first scene when they are missing', () => {
    const empty = after((p) => {
      p.scenes = []
    })
    expect(empty.said).toEqual(expect.arrayContaining(['repair no-scenes', 'repair no-first-scene']))
    expect(empty.project?.firstScene).toBe(empty.project?.scenes[0]?.id)
    const bare = after((p) => {
      ;(p.scenes[0] as { layers: unknown[] }).layers = []
    })
    expect(bare.said).toContain('repair no-layers')
    expect(bare.project?.scenes[0]?.copies[0]?.layer).toBe('l_main')
  })
  it('gives a text without a usable size 160 by 32', () => {
    const { project, said } = after((p) => {
      Object.assign(p.things[0] as object, {
        kind: 'text',
        text: { content: 'Hi', size: 16, colour: '#ffffff', align: 'left', width: 50 },
      })
    })
    expect(said).toContain('repair no-text-box')
    expect(project?.things[0]?.text).toMatchObject({ content: 'Hi', width: 160, height: 32 })
  })
  it('keeps the first of two movers, and the first of two of the same trait', () => {
    const { project, said } = after((p) => {
      ;(p.things[0] as ProjectDoc['things'][number]).traits = [
        { type: 'solid', on: true, settings: {} },
        { type: 'bouncer', on: true, settings: { speed: 'fast', wobble: 3 } },
        { type: 'chaser', on: true, settings: {} },
        { type: 'solid', on: false, settings: {} },
      ]
    })
    expect(said).toEqual(
      expect.arrayContaining([
        'repair two-movers',
        'repair two-of-a-trait',
        'repair wrong-type',
        'warn unknown-word',
      ]),
    )
    expect(project?.things[0]?.traits.map((t) => [t.type, t.on])).toEqual([
      ['solid', true],
      ['bouncer', true],
      ['chaser', false],
    ])
    expect(project?.things[0]?.traits[1]?.settings).toEqual({ speed: 200, wobble: 3 })
  })
  it('keeps the lower of two overlapping blocks, sorted', () => {
    const room = JSON.parse(read('iso-yard'))
    room.scenes[0].layers[1].tiles.blocks = [
      [5, 5, 16, 3],
      [2, 9, 0, 3],
      [5, 5, 0, 3],
      [5, 5, 32, 3],
      [99, 0, 0, 3],
    ]
    const result = validate(room)
    expect(result.ok && result.project.scenes[0]?.layers[1]?.tiles?.blocks).toEqual([
      [5, 5, 0, 3],
      [5, 5, 32, 3],
      [2, 9, 0, 3],
    ])
    expect(result.findings.map((f) => f.code).sort()).toEqual(['blocks-overlap', 'out-of-range'])
  })
  it('treats a mirror of a mirror as not drawn', () => {
    const yard = JSON.parse(read('iso-yard'))
    yard.things[0].looks[0].facings[5] = { mirrorOf: 3 }
    const result = validate(yard)
    expect(result.ok && result.project.things[0]?.looks[0]?.facings[5]).toBeNull()
    expect(result.findings.map((f) => f.code)).toEqual(['bad-mirror'])
  })
  it('does not touch the document it was given', () => {
    const project = beach()
    project.firstScene = 's_gone'
    const before = structuredClone(project)
    validate(project)
    expect(project).toEqual(before)
  })
})

describe('missing references outside rules', () => {
  it('open the project with a warning and stay in the document', () => {
    const { project, said, result } = after((p) => {
      Object.assign(p.scenes[0]?.copies[0] as object, { thing: 't_gone' })
      p.groups[0]?.things.push('t_gone')
      p.assets.length = 0
      ;(p.things[0] as ProjectDoc['things'][number]).traits.push({
        type: 'pathFollower',
        on: true,
        settings: { path: 'h_gone' },
      })
    })
    expect(result.ok).toBe(true)
    expect(new Set(said)).toEqual(new Set(['warn missing-reference']))
    expect(project?.scenes[0]?.copies[0]?.thing).toBe('t_gone')
    expect(project?.groups[0]?.things).toContain('t_gone')
  })
})

describe('unfinished rules', () => {
  const go = [act('x_a', 'copy.remove', { who: crab })]
  const hit = when('x_w', 'copy.touches', { a: bubble, b: crab })
  it.each<[string, Rule, FindingCode]>([
    ['a gap', rule('r_a', [when('x_w', 'copy.touches', { a: bubble, b: null })], go), 'gap'],
    ['nothing chosen', rule('r_a', [when('x_w', null)], go), 'gap'],
    [
      'a missing Thing',
      rule('r_a', [when('x_w', 'copy.isMoving', { who: { ref: 't_gone' } })], go),
      'missing-reference',
    ],
    [
      'a missing Thing in a formula',
      rule('r_a', [hit], [act('x_a', 'value.add', { amount: { f: '[t_gone.x]' }, value: score })]),
      'missing-reference',
    ],
    [
      'a missing Value',
      rule('r_a', [hit], [act('x_a', 'value.flip', { value: { value: 'v_gone' } })]),
      'missing-reference',
    ],
    [
      'a missing scene',
      rule('r_a', [hit], [act('x_a', 'scene.go', { scene: 's_gone' })]),
      'missing-reference',
    ],
    [
      'a bad formula',
      rule('r_a', [hit], [act('x_a', 'value.add', { amount: { f: '1 +' }, value: score })]),
      'bad-formula',
    ],
    [
      'the wrong type',
      rule('r_a', [hit], [act('x_a', 'value.add', { amount: 'ten', value: score })]),
      'bad-parameter',
    ],
    [
      'writing the wrong type',
      rule('r_a', [hit], [act('x_a', 'value.set', { value: score, to: true })]),
      'bad-parameter',
    ],
    [
      'comparing text with a number',
      rule('r_a', [when('x_w', 'value.compare', { left: 'a', op: '=', right: 1 })], go),
      'bad-parameter',
    ],
    [
      'putting text in order',
      rule('r_a', [when('x_w', 'value.compare', { left: 'a', op: '<', right: 'b' })], go),
      'bad-parameter',
    ],
    [
      'a Copy in "every"',
      rule('r_a', [when('x_w', 'time.every', { seconds: { f: '[t_crab.x]' } })], go),
      'bad-parameter',
    ],
    [
      'a Copy in the pace',
      rule('r_a', [hit], go, { pace: { kind: 'atMostEvery', seconds: { f: '[t_crab.x]' } } }),
      'bad-parameter',
    ],
    ['not on a moment', rule('r_a', [{ ...hit, not: true }], go), 'not-on-moment'],
    [
      'not on pointer.isOver',
      rule('r_a', [when('x_w', 'pointer.isOver', { who: crab }, { not: true })], go),
      'not-on-moment',
    ],
    ['otherwise with nothing above', rule('r_a', [], go, { otherwise: true }), 'otherwise-first'],
    ['an unknown word', rule('r_a', [when('x_w', 'copy.sneezes', { who: crab })], go), 'unknown-word'],
    [
      'a word this version has dropped',
      rule('r_a', [hit], [act('x_a', 'copy.push', { who: crab })]),
      'unknown-word',
    ],
    [
      'an unknown setting',
      rule(
        'r_a',
        [hit],
        [act('x_a', 'trait.set', { who: crab, trait: 'bouncer', setting: 'wobble', to: 1 })],
      ),
      'unknown-word',
    ],
    [
      'a new Copy nobody made',
      rule('r_a', [hit], [act('x_a', 'copy.stop', { who: { ref: 't_crab', as: 'new' } })]),
      'nothing-new',
    ],
    ['juice.play without juice', rule('r_a', [hit], [act('x_a', 'juice.play', { who: crab })]), 'no-juice'],
    [
      'juice on a missing Thing',
      rule(
        'r_a',
        [hit],
        [{ ...(go[0] as (typeof go)[0]), juice: { preset: 'hit', strength: 3, on: { ref: 't_gone' } } }],
      ),
      'missing-reference',
    ],
    [
      'a question without choices',
      rule('r_a', [hit], [act('x_a', 'speech.ask', { who: crab, text: 'Well?', name: 'Q' })]),
      'gap',
    ],
  ])('%s', (_, broken, code) => {
    const { result } = after(() => {}, [broken])
    expect(result.findings).toContainEqual(
      expect.objectContaining({ level: 'unfinished', code, rule: 'r_a' }),
    )
    expect(result.ok && [...result.unfinished]).toEqual(['r_a'])
  })

  it('a deleted Gate: only the rules that mention it (example 17)', () => {
    const r1 = rule(
      'r_1',
      [when('x_1', 'copy.isTouching', { a: crab, b: { ref: 't_gate' } }, { not: true })],
      [act('x_2', 'copy.remove', { who: crab })],
    )
    const r2 = rule(
      'r_2',
      [when('x_3', 'scene.starts')],
      [
        act('x_4', 'value.add', { amount: 1, value: score }),
        act('x_5', 'copy.remove', { who: { ref: 't_gate' } }),
      ],
    )
    const r3 = rule(
      'r_3',
      [when('x_6', 'scene.starts')],
      [act('x_7', 'value.add', { amount: 2, value: score })],
    )
    const { result } = after(() => {}, [r1, r2, r3])
    expect(result.ok && [...result.unfinished]).toEqual(['r_1', 'r_2'])
  })
  it('an unfinished nested rule leaves its parent alone; the fourth level is too deep', () => {
    const level = (n: number, inner?: Rule) =>
      rule(`r_${n}`, [], [act(`x_${n}`, 'copy.stop', { who: crab })], inner ? { rules: [inner] } : {})
    const { result } = after(() => {}, [level(0, level(1, level(2, level(3))))])
    expect(result.ok && [...result.unfinished]).toEqual(['r_3'])
  })
  it('ignores steps and rules that are off, gaps and all', () => {
    expect(
      codes(
        rule(
          'r_a',
          [hit, when('x_o', null, {}, { off: true })],
          [...go, act('x_b', null, {}, { off: true })],
        ),
      ),
    ).toEqual([])
    expect(codes(rule('r_a', [when('x_o', null)], go, { off: true }))).toEqual([])
  })
  it('an absent gap with a default is not a gap', () => {
    expect(codes(rule('r_a', [hit], [act('x_a', 'copy.create', { thing: 't_splash', at: crab })]))).toEqual(
      [],
    )
  })
  it('making one somewhere for as long as something is true needs a pace', () => {
    const touching = { ...hit, test: 'copy.isTouching' }
    const { said } = after(() => {}, [
      rule('r_a', [touching], [act('x_a', 'copy.createSomewhere', { thing: 't_splash' })]),
    ])
    expect(said).toEqual(['warn no-pace'])
  })
  it('so is no sound at all, but an empty gap beside it is not', () => {
    const [silent, still] = [act('x_b', 'sound.play'), act('x_c', 'music.play', { music: null })]
    const { result, said } = after(() => {}, [rule('r_a', [hit], [silent, still])])
    expect(said).toEqual(['warn no-sound', 'warn no-sound'])
    expect(result.ok && result.unfinished.size).toBe(0)
    expect(result.ok && result.findings.map(({ message, step }) => [step, message])).toEqual([
      ['x_b', 'No sound chosen yet.'],
      ['x_c', 'No music chosen yet.'],
    ])
    const gap = after(() => {}, [rule('r_a', [hit], [silent, act('x_c', 'copy.remove', { who: null })])])
    expect(gap.result.ok && [...gap.result.unfinished]).toEqual(['r_a'])
    const off = after(() => {}, [
      rule('r_a', [hit], [{ ...silent, off: true }, act('x_c', 'copy.remove', { who: crab })]),
    ])
    expect(off.said).toEqual([])
  })
  it('a missing sound is only a warning', () => {
    const quiet = act(
      'x_a',
      'copy.remove',
      { who: crab },
      { juice: { preset: 'hit', strength: 1, parts: { sound: { sound: 'a_gone', volume: 50 } } } },
    )
    const { result, said } = after(() => {}, [
      rule('r_a', [hit], [quiet, act('x_b', 'sound.play', { sound: 'a_gone' })]),
    ])
    expect(said).toEqual(['warn missing-reference', 'warn missing-reference'])
    expect(result.ok && result.unfinished.size).toBe(0)
  })
})

describe('warnings', () => {
  const near = when('x_w', 'copy.isNear', { a: bubble, b: crab })
  const add = act('x_a', 'value.add', { amount: 1, value: score })
  it.each<[string, Rule[], FindingCode]>([
    ['no pace', [rule('r_a', [near], [add])], 'no-pace'],
    [
      'juice with no pace',
      [
        rule(
          'r_a',
          [near],
          [act('x_a', 'juice.play', { who: crab }, { juice: { preset: 'hit', strength: 3 } })],
        ),
      ],
      'no-pace',
    ],
    [
      'two moments',
      [rule('r_a', [when('x_1', 'scene.starts'), when('x_2', 'pointer.pressed')], [add])],
      'two-moments',
    ],
    [
      'otherwise after picking',
      [rule('r_a', [near], []), rule('r_b', [], [], { otherwise: true })],
      'otherwise-whole-rule',
    ],
    [
      'the first of many',
      [
        rule(
          'r_a',
          [when('x_1', 'scene.starts')],
          [act('x_a', 'value.set', { value: score, to: { f: '[t_crab.x]' } })],
        ),
      ],
      'first-of-many',
    ],
    [
      'height in a flat scene',
      [rule('r_a', [when('x_1', 'scene.starts')], [act('x_a', 'copy.hop', { who: crab })])],
      'no-height-here',
    ],
    [
      'a pick that "any of" dropped',
      [
        rule(
          'r_a',
          [{ id: 'x_y', any: [[near], [when('x_z', 'scene.starts')]] }],
          [act('x_a', 'copy.remove', { who: crab })],
        ),
      ],
      'dropped-pick',
    ],
  ])('%s', (_, rules, code) => {
    expect(codes(...rules)).toContain(code)
  })
  it('a rule about something that never exists', () => {
    const { said } = after(
      (p) => {
        ;(p.scenes[0] as { copies: unknown[] }).copies = []
      },
      [rule('r_a', [near], [act('x_a', 'copy.stop', { who: crab })])],
    )
    expect(said).toEqual(['warn never-matches'])
  })
})

describe('a pick made in only some parts of "any of"', () => {
  const near = when('x_n', 'copy.touches', { a: crab, b: bubble })
  const some = { id: 'x_y', any: [[near], [when('x_z', 'scene.starts')]] }
  const all = { id: 'x_y', any: [[near], [when('x_z', 'copy.isMoving', { who: crab })]] }
  const lost = (rules: Rule[]) =>
    after(() => {}, rules).result.findings.flatMap((f) =>
      f.code === 'dropped-pick' ? [[f.rule, f.step, f.message.replace(/ Pick .*/, '')]] : [],
    )
  const own = (more: Partial<Rule>, does: Rule['do'] = []) => ({ ...rule('r_a', [some], does), ...more })
  const only = (name: string, now: string) => `Only some parts of “any of” pick ${name}, so ${now}.`

  it('is told where a "for each" uses it, once', () => {
    const each = own({ loop: { kind: 'each', of: crab } }, [act('x_a', 'copy.remove', { who: crab })])
    expect(lost([each])).toEqual([['r_a', undefined, only('Crab', 'this means every one')]])
    expect(after(() => {}, [each]).result.findings.find((f) => f.code === 'dropped-pick')?.message).toContain(
      'Pick Crab before “any of”, or in every part of it.',
    )
  })
  it('is told where a later condition starts from every one again, but not after that', () => {
    const later = {
      ...rule(
        'r_a',
        [some, when('x_b', 'copy.isMoving', { who: crab }), when('x_c', 'copy.isOnScreen', { who: crab })],
        [act('x_a', 'copy.remove', { who: crab })],
      ),
    }
    expect(lost([later])).toEqual([['r_a', 'x_b', only('Crab', 'this means every one')]])
  })
  it('is told in a second "any of", in formulas, in counts, for the nearest, and where juice lands', () => {
    const second = { id: 'x_w', any: [[when('x_v', 'copy.isMoving', { who: crab })]] }
    expect(lost([rule('r_a', [some, second], [])])).toEqual([
      ['r_a', 'x_v', only('Crab', 'this means every one')],
    ])
    const set = (to: string) => act('x_a', 'value.set', { value: score, to: { f: to } })
    expect(lost([own({}, [set('[t_crab.x]')])])).toEqual([
      ['r_a', 'x_a', only('Crab', 'this reads the first of all')],
    ])
    expect(lost([own({}, [set('picked([t_crab])')])])).toEqual([
      ['r_a', 'x_a', only('Crab', 'this counts every one')],
    ])
    expect(lost([own({}, [set('count([t_crab])')])])).toEqual([])
    const times = own({ loop: { kind: 'repeat', times: { f: 'picked([t_crab])' } } })
    expect(lost([times])).toEqual([['r_a', undefined, only('Crab', 'this counts every one')]])
    const aim = act('x_a', 'copy.pointAt', { who: { ref: 't_gull' }, target: crab })
    expect(lost([own({}, [aim])])).toEqual([['r_a', 'x_a', only('Crab', 'this means the nearest of all')]])
    const juice = { preset: 'hit', strength: 1, on: crab } as const
    const loud = { ...act('x_a', 'value.add', { value: score, amount: 1 }), juice }
    expect(lost([own({}, [loud])])).toEqual([['r_a', 'x_a', only('Crab', 'this means every one')]])
  })
  it('is told in the rules nested in it, and for a member of a Group', () => {
    const inner = rule('r_b', [], [act('x_a', 'copy.remove', { who: crab })])
    expect(lost([own({ rules: [inner] })])).toEqual([['r_b', 'x_a', only('Crab', 'this means every one')]])
    const group = {
      id: 'x_y',
      any: [[when('x_g', 'copy.isMoving', { who: { ref: 'g_baddies' } })], [when('x_z', 'scene.starts')]],
    }
    expect(lost([rule('r_a', [group], [act('x_a', 'copy.remove', { who: crab })])])).toHaveLength(1)
  })
  it('is no trouble when every part picks it, when it was picked before, or when nobody uses it', () => {
    const remove = [act('x_a', 'copy.remove', { who: crab })]
    expect(lost([rule('r_a', [all], remove)])).toEqual([])
    expect(lost([rule('r_a', [when('x_b', 'copy.isMoving', { who: crab }), some], remove)])).toEqual([])
    expect(lost([rule('r_a', [some], [act('x_a', 'scene.restart')])])).toEqual([])
    expect(lost([rule('r_a', [some], []), rule('r_b', [], remove)])).toEqual([])
    const gull = { ref: 't_gull' }
    expect(lost([rule('r_a', [some], [act('x_a', 'copy.remove', { who: gull })])])).toEqual([])
    const juice = { preset: 'hit', strength: 1, on: crab } as const
    expect(lost([rule('r_a', [some], [{ ...act('x_a', 'copy.stop', { who: gull }), juice }])])).toEqual([])
  })
  it('is one warning, not two, and none about a Thing that is missing', () => {
    const read = act('x_a', 'value.set', { value: score, to: { f: '[t_crab.x]' } })
    const said = codes(rule('r_a', [some], [read]))
    expect(said).toContain('dropped-pick')
    expect(said).not.toContain('first-of-many')
    const gone = {
      id: 'x_y',
      any: [[when('x_n', 'copy.isMoving', { who: { ref: 't_gone' } })], [when('x_z', 'always')]],
    }
    expect(lost([rule('r_a', [gone], [act('x_a', 'copy.remove', { who: { ref: 't_gone' } })])])).toEqual([])
  })
})

describe('migration', () => {
  it('runs each step in order and sets the format', () => {
    const steps = {
      1: (j: Record<string, unknown>) => ({ ...j, a: 1 }),
      2: (j: Record<string, unknown>) => ({ ...j, b: j.a }),
    }
    expect(migrate({ format: 1 }, steps, 3)).toEqual({ ok: true, from: 1, json: { format: 3, a: 1, b: 1 } })
  })
})

describe('tile cells', () => {
  it('go to base64 and back', async () => {
    await fc.assert(
      fc.property(fc.uint16Array({ maxLength: 50 }), (cells) => {
        const text = encodeCells(cells)
        expect(text).toBe(Buffer.from(cells.buffer, cells.byteOffset, cells.byteLength).toString('base64'))
        expect(decodeCells(text)).toEqual(cells)
      }),
    )
  })
  it('refuse damaged text', () => {
    for (const text of ['A', 'AAA', 'AA==', 'A*AA', '=AAA', 'AA=A'])
      expect(decodeCells(text), text).toBeNull()
  })
})

describe('fill and fading', () => {
  it('keeps the new fields, and leaves them out when absent', () => {
    const { project, said } = after((p) => {
      const scene = p.scenes[0] as ProjectDoc['scenes'][number]
      scene.fadeFor = ['player', 't_crab', 'g_baddies']
      Object.assign(scene.copies[0] as object, { fill: 40 })
      const thing = p.things[0] as ProjectDoc['things'][number]
      thing.neverFades = true
      Object.assign(thing.looks[0] as object, { fillFrom: 'left' })
    })
    expect(said).toEqual([])
    expect(project?.scenes[0]?.fadeFor).toEqual(['player', 't_crab', 'g_baddies'])
    expect(project?.scenes[0]?.copies[0]?.fill).toBe(40)
    expect(project?.things[0]?.neverFades).toBe(true)
    expect(project?.things[0]?.looks[0]?.fillFrom).toBe('left')
    expect(project?.scenes[0]?.copies[1]).not.toHaveProperty('fill')
  })
  it('knows where a picture looks, and says when that is of no use', () => {
    const faces = (to: number, facings?: number) =>
      after((p) => {
        const look = p.things[0]?.looks[0]
        if (!look) return
        look.faces = to
        if (facings) look.facings = Array.from({ length: facings }, () => look.facings[0] ?? null)
      })
    expect(faces(270).said).toEqual([])
    expect(faces(270).project?.things[0]?.looks[0]?.faces).toBe(270)
    expect(faces(270, 4).said).toEqual(['warn faces-of-many'])
    expect(faces(Number.NaN).project?.things[0]?.looks[0]?.faces).toBe(0)
  })
  it('brings fill into range', () => {
    const { project, said } = after((p) => Object.assign(p.scenes[0]?.copies[0] as object, { fill: 140 }))
    expect(said).toEqual(['repair out-of-range'])
    expect(project?.scenes[0]?.copies[0]?.fill).toBe(100)
  })
  it('warns about a missing Thing in fadeFor and keeps it; an empty list is fine', () => {
    const { project, said } = after((p) => Object.assign(p.scenes[0] as object, { fadeFor: ['t_gone'] }))
    expect(said).toEqual(['warn missing-reference'])
    expect(project?.scenes[0]?.fadeFor).toEqual(['t_gone'])
    expect(after((p) => Object.assign(p.scenes[0] as object, { fadeFor: [] })).said).toEqual([])
  })
  it('lets rules set fill to a number only', () => {
    const set = (to: number | boolean) =>
      codes(
        rule(
          'r_1',
          [when('x_1', 'scene.starts')],
          [act('x_2', 'copy.setProperty', { who: crab, property: 'fill', to })],
        ),
      )
    expect(set(50)).toEqual([])
    expect(set(true)).toEqual(['bad-parameter'])
  })
})

describe('Looks of a Group', () => {
  const baddies = { ref: 'g_baddies' }
  const named = (crabLook: string, gullLook: string) => (p: ProjectDoc) => {
    Object.assign(p.things[1]?.looks[0] as object, { name: crabLook })
    Object.assign(p.things[2]?.looks[0] as object, { name: gullLook })
  }
  const show = (look: string, who = baddies) =>
    rule('r_1', [when('x_1', 'scene.starts')], [act('x_2', 'look.show', { look, who })])
  it('match by name, in the action and both conditions', () => {
    const go = [act('x_2', 'copy.remove', { who: baddies })]
    const rules = [
      show('k_crab'),
      rule(
        'r_2',
        [when('x_3', 'look.is', { who: baddies, look: 'k_gull' })],
        go.map((a) => ({ ...a, id: 'x_4' })),
      ),
      rule(
        'r_3',
        [when('x_5', 'look.finishes', { who: baddies, look: 'k_crab' })],
        go.map((a) => ({ ...a, id: 'x_6' })),
      ),
    ]
    expect(after(named('Wave', 'Wave'), rules).said).toEqual([])
    expect(after(named('Wave', 'Fly'), rules).said).toEqual(Array(3).fill('warn look-of-one'))
  })
  it('are unfinished if nothing in the Group has one of that name, or for another Thing', () => {
    expect(after(named('Wave', 'Fly'), [show('k_shield')]).said).toEqual(['unfinished bad-parameter'])
    expect(after(named('Wave', 'Wave'), [show('k_gull', crab)]).said).toEqual(['unfinished bad-parameter'])
  })
})

describe('limits', () => {
  const look = (p: ProjectDoc) => p.things[0]?.looks[0] as object
  const step = (p: ProjectDoc) => p.scenes[0]?.rules.items[0] as Rule
  const juicy = (parts: Juice['parts']) =>
    rule(
      'r_1',
      [when('x_1', 'scene.starts')],
      [act('x_2', 'juice.play', {}, { juice: { preset: 'hit', strength: 3, ...(parts ? { parts } : {}) } })],
    )
  it.each([
    [0, 0],
    [60, 60],
    [61, 60],
    [-1, 0],
    [12.5, 12.5],
  ])('fps %d becomes %d', (given, kept) => {
    const { project, said } = after((p) => Object.assign(look(p), { fps: given }))
    expect(project?.things[0]?.looks[0]?.fps).toBe(kept)
    expect(said).toEqual(given === kept ? [] : ['repair out-of-range'])
  })
  it.each([
    [1_000_000, 1_000_000],
    [1_000_001, 1_000_000],
    [-1_000_001, -1_000_000],
    [720, 720],
  ])('an angle of %d becomes %d', (given, kept) => {
    const { project } = after((p) => Object.assign(p.scenes[0]?.copies[0] as object, { angle: given }))
    expect(project?.scenes[0]?.copies[0]?.angle).toBe(kept)
  })
  it.each([
    [
      { pixels: 12, seconds: 2 },
      { pixels: 12, seconds: 2 },
    ],
    [
      { pixels: 13, seconds: 3 },
      { pixels: 12, seconds: 2 },
    ],
    [
      { pixels: -1, seconds: -1 },
      { pixels: 0, seconds: 0 },
    ],
  ])('a shake of %j becomes %j', (shake, kept) => {
    const { project } = after(() => {}, [juicy({ shake })])
    expect(project && step(project).do[0]?.juice?.parts?.shake).toEqual(kept)
  })
  it('a formula holds 1,000 characters', () => {
    const set = (length: number) =>
      codes(
        rule(
          'r_1',
          [when('x_1', 'scene.starts')],
          [act('x_2', 'value.set', { value: score, to: { f: '1'.padStart(length) } })],
        ),
      )
    expect(set(1000)).toEqual([])
    expect(set(1001)).toEqual(['bad-formula'])
  })
  it.each(['constructor', 'prototype', '__proto__'])('no key may be called %s, however deep', (key) => {
    const text = JSON.stringify(beach()).replace(
      '"traits":[]',
      `"traits":[{"type":"solid","on":true,"settings":{"${key}":1}}]`,
    )
    const result = readProject(text)
    expect([result.ok, result.findings[0]?.code]).toEqual([false, 'unknown-field'])
    expect(result.findings[0]?.message).toContain(key)
  })
  it('warns when a scene has more Copies than can live at once', () => {
    const copies = (count: number) => (p: ProjectDoc) => {
      const [scene] = p.scenes
      const [copy] = scene?.copies ?? []
      if (scene && copy) scene.copies = Array.from({ length: count }, (_, i) => ({ ...copy, id: `c_${i}` }))
    }
    expect(after(copies(5000)).said).toEqual([])
    const { said, project } = after(copies(5001))
    expect([said, project?.scenes[0]?.copies.length]).toEqual([['warn over-limit'], 5001])
  })
  it('gives an equal id a name that is free and short enough', () => {
    const long = `c_${'x'.repeat(32)}`
    const { project } = after((p) => {
      const [copy] = p.scenes[0]?.copies ?? []
      const ids = ['c_a', 'c_a', 'c_a_2', long, long, 'c_a']
      if (copy && p.scenes[0]) p.scenes[0].copies = ids.map((id) => ({ ...copy, id }))
    })
    const ids = project?.scenes[0]?.copies.map(({ id }) => id) ?? []
    expect(ids).toEqual(['c_a', 'c_a_3', 'c_a_2', long, `c_${'x'.repeat(24)}_2`, 'c_a_4'])
    expect(ids.every((id) => isId(id, 'placement'))).toBe(true)
  })
  it.each([
    [0.1, 0.25],
    [17, 16],
    [Number.NaN, 1],
    [2, 2],
  ])('a tileset of density %d gets %d', (given, kept) => {
    const { project } = after((p) => {
      p.tilesets.push({
        id: 'u_x',
        name: 'X',
        image: 'a_all',
        view: 'flat',
        tileWidth: 32,
        tileHeight: 32,
        margin: 0,
        spacing: 0,
        tiles: [],
        density: given,
      })
    })
    expect(project?.tilesets[0]?.density).toBe(kept)
  })
  it('gives thousands of equal ids new ones without counting from the start each time', () => {
    const { project, result } = after((p) => {
      const [copy] = p.scenes[0]?.copies ?? []
      if (copy) p.scenes[0]!.copies = Array.from({ length: 20_000 }, () => ({ ...copy, id: 'c_same' }))
    })
    const ids = project?.scenes[0]?.copies.map(({ id }) => id) ?? []
    expect([new Set(ids).size, ids[1], ids.at(-1)]).toEqual([20_000, 'c_same_2', 'c_same_20000'])
    expect(result.findings.filter(({ code }) => code === 'duplicate-id')).toHaveLength(1000)
    expect(result.findings.map(({ code }) => code)).toContain('more')
  }, 2000)
})

describe('the shadow of a Thing', () => {
  const first = (p: ProjectDoc | null) => p?.things[0] as ProjectDoc['things'][number]
  it.each([true, false])('may be %s, and is kept', (shadow) => {
    const { project, said } = after((p) => Object.assign(first(p), { shadow }))
    expect([first(project).shadow, said]).toEqual([shadow, []])
  })
  it('stays absent if it is absent, and must be yes or no', () => {
    expect(first(after(() => {}).project)).not.toHaveProperty('shadow')
    expect(after((p) => Object.assign(first(p), { shadow: 'soft' })).said).toEqual(['refuse wrong-shape'])
  })
})

describe('sharp pictures and sounds of Looks', () => {
  const look = (p: ProjectDoc) => p.things[0]?.looks[0] as ProjectDoc['things'][number]['looks'][number]
  const smooth = (change: (p: ProjectDoc) => void) =>
    after((p) => {
      p.picture = 'smooth'
      p.assets.push({
        ...(p.assets[0] as ProjectDoc['assets'][number]),
        id: 'a_hum',
        kind: 'sound',
        file: `assets/${'1'.repeat(64)}.wav`,
      })
      change(p)
    })
  it.each([
    [0.25, 0.25],
    [16, 16],
    [0.2, 0.25],
    [17, 16],
    [Number.NaN, 1],
  ])('density %d becomes %d', (given, kept) => {
    const { project } = smooth((p) => Object.assign(look(p), { density: given }))
    expect(project && look(project).density).toBe(kept)
  })
  it('keeps the new fields as they are', () => {
    const sound = { sound: 'a_hum', volume: 50, plays: { kind: 'bySpeed', fullSpeed: 200 } } as const
    const { project, said } = smooth((p) => {
      Object.assign(look(p), { density: 4, sound })
      Object.assign(p.assets[0] as object, { file: `assets/${'0'.repeat(64)}.webp` })
    })
    expect(said).toEqual([])
    expect(project && look(project)).toMatchObject({ density: 4, sound })
  })
  it.each([
    [
      { kind: 'bySpeed', fullSpeed: 0 },
      { kind: 'bySpeed', fullSpeed: 1 },
    ],
    [
      { kind: 'bySpeed', fullSpeed: 1001 },
      { kind: 'bySpeed', fullSpeed: 1000 },
    ],
    [
      { kind: 'everyDistance', distance: 3 },
      { kind: 'everyDistance', distance: 4 },
    ],
    [
      { kind: 'everyDistance', distance: 1001 },
      { kind: 'everyDistance', distance: 1000 },
    ],
  ])('%j becomes %j', (plays, kept) => {
    const { project } = smooth((p) =>
      Object.assign(look(p), { sound: { sound: 'a_hum', volume: 101, plays } }),
    )
    expect(project && look(project).sound).toEqual({ sound: 'a_hum', volume: 100, plays: kept })
  })
  it('warns about a sound that is missing or is a picture, and about density that does not suit', () => {
    const plays = { kind: 'steady' }
    for (const sound of ['a_gone', 'a_all'])
      expect(smooth((p) => Object.assign(look(p), { sound: { sound, plays } })).said).toEqual([
        'warn missing-reference',
      ])
    expect(after((p) => Object.assign(look(p), { density: 4 })).said).toEqual(['warn density-in-pixels'])
    const tiles = (tileWidth: number, density?: number) => (p: ProjectDoc) => {
      p.tilesets.push({
        id: 'u_x',
        name: 'X',
        image: 'a_all',
        view: 'flat',
        tileWidth,
        tileHeight: 128,
        margin: 0,
        spacing: 0,
        tiles: [],
        ...(density ? { density } : {}),
      })
    }
    expect(smooth(tiles(128, 4)).said).toEqual([])
    expect(smooth(tiles(130, 4)).said).toEqual(['warn uneven-tiles'])
  })
  it.each([1, 4, 8, 16])('%d facings are allowed', (count) => {
    const { said } = after((p) => {
      look(p).facings = Array.from({ length: count }, () => look(p).facings[0] ?? null)
    })
    expect(said).toEqual([])
  })
  it('a new project is smooth, and valid as it is', () => {
    const made = newProject('p_new', 'New')
    const result = validate(made)
    expect([made.picture, result.findings, result.ok && result.project]).toEqual(['smooth', [], made])
  })
})

describe('hostile projects', () => {
  // Each takes some tens of milliseconds. Work that grows with the square of the size takes far longer than 5 seconds.
  it.each(Object.keys(HOSTILE))(
    '%s: quick, and few findings',
    (name) => {
      const result = validate(HOSTILE[name]?.(40_000))
      expect(result.findings.length).toBeLessThanOrEqual(1003)
      expect(Math.max(0, ...result.findings.map(({ message }) => message.length))).toBeLessThan(400)
    },
    5000,
  )
  it.each(['wrong shapes everywhere', 'wrong settings everywhere'])('%s: stops collecting errors', (name) => {
    const { issues = [] } = v.safeParse(projectSchema, HOSTILE[name]?.(20_000))
    expect(issues.length).toBeGreaterThan(50)
    expect(issues.length).toBeLessThan(200)
    const { findings } = validate(HOSTILE[name]?.(20_000))
    expect([findings.length, findings.at(-1)?.code]).toEqual([51, 'more'])
  })
  it('answers from its lookups as a plain search would', () => {
    const { result, project } = after((p) => {
      p.groups.push({
        id: 'g_all',
        name: 'All',
        things: ['t_gull', 't_crab', 't_gull', 't_gone'],
        values: [],
      })
      const [, crab] = p.things
      const [usual] = crab?.looks ?? []
      if (usual) crab?.looks.push({ ...usual, id: 'k_second', madeFor: 'isometric' })
    })
    if (!result.ok || !project) throw new Error('refused')
    // In project order, each once.
    expect(thingsIn(result.index, 'g_all').map(({ id }) => id)).toEqual(['t_crab', 't_gull'])
    // Two Looks of one name: another Thing's Look finds the first.
    expect(lookFor(result.index, 't_crab', 'k_gull')?.id).toBe('k_crab')
    expect(lookFor(result.index, 't_crab', 'k_second')?.id).toBe('k_second')
  })
  it('of two Looks with one name, a Thing shows the one a rule means', () => {
    const misfits = (look: string, first: 'both' | 'isometric', second: 'both' | 'isometric') =>
      after(
        (p) => {
          const [, crab] = p.things
          const [usual] = crab?.looks ?? []
          if (!usual) return
          usual.madeFor = first
          crab?.looks.push({ ...usual, id: 'k_second', madeFor: second })
        },
        [
          rule(
            'r_a',
            [when('x_s', 'scene.starts')],
            [act('x_a', 'look.show', { who: { ref: 'g_baddies' }, look })],
          ),
        ],
      ).said
    const wrong = ['warn look-does-not-fit']
    expect(misfits('k_crab', 'both', 'isometric')).toEqual([])
    expect(misfits('k_second', 'both', 'isometric')).toEqual(wrong)
    expect(misfits('k_second', 'isometric', 'both')).toEqual([])
    expect(misfits('k_gull', 'isometric', 'both')).toEqual(wrong)
  })
  it('two actions of which each creates one make many', () => {
    const make = (id: string) => act(id, 'copy.createAt', { thing: 't_gull', x: 0, y: 0 })
    const said = (...makes: string[]) =>
      after(
        (p) => {
          for (const scene of p.scenes) scene.copies = []
        },
        [
          rule('r_a', [when('x_s', 'scene.starts')], makes.map(make)),
          rule(
            'r_b',
            [when('x_t', 'scene.starts')],
            [act('x_v', 'value.set', { value: score, to: { f: '[t_gull.x]' } })],
          ),
        ],
      ).said
    expect(said('x_1')).toEqual([])
    expect(said('x_1', 'x_2')).toEqual(['warn first-of-many'])
  })
  it('says there is more only if there is, and gives the right places', () => {
    const wrong = (n: number) => validate({ ...beach(), paths: Array.from({ length: n }, () => 0) }).findings
    expect(wrong(50).map(({ code }) => code)).toEqual(Array(50).fill('wrong-shape'))
    expect(wrong(51).map(({ code }) => code)).toEqual([...Array(50).fill('wrong-shape'), 'more'])
    expect(wrong(2)[1]).toMatchObject({ path: ['paths', 1] })
    const { findings } = after((p) =>
      Object.assign(p.scenes[0]?.copies[2] as object, { values: { v_a: null, bad: 1 } }),
    ).result
    expect(findings.map(({ path }) => path.join('.'))).toEqual([
      'scenes.0.copies.2.values.v_a',
      'scenes.0.copies.2.values.bad',
    ])
  })
  it('knows every unfinished rule, even those it does not list', () => {
    const rules = Array.from({ length: 1500 }, (_, i) => rule(`r_${i}`, [when(`x_${i}`, null)], []))
    const { result } = after(() => {}, rules)
    expect(result.ok && result.unfinished.size).toBe(1500)
    expect(result.findings.filter(({ level }) => level === 'unfinished')).toHaveLength(1001)
  })
  it('does not run a rule with more than 500 conditions and actions, those inside it included', () => {
    const steps = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => when(`x_${from + i}`, 'always'))
    const long = (n: number) =>
      codes(
        rule('r_a', steps(0, 250), [], { rules: [rule('r_b', [{ id: 'x_any', any: [steps(250, n)] }], [])] }),
      )
    expect(long(249)).toEqual([])
    expect(long(250)).toEqual(['over-limit'])
  })
})

describe('a layer that lies on the ground', () => {
  const first = (p: ProjectDoc | null) =>
    p?.scenes[0]?.layers[0] as ProjectDoc['scenes'][number]['layers'][number]
  it.each([true, false])('may be %s, and is kept', (liesOnGround) => {
    const { project, said } = after((p) => Object.assign(first(p), { liesOnGround }))
    expect([first(project).liesOnGround, said]).toEqual([liesOnGround, []])
  })
  it('stays absent if it is absent, and must be yes or no', () => {
    expect(first(after(() => {}).project)).not.toHaveProperty('liesOnGround')
    expect(first(newProject('p_new', 'New'))).not.toHaveProperty('liesOnGround')
    expect(after((p) => Object.assign(first(p), { liesOnGround: 1 })).said).toEqual(['refuse wrong-shape'])
  })
})

describe('the assets of a project', () => {
  const spare = (changes: object) => (p: ProjectDoc) => {
    p.assets.push({ ...(p.assets[0] as ProjectDoc['assets'][number]), id: 'a_spare', ...changes })
  }
  it.each([
    [900, []],
    [901, ['refuse over-limit']],
  ])('%d of them', (count, said) => {
    const many = (p: ProjectDoc) => {
      const [first] = p.assets
      p.assets = Array.from({ length: count }, (_, i) => ({
        ...(first as ProjectDoc['assets'][number]),
        ...(i > 0 ? { id: `a_x${i}` } : {}),
      }))
    }
    expect(after(many).said).toEqual(said)
  })
  it.each([
    ['one too large to use, which does not count towards the 250 MB', { bytes: 300_000_000 }, 'over-limit'],
    ['one with a bad file name, whose size is fine', { file: 'assets/bad.png' }, 'bad-file-name'],
  ])('%s', (_, changes, code) => {
    expect(after(spare(changes)).said).toEqual([`warn ${code}`])
  })
  it('music may be the sound of a Look', () => {
    const { said } = after((p) => {
      spare({ kind: 'music', file: `assets/${'1'.repeat(64)}.mp3` })(p)
      Object.assign(p.things[0]?.looks[0] as object, {
        sound: { sound: 'a_spare', plays: { kind: 'steady' } },
      })
    })
    expect(said).toEqual([])
  })
})

describe('repairs one number or word', () => {
  const scene = (p: ProjectDoc) => p.scenes[0] as ProjectDoc['scenes'][number]
  const text = { content: 'Hi', size: 16, colour: '#ffffff', align: 'left', width: 0, height: 10 }
  it.each<[string, (p: ProjectDoc) => void, (p: ProjectDoc) => unknown, unknown, FindingCode]>([
    [
      'rounds a whole number',
      (p) => Object.assign(p.viewSize, { width: 640.6 }),
      (p) => p.viewSize.width,
      641,
      'out-of-range',
    ],
    [
      'keeps the first 32 colours of 33',
      (p) => Object.assign(p, { palette: Array(33).fill('#000000') }),
      (p) => p.palette.length,
      32,
      'too-many',
    ],
    [
      'gives words with no width the usual box',
      (p) => Object.assign(p.things[0] as object, { kind: 'text', text }),
      (p) => [p.things[0]?.text?.width, p.things[0]?.text?.height],
      [160, 32],
      'no-text-box',
    ],
    [
      'puts a Copy in a missing layer at the back',
      (p) => {
        scene(p).layers.push({ ...(scene(p).layers[0] as Layer), id: 'l_second' })
        Object.assign(scene(p).copies[0] as object, { layer: 'l_gone' })
      },
      (p) => scene(p).copies[0]?.layer,
      'l_main',
      'missing-layer',
    ],
    [
      'gives a Copy of no known size its usual one',
      (p) => Object.assign(scene(p).copies[0] as object, { size: Number.POSITIVE_INFINITY }),
      (p) => scene(p).copies[0]?.size,
      100,
      'not-finite',
    ],
    [
      'gives a scene of no known width the usual one',
      (p) => Object.assign(scene(p), { width: Number.POSITIVE_INFINITY }),
      (p) => scene(p).width,
      640,
      'not-finite',
    ],
    [
      'starts a yes/no Value at no if it held a number',
      (p) => Object.assign(p.values.find(({ id }) => id === 'v_open') as object, { start: 1 }),
      (p) => p.values.find(({ id }) => id === 'v_open')?.start,
      false,
      'wrong-type',
    ],
  ])('%s', (_, change, see, wanted, code) => {
    const { project, said } = after(change)
    expect([project && see(project), said]).toEqual([wanted, [`repair ${code}`]])
  })
  it('brings a frame that starts before its picture to the edge', () => {
    const frameOf = (p: ProjectDoc | null) => {
      const facing = p?.things[0]?.looks[0]?.facings[0]
      return facing && 'frames' in facing ? facing.frames[0] : undefined
    }
    const { project, said } = after((p) => Object.assign(frameOf(p) as object, { x: -5 }))
    expect([frameOf(project)?.x, said]).toEqual([0, ['repair out-of-range']])
  })
  it('drops a block without a tile', () => {
    const room = JSON.parse(read('iso-yard'))
    room.scenes[0].layers[1].tiles.blocks = [[0, 0, 0, 0]]
    const result = validate(room)
    expect(result.ok && result.project.scenes[0]?.layers[1]?.tiles?.blocks).toEqual([])
    expect(result.findings.map((f) => f.code)).toEqual(['out-of-range'])
  })
  it('mends the numbers of a rule: its pace, and those in its steps', () => {
    const { project, said } = after(() => {}, [
      rule(
        'r_a',
        [when('x_1', 'scene.starts')],
        [act('x_2', 'value.add', { amount: Number.POSITIVE_INFINITY, value: score })],
        { pace: { kind: 'atMostEvery', seconds: -1 } },
      ),
    ])
    expect(project && findRule(project, 'r_a')?.rule).toMatchObject({
      pace: { seconds: 0 },
      do: [{ with: { amount: 0 } }],
    })
    expect(said).toEqual(['repair not-finite', 'repair out-of-range'])
  })
})

describe('what may stand in the gaps of a rule', () => {
  const starts = when('x_1', 'scene.starts')
  const does = (word: string, gaps: Parameters<typeof act>[2]) =>
    rule('r_a', [starts], [act('x_2', word, gaps)])
  const ask = (choice1: string) => does('speech.ask', { who: crab, text: 'Well?', name: 'Q', choice1 })
  it.each<[string, Rule, FindingCode[]]>([
    ['the Look of the Thing itself', does('look.show', { who: crab, look: 'k_crab' }), []],
    ['a question with a choice', ask('Yes'), []],
    ['a question whose only choice is empty', ask(''), ['gap']],
    ['an empty name', does('timer.start', { name: '', seconds: 1 }), ['gap']],
    [
      'the Value of a Thing without saying whose',
      does('value.add', { amount: 1, value: { value: 'v_health' } }),
      ['bad-parameter'],
    ],
    ['a gap that this version does not know', does('copy.remove', { who: crab, bogus: 1 }), ['unknown-word']],
    [
      'a side between two sides',
      rule(
        'r_a',
        [when('x_1', 'copy.isOutside', { who: crab, side: 45 })],
        [act('x_2', 'copy.remove', { who: crab })],
      ),
      ['bad-parameter'],
    ],
    [
      'a number of times read from a Copy',
      rule('r_a', [starts], [], { loop: { kind: 'repeat', times: { f: '[t_crab.x]' } } }),
      [],
    ],
    [
      'a pale flash, at the greatest strength',
      rule(
        'r_a',
        [starts],
        [
          act(
            'x_2',
            'juice.play',
            { who: crab },
            { juice: { preset: 'hit', strength: 5, parts: { flash: { colour: '#ffee88', seconds: 0.1 } } } },
          ),
        ],
      ),
      [],
    ],
  ])('%s', (_, one, wanted) => {
    expect(codes(one)).toEqual(wanted)
  })
})

describe('small things about shape', () => {
  it('a scene uses the shared rules unless it says otherwise', () => {
    const { project, said } = after((p) => Reflect.deleteProperty(p.scenes[0] as object, 'useSharedRules'))
    expect([project?.scenes[0]?.useSharedRules, said]).toEqual([true, []])
  })
  it('a Copy may only start with a Look of its own Thing', () => {
    const { said } = after((p) =>
      Object.assign(p.scenes[0]?.copies[0] as object, { thing: 't_crab', look: 'k_bubble' }),
    )
    expect(said).toEqual(['warn missing-reference'])
  })
})
