// THE WORLD STATE. Only the owner of sim/core edits this file; docs/contributing.md says how to ask for a field.
//
// Rules for everything in it:
// - Plain data only: numbers, text, yes/no, null, arrays and simple objects. No class, no function, no Map, no
//   cache. snapshot() copies it and restore() puts it back, so nothing may hide outside it.
//   (Work derived from the document, such as compiled rules, belongs in a WeakMap keyed by `world.game`.)
// - Each field has ONE folder that writes it, given in the tables below. WorldFor<'rules'> and its friends make
//   every other field read-only, so TypeScript refuses a second writer. The way round is a function in change.ts.
// - Its `keep` says what happens between steps:
//     hash    part of the state hash, and of snapshots
//     whenSet the same, but hashed only while it is not false or null
//     carry   not hashed, but it can affect a later step or the picture, so it is in snapshots. Two runs can differ in
//             it while their hashes agree, so use it only for what shows in a hashed field by the next step
//     fixed   the document; the same objects for the whole run
//     out     this step's output, emptied when the next step starts
import type {
  AssetId,
  ControlId,
  Ending,
  Expr,
  Juice,
  LayerId,
  LookId,
  PlacementId,
  ProjectDoc,
  ProjectIndex,
  RuleId,
  Scene,
  SceneId,
  Serial,
  SettingData,
  ThingId,
  TraitType,
  ValueData,
  ValueId,
} from '@knockabout/model'
import type { BudgetState } from './budget.ts'
import type { InputState } from './input.ts'
import type { Stream } from './random.ts'

export type Folder = 'core' | 'rules' | 'collision' | 'traits'
interface FieldInfo {
  owner: Folder
  keep: 'hash' | 'whenSet' | 'carry' | 'fixed' | 'out'
}

/** The document, looked up. Never changes in place: a live edit makes a new one. */
export interface Game {
  project: ProjectDoc
  index: ProjectIndex
  /** The bit of each control in an input frame. */
  controls: ReadonlyMap<ControlId, number>
  /** Rules that validate() found unfinished. The rules phase skips them, with everything nested in them. */
  unfinished: ReadonlySet<RuleId>
  /**
   * After a live edit, the scene being played keeps its old size, layers and placed Copies, so this document is a
   * mixture. This is the edited one in full, used from the next time a scene is entered.
   */
  latest?: Game
}

// ---- Copies

/** A setting is null, a word or a number exactly as in the document. Every setting of the trait is present. */
export interface TraitState {
  type: TraitType
  /** Switched on. A trait that rests in this view is never on. */
  on: boolean
  resting: boolean
  settings: Record<string, SettingData>
  /** Actions asked for by rules, such as 'jump'. They act in the next phase 2 and are cleared after phase 3. */
  requests: string[]
  /** Private to the trait: coyote time, distance along a path, lifetime left. */
  memory: Record<string, number>
  /**
   * What rules may read. Keys as in the model's TRAITS[type].readings, and one yes/no for each ongoing condition of
   * the trait, named by what follows the dot: 'draggable.canDrop' is readings.canDrop. Absent means no.
   */
  readings: Record<string, ValueData>
}
export interface Timer {
  name: string
  /** Steps until it finishes. */
  left: number
}
export type ObstacleSide = 0 | 90 | 180 | 270 | 'higher' | 'lower'
/** Something that can stop a mover or hold it up. */
export type Obstacle =
  | { kind: 'copy'; serial: Serial }
  /** A tile or block. `at` is the height of its base. */
  | { kind: 'tile'; layer: LayerId; column: number; row: number; at: number }
  /** The scene's edge, or the ground at height 0 ('lower'). */
  | { kind: 'edge'; side: ObstacleSide }

/** What a Car remembers. Spec 09 section 3. Every Copy whose Thing has the trait has one, on or not. */
export interface CarState {
  /** Degrees: where its nose points. Its angle and facing follow this, not its movement. */
  heading: number
  /** From -1 to 1. */
  steer: number
  /** For computer drivers: steps without getting anywhere, and steps left of backing away. */
  stuck: number
  backing: number
  lastX: number
  lastY: number
  /** Where a rule wants it to go in the next step. Power is 0 to 100. Cleared after movement. */
  drive: { angle: number; power: number } | null
  /** Its heading when it was made. */
  home: number
}
export interface Pose {
  x: number
  y: number
  height: number
  angle: number
  size: number
  opacity: number
  fill: number
  facing: number
}

/** What a Copy would have if no rule had shown another Look in this step. */
export interface ShownFrom {
  look: LookId | null
  lookStep: number
  lookDone: boolean
  /** With any speed set since. */
  lookSpeed: number | null
  /** Its facing, with every turn since. */
  facing: number
  /** Where the last of those turns pointed, exactly: a Look with more facings may come nearer to it. */
  toward: number
}

export interface CopyState {
  /** Its running number. Decides every order. Never used twice in a run. */
  serial: Serial
  placement: PlacementId | null
  thing: ThingId
  layer: LayerId
  // Where it is: the anchor, on the plane, on the 1/1024 px grid. Height is kept in flat scenes and ignored there.
  x: number
  y: number
  height: number
  // px/s. vh is upward.
  vx: number
  vy: number
  vh: number
  /** The velocity it meant to have this step, before anything stopped it. Facing follows it. */
  wishX: number
  wishY: number
  /** Degrees, exact: the way it last moved or meant to. */
  direction: number
  /** The drawn facing nearest to direction: 0, 45 and so on, or quarters for a Look with four. */
  facing: number
  angle: number
  /** Percent. */
  size: number
  opacity: number
  visible: boolean
  flipX: boolean
  flipY: boolean
  z: number
  /** Percent of the picture that is drawn, for bars and meters. Hit shapes ignore it. */
  fill: number
  look: LookId | null
  /** How long the Look has been showing, in steps at its own speed. Not whole if a rule has changed the speed. */
  lookStep: number
  /** A Look that plays once has reached its end. */
  lookDone: boolean
  /** Percent, from 0. Null: the Look's own speed, 100. Read it with lookSpeedOf(). */
  lookSpeed: number | null
  /** The Look and size its hit shape uses: the last that fitted. */
  hitLook: LookId | null
  hitSize: number
  /** Which way round its hit shape is, as the picture was when that last fitted: mirrorOf and flipX together, and flipY. */
  hitFlipX: boolean
  hitFlipY: boolean
  /** Its own words or formula, over the Thing's. */
  text: Expr | null
  /** The words as worked out at the end of the last step. */
  shownText: string
  values: Record<ValueId, ValueData>
  timers: Timer[]
  /** In the order of the document, which is also the order of preference for movers. */
  traits: TraitState[]
  /** The mover that moved it last step. Differs from the active one just after a switch. */
  movedBy: TraitType | null
  /** Set by a launch or stop: next step's movement uses the velocity in full. Cleared after phase 3. */
  steered: 'launch' | 'stop' | null
  /** In the air after a hop, a drop or losing its support. */
  falling: boolean
  /** What it rests on. */
  support: Obstacle | null
  /** A change of height over time: after step k of n, from + (to - from) * k / n. */
  heightMove: { from: number; to: number; k: number; n: number } | null
  squashed: boolean
  car: CarState | null
  /** Where it was placed or created. */
  home: { x: number; y: number; height: number; facing: number }
  /** For a shot, until it first moves: the Copy it was made at, and where that was. */
  madeAt: { maker: Serial; x: number; y: number } | null
  /** Whole steps it has lived through, frozen ones left out. 0 in the step that made it. */
  age: number
  /** Gone for rules. It leaves the list in phase 6. */
  removed: boolean
  /** A trait wants it gone at the end of this step, after the rules have seen it. */
  leaving: TraitType | null
  onScreen: boolean
  /** How it was at the start of this step, for blending pictures and for facing's margin. */
  before: Pose
  /** The Look it began this step with, once a rule has shown another. Null at the start of each step. */
  shownFrom: ShownFrom | null
  /** A rule has turned it in this step, perhaps to where it already faced. Phase 7 then leaves its facing and angle alone. */
  turned: boolean
  /** A rule has made it, sent it home or given it a height in this step, so phase 7 looks whether it rests on a top. */
  placed: boolean
  /** Do not blend: it was made, wrapped or thrown far this step. */
  snap: boolean
  /** What rules have changed, so that a live edit leaves it alone: 'v_health', 'bouncer.speed', 'bouncer.on'. */
  touched: string[]
  lastRule: RuleId | null
}

export const TRAIT_FIELDS = {
  type: { owner: 'core', keep: 'hash' },
  on: { owner: 'core', keep: 'hash' },
  resting: { owner: 'core', keep: 'hash' },
  settings: { owner: 'core', keep: 'hash' },
  requests: { owner: 'core', keep: 'hash' },
  memory: { owner: 'traits', keep: 'hash' },
  readings: { owner: 'traits', keep: 'hash' },
} as const satisfies Record<keyof TraitState, FieldInfo>

export const COPY_FIELDS = {
  serial: { owner: 'core', keep: 'hash' },
  placement: { owner: 'core', keep: 'carry' },
  thing: { owner: 'core', keep: 'hash' },
  layer: { owner: 'core', keep: 'hash' },
  x: { owner: 'traits', keep: 'hash' },
  y: { owner: 'traits', keep: 'hash' },
  height: { owner: 'traits', keep: 'hash' },
  vx: { owner: 'traits', keep: 'hash' },
  vy: { owner: 'traits', keep: 'hash' },
  vh: { owner: 'traits', keep: 'hash' },
  wishX: { owner: 'traits', keep: 'hash' },
  wishY: { owner: 'traits', keep: 'hash' },
  direction: { owner: 'traits', keep: 'hash' },
  facing: { owner: 'traits', keep: 'hash' },
  angle: { owner: 'traits', keep: 'hash' },
  size: { owner: 'core', keep: 'hash' },
  opacity: { owner: 'traits', keep: 'hash' },
  visible: { owner: 'core', keep: 'hash' },
  flipX: { owner: 'core', keep: 'hash' },
  flipY: { owner: 'core', keep: 'hash' },
  z: { owner: 'core', keep: 'hash' },
  fill: { owner: 'core', keep: 'hash' },
  look: { owner: 'core', keep: 'hash' },
  lookStep: { owner: 'traits', keep: 'hash' },
  lookDone: { owner: 'traits', keep: 'hash' },
  lookSpeed: { owner: 'core', keep: 'whenSet' },
  hitLook: { owner: 'collision', keep: 'hash' },
  hitSize: { owner: 'collision', keep: 'hash' },
  hitFlipX: { owner: 'collision', keep: 'whenSet' },
  hitFlipY: { owner: 'collision', keep: 'whenSet' },
  text: { owner: 'core', keep: 'hash' },
  shownText: { owner: 'rules', keep: 'hash' },
  values: { owner: 'core', keep: 'hash' },
  timers: { owner: 'rules', keep: 'hash' },
  traits: { owner: 'core', keep: 'hash' },
  movedBy: { owner: 'traits', keep: 'hash' },
  steered: { owner: 'core', keep: 'hash' },
  falling: { owner: 'traits', keep: 'hash' },
  support: { owner: 'traits', keep: 'hash' },
  heightMove: { owner: 'traits', keep: 'hash' },
  squashed: { owner: 'traits', keep: 'hash' },
  car: { owner: 'traits', keep: 'hash' },
  home: { owner: 'core', keep: 'hash' },
  madeAt: { owner: 'traits', keep: 'whenSet' },
  age: { owner: 'core', keep: 'hash' },
  removed: { owner: 'core', keep: 'hash' },
  leaving: { owner: 'core', keep: 'hash' },
  onScreen: { owner: 'core', keep: 'hash' },
  before: { owner: 'core', keep: 'carry' },
  shownFrom: { owner: 'core', keep: 'carry' },
  turned: { owner: 'core', keep: 'carry' },
  placed: { owner: 'core', keep: 'carry' },
  snap: { owner: 'traits', keep: 'carry' },
  touched: { owner: 'core', keep: 'carry' },
  lastRule: { owner: 'core', keep: 'carry' },
} as const satisfies Record<keyof CopyState, FieldInfo>

// ---- Contacts and movement

/** Two living Copies that touch. `a` has the lower serial. */
export interface Contact {
  a: Serial
  b: Serial
  /** When they first met, from 0 at the start of the step to 1 at its end. */
  time: number
  /** The side of `a` that `b` is on, when a Solid stopped one of them. */
  side: ObstacleSide | null
}
/** One stop in a sweep, by the Copy that was moving. */
export interface SweepHit {
  copy: Serial
  what: Obstacle
  /** The side of the mover that was hit. */
  side: ObstacleSide
  time: number
}
/** A trait's moment, or one of sim/core's. It lasts until the rules of an unfrozen step have run. */
export interface Moment {
  /** The condition's id: 'bouncer.hitsEdge', 'copy.lands', 'speech.answered'. */
  id: string
  copy: Serial | null
  /** A timer's or question's name, or the id of the Look that finished. '' if none. */
  name: string
  /** A side or a choice. 0 if none. */
  number: number
}

// ---- Speech

export interface SpeechLine {
  /** Its number, for replies. */
  box: number
  speaker: Serial
  thing: ThingId
  text: string
  /** A question's name. '' for a plain line. */
  name: string
  /** Always four for a question, '' where left out. Empty for a plain line. */
  choices: string[]
  /** Does the scene wait for it? */
  waits: boolean
}
export interface SpeechState {
  queue: SpeechLine[]
  open: SpeechLine | null
  /** Steps since it opened. It ignores presses at first. */
  openFor: number
  /** The highlighted choice, 1 to 4. */
  highlight: number
  /** The last answer, for [speech.choice]. 0 before any. */
  choice: number
  nextBox: number
}

// ---- What a step gives the presenter

/** Sounds and effects of this step. More kinds may be added; ignore those you do not know. */
export type Cue =
  | { kind: 'sound'; sound: AssetId; volume: number }
  | { kind: 'stopSounds' }
  | { kind: 'shake'; strength: number; seconds: number }
  | { kind: 'burst'; preset: string; copy: Serial; x: number; y: number; height: number }
/** One landing of an action's juice: spec 07. Null serial means the screen. */
export interface JuiceCue {
  step: number
  rule: RuleId
  action: string
  copy: Serial | null
  /** The Copy's layer: with the place, enough to judge what is in view once the Copy has gone. Null for the screen. */
  layer: LayerId | null
  x: number
  y: number
  height: number
  /** Already safe to play. */
  juice: Juice
}
export interface MusicState {
  /** Null is silence. The presenter plays whatever this says. */
  track: AssetId | null
  /** The step it started on, so that it can carry on from the right place after a rewind. */
  since: number
  volume: number
}
/** The picture of a removed Copy, fading out. Rules never see it. */
export interface Ghost {
  copy: CopyState
  left: number
  total: number
}
export interface Diagnostic {
  code: string
  severity: 'warning' | 'error'
  rule: RuleId | null
  copy: Serial | null
  step: number
  /** How many times this step. */
  count: number
}
/** An action of a rule that ran, and found nobody to do it to. */
export interface Nobody {
  /** The action. The rule itself: its "for each" had nobody to go through. */
  step: string
  /** Who was looked for: `t_star`, `t_star~other`, `g_snacks`. */
  who: string
  /** gone: all of them were removed earlier in this step. apart: they are on layers that never meet. */
  why: 'none' | 'gone' | 'apart'
}
/** One rule in one step, for the Rulebook and Rewind. */
export interface TraceEntry {
  rule: RuleId
  fired: boolean
  /** Each picked slot with its Copies. */
  picked: { slot: string; copies: Serial[] }[]
  /** 'detail' level: the first condition that failed, and its live values. */
  failed: { step: string; values: Record<string, ValueData>; count: number } | null
  /** 'detail' level, and only if there are any. If a loop ran an action more than once, it found nobody each time. */
  nobody?: Nobody[]
}
/** Why the last Copy of a Thing went, so that the Rulebook can say more than "there are none". Only when it is certain. */
export interface Gone {
  thing: ThingId
  /** time: its Projectile's "Lasts" or its Fades' time. solid: it hit something. outside: it left the scene. */
  why: 'rule' | 'time' | 'solid' | 'outside'
  /** With `rule`. */
  rule?: RuleId
  /** With `time`: how long it had. */
  seconds?: number
}
export interface TraceRequest {
  level: 'off' | 'rules' | 'detail'
  /** For 'detail'. */
  rules: RuleId[]
}

// ---- The world

export type SceneRequest = { kind: 'go'; scene: SceneId } | { kind: 'restartScene' } | { kind: 'restartGame' }

/** How a game ended, and what it says. */
export interface GameEnd {
  result: Ending
  words: string
}

export interface CameraState {
  /** Projected: the point of the picture at the centre of the view. */
  x: number
  y: number
  /** In percent. Left out at 100, so that a game that never zooms keeps the hashes it had. Read it with zoomNow(). */
  zoom?: number
  /** A zoom on its way. Never changed in place. No steps: it jumps. */
  glide?: { from: number; to: number; step: number; steps: number }
}
export interface World {
  game: Game
  /** The number of this step, counting frozen ones. The first is 0; -1 before it. */
  step: number
  /** Steps of this scene, not counting frozen ones. 0 in its first step. */
  sceneStep: number
  scene: SceneId
  /** Where this run began. "Restart the game" goes back here. */
  startScene: SceneId
  /** Decided as each step starts: a speech box is open and the scene waits for it. */
  frozen: boolean
  /** By serial. Removed ones stay until phase 6; use living(). */
  copies: CopyState[]
  nextSerial: Serial
  projectValues: Record<ValueId, ValueData>
  sceneValues: Record<ValueId, ValueData>
  timers: Timer[]
  randomRules: Stream
  randomTraits: Stream
  /** For effects only. It can never change play. */
  randomVisuals: Stream
  input: InputState
  /** Presses the speech box has taken. Hidden from traits and rules until let go: use isHeld() and wasPressed(). */
  taken: { controls: number; pointer: boolean }
  /** The Button or Draggable chosen by keyboard or gamepad. */
  highlight: Serial | null
  camera: CameraState
  cameraBefore: CameraState
  /** Do not blend the camera: the scene has just begun, it zoomed in no time, or a Copy it follows wrapped. */
  cameraSnap: boolean
  /** Moments waiting for the rules. Emptied when the rules of an unfrozen step have run. */
  moments: Moment[]
  /** All sorted by a, then b. `touching` holds every contact of the step, new ones included. */
  contacts: { began: Contact[]; touching: Contact[]; ended: Contact[] }
  /** What sweeps met in phase 3. */
  hits: SweepHit[]
  /** Pairs of Cars pushed apart in phase 3, lower serial first. They count as touching, though they no longer overlap. */
  parted: { a: Serial; b: Serial }[]
  /** Private to rules: what "once" and "at most every" remember. Rule id, then match key, then step. */
  pace: Record<RuleId, Record<string, number>>
  failures: Record<RuleId, { inARow: number; off: boolean }>
  speech: SpeechState
  request: SceneRequest | null
  /** Set once by game.end. The step that sets it is the last one of this run. */
  ended: GameEnd | null
  music: MusicState
  ghosts: Ghost[]
  /** The rule being run, so that changes and budgets can name it. */
  running: RuleId | null
  budget: BudgetState
  cues: Cue[]
  juiceCues: JuiceCue[]
  diagnostics: Diagnostic[]
  trace: TraceEntry[]
  /** For the host too, and empty unless it traces. Until phase 6 it holds who was removed by a rule. */
  gone: (Gone & { serial: Serial })[]
  /** What the host wants traced. It only observes. */
  tracing: TraceRequest
  /** A saved Value changed this step. */
  savedChanged: boolean
}

export const WORLD_FIELDS = {
  game: { owner: 'core', keep: 'fixed' },
  step: { owner: 'core', keep: 'hash' },
  sceneStep: { owner: 'core', keep: 'hash' },
  scene: { owner: 'core', keep: 'hash' },
  startScene: { owner: 'core', keep: 'hash' },
  frozen: { owner: 'core', keep: 'hash' },
  copies: { owner: 'core', keep: 'hash' },
  nextSerial: { owner: 'core', keep: 'hash' },
  projectValues: { owner: 'core', keep: 'hash' },
  sceneValues: { owner: 'core', keep: 'hash' },
  timers: { owner: 'rules', keep: 'hash' },
  randomRules: { owner: 'core', keep: 'hash' },
  randomTraits: { owner: 'core', keep: 'hash' },
  randomVisuals: { owner: 'core', keep: 'carry' },
  input: { owner: 'core', keep: 'hash' },
  taken: { owner: 'rules', keep: 'hash' },
  highlight: { owner: 'traits', keep: 'hash' },
  camera: { owner: 'traits', keep: 'hash' },
  cameraBefore: { owner: 'core', keep: 'carry' },
  cameraSnap: { owner: 'traits', keep: 'carry' },
  moments: { owner: 'core', keep: 'hash' },
  contacts: { owner: 'collision', keep: 'hash' },
  hits: { owner: 'collision', keep: 'carry' },
  parted: { owner: 'collision', keep: 'carry' },
  pace: { owner: 'rules', keep: 'hash' },
  failures: { owner: 'rules', keep: 'hash' },
  speech: { owner: 'rules', keep: 'hash' },
  request: { owner: 'core', keep: 'hash' },
  ended: { owner: 'core', keep: 'whenSet' },
  music: { owner: 'core', keep: 'carry' },
  ghosts: { owner: 'core', keep: 'carry' },
  running: { owner: 'core', keep: 'out' },
  budget: { owner: 'core', keep: 'out' },
  cues: { owner: 'core', keep: 'out' },
  juiceCues: { owner: 'core', keep: 'out' },
  diagnostics: { owner: 'core', keep: 'out' },
  trace: { owner: 'rules', keep: 'out' },
  gone: { owner: 'core', keep: 'out' },
  tracing: { owner: 'core', keep: 'fixed' },
  savedChanged: { owner: 'core', keep: 'out' },
} as const satisfies Record<keyof World, FieldInfo>

// ---- One writer for each field, enforced by types

/** Read-only all the way down, lists included. */
export type Frozen<T> = T extends object ? { readonly [K in keyof T]: Frozen<T[K]> } : T
type Owned<Table extends Record<string, FieldInfo>, F extends Folder> = {
  [K in keyof Table]: Table[K]['owner'] extends F ? K : never
}[keyof Table]
type Split<T, Mine extends keyof T> = Pick<T, Mine> & { readonly [K in Exclude<keyof T, Mine>]: Frozen<T[K]> }

export type TraitFor<F extends Folder> = Split<TraitState, Owned<typeof TRAIT_FIELDS, F>>
/** A Copy as one folder may use it. */
export type CopyFor<F extends Folder> = Omit<Split<CopyState, Owned<typeof COPY_FIELDS, F>>, 'traits'> & {
  readonly traits: readonly TraitFor<F>[]
}
/** The world as one folder may use it: `WorldFor<'traits'>`. */
export type WorldFor<F extends Folder> = Omit<
  Split<World, Owned<typeof WORLD_FIELDS, F>>,
  'copies' | 'game' | 'tracing' | 'hits'
> & {
  readonly game: Game
  readonly tracing: Frozen<TraceRequest>
  readonly copies: readonly CopyFor<F>[]
} & (F extends 'collision'
    ? Pick<World, 'hits'>
    : { readonly hits: F extends 'traits' ? HitList : Frozen<SweepHit[]> })
/** For anyone who only looks. Every WorldFor and CopyFor fits it. */
export type ReadCopy = Frozen<CopyState>
export type ReadWorld = Omit<Frozen<World>, 'game'> & { readonly game: Game }
/** What a sweep meets can be added, and nothing else changed: the traits call sweep(), which writes for them. */
export type HitList = Frozen<SweepHit[]> & { push(...hits: SweepHit[]): number }
/** What sweep() needs. The traits' and the collision's worlds fit it. Those of mere lookers do not. */
export type SweepWorld = Omit<ReadWorld, 'hits'> & { readonly hits: HitList }

// ---- Looking things up

/** In percent. */
export const lookSpeedOf = (copy: ReadCopy): number => copy.lookSpeed ?? 100
export const zoomNow = (world: ReadWorld): number => world.camera.zoom ?? 100
export function sceneOf(world: ReadWorld): Scene {
  return world.game.index.scenes.get(world.scene) as Scene
}
/** The Copy with this serial, removed or not, until phase 6 has passed. */
export function findCopy<C extends ReadCopy>(
  world: { readonly copies: readonly C[] },
  serial: Serial,
): C | null {
  let low = 0
  let high = world.copies.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const copy = world.copies[middle] as C
    if (copy.serial === serial) return copy
    if (copy.serial < serial) low = middle + 1
    else high = middle - 1
  }
  return null
}
/** Those that rules can see, by serial. */
export function living<C extends ReadCopy>(world: { readonly copies: readonly C[] }): C[] {
  return world.copies.filter((copy) => !copy.removed)
}
export function traitOf<T extends { readonly type: TraitType }>(
  copy: { readonly traits: readonly T[] },
  type: TraitType,
): T | null {
  return copy.traits.find((trait) => trait.type === type) ?? null
}
