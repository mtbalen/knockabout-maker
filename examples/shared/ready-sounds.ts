// The sounds that every game can use at once, worked out from their recipes, so that no file of them is kept twice.
import { createHash } from 'node:crypto'
import type { Asset, Juice } from '@knockabout/model'
import { encodeWav, READY_SOUNDS, render } from '@knockabout/soundmaker'
import type { openPack } from './parts.ts'

/** Gives back its id. A sound is added to the pack the first time it is asked for. */
export function readySound({ assets, files }: ReturnType<typeof openPack>, name: string): string {
  const id = `a_${name.replaceAll('-', '_')}`
  if (assets.some((asset) => asset.id === id)) return id
  const ready = READY_SOUNDS.find((sound) => sound.id === name)
  if (!ready) throw new Error(`There is no ready sound ${name}.`)
  const { samples, rate } = render(ready.recipe)
  const bytes = encodeWav(samples, rate)
  const file = `assets/${createHash('sha256').update(bytes).digest('hex')}.wav`
  files.set(file, bytes)
  const asset: Asset = {
    ...{ id, name: ready.name, kind: 'sound', file, bytes: bytes.length, seconds: samples.length / rate },
    ...{ author: 'Knockabout contributors', sourceUrl: '', licence: 'CC0-1.0', origin: 'made' },
    recipe: JSON.stringify(ready.recipe),
  }
  assets.push(asset)
  return id
}
/** Juice with a ready sound of ours. */
export const juiceWith = (
  pack: ReturnType<typeof openPack>,
  ...[preset, strength, name, volume = 60]: [
    ...[preset: Juice['preset'], strength: Juice['strength'], name: string],
    volume?: number,
  ]
): Juice => ({ preset, strength, parts: { sound: { sound: readySound(pack, name), volume } } })
