// The editor's side of the bridge: one sealed frame and its port. Spec 06 section 8. A game file may be hostile, so a
// frame that says something odd, says too much or goes elsewhere is taken away at once.
import {
  type AskName,
  type Asks,
  type FromPlayer,
  GREETING,
  LIMITS,
  readFromPlayer,
  readGives,
  type ToPlayer,
} from '@knockabout/player/bridge'

export type Told = Exclude<FromPlayer, { kind: 'ready' | 'answer' }>
/** `odd`: it said something that our player never says. `flood`: far too much. `moved`: it left our page. */
export type Breach = 'odd' | 'flood' | 'moved'

/** What a frame is to us. Tests give a simulated one. */
export interface Frame {
  /** Calls back each time that the frame has loaded a page. */
  onLoad(run: () => void): void
  /** Greets the page, and gives our end of a new channel. */
  greet(): MessagePort
  focus(): void
  remove(): void
}
export interface HostOptions {
  told(message: Told): void
  /** The frame has gone already. */
  breached(why: Breach): void
  /** It has not answered for a while, or answers again. */
  silent(silent: boolean): void
  now(): number
  /** Calls back again and again. */
  every(ms: number, run: () => void): () => void
}
export interface Host {
  /** Rejects if the game refuses, or when the frame is taken away. */
  ask<K extends AskName>(ask: K, rest: Asks[K]['with']): Promise<Asks[K]['gives']>
  /** For a game that runs: it should be telling something. */
  expect(news: boolean): void
  focus(): void
  close(): void
}
/** Spec 04 section 12: no answer for this long offers "Stop the game". */
const PATIENCE = 2000

export function createHost(frame: Frame, options: HostOptions): Host {
  let port: MessagePort | null = null
  let open = true
  let last = 0
  let expecting = false
  let quiet = false
  let heard = options.now()
  // How much it may say now. It grows again with time. Firefox brings a flood slowly once a great many messages wait, on
  // a busy computer no faster than an honest game talks, and keeps the rest in memory. So saying nothing new costs more.
  let allowed = { at: options.now(), left: LIMITS.burst as number }
  const lastSaid: Partial<Record<Told['kind'], string>> = {}
  const spend = (much: number) => {
    const now = options.now()
    const grown = allowed.left + ((now - allowed.at) / 1000) * LIMITS.perSecond
    allowed = { at: now, left: Math.min(grown, Math.max(allowed.left, LIMITS.burst)) - much }
    return allowed.left >= 0
  }
  const isNews = (message: Told) => {
    // A key can be pressed again, and each report has its own number.
    // Neither is worth a comparison: a moment is large, and has the time in it.
    if (message.kind === 'key' || message.kind === 'report' || message.kind === 'moment') return true
    const words = JSON.stringify(message)
    const isNew = lastSaid[message.kind] !== words
    lastSaid[message.kind] = words
    return isNew
  }
  const waiting: ToPlayer[] = []
  let ready = false
  const questions = new Map<
    number,
    { ask: AskName; at: number; done(gives: unknown): void; failed(fault: Error): void }
  >()

  const setQuiet = (next: boolean) => {
    if (quiet === next) return
    quiet = next
    options.silent(next)
  }
  const stopLooking = options.every(500, () => {
    const now = options.now()
    const oldest = Math.min(...[...questions.values()].map(({ at }) => at))
    setQuiet(now - oldest > PATIENCE || (expecting && now - heard > PATIENCE))
  })
  const close = () => {
    if (!open) return
    open = false
    stopLooking()
    port?.close()
    frame.remove()
    for (const { failed } of questions.values()) failed(new Error('The game was stopped.'))
    questions.clear()
  }
  const breach = (why: Breach) => {
    if (!open) return
    close()
    options.breached(why)
  }
  const send = (message: ToPlayer) => {
    if (ready) port?.postMessage(message)
    else waiting.push(message)
  }
  const take = (data: unknown) => {
    if (!open) return
    const now = options.now()
    if (!spend(1)) return breach('flood')
    const message = readFromPlayer(data)
    if (!message) return breach('odd')
    heard = now
    if (message.kind === 'ready') {
      if (ready) return breach('odd')
      ready = true
      for (const each of waiting.splice(0)) port?.postMessage(each)
      return
    }
    if (message.kind !== 'answer') {
      if (!isNews(message) && !spend(LIMITS.noNews)) return breach('flood')
      // Only when it has been dealt with: a slow editor gets fewer.
      options.told(message)
      if (message.kind === 'report') send({ kind: 'seen', report: message.report })
      return
    }
    const question = questions.get(message.n)
    if (!question) return breach('odd')
    questions.delete(message.n)
    if (!message.ok) return question.failed(new Error(message.why))
    const gives = readGives(question.ask, message.gives)
    if (gives === undefined) {
      question.failed(new Error('The answer made no sense.'))
      return breach('odd')
    }
    question.done(gives)
  }
  let loads = 0
  frame.onLoad(() => {
    if (!open) return
    if (++loads > 1) return breach('moved')
    port = frame.greet()
    port.onmessage = ({ data }) => take(data)
    port.onmessageerror = () => breach('odd')
  })
  return {
    ask(ask, rest) {
      return new Promise((done, failed) => {
        if (!open) return failed(new Error('The game was stopped.'))
        const n = ++last
        allowed.left += LIMITS.perAsk
        questions.set(n, { ask, at: options.now(), done: done as (gives: unknown) => void, failed })
        send({ kind: 'ask', n, ask, ...rest } as ToPlayer)
      })
    },
    expect(news) {
      expecting = news
      heard = options.now()
    },
    focus: () => frame.focus(),
    close,
  }
}

/** A real frame, at the end of `home`, once its page is there. */
export function openFrame(home: HTMLElement, page: Promise<string>): Frame {
  const frame = document.createElement('iframe')
  // Never `allow-same-origin`: with it, a game could reach the editor and every project.
  frame.setAttribute('sandbox', 'allow-scripts')
  // The stars are needed, because the frame has no origin that could be named.
  frame.allow = 'autoplay *; gamepad *; fullscreen *'
  frame.referrerPolicy = 'no-referrer'
  frame.title = 'The game. Escape gets you out.'
  let removed = false
  return {
    onLoad(run) {
      frame.addEventListener('load', run)
      page.then(
        (html) => {
          if (removed) return
          // Text, not an address: offline, a sealed frame can load no address.
          frame.srcdoc = html
          home.append(frame)
        },
        (fault: unknown) => console.error('The player did not load.', fault),
      )
    },
    greet() {
      const { port1, port2 } = new MessageChannel()
      frame.contentWindow?.postMessage(GREETING, '*', [port2])
      return port1
    },
    focus: () => frame.focus(),
    remove() {
      removed = true
      frame.remove()
    },
  }
}
