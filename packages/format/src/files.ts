// The checks that projects and packs share: is this file the one its name promises, and safe to hand on?
import type { Asset } from '@knockabout/model'
import { LIMITS } from './limits.ts'
import { checkMedia, type Media, type MediaProblem } from './media.ts'
import { assetName } from './names.ts'
import { sha256 } from './platform.ts'
import { Refusal } from './words.ts'
import { unpack, type ZipEntry } from './zip-read.ts'

export type FileProblem = MediaProblem | 'missing' | 'too-big' | 'damaged' | 'not-allowed'
export type FileCheck = { ok: true; media: Media } | { ok: false; problem: FileProblem }

/** Checks bytes against `assets/<sha256>.<ext>`. */
export async function checkFile(name: string, bytes: Uint8Array): Promise<FileCheck> {
  const wanted = assetName(name)
  if (!wanted) return { ok: false, problem: 'not-allowed' }
  if (bytes.length > LIMITS.fileBytes) return { ok: false, problem: 'too-big' }
  if ((await sha256(bytes)) !== wanted.sha256) return { ok: false, problem: 'damaged' }
  return checkMedia(bytes, wanted.extension)
}

/** Unpacks an entry, or says that it cannot be. One bad file does not spoil the rest. */
export function tryUnpack(
  file: Uint8Array,
  entry: ZipEntry,
): { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; problem: FileProblem } {
  if (entry.size > LIMITS.fileBytes) return { ok: false, problem: 'too-big' }
  try {
    return { ok: true, bytes: unpack(file, entry) }
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, problem: 'damaged' }
    throw error
  }
}

/** Adds up picture pixels, and stops when a project asks for more than a computer can hold. */
export class PixelBudget {
  private used = 0
  add(media: Media): void {
    if (media.type === 'image') this.used += media.width * media.height
    if (this.used > LIMITS.pixels) throw new Refusal('too-big', 'too many picture pixels')
  }
}

const MEDIA_OF: Readonly<Record<Asset['kind'], Media['type']>> = {
  image: 'image',
  sound: 'audio',
  music: 'audio',
  font: 'font',
}
/** Browsers and encoders count the padding of an MP3 differently. */
const SECONDS_APART = 0.25

/** Does the record tell the truth? Only the fields it has. */
export function agrees(
  asset: Pick<Asset, 'kind' | 'bytes' | 'width' | 'height' | 'seconds'>,
  bytes: Uint8Array,
  media: Media,
): boolean {
  if (MEDIA_OF[asset.kind] !== media.type || asset.bytes !== bytes.length) return false
  if (media.type === 'image')
    return (asset.width ?? media.width) === media.width && (asset.height ?? media.height) === media.height
  if (media.type === 'audio')
    return Math.abs((asset.seconds ?? media.seconds) - media.seconds) <= SECONDS_APART
  return true
}
