// A rule may not make a pair of traits that the editor refuses: 02 section 12, 03 section 6. The judge is checkTraits().
import type { ProjectDoc } from '@knockabout/model'
import { expect, it } from 'vitest'
import { beach } from '../../../../model/src/testing.ts'
import { setSetting, setTrait } from './change.ts'
import { createCopy } from './create.ts'
import { newGame, newWorld } from './step.ts'

function make(on: string[], kind: 'flat' | 'isometric' = 'flat') {
  const project: ProjectDoc = beach()
  const [scene] = project.scenes
  const [thing] = project.things
  if (!scene || !thing) throw new Error('no scene')
  scene.view = { kind, tile: { width: 32, height: 32 } }
  thing.traits = (['solid', 'pathFollower', 'chaser', 'screenWrap'] as const).map((type) => ({
    type,
    on: on.includes(type),
    settings: {},
  }))
  const world = newWorld(newGame(project), { seed: 1 })
  const copy = createCopy(world, thing.id, scene.layers[0]?.id ?? '', { x: 0, y: 0, height: 0 })
  if (!copy) throw new Error('no Copy')
  world.diagnostics = []
  world.running = 'r_test'
  const now = () => copy.traits.filter((trait) => trait.on).map((trait) => trait.type)
  const said = () =>
    world.diagnostics.map(({ code, severity, rule, copy: who, count }) => [code, severity, rule, who, count])
  return { world, copy, now, said }
}

it('a rule cannot switch on a trait that does not go with the others', () => {
  const { world, copy, now, said } = make(['solid', 'pathFollower'])
  const before = structuredClone(copy)
  setTrait(world, copy, 'chaser', true)
  setTrait(world, copy, 'chaser', true)
  // Its Path Follower has not made way for it either, and nothing says that a rule changed it.
  expect(copy).toEqual(before)
  expect(said()).toEqual([['traitRefused', 'warning', 'r_test', copy.serial, 2]])
  setTrait(world, copy, 'solid', false)
  setTrait(world, copy, 'chaser', true)
  expect(now()).toEqual(['chaser'])
  // Whichever comes last is the one refused.
  setTrait(world, copy, 'solid', true)
  expect(now()).toEqual(['chaser'])
})
it('nor give a trait that is on a setting that is refused', () => {
  const { world, copy, said } = make(['screenWrap'], 'isometric')
  const wrap = () => copy.traits.find((trait) => trait.type === 'screenWrap')?.settings.edge
  setSetting(world, copy, 'screenWrap', 'edge', 'view')
  expect([wrap(), copy.touched]).toEqual(['scene', []])
  expect(said()).toEqual([['traitRefused', 'warning', 'r_test', copy.serial, 1]])
  // While it is off anything may be set, and switching it on is what is refused.
  setTrait(world, copy, 'screenWrap', false)
  setSetting(world, copy, 'screenWrap', 'edge', 'view')
  setTrait(world, copy, 'screenWrap', true)
  expect([wrap(), copy.traits.some((trait) => trait.on)]).toEqual(['view', false])
  const flat = make(['screenWrap'])
  setSetting(flat.world, flat.copy, 'screenWrap', 'edge', 'view')
  expect(flat.said()).toEqual([])
})
