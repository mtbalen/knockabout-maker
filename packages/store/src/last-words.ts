// WebKit and Chromium can throw away a database write made while the page goes away. localStorage is written on the spot, so the
// same last words go there too, when they are small enough. Whoever opens the project next reads both.
import type { ProjectId } from '@knockabout/model'
import type { AssetFiles, Sha256 } from './api.ts'
import { type LeavingRecord, PREFIX } from './db.ts'

/** With the files that may not have reached the database, such as a sound chosen a moment ago. */
export type LastWords = LeavingRecord & { news?: ReadonlyMap<Sha256, Uint8Array<ArrayBuffer>> }

const keyOf = (id: ProjectId) => `${PREFIX}-leaving:${id}`
/** localStorage holds about five million characters for the whole origin. */
const LONGEST = 1_000_000

/** Bytes as text: four characters for three of them. */
const toText = (bytes: Uint8Array): string => {
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192)
    text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return btoa(text)
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

/** Without its new files a document is not whole. If they do not fit, only the database will do. */
export function putLastWords(leaving: LeavingRecord, news: AssetFiles): void {
  try {
    const size = [...news.values()].reduce((sum, { length }) => sum + (length / 3) * 4, leaving.text.length)
    if (size > LONGEST) {
      dropLastWords(leaving.project)
      return
    }
    // A picture is not text. The record has the last one.
    const { picture: _, ...about } = leaving.about
    const files64 = [...news].map(([key, bytes]) => [key, toText(bytes)])
    localStorage.setItem(keyOf(leaving.project), JSON.stringify({ ...leaving, about, files64 }))
  } catch {
    // Full or refused. The database may still have taken them.
  }
}
export function getLastWords(id: ProjectId): LastWords | null {
  try {
    const found = JSON.parse(localStorage.getItem(keyOf(id)) ?? 'null') as
      | (LeavingRecord & { files64?: [Sha256, string][] })
      | null
    if (found?.project !== id || typeof found.text !== 'string' || !found.about) return null
    const { files64 = [], ...leaving } = found
    return { ...leaving, news: new Map(files64.map(([key, text]) => [key, toBytes(text)])) }
  } catch {
    return null
  }
}
export function dropLastWords(id: ProjectId): void {
  try {
    localStorage.removeItem(keyOf(id))
  } catch {
    // Refused: then there is nothing there either.
  }
}
