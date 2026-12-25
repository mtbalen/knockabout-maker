import {
  type Action,
  type Asset,
  indexProject,
  type Juice,
  type ProjectDoc,
  parseFormula,
  type Rule,
  validate,
} from '@knockabout/model'
import type { Nobody } from '@knockabout/runtime'
import { describe, expect, it } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { type Command, createBench } from '../state/index.ts'
import { fitClip, makeClip, pasteRows, pasteSteps, readClip } from './clipboard.ts'
import {
  moveToBook,
  openSection,
  RULEBOOK_COMMANDS,
  rowName,
  setNote,
  setRule,
  swapId,
  turn,
} from './commands.ts'
import { bestForJuice, createDesk, suggestJuice } from './desk.ts'
import { NEW_THING } from './everyday.ts'
import {
  formulaToText,
  readFormula,
  readWords,
  suggestions,
  textToFormula,
  wordsToText,
} from './formula-text.ts'
import { goneNames, lostIn, lostWords } from './gone.ts'
import { NO_FILTER, passes, talkProblems, touchesOf, touchOf, touchWords } from './overview.ts'
import {
  emptyGap,
  exampleFor,
  keepWhatFits,
  NEW_VALUE,
  newValueDef,
  nextGap,
  pickContext,
  searchPhrases,
  thingPhrases,
} from './phrases.ts'
import { createMarks, nobodyIn, nobodyWords, type RuleMark, ranWords, whyWords } from './play.ts'
import {
  addStep,
  changeStep,
  decideForEach,
  locate,
  moveRow,
  moveStep,
  numbersIn,
  opposite,
  placeOf,
  type Row,
} from './rule-edits.ts'
import { createReader, type Reading } from './sentence.ts'

const [bubble, crab, gull] = [{ ref: 't_bubble' }, { ref: 't_crab' }, { ref: 't_gull' }]
const hit = rule(
  'r_hit',
  [when('x_1', 'copy.touches', { a: bubble, b: crab })],
  [act('x_2', 'copy.remove', { who: crab })],
)
const reading = (project: ProjectDoc): Reading => ({
  project,
  index: indexProject(project),
  book: 's_beach',
  ground: 'flat',
})
let seed = 1
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const nothing = rule('r_new', [], [])
const first = (project: ProjectDoc, side: 'when' | 'do', typed: string, of: Rule = nothing) =>
  searchPhrases(pickContext(reading(project), side, of), typed)[0]?.text

describe('what the rule speaks of already', () => {
  it('the new one after making it, and what the outer rule picked', () => {
    const make = rule(
      'r_make',
      [when('x_m', 'scene.starts')],
      [act('x_n', 'copy.create', { thing: 't_gull', at: crab })],
    )
    expect(pickContext(reading(beach([make])), 'do', make).spoken).toContainEqual({
      ref: 't_gull',
      as: 'new',
    })
    const inner = rule('r_in', [when('x_i', 'always')], [])
    const outer = { ...hit, rules: [inner] }
    expect(pickContext(reading(beach([outer])), 'do', inner, [outer]).spoken).toEqual([bubble, crab])
  })
  it('a yes-or-no Value is tested and marked as it reads', () => {
    const values = [...beach().values, { id: 'v_shut', name: 'Gate is shut', type: 'yesNo', start: false }]
    const doc = { ...beach([nothing]), values } as ProjectDoc
    const chosen = (side: 'when' | 'do', typed: string) => {
      const [found] = searchPhrases(pickContext(reading(doc), side, nothing), typed)
      return { text: found?.text, ...found?.chosen }
    }
    expect(chosen('when', 'gate is not shut')).toMatchObject({ text: 'Gate is not shut', not: true })
    expect(chosen('when', 'gate is shut')).not.toHaveProperty('not')
    expect(chosen('do', 'mark gate is not shut')).toMatchObject({
      text: 'mark that Gate is not shut',
      with: { to: false },
    })
  })
})

describe('Looks', () => {
  const read = (...does: Rule['do']) => {
    const doc = beach([rule('r_look', [when('x_1', 'copy.touches', { a: bubble, b: crab })], does)])
    const [first] = doc.scenes[0]?.rules.items ?? []
    return createReader().read(reading(doc), first as Rule, null).text
  }
  it('say how they start only when that is unusual', () => {
    const look = beach().things[1]?.looks[0]?.id as string
    const name = beach().things[1]?.looks[0]?.name as string
    const show = (more = {}) => read(act('x_2', 'look.show', { look, who: crab, ...more }))
    expect(show()).toContain(`do show ${name} on those Crabs`)
    expect(show()).not.toContain('unless')
    expect(show({ start: 'unlessShown' })).toBe(show())
    expect(show({ start: 'fromTheBeginning' })).toContain(`show ${name} on those Crabs, from the beginning`)
  })
  it('say how fast they play', () => {
    const speed = { f: '[t_crab.v_health] * 50' }
    expect(read(act('x_2', 'look.speed', { who: crab, speed: 150 }))).toContain(
      "do play those Crabs' Look at 150% speed",
    )
    expect(read(act('x_2', 'look.speed', { who: { ref: 't_gull' }, speed }))).toBe(
      "When Bubble touches Crab, do play Gull's Look at those Crabs' health * 50% speed, for each Crab",
    )
  })
  it('are offered to Things whose picture moves, and found by other words', () => {
    const doc = beach([nothing])
    const [frame] = doc.things[1]?.looks[0]?.facings ?? []
    const frames = frame && 'frames' in frame ? frame.frames : []
    const moving: ProjectDoc = {
      ...doc,
      things: doc.things.map((thing) =>
        thing.id === 't_crab'
          ? {
              ...thing,
              looks: thing.looks
                .slice(0, 1)
                .map((look) => ({ ...look, fps: 8, facings: [{ frames: [...frames, ...frames] }] })),
            }
          : { ...thing, looks: thing.looks.slice(0, 1) },
      ),
    }
    const offered = (thing: string) =>
      thingPhrases(pickContext(reading(moving), 'do', nothing), { ref: thing })
        .flatMap(({ title, options }) => options.map(({ text }) => `${title}: ${text}`))
        .filter((text) => /\bLook\b.*speed|: show (?!an effect).* on /.test(text))
    expect(offered('t_crab')).toEqual([
      expect.stringMatching(/^Looks and size: show .* on /),
      expect.stringMatching(/^Looks and size: play .*'s Look at 150% speed$/),
    ])
    expect(offered('t_gull')).toEqual([])
    // How fast it goes is meant more often than how fast its picture plays.
    const faster = searchPhrases(pickContext(reading(moving), 'do', nothing), 'crab faster')
    expect(faster[0]?.text).toContain('speed across')
    expect(faster[1]?.text).toContain('Look at')
  })
})

describe('names of what was deleted', () => {
  const without = (doc: ProjectDoc, id: string): ProjectDoc => ({
    ...doc,
    things: doc.things.filter((thing) => thing.id !== id),
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      copies: scene.copies.filter(({ thing }) => thing !== id),
    })),
  })
  const start = beach([hit])
  const wreck = without(without(start, 't_crab'), 't_bubble')
  const read = (project: ProjectDoc, gone: ReadonlyMap<string, string>): Reading => ({
    ...reading(project),
    gone,
  })
  it('are kept from the edit that deleted them, and nobody needs them after an undo', () => {
    const put: Command<ProjectDoc> = { id: 'things.put', label: () => 'put', run: (_, doc) => doc }
    const { project } = createBench({ project: start, commands: { things: [put] } })
    const names = goneNames(project)
    expect(goneNames(project)).toBe(names)
    project.run(put, without(start, 't_crab'))
    const now = read(project.get().committed, names.get())
    const lost = lostIn(now, hit).map(({ id }) => id)
    expect(lostWords(now, lost)).toBe('Crab is missing.')
    expect(createReader().read(now, hit, null).text).toMatch(
      /^When Bubble touches Crab, do remove Crab, for each Crab/,
    )
    project.undo()
    expect(lostIn(read(project.get().committed, names.get()), hit)).toEqual([])
    project.run(put, wreck)
    const both = read(wreck, names.get())
    expect(
      lostWords(
        both,
        lostIn(both, hit).map(({ id }) => id),
      ),
    ).toBe('Bubble and Crab are missing.')
  })
  it('are looked for in older versions, once, newest first', async () => {
    const { project } = createBench({ project: wreck, commands: {} })
    const names = goneNames(project)
    const asked: number[] = []
    const older = {
      versions: async () => [{ id: 9 }, { id: 8 }, { id: 7 }, { id: 6 }],
      readVersion: async (id: number) => {
        asked.push(id)
        return id === 9 ? null : id === 8 ? without(start, 't_crab') : start
      },
    }
    await names.search(['t_bubble', 't_crab'], older)
    expect([...names.get()]).toEqual([
      ['t_bubble', 'Bubble'],
      ['t_crab', 'Crab'],
    ])
    expect(asked).toEqual([9, 8, 7])
    await names.search(['t_bubble', 't_crab'], older)
    expect(asked).toHaveLength(3)
  })
  it('are not made up', () => {
    const now = read(without(start, 't_crab'), new Map())
    expect(lostWords(now, ['t_crab'])).toBe('It uses a Thing that was deleted.')
    // What is turned off stops nothing.
    const off = { ...hit, when: hit.when.map((step) => ({ ...step, off: true as const })), do: [] }
    expect(lostIn(now, off as Rule)).toEqual([])
    expect(lostIn(now, { ...hit, do: [] })).toEqual([{ id: 't_crab', step: 'x_1' }])
    expect(lostWords(now, ['t_crab', 'v_x'])).toBe(
      'It uses a Thing that was deleted. It uses a Value that was deleted.',
    )
    expect(createReader().read(now, hit, null).text).toMatch(/Bubble touches a Thing that was deleted/)
  })
})

describe('the example of what to type', () => {
  const some = (ids: string[], rules: Rule[] = []) => {
    const doc = beach(rules)
    const things = doc.things.filter(({ id }) => ids.includes(id))
    const scenes = doc.scenes.map((scene) => ({
      ...scene,
      copies: scene.copies.filter(({ thing }) => ids.includes(thing)),
    }))
    return { ...doc, things, scenes, groups: [] } as ProjectDoc
  }
  const say = (doc: ProjectDoc, side: 'when' | 'do', of: Rule = nothing) =>
    exampleFor(pickContext(reading(doc), side, of))
  it.each([
    [['t_crab', 't_gull'], 'when', 'Crab touches Gull'],
    [['t_crab', 't_gull'], 'do', 'remove Crab'],
    [['t_crab'], 'when', 'the pointer presses Crab'],
    [['t_crab'], 'do', 'remove Crab'],
    [[], 'when', 'the scene starts'],
    [[], 'do', 'restart the game'],
  ] as const)('%j, %s: %s', (ids, side, words) => {
    const doc = some([...ids])
    expect(say(doc, side)).toBe(words)
    // Whoever types it gets it.
    expect(first(doc, side, words)).toBe(words)
  })
  it('after “Bubble touches Crab”, the Crab is removed', () => {
    expect(say(beach([hit]), 'do', hit)).toBe('remove Crab')
    expect(first(beach([hit]), 'do', 'remove Crab', hit)).toBe('remove those Crabs')
  })
})

describe('search over plain words', () => {
  const doc = beach([hit, nothing])
  it.each([
    ['bub tou cra', 'Bubble touches Crab'],
    ['bubble hits crab', 'Bubble touches Crab'],
    ['crab bubble', 'Crab touches Bubble'],
    ['crab touches crab', 'Crab touches the other Crab'],
    ['score at least 100', 'Score is at least 100'],
    ['score above tide', 'Score is above Tide'],
    ['every 3 seconds', 'every 3 seconds'],
    ['no crab left', 'there is no Crab left'],
    ['fire pressed', 'Fire is pressed'],
    ['not open', 'Open: no'],
    ['crab health below 3', "Crab's health is below 3"],
  ])('when: %s', (typed, text) => expect(first(doc, 'when', typed)).toBe(text))
  it.each([
    ['remove crab', 'remove those Crabs'],
    ['kill crab', 'remove those Crabs'],
    ['add 10 score', 'add 10 to Score'],
    ['take 1 crab health', "take 1 from those Crabs' health"],
    ['add crab points to score', "add those Crabs' points to Score"],
    ['say crab "Hello There"', 'each of those Crabs says “Hello There”'],
    ['launch bubble towards crab', 'launch Bubble towards the nearest of those Crabs at speed 300'],
  ])('do: %s', (typed, text) => expect(first(doc, 'do', typed, hit)).toBe(text))
  it('finds nothing in nonsense', () => expect(first(doc, 'when', 'zzz')).toBeUndefined())
})

describe('what comes next', () => {
  it('an empty gap first, then a number nobody has looked at, and not after typing it all', () => {
    const add = act('x', 'value.add', { value: { value: 'v_score' } })
    expect(emptyGap(add)).toBeNull()
    expect(nextGap(add, false)).toBe('amount')
    expect(nextGap(add, true)).toBeNull()
    expect(nextGap(act('x', 'value.add', { value: { value: 'v_score' }, amount: 10 }), false)).toBeNull()
    expect(nextGap(act('x', 'copy.create', { at: crab }), true)).toBe('thing')
  })
  it('another verb keeps the names that fit', () => {
    const chosen = { kind: 'step' as const, word: 'copy.isNear', with: { a: bubble } }
    expect(keepWhatFits(when('x', 'copy.touches', { a: bubble, b: crab }), chosen)).toEqual({
      a: bubble,
      b: crab,
    })
  })
})

describe('changes to rules', () => {
  it('an “or” with one branch left is a plain condition again', () => {
    const two = addStep(hit, { kind: 'add', side: 'when', block: 'x_1', id: 'x_9' }, when('x_9', 'always'))
    expect(two.when).toMatchObject([{ any: [[{ id: 'x_1' }], [{ id: 'x_9' }]] }])
    expect(changeStep(two, 'x_1', () => null).when).toMatchObject([{ id: 'x_9' }])
  })
  it('moves count places as they were', () => {
    const rows: Row[] = ['a', 'b', 'c'].map((id) => rule(`r_${id}`, [], []))
    const order = (to: number) => moveRow(rows, 'r_a', { parent: null, index: to }).map(({ id }) => id)
    expect(order(2)).toEqual(['r_b', 'r_a', 'r_c'])
    expect(order(3)).toEqual(['r_b', 'r_c', 'r_a'])
    expect(order(0)).toEqual(['r_a', 'r_b', 'r_c'])
  })
  it('steps do not move past the ends', () => {
    expect(moveStep(hit, 'x_1', -1)).toEqual(hit)
    expect(moveStep(hit, 'x_2', 1)).toEqual(hit)
  })
  it('the first of several does not go round to the end', () => {
    const acts = [act('x_a', 'scene.restart'), act('x_b', 'scene.restart'), act('x_c', 'scene.restart')]
    expect(moveStep(rule('r', [], acts), 'x_a', -1).do.map(({ id }) => id)).toEqual(['x_a', 'x_b', 'x_c'])
  })
  it('numbers go to rules only, through sections and past comments', () => {
    const note: Row = { kind: 'note', id: 'r_note', text: 'Hello' }
    const section: Row = { kind: 'section', id: 'r_s', name: 'Scoring', items: [rule('r_b', [], [])] }
    expect([...numbersIn([rule('r_a', [], []), note, section, rule('r_c', [], [])])]).toEqual([
      ['r_a', 1],
      ['r_b', 2],
      ['r_c', 3],
    ])
  })
  it('opposites', () => {
    expect(opposite(when('x', 'value.compare', { op: '<' }), false)).toMatchObject({ with: { op: '>=' } })
    expect(opposite(when('x', 'copy.touches', { a: bubble, b: crab }), false)).toMatchObject({
      test: 'copy.isTouching',
      not: true,
    })
    expect(opposite(when('x', 'pointer.isOver', { who: crab }), false)).toMatchObject({
      test: 'pointer.isOverNone',
    })
    expect(opposite(when('x', 'scene.starts'), false)).toBeNull()
  })
  it('an otherwise for each keeps both halves together', () => {
    const rows = [hit, rule('r_else', [], [act('x_5', 'scene.restart')], { otherwise: true })]
    const [whole, ...rest] = decideForEach(rows, 'r_else', crab, random)
    expect(rest).toEqual([])
    expect(whole).toMatchObject({
      when: [],
      loop: { kind: 'each', of: crab },
      rules: [{ id: 'r_hit' }, { id: 'r_else' }],
    })
    expect(placeOf([whole as Row], 'r_else')).toEqual({ parent: whole?.id, index: 1 })
  })
})

describe('sums and words', () => {
  const now = reading(beach())
  it('go to the project and back', () => {
    for (const text of ['Score / 2', 'round(Tide * 1.5)', 'min(Score, 10) + 3']) {
      const read = readFormula(now, text, 'number')
      expect(read.ok && typeof read.value === 'object' && formulaToText(now, read.value.f)).toBe(text)
    }
    const words = readWords(now, 'Well done! [Score] of [[10]')
    expect(words).toMatchObject({ ok: true, value: { f: '"Well done! " & [v_score] & " of [10]"' } })
    expect(words.ok && wordsToText(now, words.value)).toBe('Well done! [Score] of [[10]')
  })
  it('nothing in the words vanishes: long numbers stay, and what is too long says so', () => {
    const long = `1${'0'.repeat(24)}`
    for (const typed of [`a [${long}] b`, `a [-${long}] b`, 'a [0.0000000001] b', 'a [yes] b', 'a ["c"] b']) {
      const read = readWords(now, typed)
      expect(read.ok).toBe(true)
      const { f } = read.value as { f: string }
      expect(parseFormula(f).ok).toBe(true)
      expect(f).toMatch(/^"a " & .+ & " b"$/)
    }
    expect(readWords(now, `[${long}]`).value).toEqual({ f: `"" & ${long}` })
    for (const times of [300, 2000]) {
      const much = '[Score] '.repeat(times)
      const message = expect.stringMatching(/very long/)
      expect(readWords(now, much)).toMatchObject({ ok: false, message, value: much })
    }
  })
  it('a name does not end in the middle of a word', () => {
    expect(textToFormula(now, 'Scores').unknown?.word).toBe('Scores')
  })
  it("take a Thing's own timer, and offer Things where one is wanted", () => {
    const typed = 'timeLeft("Nap", Crab) + 1'
    expect(readFormula(now, typed, 'number')).toMatchObject({
      ok: true,
      value: { f: 'timeLeft("Nap", [t_crab]) + 1' },
    })
    expect(formulaToText(now, 'timeLeft("Nap", [t_crab]) + 1')).toBe(typed)
    const offered = (text: string) =>
      suggestions(now, text, text.length, new Set(), 'number', { other: false, made: new Set() }).list.map(
        ({ words }) => words,
      )
    expect(offered('timeLeft("Nap", ')).toContain('Crab')
    expect(offered('timeLeft("Nap", ')).not.toContain('Score')
    expect(offered('min(timeLeft("Nap"), ')).toContain('Score')
  })
  it('suggest the name that was meant, letters swapped too', () => {
    expect(readFormula(now, 'Scroe + 1', 'number')).toMatchObject({
      ok: false,
      message: expect.stringContaining('Did you mean Score?'),
      value: { f: 'Scroe + 1' },
    })
  })
})

describe('overview', () => {
  const doc = beach([hit])
  const index = indexProject(doc)
  it('says the most that a rule does to each', () => {
    expect([...touchesOf(hit)]).toEqual([
      ['t_bubble', 'looks'],
      ['t_crab', 'removes'],
    ])
    expect(touchWords(index, touchesOf(hit))).toBe('Looks at Bubble. Removes Crab.')
  })
  it('a Group stands for its members', () => {
    const baddies = rule('r_b', [when('x_b', 'copy.noneLeft', { who: { ref: 'g_baddies' } })], [])
    expect(touchOf(index, baddies, 't_gull')).toBe('looks')
    expect(touchOf(index, baddies, 't_bubble')).toBeNull()
  })
  it('“changes Crab” leaves out rules that only look', () => {
    const facts = { index, textOf: () => '', isUnfinished: () => false, hasFired: () => false }
    const about = (id: string) =>
      passes({ ...NO_FILTER, about: [{ id, changes: true }] }, hit, '', false, facts)
    expect([about('t_crab'), about('t_bubble')]).toEqual([true, false])
  })
  it('off counts a section that is off, and every word of a search has to be there', () => {
    const facts = { index, textOf: () => 'When Bubble', isUnfinished: () => false, hasFired: () => false }
    const off = (sectionOff: boolean) => passes({ ...NO_FILTER, states: ['off'] }, hit, '', sectionOff, facts)
    expect([off(true), off(false)]).toEqual([true, false])
    const words = (typed: string) => passes({ ...NO_FILTER, words: typed }, hit, 'Scoring', false, facts)
    expect([words('bubble scor'), words('bubble gate')]).toEqual([true, false])
  })
  it('two questions of one name with different choices, and an answer nobody offers', () => {
    const ask = (id: string, ...choices: string[]) =>
      rule(
        `r_${id}`,
        [when(`x_${id}`, 'scene.starts')],
        [
          act(`x_${id}a`, 'speech.ask', {
            who: crab,
            text: 'Hm?',
            name: 'Toll',
            ...Object.fromEntries(choices.map((words, i) => [`choice${i + 1}`, words])),
          }),
        ],
      )
    const wait = rule('r_w', [when('x_w', 'speech.answered', { name: 'Toll', choice: 3 })], [])
    const found = talkProblems(indexProject(beach([ask('one', 'Yes', 'No'), ask('two', 'Yes'), wait])))
    expect([...found.keys()]).toEqual(['r_two', 'r_w'])
  })
})

describe('clipboard', () => {
  it('finds the names of another project, inside formulas too', () => {
    const add = rule(
      'r_add',
      [],
      [act('x_a', 'value.add', { value: { value: 'v_score' }, amount: { f: '[t_crab.v_points] + 1' } })],
    )
    const from = beach([hit, add])
    const clip = readClip(JSON.stringify(makeClip(from, { rows: [hit, add] })))
    if (!clip) throw new Error('unreadable')
    const other = swapId(swapId(beach(), 't_crab', 't_krab'), 'v_points', 'v_worth')
    const pasted = pasteRows(other, 's_beach', clip, random)
    expect(pasted?.missing).toEqual([])
    expect(pasted?.what).toMatchObject([
      { when: [{ with: { b: { ref: 't_krab' } } }] },
      { do: [{ with: { amount: { f: '[t_krab.v_worth] + 1' } } }] },
    ])
    expect(pasted?.what[0]?.id).not.toBe('r_hit')
    const without = { ...beach(), things: beach().things.filter(({ id }) => id !== 't_crab') }
    expect(fitClip(without, clip, clip).missing.map(({ name }) => name)).toEqual(['Crab', 'points'])
  })
  it('a Value is not taken for a Thing of the same name', () => {
    const clip = makeClip(beach([hit]), { rows: [hit] })
    const doc = beach()
    const other = {
      ...doc,
      things: doc.things.filter(({ id }) => id !== 't_crab'),
      values: [...doc.values, { id: 'v_crab', name: 'Crab', type: 'number', start: 0 }],
    } as ProjectDoc
    expect(fitClip(other, clip, clip).missing.map(({ name }) => name)).toEqual(['Crab'])
  })
  it('refuses rows that would stop the project from opening', () => {
    const rows = [{ ...hit, when: 'no' }] as never
    expect(pasteRows(beach(), 's_beach', { knockabout: 'rules', names: [], rows }, random)).toBeNull()
    const deep = [{ ...hit, pace: { kind: 'never' } }] as never
    expect(pasteRows(beach(), 's_beach', { knockabout: 'rules', names: [], rows: deep }, random)).toBeNull()
  })
  it('conditions and actions get ids of their own', () => {
    const pasted = pasteSteps(
      beach(),
      makeClip(beach([hit]), { steps: [...hit.when, ...hit.do] as never }),
      random,
    )
    expect(pasted?.what).toHaveLength(2)
    expect(pasted?.what.some(({ id }) => id === 'x_1' || id === 'x_2')).toBe(false)
  })
  it('refuses what is not rules', () => {
    for (const text of [
      '',
      '{}',
      '[]',
      '{"knockabout":"rules"}',
      '{"knockabout":"rules","names":[{}],"rows":[]}',
    ])
      expect(readClip(text)).toBeNull()
    expect(
      pasteRows(
        beach(),
        's_beach',
        { knockabout: 'rules', names: [], rows: [{ kind: 'rule' }] } as never,
        random,
      ),
    ).toBeNull()
  })
})

describe('reading rules again', () => {
  it('reads one rule again when one changes, and all when a name does', () => {
    const reader = createReader()
    const other = rule('r_other', [when('x_7', 'scene.starts')], [])
    const before = beach([hit, other])
    const read = (doc: ProjectDoc, each: Rule) => reader.read(reading(doc), each, null)
    const kept = read(before, other)
    const next = {
      ...before,
      scenes: before.scenes.map((scene) => ({ ...scene, rules: { items: [{ ...hit, off: true }, other] } })),
    }
    expect(read(next, other)).toBe(kept)
    const renamed = {
      ...next,
      things: next.things.map((thing) => (thing.id === 't_crab' ? { ...thing, name: 'Lobster' } : thing)),
    }
    expect(read(renamed, hit).text).toContain('Lobster')
    expect(read(renamed, other)).not.toBe(kept)
  })
})

describe('reading in its place', () => {
  it('an otherwise follows the rule above it, and directions follow the ground', () => {
    const reader = createReader()
    const other = rule('r_else', [], [act('x_5', 'scene.restart')], { otherwise: true })
    const now = reading(beach([hit, other]))
    const gone = rule('r_gone', [when('x_g', 'copy.noneLeft', { who: gull })], [])
    const read = (above: Rule) => JSON.stringify(reader.read(now, other, above))
    expect(read(hit)).not.toBe(read(gone))
    const go = rule('r_go', [], [act('x_go', 'copy.launch', { who: crab, direction: 0, speed: 10 })])
    const doc = beach([go])
    const on = (ground: 'flat' | 'isometric') => reader.read({ ...reading({ ...doc }), ground }, go, null)
    expect(on('flat')).not.toBe(on('isometric'))
  })
})

describe('the commands', () => {
  const section: Row = { kind: 'section', id: 'r_s', name: 'Scoring', items: [hit] }
  const start = (rows: Row[]) => {
    const { project } = createBench({
      project: beach(rows as Rule[]),
      commands: { rulebook: RULEBOOK_COMMANDS },
    })
    return { project, doc: () => project.get().committed }
  }
  it('to the shared rules and back', () => {
    const { project, doc } = start([hit])
    project.run(moveToBook, { from: 's_beach', to: 'shared', id: 'r_hit' })
    expect(doc().scenes[0]?.rules.items).toEqual([])
    expect(doc().sharedRules.items).toMatchObject([{ id: 'r_hit' }])
  })
  it('a heading goes and its rules stay', () => {
    const { project, doc } = start([section])
    project.run(openSection, { book: 's_beach', id: 'r_s' })
    expect(doc().scenes[0]?.rules.items).toMatchObject([{ id: 'r_hit' }])
  })
  it('an empty note goes, and turning says which way', () => {
    const { project, doc } = start([hit])
    project.run(setNote, { book: 's_beach', id: 'r_hit', text: 'Ouch' })
    project.run(setNote, { book: 's_beach', id: 'r_hit', text: '' })
    expect(doc().scenes[0]?.rules.items[0]).not.toHaveProperty('note')
    expect(turn.label?.(doc(), { book: 's_beach', id: 'r_hit', off: true })).toBe('turn rule 1 off')
  })
})

describe('Play', () => {
  it('counts, dates and explains', () => {
    const tide = rule(
      'r_tide',
      [when('x_t', 'value.compare', { left: { f: '[v_tide]' }, op: '>=', right: 100 })],
      [],
    )
    const marks = createMarks(() => reading(beach([hit, tide])))
    const entry = (id: string, fired: boolean) => ({
      rule: id,
      fired,
      picked: [],
      failed: fired ? null : { step: 'x_t', values: { left: 40 }, count: 0 },
    })
    marks.ask('r_tide')
    marks.add([
      { step: 1, scene: 's', rules: [entry('r_hit', true)] },
      { step: 2, scene: 's', rules: [entry('r_hit', true)] },
    ])
    expect(marks.mark('r_hit')).toMatchObject({ now: true, times: 2, ago: 0 })
    marks.add([{ step: 182, scene: 's', rules: [entry('r_tide', false)] }])
    expect(marks.mark('r_hit')).toMatchObject({ now: false, times: 2, ago: 3 })
    expect(marks.mark('r_tide')?.why).toBe('Did not run: “Tide is at least 100” was not true. Tide was 40.')
  })
  it('an action that found nobody says so, until the rule runs again and finds somebody', () => {
    const now = () => reading(beach([hit]))
    const marks = createMarks(now)
    const ran = (step: number, nobody?: Nobody[]) => ({
      ...{ step, scene: 's' },
      rules: [{ rule: 'r_hit', fired: true, picked: [], failed: null, ...(nobody ? { nobody } : {}) }],
    })
    marks.add([ran(1), ran(2, [{ step: 'x_2', who: 't_crab', why: 'none' }])])
    const text = createReader().read(now(), hit, null)
    const said = () => nobodyIn(now(), text, marks.mark('r_hit') as RuleMark)
    expect(said()).toEqual([expect.stringMatching(/^Remove .*Crabs?: there was no Crab\.$/)])
    marks.add([{ step: 3, scene: 's', rules: [] }])
    expect(said()).toHaveLength(1)
    marks.add([ran(4)])
    expect(said()).toEqual([])
  })
  it('in the words of the reasons', () => {
    const doc = {
      ...beach([hit]),
      groups: [{ id: 'g_bad', name: 'Baddies', things: ['t_crab'], values: [] }],
    }
    const words = (who: string, why: Nobody['why'] = 'none') =>
      nobodyWords(reading(doc as ProjectDoc), { who, why })
    expect([
      ...['t_crab', 't_crab~other', 't_crab~new', 'g_bad', 'any_solid'].map((who) => words(who)),
      ...[words('t_crab', 'gone'), words('g_bad', 'gone'), words('t_crab', 'apart')],
    ]).toEqual([
      'there was no Crab',
      'there was no other Crab',
      'there was no new Crab',
      'there were no Baddies',
      'there was no Solid thing',
      'every Crab was gone already',
      'the Baddies were gone already',
      'no Crab was on a layer that can be reached',
    ])
  })
  const why = (rules: Row[], id: string, step: string, values: Record<string, number | string>) =>
    whyWords(reading(beach(rules as Rule[])), id, { step, values, count: 0 })
  it('a rule that has run says so, and how things are now', () => {
    const now = (values: Record<string, number | string>) =>
      whyWords(reading(beach([hit])), 'r_hit', { step: 'x_1', values, count: 0 }, true)
    expect(now({ t_bubble: 1, t_crab: 0 })).toBe('Now there are no Crabs left.')
    expect(now({ t_bubble: 1, t_crab: 2, missed: 'footprints', by: 30.4, a: 1, b: 2 })).toBe(
      'Now there is 1 Bubble and 2 Crabs. The nearest two are 30 apart.',
    )
    expect(now({ t_bubble: 1, t_crab: 1, missed: 'nothing', by: 0 })).toMatch(/They are still touching\.$/)
    expect(now({})).toBe('')
    const mark = { now: false, ago: 2, times: 1, why: null }
    expect(ranWords(mark)).toBe('Ran once, 2 seconds ago.')
    expect(ranWords({ ...mark, times: 3 })).toBe('Ran 3 times, last 2 seconds ago.')
    expect(ranWords({ ...mark, ago: null })).toBe('Ran once.')
    expect(ranWords({ ...mark, ago: 0, now: true })).toBe('Ran once, just now.')
    expect(ranWords({ ...mark, ago: null, times: 0 })).toBe('Has not run yet.')
  })
  it('says how near they came', () => {
    const say = (values: Record<string, number | string>) => why([hit], 'r_hit', 'x_1', values)
    const start = 'Did not run: “Bubble touches Crab” was not true.'
    expect(say({ t_bubble: 3, t_crab: 5, missed: 'footprints', by: 40.26, a: 1, b: 2 })).toBe(
      `${start} There were 3 Bubbles and 5 Crabs. The nearest two were 40 apart.`,
    )
    expect(say({ t_bubble: 1, t_crab: 1, missed: 'footprints', by: 0.2, a: 1, b: 2 })).toMatch(
      /were 1 apart\.$/,
    )
    const out = { t_bubble: 1, t_crab: 1, missed: 'footprints', by: 2249.35, a: 1, b: 2 }
    expect(say({ ...out, outside: 'a' })).toBe(
      `${start} There was 1 Bubble and 1 Crab. The Bubble is outside the scene.`,
    )
    expect(say({ ...out, t_crab: 3, outside: 'b' })).toMatch(
      /3 Crabs\. The nearest Crab is outside the scene\.$/,
    )
    expect(say({ ...out, outside: 'both' })).toMatch(/The Bubble and the Crab are outside the scene\.$/)
    expect(say({ t_bubble: 1, t_crab: 1, missed: 'heights', by: 40, a: 1, b: 2 })).toBe(
      `${start} There was 1 Bubble and 1 Crab. One was over the other, but 40 too high.`,
    )
    expect(say({ t_bubble: 1, t_crab: 0 })).toBe(`${start} There were no Crabs.`)
    expect(say({ t_bubble: 1, t_crab: 1, missed: 'nothing', by: 0, a: 1, b: 2 })).toContain(
      'touching already',
    )
  })
  it('does not count Copies for a “no”, nor the other one twice', () => {
    const none = rule('r_n', [when('x_n', 'copy.isTouching', { a: bubble, b: crab }, { not: true })], [])
    expect(why([none], 'r_n', 'x_n', { t_bubble: 1, t_crab: 2 })).toMatch(/was not true\.$/)
    const other = { ref: 't_crab', as: 'other' } as const
    const two = rule('r_two', [when('x_two', 'copy.touches', { a: crab, b: other })], [])
    expect(why([two], 'r_two', 'x_two', { t_crab: 4, 't_crab~other': 4 })).toMatch(/There were 4 Crabs\.$/)
  })
  it('a rule that fired in the middle of a batch is lit for half a second, and only its own step when paused', () => {
    const marks = createMarks(() => reading(beach([hit])))
    const steps = (from: number, to: number, fires: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        step: from + i,
        scene: 's',
        rules: from + i === fires ? [{ rule: 'r_hit', fired: true, picked: [], failed: null }] : [],
      }))
    marks.setPhase('playing')
    marks.add(steps(1, 6, 3))
    expect(marks.mark('r_hit')).toMatchObject({ now: true, times: 1 })
    marks.add(steps(7, 32, 0))
    expect(marks.mark('r_hit')).toMatchObject({ now: true, times: 1 })
    marks.setPhase('paused')
    expect(marks.mark('r_hit')?.now).toBe(false)
    marks.setPhase('playing')
    marks.add(steps(33, 33, 0))
    expect(marks.mark('r_hit')).toMatchObject({ now: false, times: 1, ago: 0 })
  })
  it('explains only the rule that was asked about', () => {
    const marks = createMarks(() => reading(beach([hit])))
    const failed = { step: 'x_1', values: { t_bubble: 1, t_crab: 0 }, count: 0 }
    marks.add([{ step: 1, scene: 's', rules: [{ rule: 'r_hit', fired: false, picked: [], failed }] }])
    expect(marks.mark('r_hit')?.why ?? null).toBeNull()
  })
  it('says why when it was not a condition', () => {
    const inOff: Row = { kind: 'section', id: 'r_s', name: 'Scoring', off: true, items: [hit] } as never
    expect(why([inOff], 'r_hit', 'r_hit', { why: 'off' })).toBe('Did not run. The section Scoring is off.')
    expect(why([hit], 'r_hit', 'r_hit', { why: 'off' })).toBe('Did not run. It is off.')
    expect(why([hit], 'r_hit', 'r_hit', { why: 'otherwise' })).toBe('Did not run. The rule before it ran.')
  })
  it('says what was left of a timer', () => {
    const again = rule('r_t', [when('x_t', 'timer.finishes', { name: 'Again' })], [])
    expect(why([again], 'r_t', 'x_t', { seconds: 1.52 })).toMatch(/It had 1\.5 seconds left\.$/)
    expect(why([again], 'r_t', 'x_t', { seconds: 0 })).toMatch(/It was not running\.$/)
  })
  it('a rule that has gone still gets an answer', () =>
    expect(whyWords(reading(beach()), 'r_gone', { step: 'x', values: {}, count: 0 })).toBe('Did not run.'))
})

it('juice that fits the action, without a second sound', () => {
  const index = indexProject(beach())
  const loud = { ...hit, do: [...hit.do, act('x_s', 'sound.play')] }
  expect(suggestJuice(index, loud, act('x_z', 'value.take'))).toEqual({ preset: 'hit', sound: false })
})
it('"once" is said only of what does not run in every step', () => {
  const says = (test: string, more = {}) => {
    const of = { ...rule('r_o', [when('x_1', test, { who: crab })], [act('x_2', 'scene.restart')]), ...more }
    return createReader().read(reading(beach([of])), of, null).text
  }
  expect(says('copy.isOutside')).not.toContain('once')
  expect(says('copy.isOutside', { pace: { kind: 'once' } })).toContain('restart this scene, once')
  expect(says('copy.appears')).toContain('restart this scene, once')
})
describe('juice for something that is removed', () => {
  /** Bubble is the player, unless told otherwise. */
  const after = (
    traits: Partial<Record<'t_bubble' | 't_crab', [string, object?]>>,
    of: Rule = hit,
    who = 't_crab',
  ) => {
    const doc = beach([of])
    const things = doc.things.map((thing) => {
      const [type, settings = {}] = traits[thing.id as 't_crab'] ?? []
      return type ? { ...thing, traits: [{ id: 'q_1', type, settings }] } : thing
    })
    return suggestJuice(
      indexProject({ ...doc, things } as ProjectDoc),
      of,
      act('x_2', 'copy.remove', { who: { ref: who } }),
    ).preset
  }
  const player = { t_bubble: ['topDownMover'] as [string] }
  const touching = (test: string, more = {}) => ({
    ...hit,
    when: [{ ...when('x_1', test, { a: crab, b: bubble }), ...more }],
  })
  it('a star that the player touches is picked up', () => {
    expect(after(player)).toBe('pickup')
    expect(after(player, touching('copy.isTouching'))).toBe('pickup')
    // Nobody has a trait yet.
    expect(after({})).toBe('pickup')
  })
  it('what moves or stands in the way blows up, and so does the player', () => {
    for (const type of ['solid', 'chaser', 'projectile', 'bouncer', 'pathFollower', 'car'])
      expect(after({ ...player, t_crab: [type] }), type).toBe('explosion')
    expect(after(player, hit, 't_bubble')).toBe('explosion')
  })
  it('and what is hit by something that nobody plays, or is not touched', () => {
    expect(after({ t_bubble: ['projectile'] })).toBe('explosion')
    expect(after({ t_bubble: ['topDownMover', { controlledBy: 'rules' }] })).toBe('explosion')
    expect(after(player, touching('copy.isTouching', { not: true }))).toBe('explosion')
    expect(after(player, touching('copy.touches', { off: true }))).toBe('explosion')
    expect(after(player, touching('copy.isNear'))).toBe('explosion')
  })
  it('a player in a Group', () => {
    // The Baddies are Crab and Gull.
    const baddies = { ref: 'g_baddies' }
    const of = { ...hit, when: [when('x_1', 'copy.touches', { a: baddies, b: bubble })] }
    expect(after({ t_crab: ['car'] }, of, 't_bubble')).toBe('pickup')
  })
  it('is offered for one action, with a place in the scene if there is one, until the rule has some', () => {
    const add = act('x_9', 'value.add', { value: { value: 'v_score' } })
    const remove = hit.do[0] as Rule['do'][0]
    expect(bestForJuice({ ...hit, do: [add, remove] })?.id).toBe('x_2')
    expect(bestForJuice({ ...hit, do: [add] })?.id).toBe('x_9')
    expect(bestForJuice({ ...hit, do: [act('x_8', 'scene.restart')] })).toBeNull()
    expect(
      bestForJuice({ ...hit, do: [add, { ...remove, juice: { preset: 'hit', strength: 3 } }] }),
    ).toBeNull()
  })
})

describe('the desk', () => {
  const start = (rules: Rule[] = [hit]) => {
    const bench = createBench({ project: beach(rules), commands: { rulebook: RULEBOOK_COMMANDS } })
    const desk = createDesk(bench, () => ({ random, announce() {} }))
    return { bench, desk, rules: () => bench.project.get().committed.scenes[0]?.rules.items ?? [] }
  }
  it('new words stand where the view really starts, also when it follows something', () => {
    const project = beach([hit])
    const [scene] = project.scenes
    const thing = project.things.find(({ id }) => id === scene?.copies[0]?.thing)
    const [first] = scene?.copies ?? []
    if (!scene || !thing || !first) throw new Error('The beach is empty')
    const layers = scene.layers.filter(({ fixed }) => !fixed)
    const [ground] = layers
    if (!ground) throw new Error('No ground')
    const followed = { ...thing, traits: [{ type: 'cameraTarget' as const, on: true, settings: {} }] }
    const copy = { ...first, layer: ground.id, x: 2000, y: 180 }
    const wide = { ...scene, width: 3000, height: 360, layers: [ground], copies: [copy] }
    const bench = createBench({
      project: {
        ...project,
        things: project.things.map((each) => (each === thing ? followed : each)),
        scenes: [wide],
      },
      commands: { rulebook: RULEBOOK_COMMANDS },
    })
    const desk = createDesk(bench, () => ({ random, announce() {} }))
    desk.openGap('r_hit', { kind: 'step', id: 'x_2' }, 'step', false)
    desk.choose(
      {
        kind: 'step',
        word: 'text.set',
        with: { who: { ref: NEW_THING }, text: 'Hi' },
        need: { kind: 'words' },
      },
      'click',
    )
    const made = bench.project.get().project.scenes[0]?.copies.at(-1)
    expect(made?.id).not.toBe(first.id)
    expect(made).toMatchObject({ x: 2000, y: 180 - project.viewSize.height / 4 })
  })
  it('puts a begun rule away when there is nothing left for it to do, and Undo brings it back', () => {
    const { bench, desk, rules } = start()
    const begin = () => {
      desk.addRule(null)
      desk.choose({ kind: 'step', word: 'scene.starts', with: {} }, 'click')
    }
    begin()
    expect(rules().length).toBe(2)
    desk.putAway()
    expect(rules().map(({ id }) => id)).toEqual(['r_hit'])
    expect(desk.get().open).toBeNull()
    bench.project.undo()
    expect(rules().length).toBe(2)
    expect(rules()[1]).toMatchObject({ when: [{ test: 'scene.starts' }] })
    bench.project.undo()
    expect(rules().length).toBe(1)
    // Nothing chosen at all: as if "+ Rule" had not been pressed.
    desk.addRule(null)
    desk.putAway()
    expect(rules().length).toBe(1)
    expect(bench.project.get().redo).not.toBe('put away the begun rule')
  })
  it('keeps a begun rule that does something, and one that was there before', () => {
    const { bench, desk, rules } = start()
    desk.addRule(null)
    desk.choose({ kind: 'step', word: 'scene.starts', with: {} }, 'click')
    desk.choose({ kind: 'step', word: 'scene.restart', with: {} }, 'click')
    desk.putAway()
    expect(rules().length).toBe(2)
    // Nor one with something to do in the rule inside it.
    desk.addRule(null)
    desk.choose({ kind: 'step', word: 'scene.starts', with: {} }, 'click')
    desk.addNested(rules().at(-1)?.id ?? '', true)
    desk.choose({ kind: 'step', word: 'scene.restart', with: {} }, 'click')
    desk.putAway()
    expect(rules().length).toBe(3)
    bench.project.undo()
    expect(rules().length).toBe(2)
    desk.addRule(null)
    desk.choose({ kind: 'step', word: 'scene.starts', with: {} }, 'click')
    desk.finish()
    expect(rules().length).toBe(3)
    const old = rules().find((row) => row.kind === 'rule' && !row.do[0]?.act)
    desk.openRule(old?.id ?? '')
    desk.putAway()
    expect(rules().length).toBe(3)
  })
  it('a Value made for a phrase comes and goes with it', () => {
    const { bench, desk, rules } = start()
    const values = () => bench.project.get().committed.values.length
    const before = values()
    desk.openGap('r_hit', { kind: 'step', id: 'x_2' }, 'step', false)
    const def = newValueDef('Coins')
    const say = { kind: 'step' as const, word: 'value.add', with: { value: { value: NEW_VALUE }, amount: 1 } }
    desk.choose({ kind: 'makeValue', def, say }, 'click')
    expect(values()).toBe(before + 1)
    const made = bench.project.get().committed.values.at(-1)
    expect((rules()[0] as Rule).do[0]?.with).toMatchObject({ value: { value: made?.id } })
    expect(made?.id).not.toBe(NEW_VALUE)
    bench.project.undo()
    expect(values()).toBe(before)
    expect((rules()[0] as Rule).do[0]?.act).toBe('copy.remove')
    expect(desk.isBuilding()).toBe(false)
  })
  it('and a Value of a Thing goes to that Thing', () => {
    const { bench, desk, rules } = start()
    const now = () => bench.project.get().committed
    const [owner] = now().things
    const of = owner?.id as string
    const own = () => now().things.find(({ id }) => id === of)?.values ?? []
    const [before, games] = [own().length, now().values.length]
    desk.openGap('r_hit', { kind: 'step', id: 'x_2' }, 'step', false)
    const with_ = { value: { value: NEW_VALUE, of: { ref: of } }, amount: 1 }
    const say = { kind: 'step' as const, word: 'value.take', with: with_ }
    desk.choose({ kind: 'makeValue', def: newValueDef('Fuel'), of, say } as never, 'click')
    expect(own()).toHaveLength(before + 1)
    expect(now().values).toHaveLength(games)
    expect((rules()[0] as Rule).do[0]?.with).toMatchObject({
      value: { value: own().at(-1)?.id, of: { ref: of } },
    })
    bench.project.undo()
    expect(own()).toHaveLength(before)
  })
  it('an edit elsewhere ends the rule being written, and leaves it sound', () => {
    const { bench, desk, rules } = start()
    desk.addRule()
    desk.choose({ kind: 'step', word: 'scene.starts', with: {} }, 'enter')
    bench.project.run(setRule, { book: 's_beach', rule: { ...hit, off: true } })
    desk.choose({ kind: 'step', word: 'scene.restart', with: {} }, 'enter')
    desk.finish()
    expect(rules()).toMatchObject([
      { off: true },
      { when: [{ test: 'scene.starts' }], do: [{ act: 'scene.restart' }] },
    ])
    expect(validate(bench.project.get().committed).ok).toBe(true)
    desk.destroy()
  })
  it('names rows for the Undo button', () => {
    const { bench, desk } = start([{ ...hit, rules: [rule('r_in', [], [])] }])
    const doc = bench.project.get().committed
    expect([rowName(doc, 'r_hit'), rowName(doc, 'r_in')]).toEqual(['rule 1', 'a rule inside rule 1'])
    desk.destroy()
  })
  it('finishing drops empty steps, and keeps what was partly chosen', () => {
    const { desk, rules } = start()
    desk.openRule('r_hit')
    desk.openAdd('r_hit', 'when')
    desk.choose({ kind: 'subject', with: { who: gull } }, 'click')
    desk.finish()
    expect(rules()[0]).toMatchObject({ when: [{ id: 'x_1' }, { test: null, with: { who: gull } }] })
    desk.destroy()
  })
  it('another verb leaves the part off, with its juice', () => {
    const { bench, desk, rules } = start([
      {
        ...hit,
        do: [
          { ...act('x_2', 'copy.remove', { who: crab }), off: true, juice: { preset: 'hit', strength: 2 } },
        ],
      },
    ])
    expect(bench.project.get().committed.scenes[0]?.rules.items).toHaveLength(1)
    desk.openGap('r_hit', { kind: 'step', id: 'x_2' }, 'step', false)
    desk.choose({ kind: 'step', word: 'copy.stop', with: {} }, 'click')
    expect(rules()[0]).toMatchObject({
      do: [{ act: 'copy.stop', off: true, juice: { preset: 'hit' }, with: { who: crab } }],
    })
    desk.destroy()
  })
  it('an empty step beside a whole one goes when the rule is left', () => {
    const { desk, rules } = start([{ ...hit, when: [...hit.when, { id: 'x_e', test: null, with: {} }] }])
    desk.openRule('r_hit')
    desk.finish()
    expect(rules()[0]).toMatchObject({ when: [{ id: 'x_1' }] })
    expect((rules()[0] as Rule).when).toHaveLength(1)
    desk.destroy()
  })
  it('the last condition leaves a gap behind', () => {
    const { desk, rules } = start()
    desk.part.remove('r_hit', hit.when[0] as never)
    expect((rules()[0] as Rule).when).toMatchObject([{ test: null }])
    desk.destroy()
  })
  it('questions get names of their own, and rules follow a choice that moves up', () => {
    const ask = act('x_q', 'speech.ask', {
      who: crab,
      text: 'Hm?',
      name: 'Question 1',
      choice1: 'Yes',
      choice2: 'No',
    })
    const wait = rule('r_w', [when('x_w', 'speech.answered', { name: 'Question 1', choice: 2 })], [])
    const { desk, rules } = start([rule('r_q', [when('x_s', 'scene.starts')], [ask]), wait])
    desk.openAdd('r_q', 'do')
    desk.choose({ kind: 'step', word: 'speech.ask', with: { who: crab } }, 'click')
    expect((rules()[0] as Rule).do[1]).toMatchObject({ with: { name: 'Question 2' } })
    desk.talk.removeChoice('r_q', ask as never, 1)
    expect(rules()[1]).toMatchObject({ when: [{ with: { choice: 1 } }] })
    desk.destroy()
  })
  it('moves over sections one place at a time', () => {
    const [a, b, c] = ['r_a', 'r_b', 'r_c'].map((id) => ({ ...hit, id })) as [Rule, Rule, Rule]
    const section = { kind: 'section', id: 'r_s', name: 'Scoring', items: [b] } as never
    const { desk, rules } = start([a, section, c])
    const order = () =>
      rules().map((row) => (row.kind === 'section' ? row.items.map(({ id }) => id) : row.id))
    desk.moveBy('r_a', 1)
    expect(order()).toEqual([['r_a', 'r_b'], 'r_c'])
    desk.moveBy('r_a', -1)
    expect(order()).toEqual(['r_a', ['r_b'], 'r_c'])
    desk.destroy()
  })
  it('a section pasted at a section goes below it, not into it', () => {
    const section = { kind: 'section', id: 'r_s', name: 'Scoring', items: [hit] } as never
    const { desk, rules } = start([section])
    expect(desk.paste(desk.clipOf('r_s') as never, 'r_s')).toBe(true)
    expect(rules()).toMatchObject([
      { id: 'r_s', items: [{ id: 'r_hit' }] },
      { kind: 'section', name: 'Scoring' },
    ])
    desk.destroy()
  })
  it('a rule where nothing was chosen leaves no undo step', () => {
    const { bench, desk, rules } = start()
    desk.addRule()
    desk.finish()
    expect(rules()).toHaveLength(1)
    expect(bench.project.undo()).toBeNull()
    desk.destroy()
  })
  it('typing in one gap is one undo step', () => {
    const add = act('x_2', 'value.add', { value: { value: 'v_score' }, amount: 1 })
    const { bench, desk, rules } = start([{ ...hit, do: [add] }])
    desk.openGap('r_hit', { kind: 'step', id: 'x_2' }, 'amount', false)
    for (const amount of [2, 25, 250]) desk.type(amount)
    desk.finish()
    bench.project.undo()
    expect(rules()[0]).toMatchObject({ do: [{ with: { amount: 1 } }] })
    desk.destroy()
  })
  it('a new name for a question goes to the rules that wait for it', () => {
    const ask = act('x_q', 'speech.ask', { who: crab, text: 'Hm?', name: 'Toll', choice1: 'Yes' })
    const wait = rule('r_w', [when('x_w', 'speech.answered', { name: 'Toll', choice: 1 })], [])
    const { desk, rules } = start([rule('r_q', [when('x_s', 'scene.starts')], [ask]), wait])
    desk.openGap('r_q', { kind: 'step', id: 'x_q' }, 'name', false)
    desk.setValue('Gate', 'enter')
    expect(rules()).toMatchObject([
      { do: [{ with: { name: 'Gate' } }] },
      { when: [{ with: { name: 'Gate' } }] },
    ])
    desk.destroy()
  })
  describe('the sound of juice', () => {
    const files = Object.fromEntries(
      ['hit', 'pickup', 'jump', 'explosion', 'win'].map((preset, i) => [
        preset,
        {
          ...{ id: `a_${preset}`, name: preset, kind: 'sound', file: `assets/${`${i}`.repeat(64)}.wav` },
          ...{ bytes: 1, seconds: 1, author: '', sourceUrl: '', licence: 'CC0-1.0', origin: 'made' },
        } as Asset,
      ]),
    ) as Record<Juice['preset'], Asset>
    function open(assets: Asset[] = []) {
      const landed: unknown[] = []
      const bench = createBench({
        project: { ...beach([hit]), assets },
        commands: { rulebook: RULEBOOK_COMMANDS },
      })
      const desk = createDesk(bench, () => ({
        random,
        announce() {},
        bringSound: (preset) => files[preset],
        previewJuice: (juice, on) => landed.push([juice.parts?.sound?.sound, on]),
      }))
      const project = () => bench.project.get().committed
      const now = () => locate(project(), 'r_hit')?.rule.do[0] as Action
      const sounds = () => project().assets.map(({ id }) => id)
      const steps = () => bench.project.steps().filter(({ done }) => done).length
      return { bench, desk, landed, now, sounds, steps }
    }
    it('comes in the same step, and is heard and shown where it lands', () => {
      const { bench, desk, landed, now, sounds, steps } = open()
      desk.juice.add('r_hit', now())
      expect(now().juice).toMatchObject({ preset: 'pickup', parts: { sound: { sound: 'a_pickup' } } })
      expect(landed).toEqual([['a_pickup', crab]])
      expect([sounds(), steps()]).toEqual([['a_pickup'], 1])
      bench.project.undo()
      expect([now().juice, sounds()]).toEqual([undefined, []])
      desk.destroy()
    })
    it('goes again with another kind, without sound, and with the juice', () => {
      const { desk, now, sounds, steps } = open()
      const kind = (preset: Juice['preset']) =>
        desk.juice.setWithSound('r_hit', now(), { preset, strength: 3 })
      desk.juice.add('r_hit', now())
      kind('win')
      expect([sounds(), steps()]).toEqual([['a_win'], 2])
      kind('win')
      expect(sounds()).toEqual(['a_win'])
      desk.juice.silence('r_hit', now(), { preset: 'win', strength: 3, parts: { sound: null } })
      expect([sounds(), now().juice?.parts?.sound]).toEqual([[], null])
      kind('jump')
      desk.juice.remove('r_hit', now())
      expect([sounds(), now().juice]).toEqual([[], undefined])
      desk.destroy()
    })
    it('stays if the game had it before, or if another rule uses it', () => {
      const had = open([files.pickup])
      had.desk.juice.add('r_hit', had.now())
      had.desk.juice.remove('r_hit', had.now())
      expect(had.sounds()).toEqual(['a_pickup'])
      had.desk.destroy()
      const { bench, desk, now, sounds } = open()
      desk.juice.add('r_hit', now())
      const other = rule(
        'r_o',
        [when('x_o', 'scene.starts')],
        [act('x_p', 'sound.play', { sound: 'a_pickup' })],
      )
      bench.project.run(RULEBOOK_COMMANDS.find(({ id }) => id === 'rulebook.insert') as Command<unknown>, {
        ...{ book: 's_beach', place: { parent: null, index: 1 }, rows: [other], label: 'x' },
      })
      desk.juice.remove('r_hit', now())
      expect(sounds()).toEqual(['a_pickup'])
      desk.destroy()
    })
  })
})
