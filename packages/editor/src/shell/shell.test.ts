import {
  decodeCells,
  encodeCells,
  type Layer,
  newId,
  type ProjectDoc,
  type Rule,
  type TileMap,
  type TraitType,
  validate,
} from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { gridOf } from '../stage/commands.ts'
import { emptyMap, floorGrown, paintCells } from '../stage/tiles.ts'
import { TRAIT_WORDS, traitLine } from '../things/trait-words.ts'
import { changeScene } from './commands.ts'
import { fileName } from './files.ts'
import { camerasIn } from './open-project.ts'
import { readRoute, writeRoute } from './route.ts'
import { factsOf } from './sample-facts.ts'
import { inOrder } from './samples.ts'
import { newScene, start } from './starters.ts'

describe('addresses', () => {
  const [project, scene] = [newId('project', Math.random), newId('scene', Math.random)]
  test('go there and back', () => {
    for (const route of [
      { at: 'home' },
      { at: 'bench', project },
      { at: 'bench', project, scene },
      { at: 'bench', project, scene, panes: 'both' },
    ] as const)
      expect(readRoute(writeRoute(route))).toEqual(route)
  })
  test('what cannot be read is Home, or is left out', () => {
    for (const hash of ['', '#', '#/', '#/../x', '#/s_abc', '#/%00'])
      expect(readRoute(hash)).toEqual({ at: 'home' })
    expect(readRoute(`#/${project}/nonsense/sideways`)).toEqual({ at: 'bench', project })
  })
})

test('names of files leave out what a system refuses', () => {
  expect(fileName('Moth Supper')).toBe('Moth Supper')
  expect(fileName('a/b:c?')).not.toMatch(/[/:?]/)
  expect(fileName('  ')).toBe('Untitled')
})

describe('ways to start', () => {
  // The others draw pictures, which only a browser can do. The browser tests open each of them.
  test('the empty one is a good project', async () => {
    const { project } = await start('empty')
    expect(validate(JSON.parse(JSON.stringify(project)))).toMatchObject({ ok: true, findings: [] })
    expect(project.scenes.map(({ id: scene }) => scene)).toContain(project.firstScene)
  })
  test('a second one of the same name gets a number', async () => {
    const { project } = await start('empty')
    const next = await start('empty', [{ name: project.title }])
    expect(next.project.title).not.toBe(project.title)
  })
})

test('every trait has its words', async () => {
  const { project } = await start('empty')
  for (const type of Object.keys(TRAIT_WORDS) as TraitType[]) {
    expect(TRAIT_WORDS[type].about, type).toBeTruthy()
    expect(traitLine(project, { type, settings: {} }), type).not.toMatch(/undefined|NaN|\[object/)
  }
})

test('a Projectile that ends by itself says when', async () => {
  const { project } = await start('empty')
  const line = (settings: Record<string, number>) => traitLine(project, { type: 'projectile', settings })
  expect(line({ speed: 35, lifetime: 10 })).toBe('35 px/s, gone after 10 seconds')
  expect(line({ lifetime: 1 })).toBe('400 px/s, gone after 1 second')
  expect(line({ lifetime: 0 })).toBe('400 px/s, until it hits something solid or is outside')
})

test('the sample games stand in our order, small ones first, and one that we do not know comes last', () => {
  const file = (name: string) => ({ title: name, file: `samples/${name}.knock`, bytes: 1, rules: 1, by: [] })
  const given = [
    'new-one',
    'keep-them-honest',
    'cushion-hop',
    'slush-sling',
    'the-ninth-loaf',
    'six-loose-bolts',
    'sock-sort',
  ].map(file)
  expect(inOrder(given).map(({ title }) => title)).toEqual([
    ...['sock-sort', 'slush-sling', 'cushion-hop', 'six-loose-bolts'],
    ...['the-ninth-loaf', 'keep-them-honest', 'new-one'],
  ])
})

test('a card counts the rules in groups and the rules inside a rule, in every scene and in the shared ones', async () => {
  const { project } = await start('empty')
  const rule = (id: string, rules?: Rule[]) =>
    ({ kind: 'rule', id, when: [], do: [], rules }) as unknown as Rule
  const items = [
    rule('a', [rule('b', [rule('c')])]),
    { kind: 'section', id: 's', title: 'Group', items: [rule('d')] },
  ]
  const [scene] = project.scenes
  if (!scene) throw new Error('no scene')
  const full = {
    ...{ ...project, sharedRules: { items: [rule('e')] } },
    scenes: [
      { ...scene, rules: { items } },
      { ...scene, rules: { items: [rule('f')] } },
    ],
  } as unknown as ProjectDoc
  expect(factsOf(full, 'x.knock', 1).rules).toBe(6)
})

test('cameras that were stored are read back, and damaged ones are left out', () => {
  const good = { zoom: 0.02, x: -5, y: 7 }
  const bad = {
    b: { zoom: 0, x: 1, y: 1 },
    c: { zoom: 9, x: 1, y: 1 },
    d: null,
    e: { zoom: 1, x: '1', y: 1 },
  }
  expect(camerasIn(JSON.stringify({ a: good, ...bad }))).toEqual({ a: good })
  for (const nothing of [undefined, 4, '', '{', '[]', 'null']) expect(camerasIn(nothing)).toEqual({})
})

test('a scene that grows takes its floor with it, in the same step, and leaves what is no floor', () => {
  const small = { width: 640, height: 352 }
  for (const kind of ['flat', 'isometric'] as const) {
    const scene = newScene('One', kind, small)
    const grid = gridOf(scene)
    const full = floorGrown(
      { ...emptyMap('u_yard', { columns: 1, rows: 1 }), cells: encodeCells(new Uint16Array([3])) },
      { columns: 1, rows: 1 },
      grid,
    )
    const [main, ...others] = scene.layers as [Layer, ...Layer[]]
    const project = (tiles: TileMap) =>
      ({
        ...{ viewSize: small, things: [] },
        scenes: [{ ...scene, layers: [{ ...main, tiles }, ...others] }],
      }) as unknown as ProjectDoc
    const size = { id: scene.id, what: 'size', set: { width: 1920 } }
    const tilesOf = ({ scenes }: ProjectDoc) => scenes[0]?.layers[0]?.tiles
    const grown = tilesOf(changeScene.run(project(full), size))
    expect(grown?.columns, kind).toBe(60)
    expect(new Set(decodeCells(grown?.cells ?? '')), kind).toEqual(new Set([3]))
    const part = paintCells(full, [[4, 4, 0]])
    expect(tilesOf(changeScene.run(project(part), size)), kind).toBe(part)
    // Another colour, and a smaller scene, are no reason to touch it.
    for (const set of [{ background: '#ffffff' }, { width: 320 }])
      expect(tilesOf(changeScene.run(project(full), { ...size, set })), kind).toBe(full)
  }
})
