// The project document: spec 02 section 1, and Juice from 07 section 1. Types only.

export type Id = string // see "Ids"
export type ProjectId = Id
export type SceneId = Id
export type LayerId = Id
export type ThingId = Id
export type LookId = Id
export type ValueId = Id
export type GroupId = Id
export type PlacementId = Id
export type RuleId = Id
export type AssetId = Id
export type ControlId = Id
export type TilesetId = Id
export type PathId = Id
export type Serial = number // a running Copy; never stored in a document. See "Ids"
export type Colour = string // '#rrggbb'

export interface ProjectDoc {
  format: 1 // whole number, see "Versions"
  id: ProjectId
  title: string
  author: string
  viewSize: { width: number; height: number } // default 640 x 360
  picture: 'pixel' | 'smooth' // new projects: 'smooth'. See "Sharp pictures"
  barColour: Colour
  firstScene: SceneId
  scenes: Scene[] // the order used by "go to the next scene"
  things: Thing[] // project-wide, not per scene
  groups: Group[]
  values: ValueDef[] // Project Values
  controls: Control[]
  paths: Path[] // project-wide; points are offsets, so any scene can use them
  tilesets: Tileset[]
  palette: Colour[] // at most 32
  sharedRules: Rulebook
  assets: Asset[]
  remembers?: boolean // absent: yes. A finished game keeps the moment at which its player stopped
}

export interface Scene {
  id: SceneId
  name: string
  view: SceneView
  width: number
  height: number // of the ground, in both views
  background: Colour
  music?: AssetId // starts when the scene does
  layers: Layer[] // back to front
  copies: CopyPlacement[] // order is creation order
  values: ValueDef[] // Scene Values
  useSharedRules: boolean // default true
  rules: Rulebook
  cameraStart: { x: number; y: number } // the point on the plane at the centre of the view
  fadeFor?: ('player' | ThingId | GroupId)[] // isometric only: fade scenery that hides these.
  // default ['player']; [] is off. See 03, section 7
}

export interface SceneView {
  kind: 'flat' | 'isometric'
  tile: { width: number; height: number } // on the ground; isometric uses width for both.
} // 32 x 32 draws as a 64 x 32 diamond

export interface Layer {
  id: LayerId
  name: string
  fixed: boolean // fixed to the screen; see section 4
  parallax: { x: number; y: number } // 1 moves with the scene; ignored if fixed
  opacity: number // 0 to 100
  visible: boolean // when the scene starts
  liesOnGround?: boolean // isometric only: Copies of no height here are marks on the ground. Default false. See 03, section 7
  editor?: { hidden?: boolean; locked?: boolean }
  tiles?: TileMap
}

export interface TileMap {
  tileset: TilesetId
  columns: number
  rows: number
  cells: string // the ground: base64, unsigned 16-bit little-endian, row by row.
  // 0 is empty, n is tile n-1
  blocks?: Block[] // what stands on it; sorted by row, column, at
}
export type Block = [column: number, row: number, at: number, tile: number]
// "at" is the height of its base, so gaps and bridges are possible.
// "tile" counts as in cells: n is tile n-1, so the first tile is 1

export interface Tileset {
  id: TilesetId
  name: string
  image: AssetId
  view: 'flat' | 'isometric'
  tileWidth: number
  tileHeight: number // of one cell of the image, in picture pixels
  margin: number
  spacing: number // in picture pixels
  density?: number // picture pixels per unit, 0.25 to 16. Default 1
  tiles: { shape: 'open' | 'full' | 'ledge'; height: number }[] // height: how tall it is as a block
}

export interface Path {
  id: PathId
  name: string
  points: { x: number; y: number }[]
} // the first point is always (0, 0)
// offsets along the ground from the starting position of the Copy that follows it

export interface Thing {
  id: ThingId
  name: string
  plural?: string // for "those Sheep"; if absent, the editor adds an "s" to name
  kind: 'picture' | 'text' | 'button'
  looks: Look[] // a text Thing may have none
  traits: TraitAttachment[] // at most one of each type
  values: ValueDef[] // each Copy gets its own
  groupValues?: Record<ValueId, ValueData> // this Thing's starting values for its Groups' Values
  text?: {
    content: Expr
    font?: AssetId
    size: number
    colour: Colour
    align: 'left' | 'centre' | 'right'
    width: number
    height: number
  } // required for text and button, absent for picture
  neverFades?: boolean // default false: may be faded by a scene's fadeFor
  shadow?: boolean // isometric only: true always, false never; absent, 03's usual rule (section 7)
  note?: string
}

export interface Look {
  id: LookId
  name: string
  madeFor: 'flat' | 'isometric' | 'both'
  facings: Facing[] // 1, 4, 8 or 16. Entry i is for direction i * 360 / count
  fps: number
  repeats: 'loop' | 'once' | 'backAndForth'
  density?: number // picture pixels per unit, 0.25 to 16. Default 1. For all its frames
  anchor: { x: number; y: number } // in units, from the top left of the frame
  shape:
    | { kind: 'box'; x: number; y: number; w: number; h: number } // top left, from the anchor
    | { kind: 'circle'; x: number; y: number; r: number } // centre, from the anchor
    | { kind: 'none' } // never touches anything
  solidHeight: number // from the ground up; used in isometric scenes only
  fillFrom?: 'bottom' | 'top' | 'left' | 'right' // the side the property "fill" grows from; default 'bottom'
  sound?: LookSound // heard while this Look is showing
  faces?: number // degrees: where the picture looks while its Copy is not turned. Default 0, right. Only for 1 facing
}
export interface LookSound {
  sound: AssetId
  volume?: number // 0 to 100, default 100
  plays:
    | { kind: 'steady' } // loops: a machine, a fire
    | { kind: 'bySpeed'; fullSpeed: number } // loops, higher and louder with speed: an engine
    | { kind: 'everyDistance'; distance: number } // once for each so many units travelled: footsteps
}
export type Facing =
  | { frames: Frame[] }
  | { mirrorOf: number } // the entry to flip left to right; it must have frames of its own
  | null // not drawn: use the nearest drawn one, clockwise first
export interface Frame {
  image: AssetId
  x: number
  y: number
  w: number
  h: number
  hold?: number
}
// a rectangle in an image, in picture pixels; hold = how many beats it stays, default 1

export type TraitType =
  | 'platformWalker'
  | 'topDownMover'
  | 'projectile'
  | 'bouncer'
  | 'pathFollower'
  | 'chaser'
  | 'car'
  | 'solid'
  | 'oneWayLedge'
  | 'draggable'
  | 'cameraTarget'
  | 'screenWrap'
  | 'fades'

export interface TraitAttachment {
  type: TraitType
  on: boolean // at the start; for movers see section 12
  settings: Record<string, SettingData> // missing keys take 03's defaults
}
export type SettingData = number | boolean | string // a string is an option or an id

export interface ValueDef {
  id: ValueId
  name: string
  type: 'number' | 'text' | 'yesNo'
  start: ValueData
  saved?: boolean // Project Values only
  note?: string
}
export type ValueData = number | string | boolean

export interface Group {
  id: GroupId
  name: string
  things: ThingId[] // Things only; Groups do not contain Groups
  values: ValueDef[] // every Copy of every member gets these
}

export interface CopyPlacement {
  id: PlacementId
  thing: ThingId
  layer: LayerId
  x: number
  y: number // on the ground, or on the screen in a fixed layer
  height?: number // default 0
  facing?: number // default 0
  z?: number // flat scenes and fixed layers only: z, then creation order. Default 0
  angle?: number
  size?: number
  opacity?: number
  visible?: boolean // 0, 100, 100, true
  fill?: number // 0 to 100, default 100: how much of the picture is drawn
  flipX?: boolean
  flipY?: boolean
  look?: LookId
  text?: Expr
  values?: Record<ValueId, ValueData> // where they differ from the Thing's start
  traits?: Partial<Record<TraitType, { on?: boolean; settings?: Record<string, SettingData> }>>
}

export interface Control {
  id: ControlId
  name: string
  player: 1 | 2
  role?: 'left' | 'right' | 'up' | 'down' | 'action1' | 'action2' | 'pause' // what traits listen to
  keys: string[] // KeyboardEvent.code
  gamepad: string[] // names from 03
  touch?: boolean // false: no round button on a touch screen. Absent for one
}

export interface Asset {
  // 05's record
  id: AssetId
  name: string
  kind: 'image' | 'sound' | 'music' | 'font'
  file: string // 'assets/<sha256>.<ext>'
  bytes: number
  author: string
  sourceUrl: string // '' if there is none, as for a drawing
  licence: string // SPDX identifier, or 'custom'
  licenceText?: string // required if 'custom'
  origin: 'shelf' | 'import' | 'drawn' | 'made' // 'made': by the sound maker
  recipe?: string // how the sound maker made it, as JSON. The editor checks it before use, and games never get it
  shelfId?: string
  revision?: number // Shelf items only
  width?: number
  height?: number // images
  seconds?: number
  loopStart?: number
  loopEnd?: number // audio, in seconds
}

export interface Rulebook {
  items: (Rule | Section | Note)[]
}
export interface Section {
  // one level only
  kind: 'section'
  id: Id
  name: string
  collapsed?: boolean
  off?: boolean
  items: (Rule | Note)[]
}
export interface Note {
  kind: 'note'
  id: Id
  text: string
}

export interface Rule {
  kind: 'rule'
  id: RuleId
  off?: boolean
  note?: string
  otherwise?: boolean // runs only if the rule before it did not match
  when: (Condition | AnyOf)[] // all must hold; empty means always
  pace?: { kind: 'once' } | { kind: 'atMostEvery'; seconds: Expr }
  loop?: { kind: 'each'; of: ThingRef } | { kind: 'repeat'; times: Expr }
  do: Action[]
  rules?: Rule[] // nested; at most two levels below a top rule
}

export interface Condition {
  id: Id
  test: string | null
  with: Params
  not?: boolean
  off?: boolean
}
export interface AnyOf {
  id: Id
  any: Condition[][]
  off?: boolean
} // any branch; within a branch, all
export interface Action {
  id: Id
  act: string | null
  with: Params
  off?: boolean
  juice?: Juice
} // Juice: 07, section 1

export type Params = Record<string, Param>
export type Param = Expr | ThingRef | ValueRef | null // null is an unfilled gap
export type Expr = number | boolean | string | { f: string } // a plain value, or a formula (section 11)
export interface ThingRef {
  ref: ThingId | GroupId | AnyTrait
  as?: 'other' | 'new'
}
export interface ValueRef {
  value: ValueId
  of?: ThingRef
} // "of" for a Copy's Value
export type AnyTrait = `any_${TraitType}` // "anything Solid"

export interface Juice {
  preset: 'hit' | 'pickup' | 'jump' | 'explosion' | 'win'
  strength: 1 | 2 | 3 | 4 | 5
  on?: ThingRef // where it lands, if the action has no subject
  off?: boolean
  parts?: {
    // only what differs from the preset; null is off
    shake?: { pixels: number; seconds: number } | null
    squash?: { percent: number; seconds: number; first: 'flat' | 'tall' } | null
    flash?: { colour: Colour; seconds: number } | null
    burst?: { preset: string; colour?: Colour; count: number } | null
    sound?: { sound: AssetId; volume: number } | null
  }
}
