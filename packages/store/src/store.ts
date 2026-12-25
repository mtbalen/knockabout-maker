import { FORMAT, newId, type ProjectDoc, readProject, type ValidateResult } from '@knockabout/model'
import type { AssetFiles, IncomingFile, OpenResult, Received, Store, StoredResult, Time } from './api.ts'
import { filesOf, sameData, sha256 } from './bytes.ts'
import { type About, connect, failureOf, PREFIX } from './db.ts'
import { type Hold, holdAnyOpen, holdProject, openChannel, whileNoneOpen } from './locks.ts'
import {
  addProject,
  clearUnused,
  listProjects,
  loadProject,
  removeProject,
  replaceProject,
} from './records.ts'
import { modifiedTime } from './save-file.ts'
import { createSession, documentOf, type OwnSession, type SessionStart } from './session.ts'

export interface StoreOptions {
  /** For tests only. */
  database?: string
  now?: () => Time
  read?: (text: string) => ValidateResult
  format?: number
}

const random = () => (crypto.getRandomValues(new Uint32Array(1))[0] as number) / 2 ** 32

function newAbout(project: ProjectDoc, at: Time): About {
  return {
    title: project.title,
    changedAt: at,
    revision: 1,
    file: null,
    picture: null,
    remembered: {},
    workMs: 0,
    remindedMs: null,
    versionMs: 0,
  }
}

/** For the lock, which is taken before there is a session to tell. The first write would find out in any case. */
function createLoss() {
  let session: OwnSession | null = null
  return {
    call() {
      session?.lost()
    },
    tell(to: OwnSession) {
      session = to
    },
  }
}

/** One for each page. It keeps nothing in memory but the open sessions. */
export function createStore(options: StoreOptions = {}): Store {
  const { database = PREFIX, now = Date.now, read = readProject, format = FORMAT } = options
  const connection = connect(database)
  const sessions = new Set<OwnSession>()
  const listeners = new Set<() => void>()
  const tellHere = () => {
    for (const listener of [...listeners]) listener()
  }
  const channel = openChannel((message) => {
    if (message.kind === 'changed') return tellHere()
    for (const session of sessions) if (session.id === message.id) void session.letGo()
  })
  const told = () => {
    channel.send({ kind: 'changed' })
    tellHere()
  }
  /** Asks other tabs, and this one, to let a project go. */
  const ask = (id: string) => () => {
    channel.send({ kind: 'letGo', id })
    for (const session of sessions) if (session.id === id) void session.letGo()
  }

  type Known = Omit<SessionStart, 'connection' | 'now' | 'read' | 'told' | 'ended'>
  const begin = (known: Known, letTidy: () => Promise<void>, onLost: ReturnType<typeof createLoss>) => {
    const session = createSession({
      ...known,
      connection,
      now,
      read,
      told,
      ended() {
        sessions.delete(session)
        return letTidy()
      },
    })
    sessions.add(session)
    onLost.tell(session)
    return session
  }

  const store: Store = {
    async projects() {
      try {
        const records = await listProjects(await connection.get())
        records.sort((a, b) => b.changedAt - a.changedAt)
        return records.map(({ id, title, changedAt, file, picture }) => ({
          id,
          title,
          changedAt,
          picture,
          file: file
            ? { kind: file.current ? 'upToDate' : 'behind', at: file.at, name: file.name, how: file.how }
            : { kind: 'none' },
        }))
      } catch {
        return null
      }
    },

    async create(original, assets = new Map()) {
      const renamed = { ...original, id: newId('project', random) }
      const result = read(JSON.stringify(renamed))
      const project = result.ok ? result.project : renamed
      const onLost = createLoss()
      const letTidy = await holdAnyOpen()
      const hold = await holdProject(
        project.id,
        false,
        () => {},
        () => onLost.call(),
      )
      const about = { ...newAbout(project, now()), revision: 0 }
      const missing = filesOf(project).filter((file) => !assets.has(file))
      const session = begin(
        {
          id: project.id,
          owner: newId('project', random),
          project,
          about,
          unclaimed: null,
          slot: null,
          missing,
          file: null,
          hold,
          unwritten: assets,
        },
        letTidy,
        onLost,
      )
      await session.flush()
      return {
        ok: true,
        session,
        project,
        findings: result.findings,
        remembered: {},
        recovery: null,
      }
    },

    async open(id, { editHere = false } = {}): Promise<OpenResult> {
      const onLost = createLoss()
      let hold: Hold | null = null
      let letTidy = async () => {}
      const giveUp = async (why: (OpenResult & { ok: false })['why']): Promise<OpenResult> => {
        await hold?.release()
        await letTidy()
        return { ok: false, why }
      }
      try {
        letTidy = await holdAnyOpen()
        hold = await holdProject(id, editHere, ask(id), () => onLost.call())
        const owner = newId('project', random)
        const db = await connection.get()
        let claimed = true
        const loaded = await loadProject(db, id, read, format, hold && { owner, taken: hold.taken }).catch(
          () => {
            // No room even for that. It must still open, or the maker could not save a file of it.
            claimed = false
            return loadProject(db, id, read, format, null)
          },
        )
        if (!loaded.ok) return giveUp(loaded.why)
        const unclaimed = claimed ? null : loaded.stored
        const { record, project, findings, slot, recovery, missing } = loaded
        const file = (await db.get('fileHandles', id)) ?? null
        const session = begin(
          {
            id,
            owner,
            project,
            unclaimed,
            about: aboutOf(record),
            slot,
            missing,
            file,
            hold,
            unwritten: null,
          },
          letTidy,
          onLost,
        )
        return { ok: true, session, project, findings, remembered: record.remembered, recovery }
      } catch {
        return giveUp('unavailable')
      }
    },

    async receive(file): Promise<Received> {
      try {
        await checkHashes(file.assets)
        const db = await connection.get()
        const { id } = file.project
        const mine = await loadProject(db, id, read, format, null)
        if (!mine.ok && mine.why === 'notHere') {
          const added = await addProject(db, await incoming(file, id, true))
          if (!added) return store.receive(file)
          told()
          return { kind: 'ready', id, was: 'new' }
        }
        if (mine.ok && sameData(mine.project, file.project)) {
          // The browser may have lost some of its files.
          if (mine.missing.length > 0) await restoreFiles(file.assets, mine.missing)
          return { kind: 'ready', id, was: 'same' }
        }
        return {
          kind: 'differs',
          mine: mine.ok
            ? { title: mine.record.title, changedAt: mine.record.changedAt }
            : { title: mine.title, changedAt: mine.changedAt },
          openAsCopy: () =>
            storing(async () => {
              const copy = newId('project', random)
              await addProject(await connection.get(), await incoming(file, copy, false))
              return copy
            }),
          replaceMine: () =>
            storing(async () => {
              const hold = await holdProject(id, true, ask(id))
              try {
                const name = `Before ${file.name} replaced it`
                await replaceProject(await connection.get(), await incoming(file, id, true), name)
              } finally {
                await hold?.release()
              }
              return id
            }),
        }
      } catch (error) {
        return { kind: 'failed', why: failureOf(error) }
      }
    },

    async remove(id) {
      try {
        const hold = await holdProject(id, false, () => {})
        if (!hold) return 'open'
        try {
          await removeProject(await connection.get(), id)
        } finally {
          await hold.release()
        }
        told()
        return 'removed'
      } catch {
        return 'failed'
      }
    },

    savedGames: {
      async read(id) {
        try {
          return (await (await connection.get()).get('savedValues', id))?.values ?? {}
        } catch {
          return {}
        }
      },
      async write(id, values) {
        try {
          await (await connection.get()).put('savedValues', { project: id, values })
          return true
        } catch {
          return false
        }
      },
      async forget(id) {
        try {
          await (await connection.get()).delete('savedValues', id)
          return true
        } catch {
          return false
        }
      },
    },

    async room() {
      try {
        const { usage, quota } = await navigator.storage.estimate()
        if (usage === undefined || quota === undefined) return null
        return { used: usage, free: Math.max(0, quota - usage) }
      } catch {
        return null
      }
    },
    async tidy() {
      try {
        return (await whileNoneOpen(async () => clearUnused(await connection.get()))) ?? 'projectOpen'
      } catch {
        return 'failed'
      }
    },
    subscribe(listener) {
      const mine = () => listener()
      listeners.add(mine)
      return () => {
        listeners.delete(mine)
      }
    },
  }

  /** A record for a file: the file on the disk holds exactly this. A copy never writes back to that file. */
  async function incoming(file: IncomingFile, id: string, writeBack: boolean) {
    const at = now()
    const project = { ...file.project, id }
    const about: About = {
      ...newAbout(project, at),
      file: { at: file.modifiedAt ?? at, name: file.name, how: 'opened', current: true },
    }
    const handle =
      writeBack && file.handle ? { handle: file.handle, modified: await modifiedTime(file.handle) } : null
    return { id, about, document: documentOf(project, at), assets: file.assets, handle }
  }
  async function storing(job: () => Promise<string>): Promise<StoredResult> {
    try {
      const id = await job()
      told()
      return { ok: true, id }
    } catch (error) {
      return { ok: false, why: failureOf(error) }
    }
  }
  async function restoreFiles(assets: AssetFiles, missing: string[]) {
    const tx = (await connection.get()).transaction('assets', 'readwrite')
    const puts = missing.flatMap((key) => {
      const bytes = assets.get(key)
      return bytes ? [tx.store.put({ sha256: key, bytes })] : []
    })
    await Promise.all([...puts, tx.done])
  }
  return store
}

const aboutOf = ({
  id: _id,
  owner: _owner,
  open: _open,
  ...about
}: About & Record<'id' | 'owner' | 'open', unknown>) => about satisfies About as About

/** Projects share their files by hash, so one false name could spoil another project. */
async function checkHashes(assets: AssetFiles) {
  for (const [key, bytes] of assets) {
    if ((await sha256(bytes)) !== key) throw new Error('A file does not match its name')
  }
}
