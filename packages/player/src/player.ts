// The game's side of the bridge. It knows nothing of the page, so it can be tested in Node.
import {
  type AssetId,
  allRules,
  type ProjectDoc,
  type RuleId,
  type ThingId,
  type ValueData,
} from '@knockabout/model'
import {
  type AssetSource,
  goToMoment,
  type Moment,
  type Runtime,
  readMoment,
  type SavedValues,
  type TraceStep,
} from '@knockabout/runtime'
import {
  type Ask,
  type AssetFile,
  type FromPlayer,
  LIMITS,
  type PauseReason,
  type Report,
  type StartWith,
  type ToPlayer,
} from './bridge.ts'
import { type Keeper, keepMoments } from './keeper.ts'
import { outOfSight } from './sight.ts'

/** Between reports while running. Milliseconds. */
const PACE = 100
/** So long may somebody be out of the view before it is told: a jump over the edge is no loss. Steps. */
const LOST = 120
/** An average step longer than this makes the whole editor wait, so the game is stopped. Milliseconds. */
const TOO_SLOW = 50

/**
 * Between moments while running. Often, because a frame that is closed with its tab has no time to tell its last one.
 * Steps.
 */
const OFTEN = 600

export interface Player {
  take(message: ToPlayer): void
  /** The page can be seen again. */
  shown(): void
  /** From the card. */
  goOn(): void
}
/** What the page does for the game. */
export interface PlayerPage extends Pick<EventTarget, 'addEventListener'> {
  /** Asks whether to go on from there, over the picture of it. Null: no longer. */
  card(moment: Moment | null, project: ProjectDoc): void
}
const NO_PAGE: PlayerPage = { addEventListener() {}, card() {} }

export function makePlayer(
  runtime: Runtime,
  send: (message: FromPlayer) => void,
  now: () => number,
  page: PlayerPage = NO_PAGE,
): Player {
  const files = new Map<AssetId, Blob>()
  const source: AssetSource = {
    async get(id) {
      const file = files.get(id)
      if (!file) throw new Error('The editor did not send this file.')
      return file
    },
  }
  let run = 0
  let running = false
  let starting = false
  let ended = false
  /** Why the runtime is about to pause. Null: it does so by itself. */
  let reason: PauseReason | null = null
  let blame: { rule: RuleId | null; code: string | null } = { rule: null, code: null }
  let why: PauseReason | null = null
  let explained: RuleId | null = null
  let pauseWhen: RuleId | null = null
  /** Rules that have stopped this run already. A second time is not told: spec 03 section 11. */
  const ranAway = new Set<RuleId | null>()

  // ---- Reports

  let report = 0
  let seen = 0
  let sentAt = Number.NEGATIVE_INFINITY
  /** The first step that has not been told. */
  let from = 0
  let owed = false
  /** The last step is told once more, with only why this rule did not run in it. */
  let again = false
  let saved: SavedValues | null = null
  let project: ProjectDoc | null = null
  let away: { thing: ThingId; scene: string; since: number } | null = null
  /** Where somebody stopped, until the first start. */
  let found: Moment | null = null
  let keeper: Keeper | null = null
  const troubles = new Map<string, Report['troubles'][number]>()

  const tellSteps = () => {
    if (seen < report) {
      owed = true
      return
    }
    owed = false
    sentAt = now()
    const seenNow = runtime.inspect()
    const { step, scene, copies, projectValues, sceneValues } = seenNow
    const thing = project && outOfSight(project, seenNow)
    if (!thing) away = null
    else if (away?.thing !== thing || away.scene !== scene) away = { thing, scene, since: step }
    const news = traceSince(runtime.readTrace(from), explained)
    send({
      ...{ kind: 'report', run, report: ++report, step, scene, copies: copies.length },
      values: shorten({ ...projectValues, ...sceneValues }),
      trace: news.length === 0 && again ? whyNot(runtime.readTrace(step), explained) : news,
      lost: away && step - away.since >= LOST ? away.thing : null,
      ...{ troubles: [...troubles.values()], saved },
    })
    from = step + 1
    again = false
    troubles.clear()
    saved = null
  }
  const tellState = () => {
    send({ kind: 'state', run, running, why, ...blame })
  }
  const pause = (because: PauseReason, rule: RuleId | null = null, code: string | null = null) => {
    if (!running) return
    reason = because
    blame = { rule, code }
    runtime.pause()
    reason = null
  }

  runtime.on('state', ({ state }) => {
    if (state !== 'running' && state !== 'paused') return
    running = state === 'running'
    why = running ? null : (reason ?? 'hidden')
    if (running) blame = { rule: null, code: null }
    if (!starting) tellState()
  })
  runtime.on('stepped', ({ step }) => {
    if (pauseWhen !== null) {
      const fired = runtime
        .readTrace(step)
        .some(({ rules }) => rules.some((entry) => entry.fired && entry.rule === pauseWhen))
      if (fired) {
        const rule = pauseWhen
        pauseWhen = null
        pause('rule', rule)
      }
    }
    if (!running || ended || now() - sentAt >= PACE) tellSteps()
  })
  runtime.on('runaway', ({ rule, code }) => {
    if (ranAway.has(rule)) return
    ranAway.add(rule)
    pause('runaway', rule, code)
  })
  runtime.on('diagnostic', ({ code, rule }) => {
    if (troubles.size < LIMITS.troubles) troubles.set(`${code} ${rule}`, { code, rule })
    if (code !== 'engineFault') return
    why = 'fault'
    tellState()
    tellSteps()
  })
  runtime.on('stats', ({ stepMs }) => {
    if (stepMs > TOO_SLOW) pause('slow')
  })
  runtime.on('ended', (end) => {
    ended = end !== null
    const score = end?.score && { name: short(end.score.name), text: short(end.score.text) }
    send({ kind: 'ended', run, end: end && { ...end, words: short(end.words), score: score ?? null } })
  })
  runtime.on('soundBlocked', ({ blocked }) => send({ kind: 'sound', blocked }))
  runtime.on('savedValuesChanged', (values) => {
    saved = values
  })

  // ---- Questions

  const keep = (more: readonly AssetFile[]) => {
    for (const [id, file] of more) files.set(id, file)
  }
  /** With the reason for every rule kept, one can be explained at once, also while paused. */
  const watch = (given: ProjectDoc) => {
    project = given
    runtime.trace({ level: 'detail', ruleIds: allRules(given).map(({ rule }) => rule.id) })
  }
  const start = ({ run: next, scene, seed, saved: values, paused }: StartWith) => {
    ranAway.clear()
    troubles.clear()
    away = null
    ;[run, from, saved, sentAt] = [next, 0, null, Number.NEGATIVE_INFINITY]
    blame = { rule: null, code: null }
    starting = true
    reason = 'asked'
    const stopped = found
    found = null
    let isAsking = false
    try {
      if (stopped) {
        runtime.start({ seed, saved: values, paused: true })
        isAsking = goToMoment(runtime, stopped, values)
      }
      if (!isAsking) runtime.start({ sceneId: scene, seed, saved: values, paused })
    } finally {
      starting = false
      reason = null
    }
    if (isAsking) why = 'card'
    else keeper?.begin()
    if (project) page.card(isAsking ? stopped : null, project)
    tellState()
    if (paused || isAsking) tellSteps()
  }
  const answers: { [K in Ask['ask']]: (ask: Extract<Ask, { ask: K }>) => unknown } = {
    async load({ project: given, files: more, moment }) {
      keep(more)
      found = moment ? readMoment(moment) : null
      const { ok, missingAssets } = await runtime.load(given, source, found ? { scene: found.scene } : {})
      if (ok) watch(given)
      if (ok && moment !== undefined) {
        const store = {
          write: (text: string) => text.length <= LIMITS.moment && send({ kind: 'moment', run, text }),
          forget: () => send({ kind: 'moment', run, text: null }),
        }
        keeper ??= keepMoments(runtime, store, page, OFTEN)
      }
      return { ok, missing: [...new Set(missingAssets)] }
    },
    start: (ask) => start(ask),
    pause() {
      pause('asked')
      tellSteps()
    },
    resume() {
      // The card asks that.
      if (why !== 'card') runtime.resume()
    },
    step({ count }) {
      runtime.step(count)
    },
    edit({ project: given, files: more }) {
      keep(more)
      const { ok, needsSceneRestart } = runtime.replaceProject(given)
      if (ok) watch(given)
      return { ok, needsRestart: needsSceneRestart }
    },
    explain({ rule }) {
      explained = rule
      if (running || rule === null || run === 0) return
      again = true
      tellSteps()
    },
    pauseWhen({ rule }) {
      pauseWhen = rule
    },
  }
  let line: Promise<void> = Promise.resolve()
  const answer = async (ask: Ask) => {
    try {
      const gives = await (answers[ask.ask] as (ask: Ask) => unknown)(ask)
      send({ kind: 'answer', n: ask.n, ok: true, gives: gives ?? null })
    } catch (fault) {
      console.error(fault)
      const words = fault instanceof Error ? fault.message : String(fault)
      send({ kind: 'answer', n: ask.n, ok: false, why: words.slice(0, 500) })
    }
  }
  return {
    take(message) {
      if (message.kind === 'seen') {
        seen = Math.max(seen, message.report)
        if (owed && (!running || ended)) tellSteps()
      } else line = line.then(() => answer(message))
    },
    shown() {
      if (!running && why === 'hidden') runtime.resume()
    },
    goOn() {
      if (why !== 'card') return
      why = null
      keeper?.begin()
      runtime.resume()
    },
  }
}

const short = (text: string) => (text.length > LIMITS.shown ? `${text.slice(0, LIMITS.shown - 1)}…` : text)
const cut = (value: ValueData) => (typeof value === 'string' ? short(value) : value)
const shorten = (values: Readonly<Record<string, ValueData>>): Record<string, ValueData> =>
  Object.fromEntries(Object.entries(values).map(([id, value]) => [id, cut(value)]))

/** One step, without what fired in it: that has been told, and would be counted twice. */
const whyNot = (steps: readonly TraceStep[], explained: RuleId | null): TraceStep[] =>
  traceSince(steps, explained).map((each) => ({ ...each, rules: each.rules.filter(({ fired }) => !fired) }))

/** Only what fired, and the rule that is asked about. From the newest step back, as much as may be sent. */
export function traceSince(steps: readonly TraceStep[], explained: RuleId | null): TraceStep[] {
  const out: TraceStep[] = []
  let entries = 0
  for (const { step, scene, rules, gone, anew } of steps.toReversed()) {
    const kept = rules
      .filter(({ rule, fired }) => fired || rule === explained)
      .map(({ rule, fired, failed, nobody }) => ({
        ...{ rule, fired, picked: [] },
        failed: rule === explained && failed ? { ...failed, values: shorten(failed.values) } : null,
        ...(nobody ? { nobody } : {}),
      }))
    entries += kept.reduce((sum, { nobody }) => sum + 1 + (nobody?.length ?? 0), gone?.length ?? 0)
    if (entries > LIMITS.entries || out.length === LIMITS.steps) break
    out.push({ step, scene, rules: kept, ...(gone ? { gone } : {}), ...(anew ? { anew } : {}) })
  }
  return out.reverse()
}
