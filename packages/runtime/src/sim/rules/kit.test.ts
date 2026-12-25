// What the tests of this folder share. A game is described in a few words and played by the real runtime, with the
// contacts, moments and movement of each step given by hand.
import {
  type Action,
  type AnyOf,
  type Condition,
  type Control,
  type CopyPlacement,
  type Expr,
  type Finding,
  type Juice,
  type Layer,
  type Look,
  newProject,
  type Param,
  type ProjectDoc,
  type Rule,
  type Rulebook,
  type Scene,
  type Thing,
  type ThingRef,
  type TraitType,
  type ValueData,
  type ValueDef,
  type ValueRef,
} from '@knockabout/model'
import { expect, it } from 'vitest'
import type { Runtime, RuntimeEvents } from '../../index.ts'
import { makeRuntime } from '../../runtime.ts'
import type { ReadCopy, World } from '../core/index.ts'
import { type InputFrame, noInput } from '../core/input.ts'
import { type Phase, standardPhases } from '../core/step.ts'

// ---- Rules in few words

let ids = 0
const id = (letter: string) => `${letter}_${++ids}`
/** R('crab'), R('crab', 'other'), R('g_baddies'), R('any_solid') */
export const R = (name: string, as?: 'other' | 'new'): ThingRef => ({
  ref: (/^(t|g|any)_/.test(name) ? name : `t_${name}`) as ThingRef['ref'],
  ...(as ? { as } : {}),
})
export const f = (formula: string): Expr => ({ f: formula })
export const V = (value: string, of?: ThingRef): ValueRef => ({ value, ...(of ? { of } : {}) })
type Params = Record<string, Param>
export const when = (test: string, params: Params = {}, more: Partial<Condition> = {}): Condition => ({
  id: id('x'),
  test,
  with: params,
  ...more,
})
export const not = (condition: Condition): Condition => ({ ...condition, not: true })
export const anyOf = (...any: Condition[][]): AnyOf => ({ id: id('x'), any })
export const act = (word: string, params: Params = {}, more: Partial<Action> = {}): Action => ({
  id: id('x'),
  act: word,
  with: params,
  ...more,
})
export const rule = (conditions: Rule['when'], actions: Action[], more: Partial<Rule> = {}): Rule => ({
  kind: 'rule',
  id: id('r'),
  when: conditions,
  do: actions,
  ...more,
})
export const each = (name: string, as?: 'other'): Partial<Rule> => ({
  loop: { kind: 'each', of: R(name, as) },
})
export const once: Partial<Rule> = { pace: { kind: 'once' } }

export const touches = (a: ThingRef, b: ThingRef) => when('copy.touches', { a, b })
export const isTouching = (a: ThingRef, b: ThingRef) => when('copy.isTouching', { a, b })
export const compare = (left: Expr, op: string, right: Expr) => when('value.compare', { left, op, right })
export const pressed = (control = 'fire') => when('input.pressed', { control: `i_${control}` })
export const remove = (who: ThingRef) => act('copy.remove', { who })
export const add = (amount: Expr, value: string, of?: ThingRef) =>
  act('value.add', { amount, value: V(value, of) })
export const set = (value: string, to: Expr, of?: ThingRef) => act('value.set', { value: V(value, of), to })
export const create = (thing: string, at: ThingRef, more: Params = {}) =>
  act('copy.create', { thing: /^g_/.test(thing) ? thing : `t_${thing}`, at, ...more })
export const hit: Juice = { preset: 'hit', strength: 3 }

// ---- A game in few words

export interface ThingWords {
  values?: Record<string, ValueData>
  traits?: Partial<Record<TraitType, { on?: boolean; [setting: string]: ValueData | undefined }>>
  /** Width and height of its hit shape, centred. Default 16 by 16. */
  size?: [number, number]
  /** Its solid height. */
  tall?: number
  text?: Expr
  looks?: Look[]
  shape?: Look['shape']
}
export interface GameWords {
  things: Record<string, ThingWords>
  /** Name, Thing, and what else is known. */
  copies?: [string, string, Partial<CopyPlacement>?][]
  groups?: Record<string, { things: string[]; values?: Record<string, ValueData> }>
  values?: Record<string, ValueData>
  saved?: string[]
  sceneValues?: Record<string, ValueData>
  rules?: Rulebook['items']
  shared?: Rulebook['items']
  isometric?: boolean
  layers?: Layer[]
  scenes?: Partial<Scene>[]
  /** Some rules are meant to be unfinished. */
  unfinished?: boolean
  seed?: number
  edit?: (project: ProjectDoc) => void
}
const define = (values: Record<string, ValueData> = {}): ValueDef[] =>
  Object.entries(values).map(([valueId, start]) => ({
    ...{ id: valueId, name: valueId.slice(2), start },
    type: typeof start === 'number' ? 'number' : typeof start === 'string' ? 'text' : 'yesNo',
  }))
export const look = (thing: string, name = 'Usual', facings = 1, shape?: Look['shape'], tall = 16): Look => ({
  id: `k_${thing}_${name.toLowerCase()}`,
  name,
  madeFor: 'both',
  facings: Array.from({ length: facings }, () => ({
    frames: [{ image: 'a_none', x: 0, y: 0, w: 16, h: 16 }],
  })),
  fps: 1,
  repeats: 'loop',
  anchor: { x: 8, y: 8 },
  shape: shape ?? { kind: 'box', x: -8, y: -8, w: 16, h: 16 },
  solidHeight: tall,
})
function thingOf(name: string, words: ThingWords): Thing {
  const [w, h] = words.size ?? [16, 16]
  const shape = words.shape ?? ({ kind: 'box', x: -w / 2, y: -h / 2, w, h } as const)
  return {
    id: `t_${name}`,
    name: name[0]?.toUpperCase() + name.slice(1),
    kind: words.text === undefined ? 'picture' : 'text',
    looks: words.looks ?? (words.text === undefined ? [look(name, 'Usual', 1, shape, words.tall ?? 16)] : []),
    traits: Object.entries(words.traits ?? {}).map(([type, { on = true, ...settings } = {}]) => ({
      ...{ type: type as TraitType, on },
      settings: settings as Record<string, ValueData>,
    })),
    values: define(words.values),
    ...(words.text === undefined
      ? {}
      : { text: { content: words.text, size: 16, colour: '#ffffff', align: 'centre', width: w, height: h } }),
  }
}
const control = (name: string, role?: Control['role'], player: 1 | 2 = 1): Control => ({
  ...{ id: `i_${name}`, name, player, keys: [], gamepad: [] },
  ...(role ? { role } : {}),
})
const CONTROLS = [
  control('fire', 'action1'),
  control('up', 'up'),
  control('down', 'down'),
  control('jump', 'action2'),
  control('fire2', 'action1', 2),
]
const BITS: Readonly<Record<string, number>> = { fire: 1, up: 2, down: 4, jump: 8, fire2: 16 }

export function projectOf(words: GameWords): ProjectDoc {
  const project = newProject('p_test', 'Test')
  const base = project.scenes[0] as Scene
  const first: Scene = {
    ...base,
    view: { kind: words.isometric ? 'isometric' : 'flat', tile: { width: 32, height: 32 } },
    layers: words.layers ?? base.layers,
    copies: (words.copies ?? []).map(([name, thing, more]) => ({
      ...{ id: `c_${name}`, thing: `t_${thing}`, layer: 'l_main', x: 100, y: 100 },
      ...more,
    })),
    values: define(words.sceneValues),
    rules: { items: words.rules ?? [] },
  }
  Object.assign(project, {
    scenes: [
      first,
      ...(words.scenes ?? []).map((scene, i) => ({
        ...{ ...base, id: `s_${i + 2}`, name: `Scene ${i + 2}`, rules: { items: [] } },
        layers: [{ ...base.layers[0], id: `l_main${i + 2}` }],
        ...scene,
      })),
    ],
    things: Object.entries(words.things).map(([name, thing]) => thingOf(name, thing)),
    groups: Object.entries(words.groups ?? {}).map(([name, group]) => ({
      ...{ id: name, name: name.slice(2), things: group.things.map((thing) => `t_${thing}`) },
      values: define(group.values),
    })),
    values: define(words.values).map((def) =>
      words.saved?.includes(def.id) ? { ...def, saved: true } : def,
    ),
    controls: CONTROLS,
    sharedRules: { items: words.shared ?? [] },
  })
  words.edit?.(project)
  return project
}

export interface StepWords {
  /** Pairs that touch in this step, by name. Kept from the step before if left out. */
  contacts?: [string, string][]
  /** Runs just before the rules, for moments and changes of any kind. */
  before?: (world: World) => void
  held?: string[]
  /** In view pixels. */
  pointer?: { x: number; y: number; down?: boolean }
  reply?: InputFrame['reply']
  /** Left out for the keyboard. */
  device?: InputFrame['device']
}
type Run = Phase['run']
export interface Played {
  runtime: Runtime
  findings: Finding[]
  /** The real thing, between steps. Look, but change it only in `before`. */
  world: () => World
  step: (words?: StepWords) => void
  /** Steps with nothing new. */
  steps: (count: number, words?: StepWords) => void
  copy: (name: string) => World['copies'][number]
  /** Names of those still there. Those made in play are 'splash 7': Thing and serial. */
  names: () => string
  of: (thing: string) => World['copies'][number][]
  value: (id: string) => ValueData | undefined
  said: RuntimeEvents['diagnostic'][]
  events: string[]
}
export async function play(words: GameWords, phases: Record<string, Run> = {}): Promise<Played> {
  let now: StepWords = {}
  let world: World | null = null
  let contacts: [string, string][] = []
  const serialOf = (name: string) => {
    const copy = world?.copies.find((c) => c.placement === `c_${name}`)
    return copy?.serial ?? (Number(name) || 0)
  }
  const own: Record<string, Run> = {
    findContacts: (w) => {
      world = w
      contacts = now.contacts ?? contacts
      const before = w.contacts.touching
      const alive = (serial: number) => w.copies.some((copy) => copy.serial === serial && !copy.removed)
      const touching = contacts
        .map(([x, y]) => [serialOf(x), serialOf(y)].sort((a, b) => a - b) as [number, number])
        .filter(([a, b]) => alive(a) && alive(b))
        .map(([a, b]) => ({ a, b, time: 0, side: null }))
        .sort((x, y) => x.a - y.a || x.b - y.b)
        // Real contacts name a pair once.
        .filter(({ a, b }, i, list) => list[i - 1]?.a !== a || list[i - 1]?.b !== b)
      const has = (list: typeof before, { a, b }: { a: number; b: number }) =>
        list.some((contact) => contact.a === a && contact.b === b)
      w.contacts = {
        touching,
        began: touching.filter((contact) => !has(before, contact)),
        ended: before.filter((contact) => !has(touching, contact) && alive(contact.a) && alive(contact.b)),
      }
      now.before?.(w)
    },
    ...phases,
  }
  const all = standardPhases().map((phase) => ({ ...phase, run: own[phase.name] ?? phase.run }))
  // The world is caught in the first phase, so that a test can always look at it.
  const [first] = all
  if (first) {
    const { run } = first
    first.run = (w, input) => {
      world = w
      run(w, input)
    }
  }
  const runtime = makeRuntime({ headless: true }, all)
  const report = await runtime.load(projectOf(words), { get: async () => new Blob() })
  const unfinished = report.findings.filter((finding) => finding.level === 'unfinished')
  if (!report.ok || (unfinished.length > 0 && !words.unfinished)) {
    throw new Error(JSON.stringify(report.ok ? unfinished : report.findings))
  }
  const said: Played['said'] = []
  const events: string[] = []
  runtime.on('diagnostic', (e) => said.push(e))
  runtime.on('runaway', ({ code }) => events.push(code))
  runtime.on('savedValuesChanged', () => events.push('saved'))
  runtime.start({ seed: words.seed ?? 1 })
  const real = () => {
    if (!world) throw new Error('Take a step first.')
    return world
  }
  let pointerDown = false
  const step = (next: StepWords = {}) => {
    now = next
    const held = (next.held ?? []).reduce((bits, name) => bits | (BITS[name] ?? 0), 0)
    const { pointer } = next
    const input: InputFrame = {
      ...noInput(),
      held,
      reply: next.reply ?? null,
      ...(next.device ? { device: next.device } : {}),
      pointers: pointer
        ? [
            {
              id: 1,
              state: pointer.down ? 'down' : pointerDown ? 'up' : 'hover',
              x: pointer.x * 16,
              y: pointer.y * 16,
            },
          ]
        : [],
    }
    pointerDown = pointer?.down === true
    runtime.step(1, input)
  }
  const nameOf = (copy: ReadCopy) => copy.placement?.slice(2) ?? `${copy.thing.slice(2)} ${copy.serial}`
  return {
    runtime,
    findings: report.findings,
    world: real,
    step,
    steps: (count, next = {}) => {
      for (let i = 0; i < count; i++) step(next)
    },
    copy: (name) => {
      const found = real().copies.find((copy) => nameOf(copy) === name || String(copy.serial) === name)
      if (!found) throw new Error(`There is no ${name}.`)
      return found
    },
    names: () => real().copies.map(nameOf).join(' '),
    of: (thing) => real().copies.filter((copy) => copy.thing === `t_${thing}`),
    value: (name) => real().projectValues[name] ?? real().sceneValues[name],
    said,
    events,
  }
}

it('plays a game described in a few words', async () => {
  const game = await play({
    things: { crab: { values: { v_health: 3 } } },
    copies: [['c1', 'crab', { x: 5 }]],
    values: { v_score: 0 },
    rules: [rule([], [add(1, 'v_score')])],
  })
  game.steps(3)
  expect(game.names()).toBe('c1')
  expect(game.copy('c1')).toMatchObject({ x: 5, values: { v_health: 3 } })
  expect(game.value('v_score')).toBe(3)
})
