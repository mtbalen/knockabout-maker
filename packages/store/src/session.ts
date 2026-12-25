import type { ProjectDoc, ProjectId, ValidateResult } from '@knockabout/model'
import type {
  BrowserCopy,
  ProjectSession,
  SessionState,
  Sha256,
  StoreFailure,
  Time,
  VersionInfo,
} from './api.ts'
import { createAutosave } from './autosave.ts'
import { filesOf, sha256 } from './bytes.ts'
import { type About, type Connection, failureOf } from './db.ts'
import type { Hold } from './locks.ts'
import { type Document, writeAbout, writeDocument, writeLeaving } from './records.ts'
import { type KnownFile, saveFile } from './save-file.ts'

const MINUTE = 60_000
/** A pause longer than this between two changes is not work. */
const PAUSE = MINUTE
/** Spec 04 section 8. */
const FIRST_REMINDER = 10 * MINUTE
const NEXT_REMINDER = 30 * MINUTE
const VERSION_EVERY = 10 * MINUTE

export interface SessionStart {
  connection: Connection
  now: () => Time
  read: (text: string) => ValidateResult
  id: ProjectId
  owner: string
  project: ProjectDoc
  about: About
  /** See `Writing`. */
  unclaimed: { owner: string | null; revision: number } | null
  /** Where the newest good document is. */
  slot: 0 | 1 | null
  missing: Sha256[]
  file: KnownFile | null
  /** Null: read-only. */
  hold: Hold | null
  /** Not in the browser yet: a new project. */
  unwritten: ReadonlyMap<Sha256, Uint8Array<ArrayBuffer>> | null
  /** The list on Home may have changed. */
  told: () => void
  /** Called once, when it is over. */
  ended: () => Promise<void>
}
export interface OwnSession extends ProjectSession {
  /** Another tab wants to edit: write, then stop. */
  letGo(): Promise<void>
  /** Another tab took the lock. */
  lost(): void
}

export function documentOf(project: ProjectDoc, at: Time): Document {
  return { text: JSON.stringify(project), files: filesOf(project), at }
}

export function createSession(start: SessionStart): OwnSession {
  const { connection, now, id, owner, hold } = start
  let latest = start.project
  let about = start.about
  let { slot, missing, file, unclaimed } = start
  let mode: SessionState['mode'] = hold ? 'editing' : 'readOnly'
  /** The last time everything was in the browser. */
  let written: Time | null = start.unwritten ? null : about.changedAt
  let browser: BrowserCopy = { kind: 'inBrowser', at: about.changedAt }
  let persistent: boolean | null = null
  let reopened = about.workMs > 0 && !about.file?.current
  let changes = 0
  let lastChange: Time | null = null
  /** Every file read or added here. If the browser clears its storage, these can be written again. */
  const known = new Map(start.unwritten)
  /** Those that may not be in the browser yet. */
  const staged = new Map(start.unwritten)

  const listeners = new Set<() => void>()
  let state: SessionState | null = null
  const changed = () => {
    state = null
    for (const listener of [...listeners]) listener()
  }
  const reminderDue = () => {
    if (about.file?.current) return false
    if (reopened) return true
    return about.remindedMs === null
      ? about.workMs >= FIRST_REMINDER
      : about.workMs - about.remindedMs >= NEXT_REMINDER
  }

  let failure: StoreFailure | null = null
  async function write(project: ProjectDoc): Promise<void> {
    const at = now()
    const document = documentOf(project, at)
    const assets = new Map(staged)
    const before = about
    const next: About = { ...about, revision: before.revision + 1, title: project.title, changedAt: at }
    const attempt = async (version: boolean) =>
      writeDocument(await connection.get(), {
        id,
        owner,
        base: before.revision,
        unclaimed,
        slot,
        about: version ? { ...next, versionMs: 0 } : next,
        document,
        assets,
        known,
        version,
      })
    let version = before.versionMs >= VERSION_EVERY
    try {
      const result = await attempt(version).catch((error: unknown) => {
        // The newest work matters more than another version of it.
        failure = failureOf(error)
        if (!version || failure !== 'full') throw error
        version = false
        return attempt(false)
      })
      failure = null
      unclaimed = null
      for (const key of assets.keys()) staged.delete(key)
      written = at
      // It is in the browser either way: when lost, as a version.
      if (result.kind === 'lost') return void stop('readOnly')
      slot = result.slot
      // `about` may have moved on while this was being written.
      about = {
        ...about,
        revision: next.revision,
        title: next.title,
        changedAt: at,
        versionMs: version ? about.versionMs - before.versionMs : about.versionMs,
      }
      if (result.cleared) missing = document.files.filter((each) => !known.has(each))
      start.told()
    } catch (error) {
      // After a full disk, Firefox refuses the next attempt with a different name.
      const still = failure === 'full' && (error as Error | null)?.name === 'InvalidStateError'
      if (!still) failure = failureOf(error)
      throw error
    }
  }
  const autosave = createAutosave(write, report, now)
  /** Works out what may be said about the browser copy. */
  function report() {
    const waiting = autosave.waiting()
    if (waiting) {
      const why = mode === 'editing' ? failure : (failure ?? 'openElsewhere')
      browser = why ? { kind: 'notStored', since: waiting.since, why } : { kind: 'writing', at: written }
    } else if (written !== null) browser = { kind: 'inBrowser', at: written }
    changed()
  }

  /** Stops editing. The lock goes, but what is in memory stays, so a file can still be made. */
  /** Everyone who stops or closes waits for this, whoever began it. */
  let freed: Promise<unknown> = Promise.resolve()
  const stop = async (to: 'readOnly' | 'closed') => {
    if (mode === to || mode === 'closed') return void (await freed)
    if (mode === 'editing') {
      freed = Promise.all([freed, hold?.release()])
      window.removeEventListener('beforeunload', leave)
      window.removeEventListener('pagehide', go)
      window.removeEventListener('pageshow', back)
      document.removeEventListener('visibilitychange', look)
    }
    mode = to
    if (to === 'closed') freed = Promise.all([freed, start.ended()])
    report()
    await freed
  }

  /** The page is going away. Nothing after this line of ours may run again, so there is no waiting here. */
  const leave = () => {
    const db = connection.now()
    if (!db || mode !== 'editing') return
    const waiting = autosave.waiting()
    const at = now()
    const text = waiting ? documentOf(latest, at) : { text: '', files: [], at }
    // A write under way takes one number, whether or not it lands. This is the one after it.
    const revision = about.revision + (waiting ? 2 : 0)
    try {
      writeLeaving(
        db,
        {
          project: id,
          owner,
          ...text,
          unwritten: waiting !== null,
          about: waiting ? { ...about, revision, title: latest.title, changedAt: at } : about,
        },
        waiting ? staged : new Map(),
      )
    } catch {
      // The browser has closed the database. The slots still hold the last good copy.
    }
  }
  // Browsers say that the page is hidden after they say it is going. An ordinary write then would clear away the last
  // words, and might never finish.
  let going = false
  const go = () => {
    going = true
    leave()
  }
  const back = () => {
    going = false
  }
  const look = () => {
    if (!going) void flush()
  }
  if (hold) {
    // WebKit drops what is written during pagehide. Phones do not send beforeunload. Doing it twice does no harm, nor
    // does staying after all: the next ordinary write clears it away.
    window.addEventListener('beforeunload', leave)
    window.addEventListener('pagehide', go)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', look)
  }

  async function flush(): Promise<BrowserCopy> {
    if (mode !== 'editing') return browser
    if (autosave.waiting()) await autosave.flush()
    else {
      // Nothing new, but the browser may have deleted what was there.
      try {
        const db = await connection.get()
        const record = await db.get('projects', id)
        if (!record && mode === 'editing') {
          autosave.change(latest)
          await autosave.flush()
        }
      } catch (error) {
        failure = failureOf(error)
        autosave.change(latest)
      }
    }
    report()
    return browser
  }

  /** Stores what changed beside the document. What is waiting goes first, so the two never disagree. */
  const note = async (change: Partial<About>): Promise<boolean> => {
    about = { ...about, ...change }
    changed()
    if (mode !== 'editing') return false
    if (autosave.waiting()) await autosave.flush()
    if (autosave.waiting()) return false
    try {
      const db = await connection.get()
      // Only these fields, as they are now: a write that has begun since knows the rest better.
      const fields = Object.keys(change).map((key) => [key, about[key as keyof About]])
      return await writeAbout(db, id, owner, Object.fromEntries(fields))
    } catch {
      return false
    }
  }

  const asset = async (key: Sha256) => {
    const here = known.get(key)
    if (here) return here
    try {
      const found = (await (await connection.get()).get('assets', key))?.bytes
      if (found) known.set(key, found)
      return found ?? null
    } catch {
      return null
    }
  }
  const session: OwnSession = {
    id,
    get() {
      state ??= Object.freeze({
        mode,
        browser,
        file: about.file
          ? {
              kind: about.file.current ? ('upToDate' as const) : ('behind' as const),
              at: about.file.at,
              name: about.file.name,
              how: about.file.how,
            }
          : { kind: 'none' as const },
        reminder: reminderDue(),
        persistent,
        missing,
      })
      return state
    },
    subscribe(listener) {
      const mine = () => listener()
      listeners.add(mine)
      return () => {
        listeners.delete(mine)
      }
    },

    changed(project) {
      if (mode !== 'editing' || project === latest) return
      const at = now()
      const worked = lastChange === null ? 0 : Math.min(PAUSE, Math.max(0, at - lastChange))
      if (lastChange === null) {
        // Asked once, after the first real edit. Firefox asks the user, so do not wait for the answer.
        navigator.storage.persist().then(
          (answer) => {
            persistent = answer
            changed()
          },
          () => {},
        )
      }
      lastChange = at
      latest = project
      changes++
      about = {
        ...about,
        workMs: about.workMs + worked,
        versionMs: about.versionMs + worked,
        file: about.file && { ...about.file, current: false },
      }
      autosave.change(project)
      report()
    },
    flush,

    async addAsset(bytes, given) {
      const copy = bytes.slice()
      // With a key there is no wait before the file is staged.
      const key = given ?? (await sha256(copy))
      if (!known.has(key)) {
        known.set(key, copy)
        staged.set(key, copy)
        // Before the document that will use it. If the page closes at once, only text is left to write, and that works
        // in every browser. If this fails, the file goes with the document, which reports the failure.
        if (mode === 'editing') {
          try {
            await (await connection.get()).put('assets', { sha256: key, bytes: copy })
            staged.delete(key)
          } catch {
            // Still staged.
          }
        }
      }
      return key
    },
    asset,
    async assets(project) {
      const files = new Map<Sha256, Uint8Array<ArrayBuffer>>()
      const gone: Sha256[] = []
      for (const key of filesOf(project)) {
        const bytes = await asset(key)
        if (bytes) files.set(key, bytes)
        else gone.push(key)
      }
      return { files, missing: gone }
    },

    async saveFile({ make, ...options }) {
      let holds = changes
      const saved = await saveFile({
        ...options,
        known: file,
        make: () => {
          holds = changes
          return make()
        },
      })
      const { result } = saved
      if (result.kind !== 'written' && result.kind !== 'sentToDownloads') return result
      file = saved.known
      reopened = false
      await note({
        file: { at: now(), name: result.name, how: result.kind, current: holds === changes },
        workMs: 0,
        remindedMs: null,
      })
      if (file && mode === 'editing') {
        try {
          await (await connection.get()).put('fileHandles', { project: id, ...file })
        } catch {
          // The file is written. Next time the user chooses the place again.
        }
      }
      start.told()
      return result
    },

    async versions() {
      try {
        const all = await (await connection.get()).getAllFromIndex('versions', 'project', id)
        return all
          .reverse()
          .map(({ id: key, at, name, why }): VersionInfo => ({ id: key as number, at, name, why }))
      } catch {
        return []
      }
    },
    async keepVersion(name) {
      if (mode !== 'editing' || (await flush()).kind !== 'inBrowser') return false
      try {
        const version = { project: id, ...documentOf(latest, now()), name, why: 'named' as const }
        await (await connection.get()).add('versions', version)
        return true
      } catch {
        return false
      }
    },
    async readVersion(key) {
      try {
        const version = await (await connection.get()).get('versions', key)
        if (version?.project !== id) return null
        const result = start.read(version.text)
        return result.ok ? result.project : null
      } catch {
        return null
      }
    },

    async setPicture(picture) {
      if (await note({ picture })) start.told()
    },
    async remember(remembered) {
      await note({ remembered })
    },
    reminded() {
      reopened = false
      void note({ remindedMs: about.workMs })
    },

    async close({ loseWork = false } = {}) {
      if (mode === 'editing') {
        await flush()
        if (autosave.waiting() && !loseWork) return browser
        try {
          if (mode === 'editing' && !autosave.waiting())
            await writeAbout(await connection.get(), id, owner, { workMs: about.workMs, open: false })
        } catch {
          // Next time it will say that it closed unexpectedly, and the work is all there.
        }
      } else if (mode === 'readOnly' && browser.kind === 'notStored' && !loseWork) return browser
      autosave.stop()
      await stop('closed')
      return browser
    },
    async letGo() {
      if (mode !== 'editing') return
      await flush()
      autosave.stop()
      await stop('readOnly')
    },
    lost() {
      if (mode !== 'editing') return
      void stop('readOnly')
      // The new owner may have read an older copy. This keeps ours as a version, and overwrites nothing.
      void autosave.flush().then(() => {
        autosave.stop()
        report()
      })
    },
  }
  if (start.unwritten) autosave.change(latest)
  return session
}
