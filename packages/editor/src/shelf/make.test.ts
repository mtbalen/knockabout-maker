// What a piece of the library becomes in a game, with our own built library, as a game gets it.
import { readFileSync } from 'node:fs'
import { type Look, type ProjectDoc, type Scene, type Thing, validate } from '@knockabout/model'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { creditsOf } from '../../../exporter/src/credits.ts'
import { beach } from '../../../model/src/testing.ts'
import { drawingFor } from '../../../runtime/src/sim/core/geometry.ts'
import type { Library, SetContents } from './library.ts'
import { assetOfHeard, backdropParts, bringFile, mend, type Placed, thingOf, tilesetOf } from './make.ts'
import { walkingRules } from './use.ts'

const built = new URL('../../../../shelf/built/', import.meta.url)
const library = JSON.parse(readFileSync(new URL('now/library.json', built), 'utf8')) as Library
const contents = (set: string) =>
  JSON.parse(readFileSync(new URL(`sets/${set}.json`, built), 'utf8')) as SetContents
const { sources } = library
const itemOf = (set: string, id: string) =>
  contents(set).items.find((item) => item.id === id) as Placed & { thing: Thing }

/** The site, and a store of files that a game has. */
let isOnline = true
const kept = new Map<string, Uint8Array<ArrayBuffer>>()
const session = {
  addAsset: async (bytes: Uint8Array<ArrayBuffer>, sha = '') => {
    kept.set(sha, bytes)
    return sha
  },
  asset: async (sha: string) => kept.get(sha) ?? null,
} as unknown as Parameters<typeof mend>[1]
beforeEach(() => {
  isOnline = true
  kept.clear()
  vi.stubGlobal('document', { baseURI: 'https://game.test/' })
  vi.stubGlobal('fetch', async (url: string) => {
    if (!isOnline) throw new TypeError('no internet')
    const [, path = ''] = url.split('/shelf/')
    return new Response(readFileSync(new URL(path, built)))
  })
})
afterEach(() => vi.unstubAllGlobals())
const around = (project = { ...beach(), picture: 'smooth' as const }) => ({
  ...{ project, scene: project.scenes[0] as Scene, sources, session },
})
/** What the model says against the game once these are in it. */
const wrongIn = (project: ProjectDoc, more: Partial<ProjectDoc>) => {
  const known = validate(project).findings.length
  const all = Object.entries(more).map(([key, list]) => [
    key,
    [...(project[key as 'things'] as unknown[]), ...(list as unknown[])],
  ])
  return validate({ ...project, ...Object.fromEntries(all) }).findings.slice(known)
}

test('a picture becomes a whole Thing: its files are stored, and it says who made it', async () => {
  const here = around()
  const { thing, assets, controls } = await thingOf(itemOf('castle-side', 'castle-side-goblin'), here)
  expect(wrongIn(here.project, { things: [thing], assets, controls })).toEqual([])
  expect(thing.name).toBe('Goblin')
  for (const { file } of assets) expect(kept.has(file.replace(/^assets\/|\.\w+$/g, ''))).toBe(true)
  // It is in the credits of an exported game without anybody writing them, and says truthfully how it was made.
  const { people } = creditsOf({ ...here.project, assets })
  expect(people.map(({ name }) => name)).toEqual(['Knockabout (made with AI)'])
  expect(people[0]?.credits[0]?.licence).toContain('CC0')
  expect(creditsOf({ ...here.project, assets }, { hideFree: true }).people).toEqual([])
})
test('the same picture twice: two Things with names of their own, and one file', async () => {
  const here = around()
  const item = itemOf('castle-side', 'castle-side-coin')
  const one = await thingOf(item, here)
  const project = {
    ...here.project,
    things: [...here.project.things, one.thing],
    assets: [...here.project.assets, ...one.assets],
  }
  const two = await thingOf(item, around(project))
  expect(two.thing.id).not.toBe(one.thing.id)
  expect(two.thing.name).not.toBe(one.thing.name)
  expect(two.assets.map(({ id }) => id)).toEqual(one.assets.map(({ id }) => id))
})
test('one tile fills one square of the ground, from the side and in isometric scenes', async () => {
  const item = itemOf('castle-side', 'castle-side-coin')
  const image = item.files[0]?.id as string
  for (const [kind, across] of [
    ['flat', 32],
    ['isometric', 64],
  ] as const) {
    const here = around()
    here.scene = { ...here.scene, view: { kind, tile: { width: 32, height: 32 } } }
    const tiles = [{ id: 1, name: 'Floor', shape: 'full' }]
    const tileset = {
      ...{ id: 'x', name: 'Floor', image, margin: 0, spacing: 0 },
      tileWidth: 128,
      tileHeight: 128,
    }
    const made = await tilesetOf({ ...item, tileset: { ...tileset, columns: 1, tiles } } as never, here)
    expect(made.tileset.tileWidth / (made.tileset.density ?? 1)).toBe(across)
    expect(made.tileset.image).toBe(made.asset.id)
  }
})
test('a backdrop is a Thing with a Look for each layer, which nothing can bump into', async () => {
  const here = around()
  const item = itemOf('castle-side', 'castle-side-coin')
  const image = item.files[0]?.id as string
  const backdrop = {
    colour: '#112233',
    layers: [0, 0.5].map((follows) => ({ image, follows })),
  }
  const made = await backdropParts({ ...item, backdrop } as never, here)
  expect(made.layers.map(({ parallax }) => parallax)).toEqual([
    { x: 0, y: 0 },
    { x: 0.5, y: 0 },
  ])
  const above = await backdropParts({ ...item, view: 'top', backdrop } as never, around())
  expect(above.layers[1]?.parallax).toEqual({ x: 0.5, y: 0.5 })
  expect(made.thing.looks.map(({ shape }) => shape.kind)).toEqual(['none', 'none'])
  expect(wrongIn(here.project, { things: [made.thing], assets: made.assets })).toEqual([])
})
test('a file that the game has needs no internet, and one that never came is fetched later', async () => {
  const [one, two] = library.music
  if (!one || !two) throw new Error('There is no music')
  // Not fetched before in this visit: only the game has it.
  kept.set(one.file.sha, new Uint8Array(9))
  isOnline = false
  await bringFile(one.file, session)
  await expect(bringFile(two.file, session)).rejects.toThrow()
  const asset = assetOfHeard(two, { sources, assets: [] })
  await mend([asset], session)
  expect(kept.size).toBe(1)
  isOnline = true
  await mend([asset], session)
  expect(kept.has(two.file.sha)).toBe(true)
})
test('a file that is not what the list says does not come into a game', async () => {
  const file = library.music[2]?.file as (typeof library.music)[number]['file']
  vi.stubGlobal('fetch', async () => new Response('A page of a café that wants a password'))
  await expect(bringFile(file, session)).rejects.toThrow('not what the list says')
  expect(kept.size).toBe(0)
})

test('from the side, whoever walks or drives has a way to look to the left, and moves its legs or wheels', async () => {
  for (const [set, id] of [
    ['castle-side', 'castle-side-goblin'],
    ['vehicles-side', 'vehicles-side-car-red'],
  ] as const) {
    const { thing } = await thingOf(itemOf(set, id), around())
    expect(drawingFor(thing.looks[0] as Look, 180)?.mirrored, id).toBe(true)
    expect(drawingFor(thing.looks[0] as Look, 0)?.mirrored, id).toBe(false)
    expect(walkingRules(thing), id).toBeDefined()
  }
})
