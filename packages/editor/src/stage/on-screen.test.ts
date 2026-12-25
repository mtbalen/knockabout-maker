import type { CopyPlacement, Layer, ProjectDoc, Scene, Thing } from '@knockabout/model'
import { expect, test } from 'vitest'
import { newScene } from '../shell/starters.ts'
import { keepOnScreen, placeCopies } from './commands.ts'
import { isCounter, layerFor, leftBehind, onScreen, screenLayer, viewMoves, withLayer } from './on-screen.ts'

const random = () => 0.5
const text = (content: string | { f: string }) =>
  ({
    ...{ id: 't_words', name: 'Words', kind: 'text', looks: [], traits: [], values: [] },
    text: { content, size: 20, colour: '#ffffff', align: 'centre', width: 160, height: 32 },
  }) as Thing
const counter = text({ f: '"Score " & [v_score]' })
const player = (settings = {}, on = true) =>
  ({
    ...{ id: 't_player', name: 'Player', kind: 'picture', looks: [], values: [] },
    traits: [{ type: 'cameraTarget', on, settings }],
  }) as unknown as Thing
const copy = (thing: Thing, layer: Layer, x: number, y: number, more = {}): CopyPlacement =>
  ({ id: `p_${thing.id}`, thing: thing.id, layer: layer.id, x, y, ...more }) as CopyPlacement
function game(things: Thing[], change: Partial<Scene> = {}, place: Thing[] = things) {
  const scene = newScene('One', 'flat', { width: 640, height: 360 })
  const [main] = scene.layers as [Layer]
  const at: Scene = {
    ...{ ...scene, width: 1600, copies: place.map((thing) => copy(thing, main, 100, 50)) },
    ...change,
  }
  return { at, project: { things, scenes: [at], viewSize: { width: 640, height: 360 } } as ProjectDoc }
}

test('a counter is words that show a Value', () => {
  expect(isCounter(counter)).toBe(true)
  expect(isCounter(text('Score'))).toBe(false)
  expect(isCounter(player())).toBe(false)
  // The words of one Copy count for that Copy.
  expect(isCounter(text('Score'), { f: '[v_score]' })).toBe(true)
  expect(isCounter(counter, 'Over')).toBe(false)
})
test('when the view moves', () => {
  const moves = (...args: Parameters<typeof game>) => {
    const { at, project } = game(...args)
    return viewMoves(project, at)
  }
  expect(moves([player()])).toBe(true)
  expect(moves([counter])).toBe(false)
  expect(moves([player({}, false)])).toBe(false)
  // It has nowhere to go, unless it may show what is beyond.
  expect(moves([player()], { width: 640 })).toBe(false)
  expect(moves([player()], { width: 640, height: 361 })).toBe(true)
  expect(moves([player({ keepInside: false })], { width: 640 })).toBe(true)
  // One that rules make later, and one that is only on the screen.
  expect(moves([player()], {}, [])).toBe(true)
  const { at, project } = game([player()])
  const [, scores] = at.layers as [Layer, Layer]
  const fixed = { ...at, copies: at.copies.map((each) => ({ ...each, layer: scores.id })) }
  expect(viewMoves({ ...project, scenes: [fixed] }, fixed)).toBe(false)
  // It follows in another scene, not in this one.
  const empty = { ...at, id: 'c_two', copies: [] } as Scene
  expect(viewMoves({ ...project, scenes: [at, empty] }, empty)).toBe(false)
})
test('the layer for a counter: one that stays, can be used, and is in front', () => {
  const { at } = game([])
  const [main, scores] = at.layers as [Layer, Layer]
  expect(layerFor(at, counter, main, random)).toBe(scores)
  expect(layerFor(at, text('Hello'), main, random)).toBe(main)
  const front = { ...scores, id: 'l_front', name: 'Front' } as Layer
  const both = { ...at, layers: [main, scores, front] }
  expect(layerFor(both, counter, main, random)).toBe(front)
  // The maker's own choice comes first.
  expect(layerFor(both, counter, scores, random)).toBe(scores)
  for (const shut of [{ editor: { locked: true } }, { editor: { hidden: true } }, { visible: false }]) {
    const made = screenLayer({ ...at, layers: [main, { ...scores, ...shut }] }, random)
    expect(made).toMatchObject({ name: 'Scores 2', fixed: true, visible: true })
  }
  expect(screenLayer({ ...at, layers: [main] }, random).name).toBe('Scores')
})
test('a layer that is missing comes with the Copy, once', () => {
  const { at, project } = game([counter], {}, [])
  const [main] = at.layers as [Layer]
  const bare = { ...at, layers: [main] }
  const layer = screenLayer(bare, random)
  const args = { scene: at.id, layer, copies: [copy(counter, layer, 1, 2)] }
  const once = placeCopies.run({ ...project, scenes: [bare] }, args)
  expect(once.scenes[0]?.layers).toEqual([main, layer])
  expect(placeCopies.run(once, args).scenes[0]?.layers).toHaveLength(2)
  expect(withLayer(at, main)).toBe(at)
})
test('the cure keeps it where it is seen, and inside the screen', () => {
  const { at, project } = game([counter, player()])
  // The view starts where the player is, whatever the scene's own number says.
  Object.assign(at.copies.find(({ thing }) => thing === 't_player') ?? {}, { x: 520, y: 180 })
  const [main, scores] = at.layers as [Layer, Layer]
  const to = (x: number, y: number, more = {}) =>
    onScreen(project, at, counter, copy(counter, main, x, y, more), scores)
  // The view starts 200 to the right.
  expect(to(400, 50)).toEqual({ layer: scores.id, x: 200, y: 50, height: undefined })
  // A layer that scrolls at half speed has moved by half of that.
  const far = { ...main, parallax: { x: 0.5, y: 0.5 } }
  const slow = { ...at, layers: [far, scores], cameraStart: { x: 520, y: 180 } }
  expect(onScreen(project, slow, counter, copy(counter, far, 400, 50), scores)).toMatchObject({ x: 300 })
  expect(to(0, 0)).toMatchObject({ x: 80, y: 16 })
  expect(to(1500, 900)).toMatchObject({ x: 560, y: 344 })
  expect(to(0, 0, { size: 200 })).toMatchObject({ x: 160, y: 32 })
  expect(to(0, 0, { size: 1000 })).toMatchObject({ x: 320, y: 160 })
  const behind = leftBehind(
    project,
    at,
    counter,
    at.copies.filter(({ thing }) => thing === counter.id),
  )
  expect(behind).toHaveLength(1)
  const each = Object.fromEntries(behind.map((one) => [one.id, onScreen(project, at, counter, one, scores)]))
  const cured = keepOnScreen.run(project, { scene: at.id, layer: scores, each })
  const now = cured.scenes[0] as Scene
  expect(now.copies[0]).toMatchObject({ layer: scores.id, x: 80, y: 50 })
  expect(now.copies[0]).not.toHaveProperty('height')
  expect(now.copies[1]).toEqual(at.copies[1])
  expect(leftBehind(cured, now, counter, now.copies.slice(0, 1))).toEqual([])
  // The layer may be a new one.
  const bare = { ...at, layers: [main] }
  const made = keepOnScreen.run({ ...project, scenes: [bare] }, { scene: at.id, layer: scores, each })
  expect(made.scenes[0]?.layers).toEqual([main, scores])
})
