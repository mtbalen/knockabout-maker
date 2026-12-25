import type { ProjectDoc, Section } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { walkRules } from '../looks/walk-rules.ts'
import { createBench } from '../state/index.ts'
import {
  addTrait,
  changeValue,
  deleteThing,
  deleteValue,
  removeTrait,
  setCopyTrait,
  setCopyValue,
  setTrait,
  switchTrait,
  THINGS_COMMANDS,
} from './commands.ts'
import { controlsFor, missingControls } from './controls.ts'
import { inkOn, inkOver } from './ink.ts'
import { ruleCounts, rulesAbout } from './rules-about.ts'

const open = (project = beach()) => createBench({ project, commands: { things: THINGS_COMMANDS } }).project
const crab = (project: ProjectDoc) => project.things.find(({ id }) => id === 't_crab')!
const copies = { scene: 's_beach', ids: ['c_1', 'c_2'] }

describe('traits', () => {
  test('one movement trait is on at a time: the first added, unless another is chosen', () => {
    const project = open()
    const on = () =>
      crab(project.get().project)
        .traits.filter((trait) => trait.on)
        .map(({ type }) => type)
    project.run(addTrait, { id: 't_crab', type: 'bouncer' })
    project.run(addTrait, { id: 't_crab', type: 'chaser' })
    project.run(addTrait, { id: 't_crab', type: 'screenWrap' })
    expect(on()).toEqual(['bouncer', 'screenWrap'])
    project.run(switchTrait, { id: 't_crab', type: 'chaser', on: true })
    expect(on()).toEqual(['chaser', 'screenWrap'])
    project.run(switchTrait, { id: 't_crab', type: 'chaser', on: false })
    expect(on()).toEqual(['screenWrap'])
    expect(project.run(addTrait, { id: 't_crab', type: 'chaser' })).toBe('unchanged')
    project.run(addTrait, { id: 't_crab', type: 'car', use: true })
    expect(on()).toEqual(['screenWrap', 'car'])
  })
  test('whoever adds a trait gets our gentle start, unless they say otherwise', () => {
    const project = beach()
    const added = (type: 'bouncer' | 'projectile' | 'chaser', settings?: Record<string, number>) => {
      const after = addTrait.run(project, { id: 't_crab', type, ...(settings ? { settings } : {}) })
      return crab(after).traits.find((trait) => trait.type === type)?.settings
    }
    // Upwards, and not too fast to follow.
    expect(added('bouncer')).toEqual({ speed: 130, startAngle: -45 })
    // For ever: it is removed outside the scene, and an enemy must not end while one aims at it.
    expect(added('projectile')).toEqual({ lifetime: 0 })
    expect(added('projectile', { lifetime: 2 })).toEqual({ lifetime: 2 })
    // From wherever it stands.
    expect(added('chaser')).toEqual({ range: 0 })
  })
  test('the usual setting is not written', () => {
    const project = open()
    project.run(addTrait, { id: 't_crab', type: 'bouncer' })
    const args = { id: 't_crab', type: 'bouncer', key: 'speed' } as const
    project.run(setTrait, { ...args, value: 90 })
    expect(crab(project.get().project).traits[0]!.settings).toEqual({ speed: 90, startAngle: -45 })
    project.run(setTrait, { ...args, value: 200 })
    expect(crab(project.get().project).traits[0]!.settings).toEqual({ startAngle: -45 })
  })
  test('some Copies may differ, and be put back', () => {
    const project = open()
    const before = project.get().project
    project.run(addTrait, { id: 't_crab', type: 'bouncer' })
    project.run(setCopyTrait, { ...copies, type: 'bouncer', key: 'speed', value: 90 })
    project.run(setCopyTrait, { ...copies, type: 'bouncer', on: false })
    expect(project.get().project.scenes[0]!.copies[2]!.traits).toEqual({
      bouncer: { on: false, settings: { speed: 90 } },
    })
    project.run(setCopyTrait, { ...copies, type: 'bouncer', on: undefined })
    project.run(setCopyTrait, { ...copies, type: 'bouncer', key: 'speed', value: undefined })
    expect(project.get().project.scenes).toEqual(before.scenes)
    project.run(setCopyTrait, { ...copies, type: 'bouncer', on: false })
    project.run(removeTrait, { id: 't_crab', type: 'bouncer' })
    expect(project.get().project.scenes).toEqual(before.scenes)
  })
  test('a player who has no controls gets them', () => {
    const project = beach() // It has Fire, which is player 1's action 1.
    const made = controlsFor(project, 'topDownMover', undefined, () => 0.5)
    expect(made.map(({ role }) => role)).toEqual(['left', 'right', 'up', 'down', 'action2', 'pause'])
    expect(controlsFor(project, 'topDownMover', 'rules', () => 0)).toEqual([])
    expect(controlsFor(project, 'bouncer', undefined, () => 0)).toEqual([])
    const both = [...missingControls(project, 1, () => 0), ...missingControls(project, 2, () => 0)]
    const keys = both.flatMap((control) => control.keys)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('Things and Values', () => {
  test('deleting a Thing takes its Copies and its place in Groups', () => {
    const project = open()
    project.run(deleteThing, { id: 't_crab' })
    const now = project.get().project
    expect(now.scenes[0]!.copies.map(({ thing }) => thing)).not.toContain('t_crab')
    expect(now.groups[0]!.things).toEqual(['t_gull'])
    project.undo()
    expect(project.get().project.scenes[0]!.copies).toHaveLength(6)
  })
  describe('the walk that came with a Thing', () => {
    type Rows = ProjectDoc['sharedRules']['items']
    /** The Crab with its walk, after a rule of the maker's, and then without the Crab. */
    const left = (change: (section: Section, rows: Rows) => void = () => {}, shared = false) => {
      const start = structuredClone(beach())
      const rows = shared ? start.sharedRules.items : start.scenes[0]!.rules.items
      const before = rows.length
      const section = walkRules({ id: 't_crab', name: 'Crab' }, { id: 'k_a' }, 'k_b')
      rows.push(section)
      change(section, rows)
      const project = open(start)
      project.run(deleteThing, { id: 't_crab' })
      const now = project.get().project
      return (shared ? now.sharedRules : now.scenes[0]!.rules).items.length - before
    }
    test('goes with it, in a scene or among the shared rules, and Undo brings it back', () => {
      expect([left(), left(undefined, true)]).toEqual([0, 0])
      const start = structuredClone(beach())
      start.sharedRules.items.push(walkRules({ id: 't_crab', name: 'Crab' }, { id: 'k_a' }, 'k_b'))
      const project = open(start)
      project.run(deleteThing, { id: 't_crab' })
      project.undo()
      expect(project.get().project).toEqual(start)
    })
    test('also when the Thing had another name then', () => {
      expect(
        left((section) =>
          Object.assign(section, walkRules({ id: 't_crab', name: 'Old Jo walks' }, { id: 'k_a' }, 'k_b')),
        ),
      ).toBe(0)
    })
    test('stays as soon as somebody has changed anything in it, and so does that of another', () => {
      const changes: ((section: Section) => void)[] = [
        (section) => Object.assign(section, { name: 'Legs' }),
        (section) => Object.assign(section, { name: 'Crab' }),
        (section) => Object.assign(section.items[0]!, { text: 'My own words' }),
        (section) => Object.assign(section, { off: true }),
        (section) => Object.assign(section.items[1]!, { off: true }),
        (section) => Object.assign(section.items[2]!, { note: 'Mine' }),
        (section) => section.items.push(structuredClone(section.items[1]!)),
        (section) => section.items.pop(),
        (section) => section.items.reverse(),
        (section) => Object.assign(section, walkRules({ id: 't_gull', name: 'Gull' }, { id: 'k_a' }, 'k_b')),
      ]
      expect(changes.map((change) => left(change))).toEqual(changes.map(() => 1))
    })
  })
  test('a Copy keeps its own Value until the Value goes or changes its type', () => {
    const project = open()
    const own = () => project.get().project.scenes[0]!.copies[1]!.values
    const of = { thing: 't_crab' }
    project.run(setCopyValue, { ...copies, value: 'v_health', start: 9 })
    expect(own()).toEqual({ v_health: 9 })
    project.run(changeValue, { of, id: 'v_health', set: { type: 'text', start: '' } })
    expect(own()).toBeUndefined()
    project.undo()
    project.run(deleteValue, { of, id: 'v_health' })
    expect(own()).toBeUndefined()
    project.undo()
    project.run(setCopyValue, { ...copies, value: 'v_health', start: undefined })
    expect(own()).toBeUndefined()
  })
})

test('new words read on the background, dark or light', () => {
  const light = (colour: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
  }
  for (let n = 0; n < 4096; n++) {
    const background = `#${[n >> 8, (n >> 4) & 15, n & 15].map((d) => d.toString(16).repeat(2)).join('')}`
    const [a, b] = [light(background), light(inkOn(background))]
    // No background is harder than this for the better of the two.
    expect(Math.max(a, b) / Math.min(a, b), background).toBeGreaterThan(3.8)
  }
  expect(inkOn('#cfe3ea')).toBe('#1d2b2a')
  expect(inkOn('#31273f')).toBe('#ffffff')
})

test('words over a picture can be read where it is worst', () => {
  const over = (...parts: [colour: number[], pixels: number][]) =>
    inkOver(
      parts.flatMap(([colour, pixels]) => Array.from({ length: pixels }, () => [...colour, 255]).flat()),
    )
  const [grass, night, white] = [
    [122, 168, 90],
    [20, 24, 40],
    [255, 255, 255],
  ]
  expect(over([grass, 100])).toBe('#1d2b2a')
  expect(over([night, 100])).toBe('#ffffff')
  // A star in the night sky, and a night sky with a large moon in it.
  expect(over([night, 95], [white, 5])).toBe('#ffffff')
  expect(over([white, 60], [grass, 40])).toBe('#1d2b2a')
  expect(inkOver([0, 0, 0, 0])).toBeNull()
})

test('rules are counted as the Rulebook does: through Groups, and other scenes apart', () => {
  const project = structuredClone(beach())
  const [scene] = project.scenes as [ProjectDoc['scenes'][number]]
  const ruleOn = (id: string, ref: string) => ({
    ...{ kind: 'rule' as const, id, when: [], loop: { kind: 'each' as const, of: { ref } } },
    do: [],
  })
  project.groups = [{ id: 'g_shore', name: 'Shore', things: ['t_crab'], values: [] }]
  project.sharedRules = { items: [ruleOn('r_s', 'g_shore')] }
  scene.useSharedRules = true
  scene.rules = { items: [ruleOn('r_a', 't_crab'), ruleOn('r_b', 'g_shore')] }
  const other = { ...structuredClone(scene), id: 's_other', copies: [], useSharedRules: false }
  other.rules = { items: [ruleOn('r_c', 'g_shore')] }
  project.scenes = [scene, other]
  const { index } = open(project).get().checked
  expect(ruleCounts(index, scene.id, 't_crab')).toEqual({ here: 3, elsewhere: 1 })
  expect(ruleCounts(index, 's_other', 't_crab')).toEqual({ here: 1, elsewhere: 2 })
  expect(rulesAbout(project, 't_crab')).toBe(1)
})
