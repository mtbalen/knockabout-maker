import type { Control } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { beach, rule, when } from '../../../../model/src/testing.ts'
import {
  coveredBy,
  layOut,
  NO_NEEDS,
  type TouchArea,
  type TouchNeeds,
  talkNeeds,
  touchNeeds,
} from './touch.ts'
import { fitLabel, SMALLEST } from './touch-label.ts'
import { pictureOn } from './touch-view.ts'

const control = (id: string, role?: Control['role'], player: 1 | 2 = 1): Control => ({
  id,
  name: id.slice(2),
  player,
  ...(role ? { role } : {}),
  keys: [],
  gamepad: [],
})
const CONTROLS = [
  control('i_pause', 'pause'),
  control('i_map'),
  control('i_left', 'left'),
  control('i_right', 'right'),
  control('i_up', 'up'),
  control('i_two', 'action2'),
  control('i_one', 'action1'),
  control('i_other', 'action1', 2),
]
const needs = (used: string[]) =>
  touchNeeds(
    {
      ...beach(used.map((id, i) => rule(`r_${i}`, [when(`x_${i}`, 'input.held', { control: id })], []))),
      controls: CONTROLS,
    },
    's_beach',
  )

describe('the words on a button', () => {
  const words = (name: string, role?: Control['role']) => {
    const controls = [{ ...control('i_it', role), name }]
    const project = beach([rule('r_it', [when('x_it', 'input.held', { control: 'i_it' })], [])])
    const [button] = touchNeeds({ ...project, controls }, 's_beach').buttons
    return [button?.label, button?.name]
  }
  it('are the name that the maker gave the control, trimmed', () => {
    expect(words('Fire', 'action1')).toEqual(['Fire', 'Fire'])
    expect(words(' Hop ', 'action2')).toEqual(['Hop', 'Hop'])
    expect(words('Rest', 'pause')).toEqual(['Rest', 'Rest'])
    expect(words('Map')).toEqual(['Map', 'Map'])
  })
  it('are a plain sign while the control has its first name or none, and are still read out', () => {
    expect(words('Action 1', 'action1')).toEqual(['1', 'Action 1'])
    expect(words('action 2', 'action2')).toEqual(['2', 'Action 2'])
    expect(words('Pause', 'pause')).toEqual(['II', 'Pause'])
    expect(words('  ', 'action1')).toEqual(['1', 'Action 1'])
    expect(words('')).toEqual(['•', 'Button'])
  })
  it('are not a plain sign for the first name of another control', () => {
    expect(words('Action 1', 'action2')).toEqual(['Action 1', 'Action 1'])
  })
})
describe('fitting words in a button', () => {
  // Every letter 0.6 as wide as it is high.
  const measure = (text: string, size: number) => [...text].length * size * 0.6
  const R = 34
  const isInside = ({ lines, size }: ReturnType<typeof fitLabel>) =>
    lines.every((line) => {
      const [x, y] = [measure(line, size) / 2, (lines.length * size * 1.15) / 2]
      return Math.hypot(x, y) <= R - 4
    })
  it('keeps short names large, and on one line', () => {
    expect(fitLabel('1', R, measure)).toEqual({ lines: ['1'], size: 22 })
    expect(fitLabel('Hop', R, measure)).toEqual({ lines: ['Hop'], size: 22 })
  })
  it('makes longer ones smaller', () => {
    const { lines, size } = fitLabel('Reload', R, measure)
    expect(lines).toEqual(['Reload'])
    expect(size).toBeLessThan(22)
    expect(size).toBeGreaterThanOrEqual(SMALLEST)
  })
  it('breaks two words where that lets them be larger, at the best space', () => {
    expect(fitLabel('Kick  ball', R, measure).lines).toEqual(['Kick', 'ball'])
    expect(fitLabel('Go to bed', R, measure).lines).toEqual(['Go to', 'bed'])
  })
  it('cuts what cannot be read otherwise, and never a letter in half', () => {
    const cut = fitLabel('Extraordinarily', R, measure)
    expect(cut.size).toBe(SMALLEST)
    expect(cut.lines[0]).toMatch(/^Extr.*…$/)
    expect(fitLabel('🦀'.repeat(20), R, measure).lines[0]).toMatch(/^🦀+…$/u)
  })
  it('always stays inside the circle and above the smallest size', () => {
    for (const name of [
      '1',
      'Fire',
      'Reload',
      'Swap weapon',
      'Open the big door',
      'A'.repeat(60),
      'a b c d e f g',
    ]) {
      const fitted = fitLabel(name, R, measure)
      expect(isInside(fitted), name).toBe(true)
      expect(fitted.size).toBeGreaterThanOrEqual(SMALLEST)
    }
  })
})
describe('what a scene needs', () => {
  it('is nothing for a game played with the pointer', () => {
    expect(needs([])).toEqual({ steering: 'none', buttons: [] })
    expect(needs(['i_other'])).toEqual({ steering: 'none', buttons: [] })
  })
  it('is two arrows for left and right, and a stick for more', () => {
    expect(needs(['i_left', 'i_right']).steering).toBe('arrows')
    expect(needs(['i_left', 'i_up']).steering).toBe('stick')
  })
  it('is always a stick for a Car, even without controls, unless someone else drives', () => {
    const project = beach()
    const crab = project.things[1]
    const drive = (controlledBy?: string) => {
      if (crab) crab.traits = [{ type: 'car', on: true, settings: controlledBy ? { controlledBy } : {} }]
      return touchNeeds({ ...project, controls: [] }, 's_beach').steering
    }
    expect([drive(), drive('player1'), drive('player2'), drive('rules')]).toEqual([
      'stick',
      'stick',
      'none',
      'none',
    ])
  })
  it('leaves out a control that wants no button, and gives its place to the next', () => {
    const controls = CONTROLS.map((each) => (each.id === 'i_one' ? { ...each, touch: false } : each))
    const rules = CONTROLS.map(({ id }, i) =>
      rule(`r_${i}`, [when(`x_${i}`, 'input.held', { control: id })], []),
    )
    const { steering, buttons } = touchNeeds({ ...beach(rules), controls }, 's_beach')
    expect(steering).toBe('stick')
    expect(buttons.map(({ id }) => id)).toEqual(['i_two', 'i_map', 'i_pause'])
  })
  it('has three buttons at most, the most important first', () => {
    expect(needs(['i_pause', 'i_map', 'i_two', 'i_one']).buttons).toEqual([
      { id: 'i_one', label: 'one', name: 'one', answers: true },
      { id: 'i_two', label: 'two', name: 'two' },
      { id: 'i_map', label: 'map', name: 'map' },
    ])
  })
  it('while a talk holds the scene, are Action 1 alone', () => {
    const all = needs(['i_left', 'i_up', 'i_pause', 'i_two', 'i_one'])
    expect(all.steering).toBe('stick')
    expect(talkNeeds(all)).toEqual({ steering: 'none', buttons: [all.buttons[0]] })
    expect(talkNeeds(needs(['i_left', 'i_two']))).toEqual(NO_NEEDS)
  })
})

describe('where they go', () => {
  const all: TouchNeeds = {
    steering: 'stick',
    buttons: ['a', 'b', 'c'].map((id) => ({ id, label: id, name: id })),
  }
  const none = { left: 0, right: 0, top: 0, bottom: 0 }
  const areas: Record<string, TouchArea> = {
    'an upright phone': {
      width: 390,
      height: 844,
      view: { x0: 0, y0: 312, x1: 390, y1: 532 },
      safe: { ...none, bottom: 34 },
    },
    'a phone on its side': {
      width: 844,
      height: 390,
      view: { x0: 75, y0: 0, x1: 768, y1: 390 },
      safe: { left: 47, right: 47, top: 0, bottom: 21 },
    },
    'a wide screen with room beside': {
      width: 1100,
      height: 390,
      view: { x0: 203, y0: 0, x1: 896, y1: 390 },
      safe: none,
    },
    'a tablet': { width: 1024, height: 768, view: { x0: 0, y0: 96, x1: 1024, y1: 672 }, safe: none },
    'a small phone': { width: 320, height: 568, view: { x0: 0, y0: 194, x1: 320, y1: 374 }, safe: none },
  }
  it.each(Object.entries(areas))('is clear of the edges and of each other: %s', (_, area) => {
    const { zone, buttons, rest } = layOut(area, all)
    expect(zone).not.toBeNull()
    for (const { x, y, r } of [...buttons, rest]) {
      expect(2 * r).toBeGreaterThanOrEqual(56)
      expect(x - r).toBeGreaterThanOrEqual(area.safe.left)
      expect(x + r).toBeLessThanOrEqual(area.width - area.safe.right)
      expect(y - r).toBeGreaterThanOrEqual(0)
      expect(y + r).toBeLessThanOrEqual(area.height - area.safe.bottom)
    }
    buttons.forEach((a, i) => {
      for (const b of buttons.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r)
      expect(a.x - a.r).toBeGreaterThanOrEqual(zone?.x1 ?? 0)
      expect(a.x - a.r).toBeGreaterThan(rest.x + rest.r)
    })
  })
  it('cover what is drawn of them', () => {
    const at = layOut(areas['a phone on its side'] as TouchArea, all)
    const covers = coveredBy(at, 'stick')
    const inside = (x: number, y: number) =>
      covers.some(({ x0, y0, x1, y1 }) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
    expect(covers.length).toBe(4)
    expect(inside(at.rest.x - 55, at.rest.y) && inside(at.rest.x, at.rest.y + 55)).toBe(true)
    for (const { x, y } of at.buttons) expect(inside(x + 33, y) && inside(x, y - 33)).toBe(true)
    // The arrows are wide and low.
    const [arrows] = coveredBy({ ...at, buttons: [] }, 'arrows')
    expect((arrows?.x1 ?? 0) - (arrows?.x0 ?? 0)).toBeGreaterThan(140)
    expect((arrows?.y1 ?? 0) - (arrows?.y0 ?? 0)).toBeLessThan(80)
    expect(coveredBy({ ...at, buttons: [] }, 'none')).toEqual([])
  })
  it('is in the bars when there is room', () => {
    for (const [name, across] of [
      ['an upright phone', false],
      ['a small phone', false],
      ['a wide screen with room beside', true],
    ] as const) {
      const area = areas[name] as TouchArea
      const { zone, buttons } = layOut(area, all)
      for (const { x, y, r } of buttons) {
        if (across) expect(x - r).toBeGreaterThanOrEqual(area.view.x1)
        else expect(y - r).toBeGreaterThanOrEqual(area.view.y1)
      }
      if (across) expect(zone?.x1).toBe(area.view.x0)
      else expect(zone?.y0).toBe(area.view.y1)
    }
  })
  it('has no place for steering that is not needed', () => {
    expect(layOut(areas['a tablet'] as TouchArea, { ...all, steering: 'none' }).zone).toBeNull()
  })
})
describe('where the picture is', () => {
  it('is found from the way points are converted', () => {
    const size = { width: 400, height: 180 }
    const found = pictureOn(size, { width: 640, height: 360 }, ({ x, y }) => ({ x: (x - 40) * 2, y: y * 2 }))
    expect(found).toEqual({ x0: 40, y0: -0, x1: 360, y1: 180 })
    const nonsense = pictureOn(size, { width: 0, height: 0 }, () => ({ x: Number.NaN, y: 0 }))
    expect(nonsense).toEqual({ x0: 0, y0: 0, x1: 400, y1: 180 })
  })
})
