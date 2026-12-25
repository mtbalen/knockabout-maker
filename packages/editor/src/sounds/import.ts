// A sound from the maker's computer. WAV and MP3 stay as they are, without what they tell of place, time and people.

import { checkMedia, cleanMedia, LIMITS, type MediaCheck } from '@knockabout/format'
import { type Asset, newId } from '@knockabout/model'
import { chance, type Keep } from './ready.ts'

export const SOUND_FILES = 'audio/wav,audio/x-wav,audio/mpeg,.wav,.mp3'
export const isSoundFile = ({ name, type }: File) =>
  type.startsWith('audio/') || /\.(wav|mp3|ogg|m4a|flac)$/i.test(name)

export type ImportedSound = { ok: true; asset: Asset } | { ok: false; words: string }
type Problem = Extract<MediaCheck, { ok: false }>['problem']

export async function assetOfSound(
  file: File,
  keep: Keep,
  { author, kind, known }: { author: string; kind: 'sound' | 'music'; known: readonly Asset[] },
): Promise<ImportedSound> {
  const refuse = (words: string): ImportedSound => ({ ok: false, words })
  if (file.size > LIMITS.fileBytes) return refuse(`${file.name} is larger than 50 MB. Try a shorter sound.`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  let problem: Problem = 'wrong-type'
  // By what is inside, because names are often wrong.
  for (const type of ['wav', 'mp3'] as const) {
    const clean = cleanMedia(bytes, type)
    const check = checkMedia(clean?.bytes ?? bytes, type)
    if (!check.ok) {
      if (check.problem !== 'wrong-type') problem = check.problem
      continue
    }
    if (!clean || check.media.type !== 'audio') continue
    const stored = `assets/${await keep.addAsset(clean.bytes)}.${type}`
    const same = known.find((each) => each.file === stored && each.kind === kind)
    if (same) return { ok: true, asset: same }
    const name =
      file.name
        .replace(/\.\w+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 60) || 'Sound'
    const asset: Asset = {
      ...{ id: newId('asset', chance), name, kind, file: stored, bytes: clean.bytes.length },
      seconds: check.media.seconds,
      // We do not know, so we do not claim. Share asks.
      ...{ author, sourceUrl: '', licence: 'custom', licenceText: 'Not stated', origin: 'import' },
    }
    return { ok: true, asset }
  }
  if (problem === 'too-long') return refuse(`${file.name} is longer than 10 minutes. Try a shorter one.`)
  if (problem === 'odd-kind')
    return refuse(
      `${file.name} is a kind of WAV we cannot play. Save it as a plain WAV or an MP3, then try again.`,
    )
  if (problem === 'broken')
    return refuse(`${file.name} is damaged, so it could not be read. Try another copy.`)
  return refuse(`${file.name} could not be read. Try a WAV or MP3 file.`)
}
