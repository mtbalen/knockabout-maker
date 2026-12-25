// What went wrong for people who tried it for the first time, and what the box offers when nothing fits.
import { indexProject, type ProjectDoc, type Rule, type Thing } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { clockFor, unseenTimer } from './clock.ts'
import { nearestPhrases, pickContext, searchPhrases } from './phrases.ts'
import type { Reading } from './sentence.ts'

const doc = beach()
const [bubble, crab] = doc.things as [Thing, Thing]
const [scene] = doc.scenes as [ProjectDoc['scenes'][0]]
const game = (own: string): ProjectDoc => ({
  ...doc,
  things: [
    ...doc.things,
    {
      ...crab,
      id: 't_berry',
      name: 'Berry',
      plural: 'Berries',
      values: [{ id: 'v_own', name: own, type: 'number', start: 0 }],
    } as Thing,
  ],
  values: [...doc.values, { id: 'v_eaten', name: 'Berries eaten', type: 'number', start: 0 }],
})
const none = rule('r_new', [], [])
const context = (project: ProjectDoc, side: 'when' | 'do') => {
  const reading: Reading = { project, index: indexProject(project), book: scene.id, ground: 'flat' }
  return pickContext(reading, side, none)
}
const all = (side: 'when' | 'do', typed: string, project = doc) =>
  searchPhrases(context(project, side), typed).map(({ text }) => text)
const near = (side: 'when' | 'do', typed: string) =>
  nearestPhrases(context(doc, side), typed).map(({ text }) => text)

describe('a full name wins over a part of one', () => {
  it.each(['Eaten', 'Berries eaten', 'Count'])('when a Berry has its own %s', (own) => {
    expect(all('do', 'add 1 to Berries eaten', game(own))[0]).toBe('add 1 to Berries eaten')
    expect(all('do', 'berries eaten goes up by 1', game(own))[0]).toBe('add 1 to Berries eaten')
    expect(all('when', 'berries eaten is 5', game(own))[0]).toBe('Berries eaten is 5')
    expect(all('when', 'berries eaten reaches 5', game(own))[0]).toBe('Berries eaten is at least 5')
  })
  it("and the Berry's own is there when it is meant", () => {
    expect(all('do', "add 1 to Berry's eaten", game('Eaten'))[0]).toMatch(/Berry's Eaten/)
  })
})

describe('the nearest phrases', () => {
  it('leave out what does not fit', () => {
    expect(all('when', 'crab touches bubble loudly')).toEqual([])
    expect(near('when', 'crab touches bubble loudly')[0]).toBe('Crab touches Bubble')
  })
  it('are two or three, and about the Things that were named', () => {
    for (const [side, typed] of [
      ['when', 'crab feels lonely'],
      ['do', 'crab writes poetry in french'],
      ['do', 'bubble whistles beautifully'],
    ] as const) {
      const found = near(side, typed)
      expect(found.length, typed).toBeGreaterThanOrEqual(2)
      expect(found.length, typed).toBeLessThanOrEqual(3)
      const name = typed.startsWith('crab') ? 'Crab' : 'Bubble'
      for (const each of found) expect(each).toContain(name)
    }
  })
  it('never say the opposite', () => {
    expect(near('when', 'crab never touches bubble loudly')).toEqual(['Crab is touching no Bubble'])
    expect(near('do', 'do not remove crab loudly')).toEqual([])
  })
  it('are none where nothing is known', () => {
    expect(near('when', 'qwerty zxcvb')).toEqual([])
  })
  it('do not take long', () => {
    const began = performance.now()
    near('do', 'crab writes seven long poems in french about a very old boat')
    expect(performance.now() - began).toBeLessThan(1500)
  })
})

const start = (seconds: number, more: object = {}): Rule =>
  rule(
    'r_go',
    [when('x_a', 'scene.starts')],
    [{ ...act('x_b', 'timer.start', { name: 'Clock', seconds }), ...more }],
  )
const withRules = (rules: Rule[], project = doc): ProjectDoc => ({
  ...project,
  scenes: project.scenes.map((each) => ({ ...each, rules: { items: rules } })),
})
describe('a timer that nobody sees', () => {
  it('is offered for the rule that starts it first', () => {
    const [one, again] = [start(20), { ...start(20), id: 'r_again' }]
    const project = withRules([one, again])
    expect(unseenTimer(project, one)).toBe('Clock')
    expect(unseenTimer(project, again)).toBeNull()
  })
  it('is not offered for a pause, or for what is switched off', () => {
    for (const each of [start(2), start(20, { off: true }), { ...start(20), off: true }])
      expect(unseenTimer(withRules([each]), each)).toBeNull()
  })
  it('gets words on a layer of the screen, and is seen from then on', () => {
    const one = start(20)
    const project = withRules([one])
    const { thing, at } = clockFor(project, scene.id, 'Clock', '#ffffff', Math.random)
    expect(thing.text?.content).toEqual({ f: '"Time " & ceil(timeLeft("Clock"))' })
    expect(at).toHaveLength(1)
    expect(at[0]?.layer.fixed).toBe(true)
    expect(at[0]?.copy.layer).toBe(at[0]?.layer.id)
    expect(unseenTimer({ ...project, things: [...project.things, thing] }, one)).toBeNull()
  })
  it('takes a place where nothing else is, a picture or words', () => {
    const one = start(20)
    const project = withRules([one])
    const first = clockFor(project, scene.id, 'Clock', '#ffffff', Math.random)
    const [spot] = first.at
    if (!spot) throw new Error('nowhere')
    for (const other of [bubble.id, first.thing.id]) {
      const busy = {
        ...project,
        things: [...project.things, first.thing],
        scenes: project.scenes.map((each) => ({
          ...each,
          layers: [...each.layers.filter(({ id }) => id !== spot.layer.id), spot.layer],
          copies: [...each.copies, { ...spot.copy, thing: other }],
        })),
      }
      const [next] = clockFor(busy, scene.id, 'Clock', '#ffffff', Math.random).at
      expect([next?.copy.x, next?.copy.y]).not.toEqual([spot.copy.x, spot.copy.y])
      expect(next?.layer.id).toBe(spot.layer.id)
    }
  })
  it('gets a name of its own', () => {
    const { thing } = clockFor(doc, scene.id, 'Clock', '#ffffff', Math.random)
    const again = clockFor(
      { ...doc, things: [...doc.things, thing] },
      scene.id,
      'Clock',
      '#ffffff',
      Math.random,
    )
    expect(again.thing.name).toBe('Clock counter 2')
  })
})
