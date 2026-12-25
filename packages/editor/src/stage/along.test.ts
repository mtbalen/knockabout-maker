import type { ProjectDoc, Scene } from '@knockabout/model'
import { toGround } from '@knockabout/runtime/view'
import { describe, expect, test } from 'vitest'
import { newScene } from '../shell/starters.ts'
import { alongOf, fitted, goAlong, halfSeen, isFitted, isLong, opening, resizedTo } from './along.ts'
import { fit, startFrame, toPane } from './geometry.ts'

const PANE = { width: 696, height: 391 }
const viewSize = { width: 640, height: 360 }
function game(kind: 'flat' | 'isometric', width: number, height: number, start = { x: 0, y: 0 }) {
  const scene: Scene = { ...newScene('One', kind, { width, height }), width, height, cameraStart: start }
  return { scene, project: { things: [], scenes: [scene], viewSize } as unknown as ProjectDoc }
}

test('long is more than two screens of the game in a row, either way and in both views', () => {
  const long = (...args: Parameters<typeof game>) => {
    const { scene, project } = game(...args)
    return isLong(project, scene)
  }
  expect(long('flat', 640, 360)).toBe(false)
  expect(long('flat', 1280, 360)).toBe(false)
  expect(long('flat', 1600, 360)).toBe(true)
  expect(long('flat', 640, 720)).toBe(false)
  expect(long('flat', 640, 1200)).toBe(true)
  expect(long('flat', 3000, 3000)).toBe(false)
  expect(long('isometric', 640, 640)).toBe(false)
  expect(long('isometric', 4000, 400)).toBe(true)
  expect(long('isometric', 400, 4000)).toBe(true)
})

describe('a long scene opens', () => {
  test('with its short side filling the pane, where the view starts, and nothing beyond its end', () => {
    const { scene, project } = game('flat', 3120, 360, { x: 320, y: 180 })
    const camera = opening(project, scene, PANE)
    expect(camera.zoom).toBeCloseTo((391 - 24) / 360)
    expect(camera.y).toBeCloseTo(180)
    expect(toPane({ x: 0, y: 0 }, camera, PANE)).toEqual({ x: expect.closeTo(12), y: expect.closeTo(12) })
    const far = game('flat', 3120, 360, { x: 1500, y: 180 })
    expect(opening(far.project, far.scene, PANE).x).toBeCloseTo(1500)
    expect(opening(project, scene, PANE, 1500)).toEqual(opening(far.project, far.scene, PANE))
    const last = game('flat', 3120, 360, { x: 3100, y: 180 })
    expect(toPane({ x: 3120, y: 0 }, opening(last.project, last.scene, PANE), PANE).x).toBeCloseTo(696 - 12)
  })
  test('a tall one fills across', () => {
    const { scene, project } = game('flat', 640, 4000, { x: 320, y: 3820 })
    const camera = opening(project, scene, PANE)
    expect(camera.zoom).toBeCloseTo(Math.min((696 - 24) / 640, fit(startFrame(project, scene), PANE).zoom))
    expect(toPane({ x: 0, y: 4000 }, camera, PANE).y).toBeCloseTo(391 - 12)
  })
  test('never closer than the view of the game', () => {
    const { scene, project } = game('flat', 3000, 40, { x: 320, y: 20 })
    expect(opening(project, scene, PANE).zoom).toBeCloseTo(fit(startFrame(project, scene), PANE).zoom)
  })
  test('an isometric one too, on the middle of its short side', () => {
    for (const [w, h, start] of [
      [4000, 400, { x: 2000, y: 50 }],
      [400, 4000, { x: 50, y: 2000 }],
    ] as const) {
      const { scene, project } = game('isometric', w, h, start)
      const camera = opening(project, scene, PANE)
      expect(camera.zoom).toBeGreaterThan(2 * fitted(scene, PANE).zoom)
      const at = toGround(scene.view, camera, 0)
      expect(at.x).toBeCloseTo(w === 4000 ? 2000 : 200)
      expect(at.y).toBeCloseTo(w === 4000 ? 200 : 2000)
    }
  })
})

test('going along ends at the ends, and leaves what is across alone', () => {
  const { scene } = game('flat', 3120, 360)
  const camera = { zoom: 2, x: 500, y: 90 }
  expect(goAlong(scene, camera, PANE, 700)).toEqual({ zoom: 2, x: 700, y: 90 })
  expect(goAlong(scene, camera, PANE, -900).x).toBeCloseTo(696 / 4 - 6)
  expect(goAlong(scene, camera, PANE, 9e9).x).toBeCloseTo(3120 - 696 / 4 + 6)
  expect(goAlong(scene, { ...camera, zoom: 0.1 }, PANE, 0).x).toBe(1560)
  const slanted = game('isometric', 400, 4000).scene
  const went = goAlong(slanted, { zoom: 1, x: 0, y: 200 }, PANE, 1500)
  expect(alongOf(slanted, went)).toBeCloseTo(1500)
  expect(toGround(slanted.view, went, 0).x).toBeCloseTo(toGround(slanted.view, { x: 0, y: 200 }, 0).x)
})
test('in an isometric scene the pane shows as much as fits both ways', () => {
  const { scene } = game('isometric', 4000, 400)
  const half = halfSeen(scene, 1, PANE)
  const middle = goAlong(scene, { zoom: 1, x: 0, y: 0 }, PANE, 2000)
  const { x: alongEdge } = toGround(scene.view, middle, 0)
  expect(alongEdge).toBeCloseTo(2000)
  expect(half).toBeGreaterThan(100)
  expect(half).toBeLessThanOrEqual(696)
})

test('another size of the pane: Fit stays Fit, what filled it fills it, and a zoom of one’s own stays', () => {
  const { scene, project } = game('flat', 3120, 360, { x: 1500, y: 180 })
  const wide = { width: 1208, height: 584 }
  expect(isFitted(scene, resizedTo(project, scene, fitted(scene, PANE), PANE, wide), wide)).toBe(true)
  const open = opening(project, scene, PANE)
  expect(isFitted(scene, open, PANE)).toBe(false)
  expect(resizedTo(project, scene, open, PANE, wide)).toEqual(opening(project, scene, wide))
  const own = { zoom: 3, x: 700, y: 100 }
  expect(resizedTo(project, scene, own, PANE, wide)).toBe(own)
})
