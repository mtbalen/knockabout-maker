import type { ProjectDoc } from '@knockabout/model'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import type { StageQuestion } from '../rulebook/index.ts'
import { createBench } from '../state/index.ts'
import { createHand } from './hand.ts'
import {
  angleTo,
  canAnswer,
  createPointer,
  firstCopy,
  forRulebook,
  pointing,
  resetPointing,
  thingsOf,
} from './pointing.ts'
import { resetTools, tools } from './tools.ts'

function desk(change: (project: ProjectDoc) => void = () => {}) {
  const project = beach()
  change(project)
  const bench = createBench({ project, commands: {} })
  const said: string[] = []
  const under: string[] = []
  const pick = () => under.map((placement) => ({ kind: 'copy' as const, placement }))
  const announce = (words: string) => said.push(words)
  const hand = createHand({ ...{ bench, tools, pick, announce, tell: announce }, random: Math.random })
  const goBack = vi.fn()
  return { hand, said, under, goBack, pointer: createPointer({ bench, hand, tools, pick, announce, goBack }) }
}
const ask = (question: StageQuestion) => {
  // There is no page here, and nothing has focus.
  vi.stubGlobal('document', { activeElement: null, body: null })
  vi.stubGlobal('HTMLElement', class {})
  vi.stubGlobal('requestAnimationFrame', () => 0)
  forRulebook.askStage(question)
}
beforeEach(() => {
  resetTools()
  resetPointing()
})

describe('answering the Rulebook', () => {
  test('a Thing: the one in front, and never nothing', () => {
    const { pointer, under, said } = desk()
    const choose = vi.fn()
    ask({ kind: 'thing', words: 'Click the Thing you mean', choose })
    pointer.down({ x: 100, y: 100 }, false)
    expect(choose).not.toHaveBeenCalled()
    expect(said.at(-1)).toMatch(/nothing there/)
    under.push('c_3', 'c_1')
    pointer.down({ x: 100, y: 100 }, false)
    expect(choose).toHaveBeenCalledWith('t_gull')
  })
  test('a Thing by keys: each once, in reading order, and round', () => {
    const { pointer, said } = desk()
    const choose = vi.fn()
    ask({ kind: 'thing', words: 'Click the Thing you mean', choose })
    for (let n = 0; n < 6; n++) pointer.arrow('right', false)
    expect(said).toEqual(['Bubble', 'Crab', 'Gull', 'Shield', 'Splash', 'Bubble'])
    pointer.arrow('left', false)
    pointer.enter()
    expect(choose).toHaveBeenCalledWith('t_splash')
  })
  test('a place: on the grid, or whole pixels with Alt, whatever the zoom', () => {
    const { pointer, hand } = desk()
    const choose = vi.fn()
    ask({ kind: 'point', words: 'Click the place you mean', choose })
    hand.look({ x: 320, y: 180, zoom: 2 })
    pointer.down({ x: 360 + 2 * 21, y: 210 }, false)
    expect(choose).toHaveBeenLastCalledWith({ x: 336, y: 176 })
    pointer.down({ x: 360 + 2 * 21, y: 210 }, true)
    expect(choose).toHaveBeenLastCalledWith({ x: 341, y: 180 })
  })
  test('a place in an isometric scene is on the ground', () => {
    const { pointer, hand } = desk((project) => {
      const [scene] = project.scenes
      if (scene) scene.view = { kind: 'isometric', tile: { width: 32, height: 32 } }
    })
    const choose = vi.fn()
    ask({ kind: 'point', words: 'Click the place you mean', choose })
    hand.look({ x: 0, y: 100, zoom: 1 })
    pointer.down({ x: 360, y: 210 }, true)
    // The middle of the picture is 100 down: as far along one side as along the other.
    expect(choose).toHaveBeenLastCalledWith({ x: 100, y: 100 })
  })
  test('a place by keys: steps of the grid, and of 1 with Shift', () => {
    const { pointer, hand } = desk()
    const choose = vi.fn()
    ask({ kind: 'point', words: 'Click the place you mean', choose })
    hand.look({ x: 320, y: 176, zoom: 1 })
    pointer.start()
    pointer.arrow('right', false)
    pointer.arrow('down', true)
    pointer.enter()
    expect(choose).toHaveBeenCalledWith({ x: 336, y: 177 })
  })
  test('a direction goes clockwise from the right, from the first Copy', () => {
    const { pointer, hand } = desk()
    const choose = vi.fn()
    ask({ kind: 'direction', words: 'Which way', from: 't_crab', degrees: 0, choose })
    hand.look({ x: 40, y: 100, zoom: 1 })
    // Straight down from the Crab at 40, 100.
    pointer.down({ x: 360, y: 300 }, false)
    expect(choose).toHaveBeenLastCalledWith(90)
    expect(angleTo({ x: 0, y: 0 }, { x: 10, y: -10 }, false)).toBe(315)
    pointer.start()
    pointer.arrow('left', false)
    expect(pointing.get().turn).toBe(345)
  })
  test('Esc puts the question aside, goes back to the rule, and it can be taken up again', () => {
    const { pointer, goBack } = desk()
    expect(pointer.escape()).toBe(false)
    ask({ kind: 'point', words: 'Click the place you mean', choose: () => {} })
    expect(pointer.escape()).toBe(true)
    expect(goBack).toHaveBeenCalledOnce()
    expect(pointer.asks()).toBe(false)
    pointer.start()
    expect(pointer.asks()).toBe(true)
    forRulebook.askStage(null)
    pointer.start()
    expect(pointer.asks()).toBe(false)
  })
  test('a Thing taken in hand after the question goes first, and focus stays where it is', () => {
    const { pointer, goBack } = desk()
    ask({ kind: 'thing', words: 'Click the Thing you mean', choose: () => {} })
    pointer.takenInHand()
    expect(pointer.asks()).toBe(false)
    expect(goBack).not.toHaveBeenCalled()
    pointer.start()
    expect(pointer.asks()).toBe(true)
  })
  test('an empty scene cannot say which Thing, but it can give a place', () => {
    const { hand } = desk((project) => {
      for (const scene of project.scenes) scene.copies = []
    })
    const choose = () => {}
    expect(canAnswer({ kind: 'thing', words: '', choose }, hand.scene())).toBe(false)
    expect(canAnswer({ kind: 'point', words: '', choose }, hand.scene())).toBe(true)
    expect(canAnswer(null, hand.scene())).toBe(false)
  })
  test('a Group means its members', () => {
    const { hand } = desk()
    expect([...thingsOf(beach(), ['g_baddies'])]).toEqual(['t_crab', 't_gull'])
    expect(firstCopy(beach(), hand.scene(), 'g_baddies')?.id).toBe('c_1')
  })
})
