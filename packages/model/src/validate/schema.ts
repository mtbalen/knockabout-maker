// The shape of format 1. This decides only "refuse": right fields, right types. Ranges, references and
// repairs come after, in repair.ts and rules.ts, so numbers may be anything here, even infinite.
import * as v from 'valibot'
import { TRAIT_TYPES } from '../catalogue/index.ts'
import type { ProjectDoc, Rule, SettingData, TraitType } from '../document.ts'
import { type IdKind, isId } from '../ids.ts'
import { list, record } from './bounded.ts'

const number = v.custom<number>((x) => typeof x === 'number', 'should be a number')
const text = v.string('should be text')
const yesNo = v.boolean('should be true or false')
const id = (kind: IdKind) =>
  v.pipe(
    text,
    v.check((x) => isId(x, kind), `should be the id of a ${kind}`),
  )
const colour = v.pipe(text, v.regex(/^#[0-9a-fA-F]{6}$/, 'should be a colour like #1c1a24'))
const pick = <const T extends readonly (string | number)[]>(options: T) =>
  v.picklist(options, `should be one of ${options.join(', ')}`)
const maybe = v.exactOptional
const point = v.strictObject({ x: number, y: number })
const size = v.strictObject({ width: number, height: number })
const viewKind = pick(['flat', 'isometric'])

const formula = v.strictObject({ f: text })
const expr = v.union([number, yesNo, text, formula], 'should be a plain value or a formula')
const copiesRef = v.custom<`t_${string}` & `any_${TraitType}`>(
  (x) =>
    typeof x === 'string' &&
    (isId(x, 'thing') ||
      isId(x, 'group') ||
      (x.startsWith('any_') && (TRAIT_TYPES as string[]).includes(x.slice(4)))),
  'should name a Thing, a Group or any_ and a trait',
)
const thingRef = v.strictObject({ ref: copiesRef, as: maybe(pick(['other', 'new'])) })
const valueRef = v.strictObject({ value: id('value'), of: maybe(thingRef) })
const param = v.union(
  [number, yesNo, text, formula, thingRef, valueRef, v.null()],
  'should be something a gap can hold',
)
const params = record(text, param)

const valueData = v.union([number, yesNo, text], 'should be a number, text or yes/no')
const valueDef = v.strictObject({
  id: id('value'),
  name: text,
  type: pick(['number', 'text', 'yesNo']),
  start: valueData,
  saved: maybe(yesNo),
  note: maybe(text),
})
const settings = record(text, valueData as v.GenericSchema<SettingData>)
const trait = v.strictObject({ type: text as unknown as v.GenericSchema<TraitType>, on: yesNo, settings })

const seconds = { seconds: number }
const juice = v.strictObject({
  preset: pick(['hit', 'pickup', 'jump', 'explosion', 'win']),
  strength: pick([1, 2, 3, 4, 5]),
  on: maybe(thingRef),
  off: maybe(yesNo),
  parts: maybe(
    v.strictObject({
      shake: maybe(v.nullable(v.strictObject({ pixels: number, ...seconds }))),
      squash: maybe(
        v.nullable(v.strictObject({ percent: number, ...seconds, first: pick(['flat', 'tall']) })),
      ),
      flash: maybe(v.nullable(v.strictObject({ colour, ...seconds }))),
      burst: maybe(v.nullable(v.strictObject({ preset: text, colour: maybe(colour), count: number }))),
      sound: maybe(v.nullable(v.strictObject({ sound: id('asset'), volume: number }))),
    }),
  ),
})
const condition = v.strictObject({
  id: id('step'),
  test: v.nullable(text),
  with: params,
  not: maybe(yesNo),
  off: maybe(yesNo),
})
const anyOf = v.strictObject({ id: id('step'), any: list(list(condition)), off: maybe(yesNo) })
const action = v.strictObject({
  id: id('step'),
  act: v.nullable(text),
  with: params,
  off: maybe(yesNo),
  juice: maybe(juice),
})
const hasAny = (x: unknown) => typeof x === 'object' && x !== null && 'any' in x
const rule: v.GenericSchema<Rule> = v.strictObject({
  kind: v.literal('rule'),
  id: id('rule'),
  off: maybe(yesNo),
  note: maybe(text),
  otherwise: maybe(yesNo),
  // Choosing by the field gives an error about the field, not "matches neither".
  when: list(v.lazy((x) => (hasAny(x) ? anyOf : condition) as typeof anyOf | typeof condition)),
  pace: maybe(
    v.variant('kind', [
      v.strictObject({ kind: v.literal('once') }),
      v.strictObject({ kind: v.literal('atMostEvery'), seconds: expr }),
    ]),
  ),
  loop: maybe(
    v.variant('kind', [
      v.strictObject({ kind: v.literal('each'), of: thingRef }),
      v.strictObject({ kind: v.literal('repeat'), times: expr }),
    ]),
  ),
  do: list(action),
  rules: maybe(list(v.lazy(() => rule))),
}) as v.GenericSchema<Rule>
const note = v.strictObject({ kind: v.literal('note'), id: id('rule'), text })
const kindOf = (x: unknown) => (typeof x === 'object' && x !== null && 'kind' in x ? x.kind : undefined)
const sectionItem = v.lazy((x) => (kindOf(x) === 'note' ? note : rule) as typeof note | typeof rule)
const section = v.strictObject({
  kind: v.literal('section'),
  id: id('rule'),
  name: text,
  collapsed: maybe(yesNo),
  off: maybe(yesNo),
  items: list(sectionItem),
})
const rulebook = v.strictObject({
  items: list(
    v.lazy((x) => {
      const kind = kindOf(x)
      return (kind === 'section' ? section : kind === 'note' ? note : rule) as
        | typeof section
        | typeof note
        | typeof rule
    }),
  ),
})

const tiles = v.strictObject({
  tileset: id('tileset'),
  columns: number,
  rows: number,
  cells: text,
  blocks: maybe(list(v.strictTuple([number, number, number, number]))),
})
const layer = v.strictObject({
  id: id('layer'),
  name: text,
  fixed: yesNo,
  parallax: point,
  opacity: number,
  visible: yesNo,
  liesOnGround: maybe(yesNo),
  editor: maybe(v.strictObject({ hidden: maybe(yesNo), locked: maybe(yesNo) })),
  tiles: maybe(tiles),
})
const placement = v.strictObject({
  id: id('placement'),
  thing: id('thing'),
  layer: id('layer'),
  x: number,
  y: number,
  height: maybe(number),
  facing: maybe(number),
  z: maybe(number),
  angle: maybe(number),
  size: maybe(number),
  opacity: maybe(number),
  fill: maybe(number),
  visible: maybe(yesNo),
  flipX: maybe(yesNo),
  flipY: maybe(yesNo),
  look: maybe(id('look')),
  text: maybe(expr),
  values: maybe(record(id('value'), valueData)),
  traits: maybe(record(text, v.strictObject({ on: maybe(yesNo), settings: maybe(settings) }))),
})
const scene = v.strictObject({
  id: id('scene'),
  name: text,
  view: v.strictObject({ kind: viewKind, tile: size }),
  width: number,
  height: number,
  background: colour,
  music: maybe(id('asset')),
  layers: list(layer),
  copies: list(placement),
  values: list(valueDef),
  useSharedRules: v.optional(yesNo, true),
  rules: rulebook,
  cameraStart: point,
  fadeFor: maybe(
    list(v.union([v.literal('player'), id('thing'), id('group')], "should be 'player', a Thing or a Group")),
  ),
})

const shape = v.variant('kind', [
  v.strictObject({ kind: v.literal('box'), x: number, y: number, w: number, h: number }),
  v.strictObject({ kind: v.literal('circle'), x: number, y: number, r: number }),
  v.strictObject({ kind: v.literal('none') }),
])
const frame = v.strictObject({
  image: id('asset'),
  x: number,
  y: number,
  w: number,
  h: number,
  hold: maybe(number),
})
const facing = v.nullable(
  v.union(
    [v.strictObject({ frames: list(frame) }), v.strictObject({ mirrorOf: number })],
    'should hold frames or mirrorOf',
  ),
)
const lookSound = v.strictObject({
  sound: id('asset'),
  volume: maybe(number),
  plays: v.variant('kind', [
    v.strictObject({ kind: v.literal('steady') }),
    v.strictObject({ kind: v.literal('bySpeed'), fullSpeed: number }),
    v.strictObject({ kind: v.literal('everyDistance'), distance: number }),
  ]),
})
const look = v.strictObject({
  id: id('look'),
  name: text,
  madeFor: pick(['flat', 'isometric', 'both']),
  facings: v.pipe(
    list(facing),
    v.check((x) => [1, 4, 8, 16].includes(x.length), 'should have 1, 4, 8 or 16 entries'),
  ),
  fps: number,
  repeats: pick(['loop', 'once', 'backAndForth']),
  anchor: point,
  shape,
  solidHeight: number,
  density: maybe(number),
  sound: maybe(lookSound),
  fillFrom: maybe(pick(['bottom', 'top', 'left', 'right'])),
  faces: maybe(number),
})
// A missing width or height is repaired, so it must get past this stage. NaN marks it.
const words = v.strictObject({
  content: expr,
  font: maybe(id('asset')),
  size: number,
  colour,
  align: pick(['left', 'centre', 'right']),
  width: v.optional(number, Number.NaN),
  height: v.optional(number, Number.NaN),
})
const thing = v.strictObject({
  id: id('thing'),
  name: text,
  plural: maybe(text),
  kind: pick(['picture', 'text', 'button']),
  looks: list(look),
  traits: list(trait),
  values: list(valueDef),
  groupValues: maybe(record(id('value'), valueData)),
  text: maybe(words),
  neverFades: maybe(yesNo),
  shadow: maybe(yesNo),
  note: maybe(text),
})
const group = v.strictObject({
  id: id('group'),
  name: text,
  things: list(id('thing')),
  values: list(valueDef),
})
const control = v.strictObject({
  id: id('control'),
  name: text,
  player: pick([1, 2]),
  role: maybe(pick(['left', 'right', 'up', 'down', 'action1', 'action2', 'pause'])),
  keys: list(text),
  gamepad: list(text),
  touch: maybe(v.boolean()),
})
const tileset = v.strictObject({
  id: id('tileset'),
  name: text,
  image: id('asset'),
  view: viewKind,
  tileWidth: number,
  tileHeight: number,
  margin: number,
  spacing: number,
  density: maybe(number),
  tiles: list(v.strictObject({ shape: pick(['open', 'full', 'ledge']), height: number })),
})
const asset = v.strictObject({
  id: id('asset'),
  name: text,
  kind: pick(['image', 'sound', 'music', 'font']),
  file: text,
  bytes: number,
  author: text,
  sourceUrl: text,
  licence: text,
  licenceText: maybe(text),
  origin: pick(['shelf', 'import', 'drawn', 'made']),
  recipe: maybe(text),
  shelfId: maybe(text),
  revision: maybe(number),
  width: maybe(number),
  height: maybe(number),
  seconds: maybe(number),
  loopStart: maybe(number),
  loopEnd: maybe(number),
})
const path = v.strictObject({ id: id('path'), name: text, points: list(point) })

/** Assigning it to this type makes the compiler check that it matches document.ts. */
export const projectSchema: v.GenericSchema<unknown, ProjectDoc> = v.strictObject({
  format: v.literal(1),
  id: id('project'),
  title: text,
  author: text,
  viewSize: size,
  picture: pick(['pixel', 'smooth']),
  barColour: colour,
  firstScene: v.optional(text, ''),
  scenes: list(scene),
  things: list(thing),
  groups: list(group),
  values: list(valueDef),
  controls: list(control),
  tilesets: list(tileset),
  palette: list(colour),
  sharedRules: rulebook,
  paths: list(path),
  assets: list(asset),
  remembers: maybe(v.boolean()),
})
