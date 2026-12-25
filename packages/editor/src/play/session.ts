// One game being played on the bench, from Play to Stop: spec 04 section 5. No React and no page here.
import type { Asset, ProjectDoc, RuleId, SceneId, ThingId, ValueData } from '@knockabout/model'
import type { AskName, Asks, PauseReason, Report } from '@knockabout/player/bridge'
import type { EndInfo } from '@knockabout/runtime'
import type { Bench, ViewState } from '../state/index.ts'
import type { Breach, Host, HostOptions, Told } from './host.ts'
import type { PlayLink } from './link.ts'

export interface PlayState {
  /** `gone`: the frame had to be taken away, or never started. */
  phase: 'starting' | 'running' | 'paused' | 'gone'
  /** The game has drawn its first picture. */
  drawn: boolean
  why: PauseReason | Breach | 'failed' | null
  rule: RuleId | null
  code: string | null
  seed: number
  /** The game has ended, and stands still until a restart. */
  ended: EndInfo | null
  step: number
  copies: number
  values: Readonly<Record<string, ValueData>>
  soundBlocked: boolean
  /** No answer for two seconds. */
  silent: boolean
  /** Edits that wait for the next step, because the game is paused. */
  waiting: number
  /** Edits that only a restart shows in full. */
  restartFor: number
  /** Pictures and sounds that could not be found. */
  missing: number
  troubles: Report['troubles']
  /** Whom the player steers and cannot see, in which scene. */
  lost: { scene: SceneId; thing: ThingId } | null
}
/** Nothing has to stand in for the game any more: it has drawn, or it will not come. */
export const isThere = ({ drawn, phase }: Pick<PlayState, 'drawn' | 'phase'>) => drawn || phase === 'gone'
export interface PlaySession {
  get(): PlayState
  subscribe(changed: () => void): () => void
  pause(): void
  resume(): void
  step(): void
  /** With the same seed, unless asked. */
  restart(options?: { newSeed?: boolean }): void
  focus(): void
  /** Before the page around it changes: lets the game tell where it stopped. It never takes long. */
  leave(): Promise<void>
  /** Takes the game away and puts the bench back as it was. */
  stop(): void
}
export interface Moments {
  read(): string | null
  /** Null: there is nothing to go on with any more. */
  write(text: string | null): void
}
/** Milliseconds that somebody who leaves is kept waiting for a game that does not answer. A busy computer needs some. */
const FAREWELL = 1500
export interface PlayParts {
  bench: Bench
  link: PlayLink
  blob(asset: Asset): Promise<Blob | null>
  open(told: Pick<HostOptions, 'told' | 'breached' | 'silent'>): Host
  newSeed(): number
  /** Where somebody stops is kept here, and offered at the next start. Left out: it is not kept. */
  moments?: Moments
  /** Keys that the frame passes on. */
  key(key: 'out' | 'stop'): void
}

export function startPlay(parts: PlayParts): PlaySession {
  const { bench, link } = parts
  const before = bench.view.get()
  const { scene } = before
  const played = bench.project.get().committed
  const listeners = new Set<() => void>()
  let state: PlayState = {
    ...{
      phase: 'starting',
      drawn: false,
      why: null,
      rule: null,
      code: null,
      seed: parts.newSeed(),
      ended: null,
    },
    ...{ step: 0, copies: 0, values: {}, soundBlocked: false, silent: false },
    ...{ waiting: 0, restartFor: 0, missing: 0, troubles: [], lost: null },
  }
  let run = 0
  let over = false
  let asked = false
  /** What the frame has, by the name of the file, which is a hash of what is in it. */
  const sent = new Set<string>()
  const set = (change: Partial<PlayState>) => {
    state = { ...state, ...change }
    for (const listener of [...listeners]) listener()
  }

  const told = (message: Told) => {
    if (message.kind === 'sound') return set({ soundBlocked: message.blocked })
    if (message.kind === 'key') {
      if (message.key !== 'again') return parts.key(message.key)
      // Whoever asks wants to play, even after single steps.
      if (state.ended || state.why === 'card') void begin(false)
      return
    }
    // News of a run that was restarted since.
    if (message.run !== run) return
    if (message.kind === 'moment') return parts.moments?.write(message.text)
    if (message.kind === 'ended') {
      // It has nothing more to tell.
      host.expect(message.end === null && state.phase === 'running')
      return set({ ended: message.end })
    }
    if (message.kind === 'state') {
      const { running, why, rule, code } = message
      host.expect(running && !state.ended)
      link.marks.setPhase(running ? 'playing' : 'paused')
      return set({
        phase: running ? 'running' : 'paused',
        ...{ why, rule, code },
        ...(running ? { waiting: 0 } : {}),
      })
    }
    // It tells of a step before it draws it, and answers only when that is done.
    if (!state.drawn && !asked) {
      asked = true
      void ask('explain', { rule: link.asked() }).then(() => set({ drawn: true }))
    }
    link.marks.add(message.trace)
    if (message.saved) link.keep(ownValues(bench.project.get().committed, message.saved))
    const known = new Set(state.troubles.map(({ code, rule }) => `${code} ${rule}`))
    const fresh = message.troubles.filter(({ code, rule }) => !known.has(`${code} ${rule}`))
    set({
      ...{ step: message.step, copies: message.copies, values: message.values },
      lost: message.lost === null ? null : { scene: message.scene, thing: message.lost },
      ...(fresh.length > 0 ? { troubles: [...state.troubles, ...fresh].slice(-50) } : {}),
      // It has taken a step since, so the edits are in.
      ...(message.step > state.step && state.waiting > 0 ? { waiting: 0 } : {}),
    })
  }
  const gone = (why: PlayState['why']) => {
    link.marks.setPhase(null)
    set({ phase: 'gone', why, silent: false, rule: null, code: null })
  }
  const host = parts.open({ told, breached: gone, silent: (silent) => set({ silent }) })
  /** Late answers and refusals change nothing, except where they say so. */
  const ask = <K extends AskName>(name: K, rest: Asks[K]['with']) =>
    host.ask(name, rest).catch((fault: unknown) => {
      if (!over && state.phase !== 'gone') console.error(`Play: ${name}`, fault)
      return null
    })
  const explain = (rule: RuleId | null) => void ask('explain', { rule })
  const filesFor = async ({ assets }: ProjectDoc): Promise<[string, Blob][]> => {
    // A new asset may use a file that is there already, and still has to have its own id.
    const wanted = assets.filter(({ id, file }) => !sent.has(`${id} ${file}`))
    const found = await Promise.all(
      wanted.map(async (asset) => {
        const blob = await parts.blob(asset).catch(() => null)
        if (blob) sent.add(`${asset.id} ${asset.file}`)
        return blob && ([asset.id, blob] as [string, Blob])
      }),
    )
    return found.filter((each) => each !== null)
  }
  const begin = async (paused: boolean) => {
    const mine = ++run
    link.marks.clear()
    set({
      ...{ step: 0, waiting: 0, restartFor: 0, troubles: [], why: null, rule: null, code: null, ended: null },
      lost: null,
    })
    const saved = ownValues(bench.project.get().committed, link.saved())
    // The scene may have been deleted while the game ran.
    const { scenes, firstScene } = bench.project.get().committed
    const from = scenes.some(({ id }) => id === scene) ? scene : firstScene
    const answer = await host.ask('start', { run: mine, scene: from, seed: state.seed, saved, paused }).then(
      () => true,
      () => false,
    )
    if (!answer && !over && mine === run && state.phase !== 'gone') {
      host.close()
      gone('failed')
    }
  }
  /** One after another, so that the newest document is the last to arrive. */
  let edits: Promise<void> = (async () => {
    const [project] = await Promise.all([bench.project.get().committed, link.ready])
    const files = await filesFor(project)
    if (over) return
    const loaded = await ask('load', {
      ...{ project, files },
      ...(parts.moments ? { moment: parts.moments.read() } : {}),
    })
    if (over || state.phase === 'gone') return
    if (!loaded?.ok) {
      host.close()
      return gone('failed')
    }
    set({ missing: loaded.missing.length })
    explain(link.asked())
    await begin(false)
  })()
  const edit = async () => {
    const { committed: project } = bench.project.get()
    const files = await filesFor(project)
    if (over) return
    const answer = await ask('edit', { project, files })
    if (!answer || over) return
    // After the end there is no next step.
    if (answer.needsRestart || state.ended) set({ restartFor: state.restartFor + 1 })
    else if (state.phase === 'paused') set({ waiting: state.waiting + 1 })
  }
  const stops = [
    bench.project.onCommit(() => {
      if (state.phase !== 'gone') edits = edits.then(edit)
    }),
    link.connect({ explain, pauseWhen: (rule) => void ask('pauseWhen', { rule }) }),
  ]
  return {
    get: () => state,
    subscribe(changed) {
      listeners.add(changed)
      return () => void listeners.delete(changed)
    },
    pause: () => void ask('pause', {}),
    resume: () => void ask('resume', {}),
    step: () => void ask('step', { count: 1 }),
    restart({ newSeed = false } = {}) {
      if (state.phase === 'starting' || state.phase === 'gone') return
      if (newSeed) set({ seed: parts.newSeed() })
      const paused = state.phase === 'paused' && state.why === 'asked'
      // With what has just been changed in it.
      edits = edits.then(() => (over ? undefined : begin(paused)))
    },
    focus: () => host.focus(),
    async leave() {
      // Pausing tells it, before the answer.
      if (!parts.moments || state.phase !== 'running') return
      await Promise.race([ask('pause', {}), new Promise((done) => setTimeout(done, FAREWELL))])
    },
    stop() {
      if (over) return
      over = true
      for (const stop of stops) stop()
      host.close()
      link.marks.setPhase(null)
      bench.view.set(back(before, bench.view.get(), played, bench.project.get().committed))
    },
  }
}
/** The Stage's scene, its cameras and the selection, as they were, but for what has been deleted in the meantime. */
function back(then: ViewState, now: ViewState, played: ProjectDoc, project: ProjectDoc): Partial<ViewState> {
  const cameras = { ...now.cameras, ...then.cameras }
  if (played === project)
    return { ...{ scene: then.scene, layer: then.layer, selection: then.selection }, cameras }
  const scene = project.scenes.find(({ id }) => id === then.scene)
  if (!scene) return {}
  const { selection } = then
  const there = new Set(scene.copies.map(({ id }) => id))
  const ids = selection.kind === 'copies' ? selection.ids.filter((id) => there.has(id)) : []
  return {
    ...{ scene: scene.id, cameras },
    layer: scene.layers.some(({ id }) => id === then.layer) ? then.layer : null,
    ...(ids.length > 0 && selection.kind === 'copies' ? { selection: { ...selection, ids } } : {}),
  }
}

/** Only this game's own saved Values, each of its own type. The rest came from a file that was changed, or lies. */
export function ownValues(project: ProjectDoc, from: Readonly<Record<string, ValueData>>) {
  const TYPES = { number: 'number', yesNo: 'boolean', text: 'string' } as const
  return Object.fromEntries(
    project.values.flatMap(({ id, type, saved }) => {
      const held = Object.hasOwn(from, id) ? from[id] : undefined
      return saved && held !== undefined && typeof held === TYPES[type] ? [[id, held]] : []
    }),
  )
}
