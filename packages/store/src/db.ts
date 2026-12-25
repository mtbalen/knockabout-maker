// The database. Spec 06 section 4. Only this folder may open it.
import type { ProjectId, ValueData } from '@knockabout/model'
import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { FileRoute, Remembered, Sha256, StoreFailure, Time, VersionInfo } from './api.ts'

/** The origin may be shared with other sites, so every name starts with this. */
export const PREFIX = 'knockabout'

/** What the owner of a project knows about it, apart from the document. */
export interface About {
  title: string
  changedAt: Time
  /** Goes up by one with each document written. */
  revision: number
  /** `current`: the file holds the newest document. */
  file: { at: Time; name: string; how: FileRoute; current: boolean } | null
  picture: Uint8Array<ArrayBuffer> | null
  remembered: Remembered
  /** Work that no file holds, and how much of it there was at the last reminder. */
  workMs: number
  remindedMs: number | null
  /** Work since the last timed version. */
  versionMs: number
}
export interface ProjectRecord extends About {
  id: ProjectId
  /** The session that may write. A session that is no longer the owner cannot overwrite newer work. */
  owner: string | null
  /** The "open" marker: set on opening, cleared on closing. */
  open: boolean
}
interface Text {
  project: ProjectId
  at: Time
  /** The document as JSON, as in project.json. */
  text: string
  files: Sha256[]
}
/** Slots 0 and 1 take turns, so the last good one survives. */
export interface SlotRecord extends Text {
  slot: 0 | 1
  revision: number
}
/**
 * Written blindly while the page goes away, when nothing can be read or checked any more. It is checked on the next
 * opening: it counts only if its owner is still the owner. With no text, it says that all was written already.
 */
export interface LeavingRecord extends Text {
  slot: 'leaving'
  owner: string
  about: Omit<About, 'picture'> & Partial<Pick<About, 'picture'>>
  /** False: the slots hold everything. */
  unwritten: boolean
}
export interface VersionRecord extends Text {
  id?: number
  name: string | null
  why: VersionInfo['why']
}

export interface Schema extends DBSchema {
  projects: { key: ProjectId; value: ProjectRecord }
  documents: {
    key: [ProjectId, 0 | 1 | 'leaving']
    value: SlotRecord | LeavingRecord
    indexes: { files: Sha256 }
  }
  assets: { key: Sha256; value: { sha256: Sha256; bytes: Uint8Array<ArrayBuffer> } }
  versions: {
    key: number
    value: VersionRecord
    indexes: { project: ProjectId; why: [ProjectId, string]; files: Sha256 }
  }
  savedValues: { key: ProjectId; value: { project: ProjectId; values: Record<string, ValueData> } }
  fileHandles: {
    key: ProjectId
    value: { project: ProjectId; handle: FileSystemFileHandle; modified: Time | null }
  }
}
export type Db = IDBPDatabase<Schema>
export const ALL_STORES = [
  'projects',
  'documents',
  'assets',
  'versions',
  'savedValues',
  'fileHandles',
] as const

/** Opens on first use, and again if the browser or another tab closes it. */
export interface Connection {
  get(): Promise<Db>
  /** Without waiting: for the moment the page goes away. */
  now(): Db | null
}
export function connect(name: string): Connection {
  type Opened = { db: Db | null; promise: Promise<Db> }
  let current: Opened | null = null
  return {
    now: () => current?.db ?? null,
    get() {
      if (current) return current.promise
      const drop = () => {
        if (current === mine) current = null
      }
      const promise = openDB<Schema>(name, 1, {
        upgrade(db) {
          db.createObjectStore('projects', { keyPath: 'id' })
          const documents = db.createObjectStore('documents', { keyPath: ['project', 'slot'] })
          documents.createIndex('files', 'files', { multiEntry: true })
          db.createObjectStore('assets', { keyPath: 'sha256' })
          const versions = db.createObjectStore('versions', { keyPath: 'id', autoIncrement: true })
          versions.createIndex('project', 'project')
          versions.createIndex('why', ['project', 'why'])
          versions.createIndex('files', 'files', { multiEntry: true })
          db.createObjectStore('savedValues', { keyPath: 'project' })
          db.createObjectStore('fileHandles', { keyPath: 'project' })
        },
        // Another tab wants to delete or upgrade it. Holding on would block that tab for ever.
        blocking(_old, _new, event) {
          drop()
          ;(event.target as IDBDatabase).close()
        },
        terminated: drop,
      })
      const mine: Opened = { db: null, promise }
      current = mine
      promise.then((db) => {
        mine.db = db
      }, drop)
      return promise
    },
  }
}

export function failureOf(error: unknown): StoreFailure {
  return (error as { name?: string } | null)?.name === 'QuotaExceededError' ? 'full' : 'unavailable'
}
