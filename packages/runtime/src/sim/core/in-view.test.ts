// Whether a Copy is in view is asked of every Copy in every step, so it is worked out without a draw item. It must be
// what the draw item says, to the last bit: it is part of the hash.
import type { Facing, Look, ProjectDoc } from '@knockabout/model'
import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { beach } from '../../../../model/src/testing.ts'
import { inView, outline } from '../../view/index.ts'
import { createCopy } from './create.ts'
import { drawItemOf, isInView, layerOf, viewOf } from './geometry.ts'
import { newGame, newWorld } from './step.ts'
import type { ReadCopy, ReadWorld } from './world.ts'

/** As it was first written. */
function slowly(world: ReadWorld, copy: ReadCopy): boolean {
  const layer = layerOf(world, copy)
  if (!layer) return false
  const { viewSize: size } = world.game.project
  const parallax = layer.fixed ? { x: 0, y: 0 } : layer.parallax
  const { x, y, height } = copy
  const { box, shape } = drawItemOf(world, copy)
  const anchor = { x0: x, y0: y, x1: x, y1: y, z0: height, z1: height }
  const o = outline(viewOf(world, layer), shape === 'none' ? anchor : box)
  const a = inView({ x: o.x0, y: o.y0 }, world.camera, size, parallax)
  const b = inView({ x: o.x1, y: o.y1 }, world.camera, size, parallax)
  return b.x > 0 && b.y > 0 && a.x < size.width && a.y < size.height
}

type Point = { x: number; y: number }
const some = (min: number, max: number) => fc.double({ min, max, noNaN: true })
const near = fc.oneof(some(-900, 900), fc.integer({ min: -60, max: 60 }), fc.constant(0))
const shape: fc.Arbitrary<Look['shape']> = fc.oneof(
  fc.constant({ kind: 'none' as const }),
  fc.record({ kind: fc.constant('circle' as const), x: near, y: near, r: some(0, 200) }),
  fc.record({ kind: fc.constant('box' as const), x: near, y: near, w: some(0, 300), h: some(0, 300) }),
)
const scenes = fc.record({
  kind: fc.constantFrom('flat' as const, 'isometric' as const),
  fixed: fc.boolean(),
  parallax: fc.constantFrom({ x: 1, y: 1 }, { x: 0.5, y: 0.5 }, { x: 1.5, y: 0 }, { x: 0, y: 0 }),
  liesOnGround: fc.boolean(),
  camera: fc.record({ x: near, y: near, zoom: fc.constantFrom(100, 37, 250, 1000) }),
  shape,
  solidHeight: some(0, 200),
  // A Thing of words, one with no picture, and one that is mirrored.
  what: fc.constantFrom('picture' as const, 'words' as const, 'nothing' as const),
  mirrored: fc.boolean(),
  copies: fc.array(
    fc.record({
      ...{ x: near, y: near, height: some(-50, 300), angle: some(0, 360), facing: some(0, 360) },
      ...{ size: some(0, 900), hitSize: some(0, 900), z: fc.integer({ min: -3, max: 3 }) },
      ...{ flipX: fc.boolean(), flipY: fc.boolean(), hitFlipX: fc.boolean(), hitFlipY: fc.boolean() },
    }),
    { minLength: 1, maxLength: 12 },
  ),
})

it('is the same as from the whole draw item, in any scene', async () => {
  let [seen, unseen] = [0, 0]
  await fc.assert(
    fc.property(scenes, ({ kind, camera, copies, what, mirrored, ...more }) => {
      const project: ProjectDoc = beach()
      const [scene, thing] = [project.scenes[0]!, project.things[0]!]
      scene.view = { kind, tile: { width: 64, height: kind === 'flat' ? 64 : 32 } }
      const layer = scene.layers[0]!
      Object.assign(layer, { fixed: more.fixed, parallax: more.parallax, liesOnGround: more.liesOnGround })
      const [look] = thing.looks
      if (look) {
        Object.assign(look, { shape: more.shape, solidHeight: more.solidHeight })
        const facing = look.facings[0] as Facing
        if (mirrored) look.facings = [facing, { mirrorOf: 0 }]
      }
      if (what === 'nothing') thing.looks = []
      if (what === 'words') {
        thing.looks = []
        thing.text = { content: 'Hello', size: 12, colour: '#ffffff', align: 'left', width: 90, height: 31 }
      }
      const world = newWorld(newGame(project), { seed: 1 })
      Object.assign(world, { camera })
      for (const state of copies) {
        const copy = createCopy(world, thing.id, layer.id, { x: state.x, y: state.y, height: 0 })
        if (!copy) throw new Error('no Copy')
        Object.assign(copy, state)
        const wanted = slowly(world, copy)
        if (wanted) seen++
        else unseen++
        expect(isInView(world, copy)).toBe(wanted)
        // And with the camera moved so that each edge of the view just meets it, and a hair or half a unit further.
        const o = outline(viewOf(world, layer), drawItemOf(world, copy).box)
        const { parallax } = layer
        const [a, b] = [
          { x: o.x0, y: o.y0 },
          { x: o.x1, y: o.y1 },
        ].map((p) => inView(p, camera, project.viewSize, layer.fixed ? { x: 0, y: 0 } : parallax)) as [
          Point,
          Point,
        ]
        for (const [axis, by] of [
          ['x', b.x],
          ['y', b.y],
          ['x', a.x - project.viewSize.width],
          ['y', a.y - project.viewSize.height],
        ] as const)
          for (const more of [-0.5, -0.001, 0, 0.001, 0.5]) {
            world.camera = { ...camera, [axis]: camera[axis] + (by * 100) / camera.zoom + more }
            expect(isInView(world, copy)).toBe(slowly(world, copy))
          }
        world.camera = camera
      }
    }),
    { numRuns: 600, seed: 7 },
  )
  // Both answers must have been asked for often.
  expect(Math.min(seen, unseen)).toBeGreaterThan(500)
})
