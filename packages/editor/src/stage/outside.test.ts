import type { ProjectDoc } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { onAnother, wentOut } from './outside.ts'

const [scene] = beach().scenes as [ProjectDoc['scenes'][number]]
const ids = scene.copies.filter(({ thing }) => thing === 't_crab').map(({ id }) => id) as [string, string]
/** The beach with its crabs moved, and their layer changed. */
const at = (place: { x?: number; y?: number }, some: readonly string[] = [ids[0]], layer: object = {}) => {
  const project = beach()
  for (const copy of project.scenes[0]?.copies ?? []) {
    if (!some.includes(copy.id)) continue
    Object.assign(copy, place)
    const own = project.scenes[0]?.layers.find(({ id }) => id === copy.layer)
    Object.assign(own ?? {}, layer)
  }
  return project
}
const said = (was: ProjectDoc, now: ProjectDoc, some: readonly string[] = [ids[0]]) =>
  wentOut(was, now, scene.id, some)

describe('a Copy that a number sends out of the scene', () => {
  test('is said, on every side', () => {
    for (const place of [{ x: 560500 }, { x: -500 }, { y: 9000 }, { y: -9000 }])
      expect(said(beach(), at(place))).toBe('Crab is outside the scene now, where nobody sees it.')
    expect(said(beach(), at({ x: 9000 }, ids), ids)).toBe(
      '2 Copies are outside the scene now, where nobody sees them.',
    )
  })
  test('and when most of it is, as when it grows at the edge', () => {
    const edge = (size: number) => {
      const project = at({ x: scene.width - 6 })
      for (const copy of project.scenes[0]?.copies ?? []) if (copy.id === ids[0]) copy.size = size
      return project
    }
    // Its middle is inside, so more than half of it shows.
    expect(said(beach(), edge(100))).toBeNull()
    const beyond = at({ x: scene.width + 2 })
    expect(said(beach(), beyond)).toBe('Most of Crab is outside the scene now, where nobody sees it.')
    expect(said(beyond, at({ x: scene.width + 4 }))).toBeNull()
    expect(said(beyond, at({ x: 9000 }))).toBe('Crab is outside the scene now, where nobody sees it.')
    expect(said(beach(), at({ x: scene.width + 2 }, ids), ids)).toBe(
      '2 Copies are mostly outside the scene now, where nobody sees them.',
    )
  })
  test('not one of which half still shows, that was outside before, or that did not change', () => {
    expect(said(beach(), at({ x: scene.width - 6 }))).toBeNull()
    expect(said(at({ x: 9000 }), at({ x: 9500 }))).toBeNull()
    expect(said(beach(), at({ x: 9000 }), [ids[1]])).toBeNull()
  })
  test('not on a layer that stays on the screen, or moves at its own pace', () => {
    for (const layer of [{ fixed: true }, { parallax: { x: 0.5, y: 1 } }])
      expect(said(beach(), at({ x: 9000 }, [ids[0]], layer))).toBeNull()
  })
})

describe('a new Copy on another one of its Thing', () => {
  const says = (place: { x: number; y: number }, more: object = {}, of = 't_crab') => {
    const project = beach()
    const [on] = project.scenes as [ProjectDoc['scenes'][number]]
    on.layers.push({ ...(on.layers[0] as (typeof on.layers)[number]), id: 'l_other' })
    const under = on.copies.find(({ id }) => id === ids[0]) as (typeof on.copies)[number]
    on.copies.push({ ...under, id: 'c_new', thing: of, x: under.x + place.x, y: under.y + place.y, ...more })
    return onAnother(project, on.id, 'c_new')
  }
  test('is said, by the names of both', () => {
    expect(says({ x: 0, y: 0 })).toBe('Crab 3 lies right on Crab 1, so you see only one.')
    expect(says({ x: 3, y: 2 })).not.toBeNull()
  })
  test('not beside it, over it, on another layer, or on another Thing', () => {
    expect(says({ x: 16, y: 0 })).toBeNull()
    expect(says({ x: 0, y: -16 })).toBeNull()
    expect(says({ x: 0, y: 0 }, { height: 32 })).toBeNull()
    expect(says({ x: 0, y: 0 }, { layer: 'l_other' })).toBeNull()
    expect(says({ x: 0, y: 0 }, {}, beach().things.find(({ id }) => id !== 't_crab')?.id)).toBeNull()
  })
})
