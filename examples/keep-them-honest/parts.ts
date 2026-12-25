// Short ways to write rules, and the pictures of this folder as assets. Formulas here use a few short names, which are
// written out in the project: A, D and P are our side, their side and everybody; `.` is a Value and `:` a property;
// `$` is a Value of the project. So `A.slot` becomes [g_attack.v_slot], and `$phase` becomes [v_phase].
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  Action,
  Asset,
  Condition,
  Facing,
  Look,
  Param,
  Params,
  Rule,
  Section,
  Thing,
  ThingRef,
  Tileset,
} from '@knockabout/model'
import { encodeCells } from '@knockabout/model'

const here = import.meta.dirname
const json = <T>(path: string): T => JSON.parse(readFileSync(join(here, path), 'utf8')) as T
export const assets: Asset[] = []
export const files = new Map<string, Uint8Array<ArrayBuffer>>()
function picture(name: string, width: number, height: number): string {
  const id = `a_${name.replaceAll('-', '_')}`
  if (assets.some((asset) => asset.id === id)) return id
  const bytes = new Uint8Array(readFileSync(join(here, `art/${name}.webp`)))
  const file = `assets/${createHash('sha256').update(bytes).digest('hex')}.webp`
  files.set(file, bytes)
  assets.push({
    ...{ id, name, kind: 'image', file, bytes: bytes.length, author: 'Knockabout contributors' },
    ...{ sourceUrl: '', licence: 'CC0-1.0', origin: 'drawn', width, height },
  })
  return id
}

export function sound(name: string): string {
  const id = `a_sound_${name}`
  if (assets.some((asset) => asset.id === id)) return id
  const bytes = new Uint8Array(readFileSync(join(here, `sounds/${name}.wav`)))
  const file = `assets/${createHash('sha256').update(bytes).digest('hex')}.wav`
  files.set(file, bytes)
  assets.push({
    ...{ id, name, kind: 'sound', file, bytes: bytes.length, author: 'Knockabout contributors' },
    ...{ sourceUrl: '', licence: 'CC0-1.0', origin: 'import', seconds: (bytes.length - 44) / 88200 },
  })
  return id
}

type Spot = { x: number; y: number }
interface Drawn {
  anchor: Spot
  density: number
  fps: number
  repeats: 'once' | 'loop'
  facings: ({ frames: (Spot & { w: number; h: number })[] } | { mirrorOf: number } | null)[]
}
/** What bring-art.py wrote: every sheet, its size, and the Looks on it. */
export const pictures =
  json<Record<string, { width: number; height: number; looks: Record<string, Drawn> }>>('art/pictures.json')
const NOTHING: Look['shape'] = { kind: 'none' }
/** A Look from a sheet. `id` is for Things that share a picture: an id may be used once in a project. */
export function look(
  sheet: string,
  name = 'Still',
  more: Partial<Look> = {},
  id = sheet,
  drawn = name,
): Look {
  const { width, height, looks } = pictures[sheet]!
  const one = looks[drawn]
  if (!one) throw new Error(`${sheet} has no ${drawn}`)
  const image = picture(sheet, width, height)
  const { anchor, density, fps, repeats } = one
  return {
    ...{ id: `k_${`${id}_${name}`.toLowerCase().replaceAll(/[ -]/g, '_')}`, name, madeFor: 'flat' },
    facings: one.facings.map(
      (facing): Facing =>
        facing && 'frames' in facing
          ? { frames: facing.frames.map((frame) => ({ image, ...frame })) }
          : facing,
    ),
    ...{ fps, repeats, density, anchor, shape: NOTHING, solidHeight: 0, ...more },
  }
}
const FEET = { kind: 'circle', x: 0, y: 0, r: 5 } as const
/** Every pose on a sheet. */
export const poses = (sheet: string, id: string): Look[] => {
  const all = Object.keys(pictures[sheet]!.looks).map((name) => look(sheet, name, { shape: FEET }, id))
  // Standing at ease is the second picture of a walk, where the feet are together. It costs no memory.
  const walk = all.find(({ name }) => name === 'Walk')!
  const still = walk.facings.map((one) => (one && 'frames' in one ? { frames: [one.frames[1]!] } : one))
  return [...all, { ...walk, id: `k_${id}_stand`, name: 'Stand', facings: still }]
}
/** The few pictures of draw-flat.py: marks for the editor, and the gold ring. */
export function flatLook(file: string, name = 'Still', shape = NOTHING, id = file, cell?: string): Look {
  type Flat = { width: number; height: number; density: number; anchor: [number, number] }
  type Sheet = { cell?: [number, number]; cells?: Record<string, [number, number]> }
  const all = json<Record<string, Flat & Sheet>>('art/flat.json')[file]!
  const { width, height, density, anchor, cell: [w, h] = [width, height] } = all
  const [x, y] = cell ? all.cells![cell]! : [0, 0]
  const frames = [{ image: picture(file, width, height), x, y, w, h }]
  return {
    ...{ id: `k_${id.replaceAll('-', '_')}`, name, madeFor: 'flat', facings: [{ frames }], fps: 1 },
    ...{ repeats: 'loop', density, anchor: { x: anchor[0], y: anchor[1] }, shape, solidHeight: 0 },
  }
}
/** The field: a map of tiles, by the note that came with them. */
export function fieldTiles() {
  const plain = (q: number, r: number) => 4 + ((q * 7 + r * 5 + ((q * r) % 3)) % 4)
  const cells: number[] = []
  for (let r = 0; r < 64; r++)
    for (let q = 0; q < 10; q++) {
      const edge = q === 0 ? 0 : q === 9 ? 2 : 1
      const special: Record<number, number> = { 0: 0, 4: 1, 5: 2, 9: 3 }
      const tile =
        r === 0 || r === 63
          ? 46 + ((q + r) % 2)
          : r === 1 || r === 62
            ? (r === 1 ? 40 : 43) + edge
            : ((((r - 7) % 5) + 5) % 5) * 8 + (special[q] ?? plain(q, r))
      cells.push(tile + 1)
    }
  const tileset: Tileset = {
    ...{ id: 'u_field', name: 'Field', image: picture('field-tiles', 2048, 528), view: 'flat' },
    ...{ tileWidth: 256, tileHeight: 88, margin: 0, spacing: 0, density: 4 },
    tiles: Array.from({ length: 48 }, () => ({ shape: 'open', height: 0 })),
  }
  return { tileset, map: { tileset: tileset.id, columns: 10, rows: 64, cells: encodeCells(cells) } }
}

export const thing = (id: string, name: string, looks: Look[], more: Partial<Thing> = {}): Thing => ({
  ...{ id: `t_${id}`, name, kind: 'picture', looks, traits: [], values: [], ...more },
})
type Words = NonNullable<Thing['text']>
export const words = (
  id: string,
  name: string,
  width: number,
  size: number,
  more: Partial<Words> = {},
): Thing => ({
  ...thing(id, name, []),
  kind: 'text',
  text: {
    ...{ content: '', size, colour: '#fff6e0', align: 'centre', width, height: Math.ceil(size * 1.4) },
    ...more,
  },
})

// ---- Rules
const REFS: Record<string, string> = {
  ...{
    A: 'g_attack',
    D: 'g_defence',
    P: 'g_players',
    G: 't_gap',
    T: 'g_tags',
    CALLING: 'g_calling',
    N: 'g_numbers',
    ST: 't_star',
    BAR: 't_bar',
    SCR: 't_scrape',
  },
  ...{
    LA: 't_spot_attack',
    LD: 't_spot_defence',
    R: 't_route',
    Z: 't_zone',
    SA: 't_our_shadow',
    SD: 't_their_shadow',
  },
  ...{
    C: 'g_plays',
    K: 'g_calls',
    B: 't_ball',
    CH: 't_choice',
    TI: 't_tick',
    CARDS: 'g_cards',
    PG: 'g_cards',
    ring: 't_ring',
    CHOICES: 'g_choices',
    SWING: 'g_swing',
    BOARD: 'g_board',
    BB: 'g_big_behind',
    BP: 'g_big_player',
    BW: 'g_big_words',
    HELP: 'g_help',
    CAP: 't_cap',
  },
}
/** An id may be used once in a project, so each kind of Thing has its own letter in the ids of its Values. */
export const valueId = (whose: string, name: string) =>
  `v_${{ A: 'p_', D: 'p_', P: 'p_', $: '' }[whose] ?? `${whose.toLowerCase()}_`}${name.toLowerCase().replaceAll(' ', '_')}`
const long = (formula: string) =>
  formula
    .replace(
      /\b(A|D|P|G|T|LA|LD|R|Z|SA|SD|C|K|B|N|BAR|SCR|CH|TI|PG|ST|BB|BP|BW|CAP|ring)(~?)([.:])([a-z_]\w*)/g,
      (_, who, other, mark, name) => {
        return `[${REFS[who]}${other ? '~other' : ''}.${mark === '.' ? valueId(who, name) : name}]`
      },
    )
    .replace(/\$(\w+)/g, '[v_$1]')
export const f = (formula: string) => ({ f: long(formula) })
export const who = (name: string): ThingRef =>
  name.endsWith('~') ? { ref: REFS[name.slice(0, -1)]!, as: 'other' } : { ref: REFS[name] ?? `t_${name}` }
const given = (params: Record<string, Param>): Params => params

let last = 0
const next = () => `x_${++last}`
export const when = (test: string, params: Record<string, Param> = {}): Condition => ({
  ...{ id: next(), test, with: given(params) },
})
export const not = (test: string, params: Record<string, Param> = {}): Condition => ({
  ...when(test, params),
  not: true,
})
/** `is('A.slot = $carrier')`: one comparison, split at its operator. */
export function is(words: string): Condition {
  const [, left, op, right] = words.match(/^(.*?) (=|!=|<=|>=|<|>) (.*)$/) ?? []
  if (!left || !op || !right) throw new Error(`No comparison in ${words}`)
  return when('value.compare', { left: f(left), op, right: f(right) })
}
export const either = (...branches: Condition[][]) => ({ id: next(), any: branches })
export const act = (name: string, params: Record<string, Param> = {}): Action => ({
  ...{ id: next(), act: name, with: given(params) },
})
const owner = (name: string): Param => {
  const [whose, value] = name.split('.')
  if (!value) return { value: valueId('$', name.slice(1)) }
  return { value: valueId(whose!.replace('~', ''), value), of: who(whose!) }
}
/** `set('A.leg', '1')`, `set('$phase', '"back"')`, or `set('A:x', '…')` for a property. */
export const set = (name: string, to: string): Action => {
  const [whose, property] = name.split(':')
  if (property) return act('copy.setProperty', { who: who(whose!), property, to: f(to) })
  return act('value.set', { value: owner(name), to: f(to) })
}
export const add = (name: string, amount: string) =>
  act('value.add', { value: owner(name), amount: f(amount) })
export const show = (name: string, look: string) => act('look.show', { who: who(name), look })

const starts = new WeakSet<object>()
/** "When Phase becomes …": a rule that begins with this runs only when it starts to be true. */
export function becomes(phase: string): Condition[] {
  const condition = is(`$phase = "${phase}"`)
  starts.add(condition)
  return [condition]
}
/** The same for any of several phases. */
export function becomesAny(...phases: string[]) {
  const condition = either(...phases.map((phase) => [is(`$phase = "${phase}"`)]))
  starts.add(condition)
  return [condition]
}
type More = Partial<Pick<Rule, 'pace' | 'loop' | 'rules' | 'otherwise'>>
let numbers = 0
export const rule = (note: string, tests: Rule['when'], actions: Action[], more: More = {}): Rule => ({
  ...{ kind: 'rule', id: `r_${++numbers}`, note, when: tests, do: actions },
  ...(tests[0] && starts.has(tests[0]) ? { pace: { kind: 'once' } } : {}),
  ...more,
})
export const each = (name: string): More => ({ loop: { kind: 'each', of: who(name) } })
export const section = (name: string, rules: Rule[]): Section => ({
  ...{ kind: 'section', id: `r_s${++numbers}`, name, collapsed: false, items: rules },
})
