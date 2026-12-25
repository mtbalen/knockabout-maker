// C4: how every other editor folder changes the project. Types only. Specs: 04 section 8, 06 section 3.
import type {
  Finding,
  Id,
  LayerId,
  LookId,
  PathId,
  PlacementId,
  ProjectDoc,
  ProjectIndex,
  RuleId,
  SceneId,
  ThingId,
} from '@knockabout/model'

/** The folders of packages/editor/src that may own commands. */
export type CommandOwner =
  'state' | 'shell' | 'stage' | 'things' | 'rulebook' | 'play' | 'share' | 'sounds' | 'looks' | 'shelf'

/**
 * One kind of edit. It belongs to the folder that uses it. Everything it needs is in `args`, including new ids and
 * chance: running it twice on one document must give the same result.
 */
export interface Command<A> {
  /** The owner's folder, a dot and a name: `stage.moveCopies`. */
  id: `${CommandOwner}.${string}`
  /** What was done, to follow "Undo: ". "move 3 Crabs". It sees the document **before** the change. */
  label(project: ProjectDoc, args: A): string
  /**
   * Pure. Use Immer's `produce`, so that unchanged parts stay the same objects and are not redrawn. To clear an
   * optional field, delete it: one that holds `undefined` is refused.
   */
  run(project: ProjectDoc, args: A): ProjectDoc
  /** Where to look after doing, undoing or redoing it. It sees the document before the change. */
  where?(project: ProjectDoc, args: A): Place
  /** Lets the Finder offer it. `args` gives null when it makes no sense now. */
  finder?: { words: string; args(now: { project: ProjectDoc; view: ViewState }): A | null }
}
// Commands of different args in one list. The registry only hands them back; `run` keeps their types.
// biome-ignore lint/suspicious/noExplicitAny: a list of commands has no single type of args
export type AnyCommand = Command<any>

export interface CommandRegistry {
  /** Throws if an id is taken or does not start with the folder's name. Shell calls it once for each folder. */
  register(owner: CommandOwner, commands: readonly AnyCommand[]): void
  has(command: AnyCommand): boolean
  /** In the order they were registered. */
  all(): readonly AnyCommand[]
}

export interface Place {
  scene?: SceneId
  selection?: Selection
}

/** `unchanged`: the edit made no difference, so there is no step to undo. */
export type EditResult = 'changed' | 'unchanged' | 'readOnly'

export interface EditOptions {
  /**
   * For typing and held arrow keys. Edits in a row with the same command and the same key become one step, until
   * `seal()`. Name the field: `title`, or `x of c_12`.
   */
  merge?: string
}

/** What a folder uses to edit: the whole project, or an open step such as a rule being built. */
export interface Edits {
  /**
   * Throws, and changes nothing, if the command is not registered, gives a document that could not be opened again,
   * or changes the project's id. Those are faults in the command. A number out of range is put right, as on opening.
   */
  run<A>(command: Command<A>, args: A, options?: EditOptions): EditResult
  /** Starts a drag, a paint stroke or a slider. Another edit commits it first; Undo only cancels it. */
  drag<A>(command: Command<A>): Drag<A>
}
export interface Drag<A> {
  /** Shows the result. Give the whole movement since the start, not since the last call. */
  preview(args: A): void
  /** Makes the last preview one step. */
  commit(): EditResult
  /** Puts everything back. */
  cancel(): void
  /** False once it was committed or cancelled, by you or by something else. */
  readonly active: boolean
}
/**
 * Several steps that become one when it closes, such as the gaps of a new rule. Until then each can be undone. An edit
 * made outside it closes it, and so does undoing something older. After that, its edits are ordinary steps.
 */
export interface OpenStep extends Edits {
  /** Nothing is left behind if every part was undone. */
  close(): void
  readonly active: boolean
}

export interface StepInfo {
  id: number
  label: string
  /** False: undone, and can be redone. */
  done: boolean
  where: Place
}

export interface Checked {
  /** Of the very objects in `committed`, so parts can be compared with `===`. */
  index: ProjectIndex
  findings: readonly Finding[]
  /** Rules that will be skipped, with everything nested in them. */
  unfinished: ReadonlySet<RuleId>
}

export interface ProjectSnapshot {
  /** What to draw. During a drag it holds the preview. Frozen: changing it throws. */
  project: ProjectDoc
  /** The last committed document. This is what is stored and what Play gets. */
  committed: ProjectDoc
  /** What `validate` says about `committed`. */
  checked: Checked
  /** The names for the buttons: "Undo: move 3 Crabs". Null: nothing to undo. */
  undo: string | null
  redo: string | null
  dragging: boolean
  readOnly: boolean
}

/** Raised once for each change to `committed`, never for a preview. Autosave and live edit listen to it. */
export interface Commit {
  project: ProjectDoc
  before: ProjectDoc
  why: 'edit' | 'undo' | 'redo'
  label: string
  where: Place
}

/** The one open project and its one history. */
export interface ProjectState extends Edits {
  /** The same object until something changes, so it suits React's `useSyncExternalStore`. */
  get(): ProjectSnapshot
  subscribe(listener: () => void): () => void
  onCommit(listener: (commit: Commit) => void): () => void

  openStep(label: string): OpenStep
  /** The end of some typing: the next edit starts a new step. Call it when a field loses focus. */
  seal(): void

  /** Null: nothing to undo. During a drag, it only cancels the drag. Otherwise it says where to look. */
  undo(): Place | null
  redo(): Place | null
  /** "Recent changes", oldest first. */
  steps(): readonly StepInfo[]

  setReadOnly(readOnly: boolean): void
}

/** What is selected. One selection serves the whole bench: Details shows it. Ids that have gone are dropped. */
export type Selection =
  | { kind: 'nothing' }
  | { kind: 'copies'; scene: SceneId; ids: readonly PlacementId[] }
  | { kind: 'things'; ids: readonly ThingId[] }
  | { kind: 'groups'; ids: readonly Id[] }
  | { kind: 'layers'; scene: SceneId; ids: readonly LayerId[] }
  | { kind: 'look'; id: LookId }
  /** Rules, sections and notes. */
  | { kind: 'rules'; ids: readonly Id[] }
  | { kind: 'points'; path: PathId; points: readonly number[] }

/** How the bench looks. Never undone, and never in the project or its file. */
export interface ViewState {
  scene: SceneId
  selection: Selection
  /** The layer that new Copies and tiles go to. */
  layer: LayerId | null
  panes: 'stage' | 'both' | 'rulebook'
  sheet: 'sounds' | 'scenes' | 'project' | 'share' | 'finder' | null
  /** The full list of Things, docked: "Keep open". */
  thingsOpen: boolean
  /** By scene. Absent: fit the pane. `x`, `y` is the point of the picture at the centre of the pane. */
  cameras: Readonly<Record<SceneId, { zoom: number; x: number; y: number }>>
}
export interface View {
  /** The same object until something changes. Keep it before Play and `set` it afterwards. */
  get(): ViewState
  set(change: Partial<ViewState>): void
  subscribe(listener: () => void): () => void
}

/** One open project on the bench. Shell makes it and hands it to every folder. */
export interface Bench {
  commands: CommandRegistry
  project: ProjectState
  view: View
}
