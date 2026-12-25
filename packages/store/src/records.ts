// Everything that is read or written in one transaction. In each write, all the reading comes first and all the
// writing follows without a pause, so a page that dies in the middle leaves nothing half done.
import type { ProjectDoc, ProjectId, ValidateResult } from '@knockabout/model'
import type { IDBPTransaction, StoreNames } from 'idb'
import type { AssetFiles, Recovery, Sha256, Time } from './api.ts'
import type { About, Db, LeavingRecord, ProjectRecord, Schema, SlotRecord, VersionRecord } from './db.ts'
import { dropLastWords, getLastWords, type LastWords, putLastWords } from './last-words.ts'

/** Spec 04 section 8. */
export const TIMED_KEPT = 20

type Write = IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>
type Read = IDBPTransaction<Schema, StoreNames<Schema>[], 'readonly' | 'readwrite'>
const WITH_DOCUMENT: StoreNames<Schema>[] = ['projects', 'documents', 'versions', 'assets']

/** Runs a transaction to its end. Any failure undoes all of it, and is the only thing thrown. */
async function transact<T>(db: Db, stores: StoreNames<Schema>[], job: (tx: Write) => Promise<T>): Promise<T> {
  const tx = db.transaction(stores, 'readwrite')
  tx.done.catch(() => {})
  // Not idb's `done`, which can end before the browser has given the reason, such as a full disk.
  const done = new Promise<{ error: unknown } | null>((resolve) => {
    tx.addEventListener('complete', () => resolve(null))
    tx.addEventListener('abort', () =>
      resolve({ error: tx.error ?? new DOMException('Stopped', 'AbortError') }),
    )
  })
  try {
    const result = await job(tx)
    const failed = await done
    if (failed) throw failed.error
    return result
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // It has ended already.
    }
    const failed = await done
    throw (error as Error | null)?.name === 'AbortError' && failed ? failed.error : error
  }
}
/** Starts a request whose failure `transact` will report. */
const send = (request: Promise<unknown> | undefined) => {
  request?.catch(() => {})
}

interface Kept {
  record: ProjectRecord
  slots: SlotRecord[] // newest first
  leaving: LastWords | null
}
/** What is stored now, with what the last tab wrote as it went away. */
async function readKept(tx: Read, id: ProjectId): Promise<Kept | null> {
  const [record, all] = await Promise.all([
    tx.objectStore('projects').get(id),
    tx.objectStore('documents').getAll(IDBKeyRange.bound([id], [id, []])),
  ])
  if (!record) return null
  const slots = all.filter((each): each is SlotRecord => each.slot !== 'leaving')
  slots.sort((a, b) => b.revision - a.revision)
  const leaving = newest(all.find((each) => each.slot === 'leaving') ?? null, getLastWords(id))
  return { record, slots, leaving }
}
function newest(stored: SlotRecord | LeavingRecord | null, noted: LastWords | null): LastWords | null {
  if (stored?.slot !== 'leaving') return noted
  return noted && noted.at > stored.at ? noted : stored
}
/** Did the owner leave in good order? Then its last words are the newest document. */
const leftWell = ({ record, leaving }: Kept) => leaving !== null && leaving.owner === record.owner

/** What a leaving page wrote, put where it belongs. Without `tx`, only as seen by a reader: nothing is written. */
function settle(tx: Write | null, kept: Kept): Kept {
  const { record, slots, leaving } = kept
  if (!leaving) return kept
  const { project, at, text, files, news = [] } = leaving
  send(tx?.objectStore('documents').delete([project, 'leaving']))
  // The page may have gone before the database had them.
  if (leaving.unwritten)
    for (const [sha256, bytes] of news) send(tx?.objectStore('assets').put({ sha256, bytes }))
  if (!leftWell(kept)) {
    if (leaving.unwritten && tx) addVersion(tx, { project, at, text, files, name: null, why: 'otherTab' })
    return { record, slots, leaving: null }
  }
  const next = { ...record, ...leaving.about }
  send(tx?.objectStore('projects').put(next))
  if (!leaving.unwritten) return { record: next, slots, leaving: null }
  const slot: SlotRecord = {
    project,
    at,
    text,
    files,
    slot: otherSlot(slots[0]?.slot),
    revision: next.revision,
  }
  send(tx?.objectStore('documents').put(slot))
  return { record: next, slots: [slot, ...slots.filter((each) => each.slot !== slot.slot)], leaving: null }
}
const otherSlot = (slot: 0 | 1 | undefined): 0 | 1 => (slot === 0 ? 1 : 0)

function addVersion(tx: Write, version: VersionRecord) {
  send(tx.objectStore('versions').add(version))
}
async function absent(tx: Read, assets: AssetFiles): Promise<Sha256[]> {
  const keys = [...assets.keys()]
  const found = await Promise.all(keys.map((key) => tx.objectStore('assets').getKey(key)))
  return keys.filter((_, i) => found[i] === undefined)
}
function addAssets(tx: Write, assets: AssetFiles, keys: Sha256[]) {
  for (const key of keys) {
    send(tx.objectStore('assets').put({ sha256: key, bytes: assets.get(key) as Uint8Array<ArrayBuffer> }))
  }
}

export interface Document {
  text: string
  files: Sha256[]
  at: Time
}
export interface Writing {
  id: ProjectId
  owner: string
  /** The revision this session wrote or read last. */
  base: number
  /** Who owned it when it was opened, if this session could not take it over then because nothing could be written. */
  unclaimed: Pick<ProjectRecord, 'owner' | 'revision'> | null
  /** The slot that holds it, which must not be overwritten. */
  slot: 0 | 1 | null
  about: About
  document: Document
  /** Files that may not be in the browser yet. */
  assets: AssetFiles
  /** Every file this session has in memory, in case the browser has cleared its storage. */
  known: AssetFiles
  /** Also keep it as a timed version. */
  version: boolean
}
export type Written =
  /** `cleared`: the browser had deleted the project, so everything was written again. */
  | { kind: 'written'; slot: 0 | 1; cleared: boolean }
  /** Another tab is the owner now. This work was kept as a version, and nothing was overwritten. */
  | { kind: 'lost' }

/** The document, its revision and its new files, all or nothing. Spec 06 sections 3 and 4. */
export async function writeDocument(db: Db, writing: Writing): Promise<Written> {
  const { id, owner, about, document } = writing
  const written = await transact(db, WITH_DOCUMENT, async (tx): Promise<Written> => {
    const record = await tx.objectStore('projects').get(id)
    const cleared = record === undefined
    const { unclaimed } = writing
    const mine =
      cleared ||
      (record.owner === owner && record.revision === writing.base) ||
      (record.owner === unclaimed?.owner && record.revision === unclaimed.revision)
    const assets = cleared ? new Map([...writing.known, ...writing.assets]) : writing.assets
    const wanted = await absent(tx, assets)
    const timed = writing.version
      ? await tx
          .objectStore('versions')
          .index('why')
          .getAllKeys(IDBKeyRange.only([id, 'timed']))
      : []
    // From here on, no waiting.
    addAssets(tx, assets, wanted)
    if (!mine) {
      addVersion(tx, { project: id, ...document, name: null, why: 'otherTab' })
      return { kind: 'lost' }
    }
    const slot = cleared || writing.slot === null ? 0 : otherSlot(writing.slot)
    send(tx.objectStore('documents').put({ project: id, slot, revision: about.revision, ...document }))
    send(tx.objectStore('documents').delete([id, 'leaving']))
    send(tx.objectStore('projects').put({ ...about, id, owner, open: true }))
    if (writing.version) {
      addVersion(tx, { project: id, ...document, name: null, why: 'timed' })
      for (const key of timed.slice(0, Math.max(0, timed.length + 1 - TIMED_KEPT)))
        send(tx.objectStore('versions').delete(key))
    }
    return { kind: 'written', slot, cleared }
  })
  if (written.kind === 'written') dropLastWords(id)
  return written
}

/**
 * The last words of a page that is going away. After this nothing of ours may run again, so it reads nothing and waits
 * for nothing.
 */
export function writeLeaving(db: Db, leaving: Omit<LeavingRecord, 'slot'>, assets: AssetFiles): void {
  const last: LeavingRecord = { ...leaving, slot: 'leaving' }
  putLastWords(last, assets)
  const tx = db.transaction(['documents', 'assets'], 'readwrite')
  tx.done.catch(() => {})
  send(tx.objectStore('documents').put(last))
  for (const [sha256, bytes] of assets) send(tx.objectStore('assets').put({ sha256, bytes }))
  tx.commit()
}

/** Changes the record alone. False: this session is not the owner, or the project has gone. */
export async function writeAbout(
  db: Db,
  id: ProjectId,
  owner: string,
  change: Partial<ProjectRecord>,
): Promise<boolean> {
  const mine = await transact(db, ['projects', 'documents'], async (tx) => {
    const record = await tx.objectStore('projects').get(id)
    if (record?.owner !== owner) return false
    send(tx.objectStore('projects').put({ ...record, ...change }))
    send(tx.objectStore('documents').delete([id, 'leaving']))
    return true
  })
  if (mine) dropLastWords(id)
  return mine
}

export type Loaded =
  | {
      ok: true
      record: ProjectRecord
      /** As it is in the database, before any last words were added. */
      stored: Pick<ProjectRecord, 'owner' | 'revision'>
      project: ProjectDoc
      findings: (ValidateResult & { ok: true })['findings']
      /** The slot it came from. Null: from a version. */
      slot: 0 | 1 | null
      recovery: Recovery | null
      missing: Sha256[]
    }
  | { ok: false; why: 'notHere' | 'damaged' | 'newerFormat'; title: string; changedAt: Time }

/**
 * Finds the newest document that can be opened: the newest slot, the older one, then the versions. With an `owner`,
 * that session becomes the only one that may write.
 */
export async function loadProject(
  db: Db,
  id: ProjectId,
  read: (text: string) => ValidateResult,
  format: number,
  claim: { owner: string; taken: boolean } | null,
): Promise<Loaded> {
  const loaded = await transact(db, WITH_DOCUMENT, async (tx): Promise<Loaded> => {
    const found = await readKept(tx, id)
    if (!found) return { ok: false, why: 'notHere', title: '', changedAt: 0 }
    const crashed = claim !== null && !claim.taken && found.record.open && !leftWell(found)
    const { record, slots } = settle(claim && tx, found)
    const stored = new Set(await tx.objectStore('assets').getAllKeys())
    const answer = (
      from: Text,
      slot: 0 | 1 | null,
      result: ValidateResult & { ok: true },
      recovery: Recovery | null,
    ): Loaded => {
      if (claim) {
        send(tx.objectStore('projects').put({ ...record, owner: claim.owner, open: true }))
        if (result.from < format) addVersion(tx, { ...from, name: null, why: 'beforeUpdate' })
      }
      const missing = from.files.filter((file) => !stored.has(file))
      const { project, findings } = result
      return { ok: true, record, stored: found.record, project, findings, slot, recovery, missing }
    }
    const failed = (why: 'damaged' | 'newerFormat'): Loaded => ({
      ok: false,
      why,
      title: record.title,
      changedAt: record.changedAt,
    })
    for (const [i, slot] of slots.entries()) {
      const result = read(slot.text)
      if (result.ok) {
        const upTo = slot.at
        const recovery =
          i > 0
            ? { why: 'damaged' as const, upTo }
            : crashed
              ? { why: 'closedUnexpectedly' as const, upTo }
              : null
        return answer(textOf(slot), slot.slot, result, recovery)
      }
      // Not damaged, only newer than this app. An older copy would hide the newer work, and then overwrite it.
      if (result.findings.some(({ code }) => code === 'newer-format')) return failed('newerFormat')
    }
    let cursor = await tx.objectStore('versions').index('project').openCursor(id, 'prev')
    while (cursor) {
      const { value } = cursor
      const result = read(value.text)
      if (result.ok) return answer(textOf(value), null, result, { why: 'damaged', upTo: value.at })
      cursor = await cursor.continue()
    }
    return failed('damaged')
  })
  if (claim) dropLastWords(id)
  return loaded
}
type Text = Document & { project: ProjectId }
const textOf = ({ project, text, files, at }: Text): Text => ({ project, text, files, at })

export interface NewProject {
  id: ProjectId
  about: About
  document: Document
  assets: AssetFiles
  handle: { handle: FileSystemFileHandle; modified: Time | null } | null
}
/** False: a project with this id has come since. Nothing was written. */
export function addProject(db: Db, { id, about, document, assets, handle }: NewProject): Promise<boolean> {
  return transact(db, [...WITH_DOCUMENT, 'fileHandles'], async (tx) => {
    const [taken, wanted] = [await tx.objectStore('projects').getKey(id), await absent(tx, assets)]
    if (taken !== undefined) return false
    addAssets(tx, assets, wanted)
    send(tx.objectStore('documents').put({ project: id, slot: 0, revision: about.revision, ...document }))
    send(tx.objectStore('projects').put({ ...about, id, owner: null, open: false }))
    if (handle) send(tx.objectStore('fileHandles').put({ project: id, ...handle }))
    return true
  })
}

/** Keeps the present document as a version, then puts the new one in its place. Spec 06 section 5. */
export async function replaceProject(
  db: Db,
  { id, about, document, assets, handle }: NewProject,
  keptAs: string,
): Promise<void> {
  await transact(db, [...WITH_DOCUMENT, 'fileHandles'], async (tx) => {
    const wanted = await absent(tx, assets)
    const found = await readKept(tx, id)
    addAssets(tx, assets, wanted)
    const kept = found && settle(tx, found)
    const [newest] = kept?.slots ?? []
    // As it was stored, even if it cannot be read.
    if (newest) addVersion(tx, { ...textOf(newest), name: keptAs, why: 'replaced' })
    const revision = (kept?.record.revision ?? 0) + 1
    const slot = otherSlot(newest?.slot)
    send(tx.objectStore('documents').put({ project: id, slot, revision, ...document }))
    // No owner: a tab that still thinks it has the project can no longer write.
    send(tx.objectStore('projects').put({ ...about, revision, id, owner: null, open: false }))
    if (handle) send(tx.objectStore('fileHandles').put({ project: id, ...handle }))
    else send(tx.objectStore('fileHandles').delete(id))
  })
  dropLastWords(id)
}

export async function removeProject(db: Db, id: ProjectId): Promise<void> {
  await transact(db, ['projects', 'documents', 'versions', 'savedValues', 'fileHandles'], async (tx) => {
    const versions = await tx.objectStore('versions').index('project').getAllKeys(id)
    for (const key of versions) send(tx.objectStore('versions').delete(key))
    send(tx.objectStore('documents').delete(IDBKeyRange.bound([id], [id, []])))
    for (const store of ['projects', 'savedValues', 'fileHandles'] as const)
      send(tx.objectStore(store).delete(id))
  })
  dropLastWords(id)
}

/** Every project, with what a leaving page still had to say about it. */
export async function listProjects(db: Db): Promise<ProjectRecord[]> {
  const tx = db.transaction(['projects', 'documents'])
  const records = await tx.objectStore('projects').getAll()
  const leaving = await Promise.all(records.map(({ id }) => tx.objectStore('documents').get([id, 'leaving'])))
  await tx.done
  return records.map((record, i) => {
    const last = newest(leaving[i] ?? null, getLastWords(record.id))
    return last && last.owner === record.owner ? { ...record, ...last.about } : record
  })
}

/** Clears files that no document and no version uses. */
export function clearUnused(db: Db): Promise<{ files: number; bytes: number }> {
  return transact(db, ['assets', 'documents', 'versions'], async (tx) => {
    const cleared = { files: 0, bytes: 0 }
    for (const key of await tx.objectStore('assets').getAllKeys()) {
      const [inDocument, inVersion] = await Promise.all([
        tx.objectStore('documents').index('files').getKey(key),
        tx.objectStore('versions').index('files').getKey(key),
      ])
      if (inDocument !== undefined || inVersion !== undefined) continue
      const asset = await tx.objectStore('assets').get(key)
      cleared.files++
      cleared.bytes += asset?.bytes.byteLength ?? 0
      send(tx.objectStore('assets').delete(key))
    }
    return cleared
  })
}
