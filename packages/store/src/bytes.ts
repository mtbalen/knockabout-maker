import type { ProjectDoc } from '@knockabout/model'
import type { Sha256 } from './api.ts'

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<Sha256> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const NAMED = /^assets\/([0-9a-f]{64})\.[a-z0-9]+$/
/** The files a document uses, each once. A name we cannot use is left out, as the model does. */
export function filesOf(project: ProjectDoc): Sha256[] {
  return [...new Set(project.assets.flatMap(({ file }) => NAMED.exec(file)?.[1] ?? []))]
}

/** Whether two documents hold the same data. The order of the keys does not count. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameData(a[key as never], b[key as never]))
  )
}
