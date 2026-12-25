// C4: what the rest of the editor may ask of browser storage. Types only. Specs: 04 section 8, 06 sections 3 to 5.
//
// The browser may delete everything held here. So no name, field or message in this package calls a browser copy
// "saved" or "safe". Two things are reported apart, and never merged: BrowserCopy (a safety net) and FileState
// (the only copy that lasts). words.ts has the sentences for both; use those, so that no folder writes its own.
import type { Finding, ProjectDoc, ProjectId, ValueData } from '@knockabout/model'

/** Milliseconds since 1970, from the user's clock. */
export type Time = number
/** 64 lower-case hexadecimal digits: the name in `assets/<sha256>.<ext>`. */
export type Sha256 = string
export type AssetFiles = ReadonlyMap<Sha256, Uint8Array<ArrayBuffer>>

/** The copy in this browser. A safety net, not a safe. */
export type BrowserCopy =
  /** Every change so far is in browser storage, which the browser may still delete. */
  | { kind: 'inBrowser'; at: Time }
  /** The newest changes are in memory only, for a second at most. `at` is the last write, if any. */
  | { kind: 'writing'; at: Time | null }
  /** Writing failed. Work goes on in memory. "Changes since 14:32 are not stored. Save a file now." */
  | { kind: 'notStored'; since: Time; why: 'full' | 'unavailable' | 'openElsewhere' }

/** The file on the user's disk. Only this may be shown as the state of their work. */
export type FileState =
  | { kind: 'none' }
  | { kind: 'upToDate'; at: Time; name: string; how: FileRoute }
  /** The project has changed since. */
  | { kind: 'behind'; at: Time; name: string; how: FileRoute }
/** `sentToDownloads`: we cannot confirm that it arrived. `opened`: the project came from this file. */
export type FileRoute = 'written' | 'sentToDownloads' | 'opened'

export interface SessionState {
  /** `readOnly`: open in another tab, or that tab took it over. Offer "Edit here instead". */
  mode: 'editing' | 'readOnly' | 'closed'
  browser: BrowserCopy
  file: FileState
  /**
   * Time for "This game is only in this browser": after ten minutes of work that no file holds, after each further
   * thirty, and on reopening such a project. Show it when Play stops, then call `reminded()`.
   */
  reminder: boolean
  /** Did the browser agree to keep the data for longer? Null: not asked, or no answer. Never a guarantee. */
  persistent: boolean | null
  /** Files the document uses that are not in the browser. The browser may have deleted them. */
  missing: readonly Sha256[]
}

/** A project open in this tab. */
export interface ProjectSession {
  readonly id: ProjectId
  get(): SessionState
  subscribe(listener: () => void): () => void

  /** Tell it about each new document. It is written within a second. Ignored when read-only. */
  changed(project: ProjectDoc): void
  /**
   * Writes what is waiting, now. Await it **before Play starts** and before an app update. It never throws: the
   * answer says whether the work is in the browser.
   */
  flush(): Promise<BrowserCopy>

  /**
   * Await this first, then run the command that adds the asset record. So no stored document lacks its files.
   * Whoever knows the `key` of the bytes already may give it, and need not wait: the session has the file at once, and
   * writes it before or together with the document.
   */
  addAsset(bytes: Uint8Array<ArrayBuffer>, key?: Sha256): Promise<Sha256>
  asset(file: Sha256): Promise<Uint8Array<ArrayBuffer> | null>
  /** Everything the document uses, for making a file or an export. */
  assets(project: ProjectDoc): Promise<{ files: AssetFiles; missing: Sha256[] }>

  /**
   * Call it straight from a click. `make` builds the bytes after the user has chosen a place. The newest document
   * given to `changed` before `make` is called is the one the file counts as holding.
   */
  saveFile(options: {
    name: string
    make: () => Promise<Uint8Array<ArrayBuffer>>
    /** Ask for a new place even if there is a file already. */
    elsewhere?: boolean
    /** Write over a file that something else has changed. Only after asking the user. */
    overwrite?: boolean
    /** Send it to the downloads, also where the browser could write a file. The file written before stays known. */
    downloads?: boolean
  }): Promise<SaveFileResult>

  /** Newest first. They live in the browser too, and the list must say so. */
  versions(): Promise<VersionInfo[]>
  /** Keeps the newest document under a name. Named versions are never cleared. */
  keepVersion(name: string): Promise<boolean>
  /** To go back, run a command that puts this document in place. Then it can be undone. Null: damaged or gone. */
  readVersion(id: number): Promise<ProjectDoc | null>

  /** A small PNG for Home. */
  setPicture(png: Uint8Array<ArrayBuffer>): Promise<void>
  /** How the bench was left, such as "Keep open". Not part of the project, its history or its file. */
  remember(bench: Remembered): Promise<void>
  /** The reminder was shown, so it is not due again for a while. */
  reminded(): void

  /**
   * Writes what is waiting and lets the project go. If that fails (`notStored`) the project **stays open**, because the
   * only copy is in memory: offer to save a file. `loseWork` closes it all the same.
   */
  close(options?: { loseWork?: boolean }): Promise<BrowserCopy>
}
export type Remembered = Readonly<Record<string, string | number | boolean | null>>

export type SaveFileResult =
  | { kind: 'written'; name: string }
  /** Say "Sent to your downloads", not that it is saved. */
  | { kind: 'sentToDownloads'; name: string }
  | { kind: 'cancelled' }
  /** Something else has changed the file since. Ask, then call again with `overwrite` or `elsewhere`. */
  | { kind: 'changedOutside'; name: string; at: Time }
  | { kind: 'failed'; name: string }

export interface VersionInfo {
  id: number
  at: Time
  name: string | null
  /** `replaced`: kept before Replace mine. `otherTab`: work a tab still held when another took over. */
  why: 'timed' | 'named' | 'replaced' | 'otherTab' | 'beforeUpdate'
}

export type OpenResult =
  | {
      ok: true
      session: ProjectSession
      project: ProjectDoc
      /** What `validate` said. */
      findings: Finding[]
      remembered: Remembered
      /** Null: nothing went wrong last time. Otherwise open stopped, and tell the user. */
      recovery: Recovery | null
    }
  | { ok: false; why: 'notHere' | 'damaged' | 'newerFormat' | 'unavailable' }
export interface Recovery {
  /** `closedUnexpectedly`: the newest work is here. `damaged`: an older copy or version was opened instead. */
  why: 'closedUnexpectedly' | 'damaged'
  /** "Your work up to 14:32 is here." */
  upTo: Time
}

export interface ProjectSummary {
  id: ProjectId
  title: string
  changedAt: Time
  file: FileState
  picture: Uint8Array<ArrayBuffer> | null
}

/** A `.knock` file that `format` has read, checked and migrated. */
export interface IncomingFile {
  project: ProjectDoc
  assets: AssetFiles
  name: string
  /** When the file was last changed, if known. */
  modifiedAt?: Time
  /** From `showOpenFilePicker`, so that Save can write back to it. */
  handle?: FileSystemFileHandle
}
/** Nothing has been overwritten in any of these. */
export type Received =
  /** It was new, and is now in the browser, or it is the same as the project already here. Open `id`. */
  | { kind: 'ready'; id: ProjectId; was: 'new' | 'same' }
  /**
   * This browser has a different version of the project. **Nothing is written yet.** Ask, with "Open as a copy" as
   * the default. To cancel, do nothing.
   */
  | {
      kind: 'differs'
      mine: { title: string; changedAt: Time }
      openAsCopy(): Promise<StoredResult>
      /** Keeps the present project as a version, then puts the file in its place. Takes it from any other tab. */
      replaceMine(): Promise<StoredResult>
    }
  | { kind: 'failed'; why: StoreFailure }
export type StoredResult = { ok: true; id: ProjectId } | { ok: false; why: StoreFailure }
export type StoreFailure = 'full' | 'unavailable'

export interface Store {
  /** Newest first. Null: this browser gives us no storage. */
  projects(): Promise<ProjectSummary[] | null>
  /**
   * A new project from a starter or an example. It always gets a new id, so the original never changes. It opens
   * even if storage is full or refused; then the session says `notStored`.
   */
  create(project: ProjectDoc, assets?: AssetFiles): Promise<OpenResult & { ok: true }>
  /** Read-only if another tab has it. `editHere` asks that tab to let go, and after three seconds takes it. */
  open(id: ProjectId, options?: { editHere?: boolean }): Promise<OpenResult>
  /** Opens nothing by itself: a friend's file never replaces the user's project unless they choose it. */
  receive(file: IncomingFile): Promise<Received>
  /** For ever, with its versions and saved games. Refused while it is open anywhere. */
  remove(id: ProjectId): Promise<'removed' | 'open' | 'failed'>

  /** A game's saved Values, as played in the editor. Apart from the project, its history and its file. */
  savedGames: {
    read(id: ProjectId): Promise<SavedGame>
    /** False: it was not stored. */
    write(id: ProjectId, values: SavedGame): Promise<boolean>
    forget(id: ProjectId): Promise<boolean>
  }

  /** Null if the browser does not say. */
  room(): Promise<{ used: number; free: number } | null>
  /** Clears pictures and sounds that no project or version uses. Does nothing while any project is open. */
  tidy(): Promise<{ files: number; bytes: number } | 'projectOpen' | 'failed'>
  /** Something on Home may have changed, in this tab or another. */
  subscribe(listener: () => void): () => void
}
/** By ValueId. The same shape as the runtime's SavedValues. */
export type SavedGame = Record<string, ValueData>
