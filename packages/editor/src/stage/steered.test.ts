import type { ProjectDoc, Scene, Thing } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { newProject } from '../../../model/src/new-project.ts'
import { beach } from '../../../model/src/testing.ts'
import { changeScene } from '../shell/commands.ts'
import { followsNow, isSteered } from './steered.ts'
import { followedIn } from './view-start.ts'

const picture = beach().things.find(({ kind }) => kind === 'picture') as Thing
const walks = (settings: object = {}): Thing['traits'][number] => ({
  ...{ type: 'topDownMover', on: true },
  settings: settings as Thing['traits'][number]['settings'],
})
const thing = (id: string, traits: Thing['traits']): Thing => ({ ...picture, id, name: id.slice(2), traits })
type Change = (project: ProjectDoc, scene: Scene) => void
/** A scene as large as the view, with a Crab that walks in the middle. */
function made(change: Change = () => {}) {
  const project = structuredClone(newProject('p_a', 'A'))
  const [scene] = project.scenes as [Scene]
  project.things = [thing('t_Crab', [walks()])]
  const layer = scene.layers.find(({ fixed }) => !fixed)?.id as string
  scene.copies = [{ id: 'c_1', thing: 't_Crab', layer, x: 320, y: 180 }]
  change(project, scene)
  return project
}
const widen = (project: ProjectDoc, set: object = { width: 1600 }) => {
  const next = changeScene.run(project, { id: project.scenes[0]?.id as string, what: 'size', set })
  return { next, names: followedIn(next, next.scenes[0] as Scene).map(({ thing }) => thing.name) }
}

describe('a scene that grows beyond the view', () => {
  test('lets the view follow the one that the player steers, and says so', () => {
    const project = made()
    const { next, names } = widen(project)
    expect(names).toEqual(['Crab'])
    const id = next.scenes[0]?.id as string
    expect(followsNow(project, next, id)).toMatch(/the view follows Crab\.$/)
    expect(followsNow(next, widen(next, { width: 2000 }).next, id)).toBeNull()
  })
  test('one that still fits, or has another change, does not', () => {
    expect(widen(made(), { width: 600 }).names).toEqual([])
    expect(widen(made(), { background: '#000000' }).names).toEqual([])
  })
  const other: Change = (project, scene) => {
    project.things.push(thing('t_Dog', [walks({ controlledBy: 'player2' })]))
    scene.copies.push({ ...(scene.copies[0] as Scene['copies'][number]), id: 'c_2', thing: 't_Dog' })
  }
  test.each<[string, Change]>([
    ['somebody has moved its start', (_, scene) => Object.assign(scene.cameraStart, { x: 100 })],
    [
      'somebody has said that it follows nobody',
      ({ things }) => things[0]?.traits.push({ type: 'cameraTarget', on: false, settings: {} }),
    ],
    ['there are two whom players steer', other],
    [
      'nobody is steered',
      ({ things }) => Object.assign(things[0]?.traits[0]?.settings as object, { controlledBy: 'rules' }),
    ],
    [
      'it was larger than the view before',
      (_, scene) => Object.assign(scene, { width: 700, cameraStart: { x: 350, y: 180 } }),
    ],
    [
      'the same Thing is in another long scene, whose view rests',
      (project, scene) => project.scenes.push({ ...structuredClone(scene), id: 's_long', width: 3000 }),
    ],
  ])('leaves the view alone when %s', (_, change) => {
    const project = made(change)
    const { next, names } = widen(project)
    expect(names).toEqual([])
    expect(next.things).toBe(project.things)
  })
  test('one Copy may be steered otherwise than its Thing', () => {
    const [crab] = made().things as [Thing]
    const copy = made().scenes[0]?.copies[0] as Scene['copies'][number]
    expect(isSteered(crab, copy)).toBe(true)
    expect(isSteered(crab, { ...copy, traits: { topDownMover: { on: false } } })).toBe(false)
    expect(
      isSteered(crab, { ...copy, traits: { topDownMover: { settings: { controlledBy: 'rules' } } } }),
    ).toBe(false)
  })
})
