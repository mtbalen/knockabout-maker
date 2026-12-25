// What the Rulebook writes can be typed. Every condition and action is written out as a rule words it, with several
// fillings of its gaps, and typing that must give the same step back as the first suggestion.
import {
  ACTION_BY_ID,
  type CatalogueEntry,
  CONDITION_BY_ID,
  explainRule,
  indexProject,
  type Param,
  type ParamSpec,
  type Params,
  type ProjectDoc,
  type Rule,
  type Thing,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { newProject } from '../../../model/src/new-project.ts'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { missingControls } from '../things/controls.ts'
import { pickContext, searchPhrases } from './phrases.ts'
import { describeStep, held, type Phrase, type Reading, type Step } from './sentence.ts'

const [, shape] = beach().things as [Thing, Thing]
const base = newProject('p_said', 'Said')
const [scene] = base.scenes as [ProjectDoc['scenes'][0]]
let turn = 0
const types = Object.keys(TRAITS) as TraitType[]
const things = [
  ['Crab', { traits: types.map((type) => ({ type, on: true, settings: {} })) }],
  ['Bubble', {}],
  ['Red Fish', {}],
  ['Message', { kind: 'text', text: { content: '', size: 20 }, looks: [] }],
  ['Start', { kind: 'button', text: { content: 'Go', size: 20 }, looks: [] }],
].map(([name, more]) => {
  const id = `t_${String(name).toLowerCase().replace(' ', '_')}`
  const facing = { frames: [{ asset: 'a_pop' }, { asset: 'a_pop' }] }
  const looks = [0, 1].map((n) => ({
    ...shape.looks[0],
    ...{ id: `${id}_l${n}`, name: n ? 'Asleep' : 'Awake', fps: 4, facings: [facing] },
  }))
  const values = [
    { id: `${id.replace('t_', 'v_')}_fuel`, name: 'Fuel', type: 'number', start: 5 },
    { id: `${id.replace('t_', 'v_')}_dew`, name: 'Has dew', type: 'yesNo', start: false },
  ]
  return { ...shape, id, name, plural: undefined, traits: [], looks, values, ...(more as object) }
}) as unknown as Thing[]
const sound = (id: string, name: string, kind: string) => ({ id, name, kind, file: 'x' })
const project = {
  ...base,
  things,
  groups: [{ id: 'g_food', name: 'Snacks', things: ['t_bubble', 't_red_fish'], values: [] }],
  controls: missingControls(base, 1, () => (turn = (turn + 0.137) % 1)),
  values: [
    { id: 'v_score', name: 'Score', type: 'number', start: 0 },
    { id: 'v_high', name: 'High score', type: 'number', start: 0 },
    { id: 'v_name', name: 'Nickname', type: 'text', start: '' },
    { id: 'v_over', name: 'Supper is over', type: 'yesNo', start: false },
  ],
  assets: [sound('a_pop', 'Pop', 'sound'), sound('a_song', 'Night song', 'music')],
  scenes: [
    {
      ...scene,
      copies: things.map(({ id }, i) => ({
        id: `c_${i}`,
        thing: id,
        layer: scene.layers[0]?.id,
        x: 0,
        y: 0,
      })),
    },
    { ...scene, id: 's_two', name: 'Scene 2' },
  ],
} as unknown as ProjectDoc

const crab = { ref: 't_crab' }
const bubble = { ref: 't_bubble' }
const fish = { ref: 't_red_fish' }
type Fill = (key: string, spec: ParamSpec, entry: CatalogueEntry, so: Params) => Param | undefined
/** Several of each kind, taken in turn. */
const pick =
  (turnOf: number): Fill =>
  (key, spec, entry, so) => {
    const of = <T>(all: readonly T[]): T => all[turnOf % all.length] as T
    switch (spec.kind) {
      case 'thing': {
        if (entry.id === 'text.set') return { ref: 't_message' }
        if (entry.id === 'button.pressed') return { ref: 't_start' }
        const trait = types.some((type) => entry.id.startsWith(`${type}.`)) || entry.id.startsWith('trait.')
        if (trait) return crab
        const first = key === 'who' || key === 'a' || key === 'thing'
        return first ? of([crab, bubble, fish, { ref: 'g_food' }]) : of([bubble, crab, { ref: 't_message' }])
      }
      case 'thingType':
        return of(['t_bubble', 't_red_fish'])
      case 'number':
        return of([
          5,
          1,
          spec.noCopies ? 7 : { f: '[v_score] + 1' },
          2.5,
          spec.noCopies ? 3 : { f: '[t_crab.v_crab_fuel]' },
          { f: 'random(1, 10)' },
        ])
      case 'direction':
        return of([90, 45, { f: '[t_crab.direction]' }])
      case 'side':
        return of([0, 90, 'any', 270])
      case 'text':
        return of(['Hello, you', 'game over', { f: '"Score " & [v_score]' }])
      case 'yesNo':
        return of([true, false])
      case 'value':
        return entry.id === 'value.isYes' || entry.id === 'value.flip'
          ? of([{ value: 'v_over' }, { value: 'v_crab_dew', of: crab }])
          : of([{ value: 'v_score' }, { value: 'v_crab_fuel', of: crab }, { value: 'v_high' }])
      case 'any':
        if (key === 'left')
          return of([{ f: '[v_score]' }, { f: '[t_crab.v_crab_fuel]' }, { f: '[t_bubble.x]' }])
        if (entry.id === 'copy.setProperty' && String(so.property).startsWith('flip')) return true
        return of([5, { f: '[v_score]' }, 1, { f: '[t_crab.v_crab_fuel]' }])
      case 'scene':
        return of(['s_two', scene.id])
      case 'look':
        return 't_crab_l1'
      case 'layer':
        return scene.layers[0]?.id
      case 'sound':
        return 'a_pop'
      case 'music':
        return 'a_song'
      case 'control':
        return project.controls[turnOf % project.controls.length]?.id
      case 'trait':
        return of(['chaser', 'fades', 'platformWalker'])
      case 'setting': {
        const all = Object.entries(TRAITS[so.trait as TraitType].settings).filter(
          ([, s]) => s.type === 'number',
        )
        return all[turnOf % all.length]?.[0]
      }
      case 'option':
        return of(spec.options ?? [])
      case 'name':
        return of(['Bell', 'Boss fight'])
    }
  }
interface Case {
  typed: string
  step: Step
  of: Rule
}
/** What someone types who copies the sentence. Names inside words are typed in [ ], as the field for words shows. */
const written = (phrases: readonly Phrase[], entry: CatalogueEntry): string =>
  phrases.reduce((text, { gap, pieces, joined }) => {
    const isWords = entry.params[gap ?? '']?.kind === 'text'
    const more = pieces.map((piece) => (piece.chip && isWords ? `[${piece.text}]` : piece.text)).join('')
    return text === '' || joined ? text + more : `${text} ${more}`
  }, '')
export function casesOf(ground: Reading['ground'], side: 'when' | 'do'): { reading: Reading; cases: Case[] } {
  const touching = when('x_1', 'copy.touches', { a: crab, b: bubble } as never)
  const of = rule('r_new', side === 'do' ? [touching] : [], [])
  const doc = {
    ...project,
    scenes: project.scenes.map((each, i) => (i ? each : { ...each, rules: { items: [of] } })),
  }
  const reading = { project: doc, index: indexProject(doc), book: scene.id, ground } as Reading
  const cases: Case[] = []
  const seen = new Set<string>()
  for (const entry of (side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).values()) {
    if (
      ground === 'flat' &&
      /^copy\.(setHeight|changeHeight|hop|drop|isOver|isBeneath|isInAir|lands)$/.test(entry.id)
    )
      continue
    if (ground === 'isometric' && /^copy\.to(Front|Back)$/.test(entry.id)) continue
    for (let n = 0; n < 12; n++) {
      const params: Params = {}
      for (const [key, spec] of Object.entries(entry.params)) {
        if (n === 0 && spec.default !== undefined) continue
        const value = pick(n)(key, spec, entry, params)
        const before = Object.values(params).find((each) => JSON.stringify(each) === JSON.stringify(value))
        // Two of the same Thing are always two different ones.
        if (spec.kind === 'thing' && before) params[key] = { ...(value as object), as: 'other' } as Param
        else if (value !== undefined) params[key] = value
      }
      // A Look belongs to who shows it. Of a Group, to the first of them.
      if (params.look) {
        const { ref } = params.who as { ref: string }
        params.look = `${ref === 'g_food' ? 't_bubble' : ref}_l1`
      }
      // A question's words are one line for all of it, which cannot show where a name begins.
      if (entry.id === 'speech.ask')
        for (const key of Object.keys(params))
          if (typeof params[key] === 'object' && key !== 'who') params[key] = 'Ready'
      if (entry.id === 'value.set' && n % 4 === 3)
        Object.assign(params, { value: { value: 'v_over' }, to: n > 6 })
      for (const not of entry.sentenceNot ? [false, true] : [false]) {
        const step = (
          side === 'when'
            ? { ...when('x_new', entry.id, params as never), ...(not ? { not } : {}) }
            : act('x_new', entry.id, params as never)
        ) as Step
        const whole = { ...of, ...(side === 'when' ? { when: [step] } : { do: [step] }) } as Rule
        const inside = {
          ...doc,
          scenes: doc.scenes.map((s, i) => (i ? s : { ...s, rules: { items: [whole] } })),
        }
        const explained = explainRule(inside, whole.id, indexProject(inside))
        const said = describeStep(reading, whole, step, explained)
        const typed = entry.id === 'speech.ask' ? said.text : written(said.phrases, entry)
        if (said.phrases.some(({ state }) => state) || seen.has(typed)) continue
        seen.add(typed)
        cases.push({ typed, step, of })
      }
    }
  }
  return { reading, cases }
}
const full = (step: Step) => {
  const entry = ('test' in step ? CONDITION_BY_ID : ACTION_BY_ID).get(
    String('test' in step ? step.test : step.act),
  )
  const with_ = Object.fromEntries(
    Object.keys(entry?.params ?? {}).map((key) => [key, held(step, key) ?? null]),
  )
  return JSON.stringify({ word: entry?.id, not: 'not' in step && step.not === true, with: with_ })
}
describe.each([
  ['flat', 'when'],
  ['flat', 'do'],
  ['isometric', 'when'],
  ['isometric', 'do'],
] as const)('what a rule says can be typed: %s, %s', (ground, side) => {
  const { reading, cases } = casesOf(ground, side)
  it('gives the same step back first', { timeout: 60_000 }, () => {
    const wrong = cases.flatMap(({ typed, step, of }) => {
      const [first] = searchPhrases(pickContext(reading, side, of), typed)
      const chosen = first?.chosen
      const got =
        chosen?.kind === 'step'
          ? full({
              id: 'x',
              [side === 'when' ? 'test' : 'act']: chosen.word,
              with: chosen.with,
              not: chosen.not,
            } as never)
          : chosen?.kind
      return got === full(step)
        ? []
        : [`${typed}  →  ${first?.text ?? 'nothing'}  ${process.env.LONG ? `${got} ${full(step)}` : ''}`]
    })
    if (wrong.length > 0)
      console.log(`${ground} ${side}: ${wrong.length} of ${cases.length}\n${wrong.join('\n')}`)
    expect(wrong).toEqual([])
  })
})

it('a number that belongs to no one is not read from a Thing', () => {
  const { reading, cases } = casesOf('flat', 'when')
  const context = pickContext(reading, 'when', (cases[0] as (typeof cases)[number]).of)
  for (const { chosen } of searchPhrases(context, "every crab's fuel seconds"))
    expect(JSON.stringify(chosen)).not.toMatch(/seconds.*t_crab/)
})
