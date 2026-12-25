// What stays when a game stops: the marks in the Rulebook, and the game's saved Values. The shell makes one for each
// open project and gives it to Play, and its `rulebook` to the Rulebook.
import type { RuleId } from '@knockabout/model'
import type { SavedValues, TraceStep } from '@knockabout/runtime'
import type { Bench } from '../state/index.ts'

/** What `createMarks` of the Rulebook gives. */
export interface Marks {
  phase(): 'playing' | 'paused' | 'rewound' | null
  ask(rule: RuleId | null): void
  asked(): RuleId | null
  add(steps: readonly TraceStep[]): void
  setPhase(phase: 'playing' | 'paused' | 'rewound' | null): void
  clear(): void
}
/** Where the browser keeps saved Values: `store.savedGames`, for this project. */
export interface SavedGames {
  read(): Promise<SavedValues>
  write(values: SavedValues): Promise<unknown>
}
export interface PlayLink<M extends Marks = Marks> {
  /** Props for the Rulebook. */
  rulebook: { play: M; pauseWhen(rule: RuleId): void }
  marks: M
  /** The saved Values have been read. A game starts only then. */
  ready: Promise<void>
  saved(): SavedValues
  keep(values: SavedValues): void
  asked(): RuleId | null
  /** While a game is there. */
  connect(game: { explain(rule: RuleId | null): void; pauseWhen(rule: RuleId): void }): () => void
  dispose(): void
}

export function createPlayLink<M extends Marks>(bench: Bench, marks: M, games?: SavedGames): PlayLink<M> {
  let saved: SavedValues = {}
  let game: Parameters<PlayLink['connect']>[0] | null = null
  const ready = games
    ? games.read().then(
        (values) => {
          saved = values
        },
        () => {},
      )
    : Promise.resolve()
  const own: M = {
    ...marks,
    ask(rule) {
      const before = marks.asked()
      marks.ask(rule)
      if (rule !== before) game?.explain(rule)
    },
  }
  // After stopping, the marks stay until the next edit.
  const stop = bench.project.onCommit(() => {
    if (!game) marks.clear()
  })
  return {
    rulebook: { play: own, pauseWhen: (rule) => game?.pauseWhen(rule) },
    marks: own,
    ready,
    saved: () => saved,
    keep(values) {
      saved = values
      games?.write(values).catch(() => {})
    },
    asked: () => marks.asked(),
    connect(next) {
      game = next
      return () => {
        if (game === next) game = null
      }
    },
    dispose: stop,
  }
}
