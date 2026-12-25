// What beginners may type, written down before anybody tried it: 600 sentences in "first", whose expectations were
// judged again one by one afterwards, and three smaller sets in "later". Each is asked of an empty rule in the first
// scene of a small flat game. "Not understood" means that nothing may be offered: a wrong answer that looks right is
// worse than none.
import { readFileSync } from 'node:fs'
import { indexProject, type ProjectDoc, type Rule, type Thing } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { newProject } from '../../../model/src/new-project.ts'
import { rule } from '../../../model/src/testing.ts'
import { missingControls } from '../things/controls.ts'
import { nearestPhrases, pickContext, searchPhrases, whyNothing } from './phrases.ts'
import type { Reading } from './sentence.ts'

const look = (name: string, id: string) => ({
  id,
  name,
  madeFor: 'both' as const,
  facings: [{ frames: [{ image: 'a_all', x: 0, y: 0, w: 16, h: 16 }] }],
  fps: 1,
  repeats: 'loop' as const,
  anchor: { x: 8, y: 8 },
  shape: { kind: 'box' as const, x: -8, y: -8, w: 16, h: 16 },
  solidHeight: 16,
})

const traits: Thing['traits'] = [
  { type: 'topDownMover', on: false, settings: { controlledBy: 'player1', topSpeed: 160 } },
  { type: 'platformWalker', on: false, settings: {} },
  { type: 'projectile', on: false, settings: {} },
  { type: 'bouncer', on: false, settings: {} },
  { type: 'pathFollower', on: false, settings: {} },
  { type: 'chaser', on: false, settings: { target: 't_crab' } },
  { type: 'car', on: false, settings: {} },
  { type: 'draggable', on: false, settings: {} },
  { type: 'screenWrap', on: false, settings: {} },
  { type: 'fades', on: false, settings: {} },
]

const picture = (name: string, more: Partial<Thing> = {}): Thing =>
  ({
    id: `t_${name.toLowerCase()}`,
    name,
    kind: 'picture',
    looks: [look('Usual', `k_${name.toLowerCase()}`), look('Sleeping', `k_${name.toLowerCase()}2`)],
    traits: traits.map((each) => ({ ...each })),
    values: [],
    ...more,
  }) as unknown as Thing

let turn = 0
const base = newProject('p_wishes', 'Wishes')
const [first] = base.scenes

const project = (): ProjectDoc => {
  const crab = picture('Crab', {
    traits: traits.map((each) => (each.type === 'topDownMover' ? { ...each, on: true } : { ...each })),
    values: [{ id: 'v_health', name: 'Health', type: 'number', start: 10 }],
  })
  const things: Thing[] = [
    crab,
    picture('Apple'),
    picture('Star'),
    picture('Bat'),
    {
      id: 't_message',
      name: 'Message',
      kind: 'text',
      looks: [],
      traits: [],
      values: [],
      text: { content: '', size: 28, colour: '#000000', align: 'centre', width: 320, height: 48 },
    } as unknown as Thing,
    {
      id: 't_start',
      name: 'Start',
      kind: 'button',
      looks: [],
      traits: [],
      values: [],
      text: { content: 'Go', size: 28, colour: '#000000', align: 'centre', width: 120, height: 48 },
    } as unknown as Thing,
  ]
  const copies = things.map(({ id }, i) => ({ id: `c_${i}`, thing: id, layer: 'l_main', x: 40 * i, y: 100 }))
  return {
    ...base,
    controls: missingControls(base, 1, () => (turn = (turn + 0.137) % 1)),
    things,
    values: [
      { id: 'v_score', name: 'Score', type: 'number', start: 0 },
      { id: 'v_lives', name: 'Lives', type: 'number', start: 3 },
      { id: 'v_open', name: 'Door is open', type: 'yesNo', start: false },
    ],
    scenes: [
      { ...first, copies, rules: { items: [] } },
      { ...first, id: 's_two', name: 'Scene 2', copies: [], rules: { items: [] } },
    ],
    assets: [
      {
        id: 'a_pop',
        name: 'Pop',
        kind: 'sound',
        file: `assets/${'0'.repeat(64)}.wav`,
        bytes: 1,
        author: '',
        sourceUrl: '',
        licence: 'CC0-1.0',
        origin: 'drawn',
      },
      {
        id: 'a_theme',
        name: 'Theme',
        kind: 'music',
        file: `assets/${'1'.repeat(64)}.wav`,
        bytes: 1,
        author: '',
        sourceUrl: '',
        licence: 'CC0-1.0',
        origin: 'drawn',
      },
    ],
  } as ProjectDoc
}

const reading = (doc: ProjectDoc): Reading => ({
  project: doc,
  index: indexProject(doc),
  book: first?.id as string,
  ground: 'flat',
})

const wishes = JSON.parse(readFileSync(new URL('./wishes.json', import.meta.url), 'utf8')) as {
  first: string[][]
  later: string[][]
  near: string[][]
}
/** Not mended. Take a line away when it is. */
const OPEN = [
  // How high somebody jumps is a setting of Platform Walker.
  'do make crab jump 24 high: not understood, not make Crab jump',
]

const empty: Rule = rule('r_new', [], [])

const best = (doc: ProjectDoc, side: string, typed: string) =>
  searchPhrases(pickContext(reading(doc), side === 'when' ? 'when' : 'do', empty), typed)[0]?.text ??
  'not understood'
const wrong = (list: string[][]) => {
  const doc = project()
  return list.flatMap(([side = '', typed = '', expected]) => {
    const got = best(doc, side, typed)
    return got === expected ? [] : [`${side} ${typed}: ${got}, not ${expected}`]
  })
}

/** Swapping these words turns a wish round. */
const PAIRS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:win|wins|won)\b/, 'lose'],
  [/\b(?:lose|loses|lost)\b(?! (?:a |one |1 )?(?:life|lives|point))/, 'win'],
  [/\bshow\b/, 'hide'],
  [/\bhides?\b/, 'show'],
  [/\bfaster\b/, 'slower'],
  [/\bslower\b/, 'faster'],
  [/\bbigger\b/, 'smaller'],
  [/\bsmaller\b/, 'bigger'],
  [/\bmore than\b/, 'less than'],
  [/\bless than\b/, 'more than'],
  [/\babove\b/, 'below'],
  [/\bbelow\b/, 'above'],
  [/\bopens?\b/, 'close'],
  [/\bcloses?\b/, 'open'],
  [/\bstop (?=(?:the )?music)/, 'start '],
  [/\b(?:play|start) (?=(?:the )?music)/, 'stop '],
  [/\bto the left\b/, 'to the right'],
  [/\bto the right\b/, 'to the left'],
  [/\bupwards?\b/, 'downwards'],
  [/\bis (?!not|no\b)/, 'is not '],
  [/\btouches\b/, 'does not touch'],
]

describe('what beginners type', () => {
  it('a wish that is turned round never gets the same answer', { timeout: 120_000 }, () => {
    const all = [...wishes.first, ...wishes.later, ...wishes.near]
    const doc = project()
    const turned = all.flatMap(([side = '', typed = '']) =>
      PAIRS.flatMap(([from, to]) => {
        const other = typed.toLowerCase().replace(from, to)
        // Two "no" in one sentence are one, as many people speak.
        const isTwice = to === 'is not ' && /\bno(?:t|ne)?\b/i.test(typed)
        return from.test(typed.toLowerCase()) && !isTwice && !/["“]|\bsays?\b|\bwrites?\b/i.test(typed)
          ? [{ side, typed, other }]
          : []
      }),
    )
    expect(turned.length).toBeGreaterThan(100)
    const wrong = turned.flatMap(({ side, typed, other }) => {
      const was = best(doc, side, typed.toLowerCase())
      const is = best(doc, side, other)
      return was !== 'not understood' && was === is ? [`${side} ${other}: ${is}`] : []
    })
    expect(wrong).toEqual([])
  })
  it('the first 600, but for those that are known to fail', { timeout: 60_000 }, () => {
    expect(wishes.first).toHaveLength(600)
    expect(wrong(wishes.first)).toEqual(OPEN)
  })
  it('those that were written later', { timeout: 60_000 }, () => {
    expect(wrong(wishes.later)).toEqual([])
  })
  it('what nobody can read as a whole: it is among the few that are offered instead', {
    timeout: 60_000,
  }, () => {
    const doc = project()
    const missed = wishes.near.flatMap(([side, typed = '', expected = '']) => {
      const context = pickContext(reading(doc), side === 'when' ? 'when' : 'do', empty)
      const offered = nearestPhrases(context, typed).map(({ text }) => text)
      const isRight =
        searchPhrases(context, typed).length === 0 && offered.includes(expected) && offered.length <= 3
      return isRight ? [] : [`${side} ${typed}: ${offered.join(' ; ')}, not ${expected}`]
    })
    expect(missed).toEqual([])
  })
  it('the likeliest of the nearest is first, and there are never more than three', () => {
    const doc = project()
    const near = (side: 'when' | 'do', typed: string) =>
      nearestPhrases(pickContext(reading(doc), side, empty), typed).map(({ text }) => text)
    expect(near('do', 'appel come back out so we can see it')[0]).toBe('create Apple somewhere in the scene')
    // "Scoot" is a word of its own, and not "shoot" misspelt.
    expect(near('do', 'scoot the bat left a bit').join()).not.toMatch(/launch/)
    expect(near('do', 'crab jumps and spins and hides and gets teeny and big')).toHaveLength(3)
  })
  it('says that there is no second Look only where there is none', () => {
    const typed = 'change picture of bat for the one who sleeps'
    const doc = project()
    const bare = { ...doc, things: doc.things.map((each) => ({ ...each, looks: each.looks.slice(0, 1) })) }
    const why = (each: ProjectDoc) => whyNothing(pickContext(reading(each), 'do', empty), typed)
    expect(why(doc)).toBeNull()
    expect(why(bare)).toMatch(/^Nothing here has a second Look/)
  })
  it('a scene that starts is a matter for its own rules', () => {
    const context = pickContext(reading(project()), 'when', empty)
    expect(whyNothing(context, 'begins the second scene')).toMatch(/^This rule belongs to Scene 1\./)
    expect(searchPhrases(context, 'begins the second scene')).toEqual([])
    expect(whyNothing(context, 'when scene 1 starts')).toBeNull()
  })
  it('beside them', () => {
    expect(
      wrong([
        // What each starts with, wherever the Value lives.
        ['do', 'reset health', "set Crab's Health to 10"],
        ['do', "reset crab's health", "set Crab's Health to 10"],
        ['do', 'clear lives', 'set Lives to 0'],
        ['do', 'reset everything', 'restart the game'],
        // What is said stays as it is, and the name of a Value is its number.
        ['do', 'crab says stop now please', 'Crab says “stop now please”'],
        ['do', 'show score on the message', 'make Message read “[Score]”'],
        ['do', 'set the message to game over', 'make Message read “game over”'],
        // What kind of thing it is may be said.
        ['do', 'add 1 to the value Score', 'add 1 to Score'],
        ['do', 'go to the scene Scene 2', 'go to scene Scene 2'],
        ['do', 'play the sound Pop', 'play sound Pop'],
        ['do', 'take 1 from the counter called Lives', 'take 1 from Lives'],
        ['when', 'the thing Crab touches the picture Apple', 'Crab touches Apple'],
        ['when', 'the timer Clock runs out', 'the timer Clock finishes'],
        ['when', 'the timer Clock reaches zero', 'the timer Clock finishes'],
        ['do', 'crab grows bigger', "change Crab's size by 10"],
        ['do', 'crab shrinks', "change Crab's size by -10"],
        // It counts down, so "at least 0" would be true all the time.
        ['when', 'lives reaches 0', 'Lives is 0'],
        ['when', 'score reaches 5', 'Score is at least 5'],
        // Turned round, and not made into a new number.
        ['when', 'crab is hit by bat', 'Crab touches Bat'],
        ['when', 'crab is not hit by bat', 'Crab is touching no Bat'],
        ['when', 'lives is not above 2', 'not understood'],
        ['when', 'score is over 10 or more', 'not understood'],
        ['do', 'play the theme backwards', 'not understood'],
      ]),
    ).toEqual([])
  })
  it('zooming out goes back, where a rule zooms in', () => {
    const doc = project()
    const zooms = rule('r_in', [], [{ id: 'x_1', act: 'camera.zoom', with: { zoom: 150 } } as never])
    const [scene, ...others] = doc.scenes
    const zoomed = { ...doc, scenes: [{ ...scene, rules: { items: [zooms] } }, ...others] } as ProjectDoc
    expect(best(doc, 'do', 'zoom out')).toMatch(/to 50%/)
    expect(best(zoomed, 'do', 'zoom out')).toMatch(/to 100%/)
  })
  it('a level that is counted can go up', () => {
    const doc = project()
    const level = { id: 'v_level', name: 'Level', type: 'number', start: 1 } as const
    expect(best({ ...doc, values: [...doc.values, level] } as ProjectDoc, 'do', 'add a level')).toBe(
      'add 1 to Level',
    )
    expect(best(doc, 'do', 'add another level')).toBe('not understood')
  })
})
