// Fetches and decodes. Effects are decoded when a project loads, music when it is needed, because a minute of it
// takes 23 MB.
import type { Asset, AssetId, ProjectDoc } from '@knockabout/model'
import type { AssetSource } from '../../api.ts'
import { type LoopPart, loopPart } from './mixer.ts'

/** Longer tracks are streamed. Seconds. */
const LONGEST_DECODED = 90
export const isAudio = ({ kind }: Asset) => kind === 'sound' || kind === 'music'
export const isStreamed = ({ seconds = 0 }: Asset): boolean => seconds > LONGEST_DECODED

export interface Sound {
  buffer: AudioBuffer
  part: LoopPart
}
export interface Library {
  /** What to decode, and with what. Null decodes nothing, and forgets what was decoded. */
  setDecoder(decode: ((data: ArrayBuffer) => Promise<AudioBuffer>) | null): Promise<AssetId[]>
  /** Gives back those that could not be found or read. The last call wins. */
  load(project: ProjectDoc, assets: AssetSource): Promise<AssetId[]>
  asset(id: AssetId): Asset | null
  /** Only if it is decoded. */
  ready(id: AssetId): Sound | null
  decode(id: AssetId): Promise<Sound | null>
  blob(id: AssetId): Promise<Blob | null>
  /** Of the music, only these stay decoded. */
  keepMusic(ids: readonly (AssetId | null)[]): void
}
interface Entry {
  buffer: AudioBuffer | null
  done: Promise<AudioBuffer | null>
}
export function makeLibrary(): Library {
  let project: ProjectDoc | null = null
  let source: AssetSource | null = null
  let decoder: ((data: ArrayBuffer) => Promise<AudioBuffer>) | null = null
  let assets: ReadonlyMap<AssetId, Asset> = new Map()
  /** By file, whose name is a hash of what is in it. So a live edit decodes only what is new. */
  const decoded = new Map<string, Entry>()

  const fetchBlob = async (id: AssetId): Promise<Blob | null> => {
    try {
      const blob = await source?.get(id)
      return blob && blob.size > 0 ? blob : null
    } catch {
      return null
    }
  }
  const decode = (asset: Asset): Promise<AudioBuffer | null> => {
    const known = decoded.get(asset.file)
    if (known) return known.done
    const using = decoder
    if (!using) return Promise.resolve(null)
    const work = async () => {
      try {
        const blob = await fetchBlob(asset.id)
        const buffer = blob ? await using(await blob.arrayBuffer()) : null
        entry.buffer = buffer
        // It may be found next time.
        if (!buffer && decoded.get(asset.file) === entry) decoded.delete(asset.file)
        return buffer
      } catch {
        if (decoded.get(asset.file) === entry) decoded.delete(asset.file)
        return null
      }
    }
    const entry: Entry = { buffer: null, done: Promise.resolve(null) }
    decoded.set(asset.file, entry)
    entry.done = work()
    return entry.done
  }
  /** What must be ready before the game starts: every effect, and the first music. */
  const needed = (): Set<AssetId> => {
    const ids = new Set<AssetId>()
    if (!project) return ids
    for (const asset of assets.values()) if (asset.kind === 'sound') ids.add(asset.id)
    for (const { sound } of project.things.flatMap((thing) => thing.looks)) if (sound) ids.add(sound.sound)
    const first = project.scenes.find((scene) => scene.id === project?.firstScene)?.music
    if (first !== undefined) ids.add(first)
    return ids
  }
  const loadAll = async (): Promise<AssetId[]> => {
    const all = [...assets.values()]
    const wanted = decoder ? needed() : new Set<AssetId>()
    const found = await Promise.all(
      all.map((asset) => (wanted.has(asset.id) && !isStreamed(asset) ? decode(asset) : fetchBlob(asset.id))),
    )
    return all.filter((_, i) => !found[i]).map(({ id }) => id)
  }
  const soundOf = (asset: Asset, buffer: AudioBuffer): Sound => ({
    buffer,
    part: loopPart(asset, buffer.duration),
  })
  return {
    async setDecoder(next) {
      if (next === decoder) return []
      decoder = next
      if (!next) decoded.clear()
      return next ? loadAll() : []
    },
    async load(nextProject, nextSource) {
      project = nextProject
      source = nextSource
      assets = new Map(nextProject.assets.filter(isAudio).map((asset) => [asset.id, asset]))
      const files = new Set([...assets.values()].map(({ file }) => file))
      for (const file of decoded.keys()) if (!files.has(file)) decoded.delete(file)
      return loadAll()
    },
    asset: (id) => assets.get(id) ?? null,
    ready(id) {
      const asset = assets.get(id)
      const buffer = asset && decoded.get(asset.file)?.buffer
      return asset && buffer ? soundOf(asset, buffer) : null
    },
    async decode(id) {
      const asset = assets.get(id)
      const buffer = asset ? await decode(asset) : null
      return asset && buffer ? soundOf(asset, buffer) : null
    },
    blob: fetchBlob,
    keepMusic(ids) {
      const kept = needed()
      for (const id of ids) if (id !== null) kept.add(id)
      for (const { id, kind, file } of assets.values()) {
        const shared = [...kept].some((other) => assets.get(other)?.file === file)
        if (kind === 'music' && !kept.has(id) && !shared) decoded.delete(file)
      }
    },
  }
}
