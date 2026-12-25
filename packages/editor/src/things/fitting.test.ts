import { type ProjectDoc, type Scene, type Thing, TRAIT_TYPES } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { emptyMap, paintCells } from '../stage/tiles.ts'
import { aimlessIn, firstTraits, hasGround, isAimless, onlyHero, suits } from './fitting.ts'

/** One picture Thing without traits, in a flat scene without tiles, with others placed beside it. */
function scene(others: readonly { trait: string; on?: boolean; placed?: boolean }[] = []) {
  const project = beach()
  const [place] = project.scenes as [Scene]
  const picture = project.things.find(({ kind }) => kind === 'picture') as Thing
  const thing: Thing = { ...picture, id: 't_new', name: 'New', traits: [] }
  const made = others.map(({ trait, on = true }, i) => ({
    ...picture,
    ...{ id: `t_${i}`, name: `Other ${i}`, traits: [{ type: trait, on, settings: {} }] },
  })) as Thing[]
  const copies = others.flatMap(({ placed = true }, i) =>
    placed ? [{ id: `c_${i}`, thing: `t_${i}`, layer: place.layers[0]?.id as string, x: 0, y: 0 }] : [],
  )
  const at: Scene = {
    ...place,
    copies,
    layers: place.layers.map(({ tiles: _, ...layer }) => layer),
  }
  const now: ProjectDoc = { ...project, things: [thing, ...made], scenes: [at] }
  return { project: now, at, thing }
}
const first = (others?: Parameters<typeof scene>[0]) => {
  const { project, at, thing } = scene(others)
  return firstTraits(project, at, thing)[0]?.type
}

describe('which traits suit a scene', () => {
  test('with nothing firm in it, somebody walks and does not fall', () => {
    expect(first()).toBe('topDownMover')
    const { project, at, thing } = scene()
    expect(TRAIT_TYPES.filter((type) => !suits(type, project, at, thing))).toEqual([
      'platformWalker',
      'oneWayLedge',
    ])
  })
  test('ground to stand on makes it side-on, unless another walks from above', () => {
    expect(first([{ trait: 'solid' }])).toBe('platformWalker')
    expect(first([{ trait: 'solid' }, { trait: 'topDownMover' }])).toBe('topDownMover')
    expect(first([{ trait: 'platformWalker' }])).toBe('platformWalker')
  })
  test('what is switched off, or not placed, does not count', () => {
    expect(first([{ trait: 'solid', on: false }])).toBe('topDownMover')
    expect(first([{ trait: 'solid', placed: false }])).toBe('topDownMover')
  })
  test('who moves by itself walks to and fro where there is ground, and does not fly', () => {
    const itself = (others?: Parameters<typeof scene>[0]) => {
      const { project, at, thing } = scene(others)
      const { type, settings } = firstTraits(project, at, thing).find(({ id }) => id === 'itself') ?? {}
      return { type, settings }
    }
    expect(itself([{ trait: 'solid' }])).toEqual({
      ...{ type: 'platformWalker', settings: { controlledBy: 'patrol' } },
    })
    expect(itself()).toEqual({ type: 'bouncer', settings: undefined })
  })
  test('a Solid Thing is not its own ground', () => {
    const { project, at, thing } = scene([{ trait: 'solid' }])
    const [other] = project.things.filter(({ id }) => id === 't_0') as [Thing]
    expect([hasGround(project, at, thing), hasGround(project, at, other)]).toEqual([true, false])
  })
  test('firm tiles are ground, and open ones are not', () => {
    const { project, at, thing } = scene()
    const [layer] = at.layers as [Scene['layers'][number]]
    const tiles = paintCells(emptyMap('k_set', { columns: 4, rows: 4 }), [[1, 3, 1]])
    const all: Scene = { ...at, layers: [{ ...layer, tiles }] }
    const size = { tileWidth: 32, tileHeight: 32, margin: 0, spacing: 0 }
    const made = (shape: 'full' | 'ledge' | 'open'): ProjectDoc => ({
      ...project,
      tilesets: [
        {
          ...{ id: 'k_set', name: 'Set', image: 'a_none', view: 'flat', ...size },
          tiles: [
            { shape, height: 8 },
            // In the set, but not in the scene.
            { shape: 'full', height: 8 },
          ],
        },
      ],
    })
    expect(hasGround(made('full'), all, thing)).toBe(true)
    expect(hasGround(made('ledge'), all, thing)).toBe(true)
    expect(hasGround(made('open'), all, thing)).toBe(false)
  })
  test('an isometric scene has walkers only, and words get no first traits', () => {
    const { project, at, thing } = scene([{ trait: 'solid' }])
    const isometric: Scene = { ...at, view: { ...at.view, kind: 'isometric' } }
    expect(firstTraits(project, isometric, thing)[0]?.type).toBe('topDownMover')
    expect(suits('platformWalker', project, isometric, thing)).toBe(false)
    expect(firstTraits(project, at, { ...thing, kind: 'text' })).toEqual([])
  })
})

describe('a Chaser', () => {
  const chaser = (target?: string, on = true) => ({
    ...{ type: 'chaser' as const, on },
    settings: (target === undefined ? {} : { target }) as Thing['traits'][number]['settings'],
  })
  test('without a target, or with one that was deleted, stands still, and that can be told', () => {
    const { project, at, thing } = scene([{ trait: 'topDownMover' }])
    const bat = (...traits: Thing['traits']): Thing => ({ ...thing, traits })
    expect(isAimless(project, bat(chaser()))).toBe(true)
    expect(isAimless(project, bat(chaser('t_gone')))).toBe(true)
    expect(isAimless(project, bat(chaser('t_0')))).toBe(false)
    expect(isAimless(project, bat(chaser(undefined, false)))).toBe(false)
    expect(isAimless(project, bat())).toBe(false)
    const idle = { ...project, things: [...project.things, { ...bat(chaser()), id: 't_bat' }] }
    // Only one that is placed matters.
    expect(aimlessIn(idle, at)).toBeNull()
    const [copy] = at.copies as [Scene['copies'][number]]
    expect(aimlessIn(idle, { ...at, copies: [...at.copies, { ...copy, thing: 't_bat' }] })?.id).toBe('t_bat')
  })
  test('is offered the one that the player steers, if there is just one, and never itself', () => {
    const one = scene([{ trait: 'topDownMover' }, { trait: 'solid' }])
    expect(onlyHero(one.project, one.at)?.id).toBe('t_0')
    expect(
      onlyHero(
        one.project,
        one.at,
        one.project.things.find(({ id }) => id === 't_0'),
      ),
    ).toBeNull()
    const two = scene([{ trait: 'topDownMover' }, { trait: 'platformWalker' }])
    expect(onlyHero(two.project, two.at)).toBeNull()
  })
})
