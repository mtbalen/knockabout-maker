import type { Asset, Juice, ProjectDoc, Rule } from '@knockabout/model'
import { validate } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { GROUPS, madeUpInput, open } from '../../../tests/replays/scenarios.ts'
import moth from '../../model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { trimProject } from './trim.ts'

const supper = moth as unknown as ProjectDoc
const [scene] = supper.scenes as [ProjectDoc['scenes'][number]]
const eat = scene.rules.items.find(({ kind }) => kind === 'rule') as Rule
const withItems = (...items: ProjectDoc['sharedRules']['items']): ProjectDoc => ({
  ...supper,
  scenes: [{ ...scene, rules: { items: [...items, ...scene.rules.items] } }],
})
const sound = { act: 'sound.play', with: { sound: 'a_secret' } }
const extra: Asset = {
  ...{
    id: 'a_secret',
    name: 'Secret',
    kind: 'image' as const,
    file: `assets/${'0'.repeat(64)}.png`,
    bytes: 1,
  },
  ...{ author: '', sourceUrl: '', licence: 'CC0-1.0', origin: 'import' as const },
}
const juice: Juice = {
  ...{ preset: 'hit' as const, strength: 1 as const, off: true },
  parts: { sound: { sound: 'a_secret', volume: 1 } },
}

describe('the trimmed game plays the same', () => {
  // Scenarios with phases of their own test the engine, not games.
  for (const [group, scenarios] of Object.entries(GROUPS))
    test(group, async () => {
      for (const { name, project, seed, steps, phases } of scenarios) {
        const checked = validate(project)
        if (!checked.ok) throw new Error(name)
        const trimmed = trimProject(checked.project)
        const [a, b] = [await open(checked.project, phases), await open(trimmed, phases)]
        for (const each of [a, b]) each.start({ seed })
        const inputs = madeUpInput(seed, Math.min(steps, 300))
        inputs.forEach((frame, i) => {
          for (const each of [a, b]) each.step(1, frame)
          if (a.hash() !== b.hash()) throw new Error(`${name} differs at step ${i}`)
        })
      }
    }, 60_000)
})

describe('what is left out', () => {
  test('files, Things and tilesets that nothing uses', () => {
    const [crumb] = supper.things as [ProjectDoc['things'][number]]
    const [look] = crumb.looks as [(typeof crumb.looks)[number]]
    const secretLook = {
      ...look,
      facings: [{ frames: [{ image: 'a_secret', x: 0, y: 0, w: 1, h: 1 }] }],
    }
    const project = trimProject({
      ...supper,
      things: [...supper.things, { ...crumb, id: 't_secret', name: 'Secret', looks: [secretLook] }],
      groups: [{ id: 'g_secret', name: 'Secret', things: ['t_secret'], values: [] }],
      paths: [{ id: 'h_secret', name: 'Secret', points: [{ x: 0, y: 0 }] }],
      assets: [...supper.assets, extra],
      palette: ['#123456'],
    })
    expect(JSON.stringify(project)).not.toMatch(/secret|#123456/i)
    expect(project.assets).toHaveLength(supper.assets.length)
    expect(project.things).toHaveLength(supper.things.length)
  })
  test('the maker’s own notes, and what is switched off', () => {
    const off: Rule = {
      ...{ kind: 'rule', id: 'r_off', off: true, note: 'secret' },
      ...{ when: [{ id: 'x_o1', test: null, with: { a: 'secret' } }], do: [{ id: 'x_o2', ...sound }] },
      rules: [{ ...eat, id: 'r_inner', note: 'secret' }],
    }
    const other: Rule = { ...off, id: 'r_other', otherwise: true }
    const on: Rule = {
      ...eat,
      ...{ id: 'r_on', note: 'secret' },
      when: [
        ...eat.when,
        { id: 'x_c1', test: null, with: { a: 'secret' }, off: true },
        { id: 'x_c2', any: [[{ id: 'x_c3', test: null, with: { a: 'secret' }, off: true }]] },
      ],
      do: [...eat.do.map((action) => ({ ...action, juice })), { id: 'x_o3', ...sound, off: true }],
      rules: [{ ...eat, id: 'r_deep', note: 'secret' }],
    }
    const base = withItems({ kind: 'note', id: 'r_n', text: 'secret' }, on, off, other, {
      ...{ kind: 'section', id: 'r_s', name: 'Off', off: true, collapsed: true, items: [on] },
    })
    const project = trimProject({
      ...base,
      assets: [...base.assets, extra],
      sharedRules: base.scenes[0]?.rules ?? { items: [] },
      values: base.values.map((value) => ({ ...value, note: 'secret' })),
      things: base.things.map((thing) => ({ ...thing, note: 'secret' })),
      scenes: base.scenes.map((each) => ({
        ...each,
        values: each.values.map((value) => ({ ...value, note: 'secret' })),
        layers: each.layers.map((layer) => ({ ...layer, editor: { locked: true } })),
      })),
    })
    const text = JSON.stringify(project)
    expect(text).not.toMatch(/secret/i)
    expect(text).not.toMatch(/"(note|editor|collapsed)"/)
    // It keeps its place, for an "otherwise" below it.
    const items = project.scenes[0]?.rules.items
    expect(items?.map(({ id }) => id).slice(0, 4)).toEqual(['r_on', 'r_off', 'r_other', 'r_s'])
    const empty = { kind: 'rule', off: true, when: [], do: [] }
    expect(items?.[1]).toEqual({ ...empty, id: 'r_off' })
    expect(items?.[2]).toEqual({ ...empty, id: 'r_other', otherwise: true })
    expect(items?.[3]).toEqual({ kind: 'section', id: 'r_s', name: 'Off', off: true, items: [] })
  })
  test('an address on the maker’s computer', () => {
    const [first, ...rest] = supper.assets as [(typeof supper.assets)[number], ...typeof supper.assets]
    const from = (sourceUrl: string) =>
      trimProject({ ...supper, assets: [{ ...first, sourceUrl }, ...rest] }).assets[0]?.sourceUrl
    expect(from('file:///Users/ada/moth.png')).toBe('')
    expect(from('https://example.org/moth')).toBe('https://example.org/moth')
  })
})
test('what a rule names stays, though it is in no scene', () => {
  const [crumb] = supper.things as [ProjectDoc['things'][number]]
  const thing = { ...crumb, id: 't_new', name: 'New' }
  const make: Rule = { ...eat, id: 'r_make', do: [{ id: 'x_m', act: 'copy.make', with: { thing: 'g_new' } }] }
  const project = trimProject({
    ...withItems(make),
    things: [...supper.things, thing, { ...thing, id: 't_draft' }],
    groups: [{ id: 'g_new', name: 'New', things: ['t_new'], values: [] }],
  })
  expect(project.things.map(({ id }) => id)).toContain('t_new')
  expect(project.things.map(({ id }) => id)).not.toContain('t_draft')
  // Also inside a formula.
  const formula = {
    ...eat,
    id: 'r_f',
    do: [{ id: 'x_f', act: 'value.add', with: { amount: { f: '1+[t_new.x]' } } }],
  }
  expect(trimProject({ ...withItems(formula), things: [...supper.things, thing] }).things).toHaveLength(
    supper.things.length + 1,
  )
})
test('a Group that gives its Things a Value stays, though nothing names it', () => {
  const value = { id: 'v_g', name: 'Lives', type: 'number' as const, start: 3 }
  const things = ['t_crumb', 't_draft']
  const [crumb] = supper.things as [ProjectDoc['things'][number]]
  const project = trimProject({
    ...supper,
    things: [...supper.things, { ...crumb, id: 't_draft' }],
    groups: [{ id: 'g_all', name: 'All', things, values: [value] }],
  })
  expect(project.groups).toEqual([{ id: 'g_all', name: 'All', things: ['t_crumb'], values: [value] }])
})
test('an id in a field that is new to us still counts, also as a key', () => {
  const next = {
    ...supper,
    assets: [...supper.assets, extra],
    scenes: [{ ...scene, lights: { a_secret: 1 } }],
  }
  expect(trimProject(next).assets.map(({ id }) => id)).toContain('a_secret')
})
test('the project that was given is not changed', () => {
  const before = JSON.stringify(supper)
  trimProject(supper)
  expect(JSON.stringify(supper)).toBe(before)
})
