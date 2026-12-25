// The public types: spec 03 section 11. No PixiJS type may appear here.
import type {
  AssetId,
  Colour,
  Ending,
  Finding,
  Juice,
  LayerId,
  PlacementId,
  ProjectDoc,
  RuleId,
  SceneId,
  Serial,
  ThingId,
  TraitType,
  ValueData,
} from '@knockabout/model'
import type { InputFrame } from './sim/core/input.ts'
import type { Replay } from './sim/core/replay.ts'
import type { StateSnapshot } from './sim/core/snapshot.ts'
import type { SavedValues } from './sim/core/step.ts'
import type { Diagnostic, Gone, TraceEntry } from './sim/core/world.ts'
import type { GroundPoint, ScreenPoint } from './view/index.ts'

export interface AssetSource {
  get(asset: AssetId): Promise<Blob>
  /** From recordEdges(), in an exported game: it loads faster. A record that does not fit the pictures is not used. */
  edges?: EdgeRecord | undefined
}
/** The clear edges of frames, as measured when a game was exported. */
export interface EdgeRecord {
  /** SHA-256 of `pictures` as JSON. */
  sum: string
  /** By the SHA-256 of a picture's bytes. Eight numbers for each frame: x, y, w and h of the frame, then of what is not clear in it. */
  pictures: Record<string, number[]>
}
export interface RuntimeOptions {
  canvas?: HTMLCanvasElement
  /** No picture, sound, input or clock. It is always paused, and the host calls step(). For tests and tools. */
  headless?: boolean
}
export interface StartOptions {
  sceneId?: SceneId
  /** A whole number. Left out: a new one each time. */
  seed?: number
  saved?: SavedValues
  /** Its scene, seed and saved Values are used, and its input instead of the player's. */
  replay?: Replay
  paused?: boolean
}
export interface LoadReport {
  ok: boolean
  /** Everything validate() had to say. */
  findings: Finding[]
  /** They show as a checkerboard, or play as silence. */
  missingAssets: AssetId[]
}
export interface ReplaceReport {
  ok: boolean
  /** Why not, or warnings. */
  findings: Finding[]
  /** The scene has to be entered again to show all of it. */
  needsSceneRestart: boolean
}

export interface InspectQuery {
  copies?: readonly Serial[]
  things?: readonly ThingId[]
}
export interface CopyInfo {
  serial: Serial
  placement: PlacementId | null
  thing: ThingId
  layer: LayerId
  x: number
  y: number
  height: number
  vx: number
  vy: number
  vh: number
  direction: number
  facing: number
  look: string | null
  /** In percent. 100 is the Look's own speed. */
  lookSpeed: number
  /** How many steps that Look has been showing: it says which frame is drawn. */
  lookStep: number
  visible: boolean
  values: Record<string, ValueData>
  mover: TraitType | null
  traitsOn: TraitType[]
  touching: Serial[]
  timers: { name: string; seconds: number }[]
  lastRule: RuleId | null
}
/** A read-only copy of what a maker may want to see. Not a StateSnapshot: it cannot be restored. */
export interface Snapshot {
  step: number
  scene: SceneId
  sceneTime: number
  frozen: boolean
  copies: CopyInfo[]
  projectValues: Record<string, ValueData>
  sceneValues: Record<string, ValueData>
  timers: { name: string; seconds: number }[]
  /** The open speech box, as in the event `speech`. */
  speech: SpeechContent | null
  /** The point on the plane at the centre of the view. */
  camera: GroundPoint
  /** The game has ended, and plays no more steps. See the event `ended`. */
  ended: EndInfo | null
}
/** How a game ended, for the panel that the host shows over the picture. */
export interface EndInfo {
  result: Ending
  /** Never empty. */
  words: string
  /** The project's Value named Score, as text. Null if it has none. */
  score: { name: string; text: string } | null
}
export interface TraceStep {
  step: number
  scene: SceneId
  rules: TraceEntry[]
  /** Why the last Copy of a Thing went in this step. */
  gone?: Gone[]
  /** The scene has just begun: what went before is no longer news. */
  anew?: true
}

/** serial is absent on the Stage; placement is absent for a Copy made in play. */
export type PickHit =
  | { kind: 'copy'; serial?: Serial; placement?: PlacementId }
  | { kind: 'block'; layer: LayerId; column: number; row: number; at: number }

export interface PlayerPreferences {
  reducedMotion: 'device' | 'on' | 'off'
  /** 0 to 100. */
  volume: { master: number; music: number; effects: number }
  /** Control id to KeyboardEvent.code. Controls left out keep the project's keys. */
  keys: Record<string, string[]>
  swapGamepads: boolean
}

export type RuntimeState = 'empty' | 'loaded' | 'running' | 'paused' | 'destroyed'
export interface SpeechContent {
  box: number
  thing: ThingId | null
  speaker: string
  text: string
  /** Up to four, '' where left out. Empty for a plain line. */
  choices: string[]
  highlight: number
}
export interface RuntimeEvents {
  state: { state: RuntimeState }
  sceneChanged: { scene: SceneId; step: number }
  diagnostic: Diagnostic
  /** A rule reached a hard limit. The step was finished. Whether to pause is the host's choice. */
  runaway: { rule: RuleId | null; code: string; step: number }
  soundBlocked: { blocked: boolean }
  /** Null when the box closes. */
  speech: SpeechContent | null
  savedValuesChanged: SavedValues
  /**
   * The game has ended: this was its last step, and only start(), restart() or restore() goes on. The host shows a panel
   * with "Play again", which calls restart(). Null when a new run begins, or stop() is called, after an end. Not raised
   * by restore() or catchUp(): ask inspect().
   */
  ended: EndInfo | null
  /**
   * The player pressed a Pause control in this step. The game goes on: whether to call pause() and show a menu is the
   * host's choice. Not raised for a replay's presses, nor in the first step after resume(), whose press may be the one
   * that closed the menu.
   */
  pausePressed: { step: number }
  /** Once a second while running. Times are averages. */
  stats: { stepMs: number; drawMs: number; framesPerSecond: number }
  /**
   * A step has been played, by the clock or by step(), and all else about it has been raised. `input` is what it
   * really used, answers and replays included. Give it to catchUp(). The state may be snapshotted here.
   */
  stepped: { step: number; input: InputFrame }
  /** A live edit or a trial move took effect before this step. Older snapshots no longer lead here. */
  edited: { step: number }
}
export type RuntimeEvent = keyof RuntimeEvents

export interface Runtime {
  /** `scene`: the one whose pictures are needed first. Left out, the project's first. */
  load(project: ProjectDoc, assets: AssetSource, options?: { scene?: SceneId }): Promise<LoadReport>
  start(options?: StartOptions): void
  pause(): void
  resume(): void
  /** The scene this run began in, with the same seed unless asked. */
  restart(options?: { newSeed?: boolean }): void
  /** Back to loaded. Keeps the assets. */
  stop(): void
  /** Only while paused. The same input is used for each step, but its presses count in the first only. */
  step(count?: number, input?: Partial<InputFrame>): void
  /**
   * Only while paused. Plays one step for each input, in silence: no event, sound, effect or juice, and only the last
   * step is drawn. The trace is kept. An answer given with replySpeech() waits. For Rewind.
   */
  catchUp(inputs: readonly InputFrame[]): void
  inspect(query?: InspectQuery): Snapshot
  /** A point in pixels of the view. Front to back. */
  pick(point: ScreenPoint): PickHit[]
  trace(options: { level: 'off' | 'rules' | 'detail'; ruleIds?: RuleId[] }): void
  /** The last 600 steps are kept. */
  readTrace(fromStep: number): TraceStep[]
  /** A trial move. It closes the recording. */
  placeCopy(copy: Serial, at: GroundPoint, height?: number): void
  hash(): string
  /** Everything that can affect a later step. Opaque. Between steps, running or paused. */
  snapshot(): StateSnapshot
  /**
   * Only while paused, and on the same document. Nothing is raised or played: ask inspect() about an open speech box.
   * It may come from another runtime. If the recording has been in that state, by the same input from the same start,
   * it is cut back to it and carries on. If not (going forward again, or to another run), it ends where it was.
   */
  restore(snapshot: StateSnapshot): void
  replaceProject(next: ProjectDoc): ReplaceReport
  /** Takes effect at the next start() or restart(). */
  startRecording(): void
  stopRecording(): Replay
  setPreferences(preferences: Partial<PlayerPreferences>): void
  on<E extends RuntimeEvent>(event: E, handler: (e: RuntimeEvents[E]) => void): () => void
  /** For the page's own buttons over the speech box. */
  replySpeech(box: number, reply: 'continue' | 1 | 2 | 3 | 4): void
  destroy(): void
}

// ---- The Stage

export interface SceneCanvasOptions {
  hiddenLayers?: LayerId[]
  lowWalls?: boolean
  footprints?: boolean
  grid?: boolean
  /** Shows scenery faded where it covers what the scene's `fadeFor` names: all of those, or these Copies. Absent: none. */
  showFading?: 'all' | PlacementId[]
}
/** Plain data, in canvas pixels. The editor converts with @knockabout/runtime/view. */
export interface OverlayItem {
  id: string
  points: ScreenPoint[]
  closed: boolean
  line?: Colour
  fill?: Colour
  width?: number
  dashed?: boolean
  label?: string
}
/** Draws a scene that is not running. Browser only. */
export interface SceneCanvas {
  /** Unchanged parts of the document are the same objects, so only changes are drawn again. */
  update(project: ProjectDoc, sceneId: SceneId, options?: SceneCanvasOptions): void
  /** The point on the ground at the centre. */
  setCamera(camera: { x: number; y: number; zoom: number }): void
  resize(width: number, height: number, pixelRatio: number): void
  /** A point in CSS pixels of the canvas. Front to back. */
  pick(point: ScreenPoint): PickHit[]
  /** Drawn above the scene, in the order given. */
  setOverlay(items: OverlayItem[]): void
  /** The editor's preview. Without `at` it lands on the screen. */
  playJuice(juice: Juice, at?: PlacementId): void
  on(event: 'assetsReady' | 'contextLost' | 'contextRestored', handler: () => void): () => void
  destroy(): void
}
export interface SpeechPicture {
  picture: ImageBitmap
  /** The first character that does not fit at normal size. */
  stopsAt: number | null
}
