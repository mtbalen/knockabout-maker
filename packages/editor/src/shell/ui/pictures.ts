// Pictures of the open project, for portraits. Each Look is cut out once, and every portrait of it shares the result.
import type { Asset, AssetId, Look, ProjectDoc, Thing } from '@knockabout/model'

export interface Pictures {
  /** The file of an asset record, or null if it is not here. */
  blob(asset: Asset): Promise<Blob | null>
  /** An address for `<img>`: the first drawn frame of a Look. Null while it loads (`changed` follows) or if missing. */
  portrait(project: ProjectDoc, look: Look): string | null
  subscribe(changed: () => void): () => void
  /** Goes up at each change, for `useSyncExternalStore`. */
  version(): number
  destroy(): void
}
const LARGEST = 128
const TYPES: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
}

/** The first frame that is drawn, which is the one the Stage shows. */
export function firstFrame(look: Look | undefined) {
  return look?.facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames : []))[0]
}

export function createPictures(read: (sha: string) => Promise<Uint8Array<ArrayBuffer> | null>): Pictures {
  const listeners = new Set<() => void>()
  const portraits = new Map<string, { url: string | null }>()
  const bitmaps = new Map<AssetId, Promise<ImageBitmap | null>>()
  let version = 0
  let gone = false

  const blob: Pictures['blob'] = async (asset) => {
    const [, sha, ending] = /^assets\/([0-9a-f]{64})\.(\w+)$/.exec(asset.file) ?? []
    const bytes = sha ? await read(sha) : null
    return bytes ? new Blob([bytes], { type: TYPES[ending ?? ''] ?? '' }) : null
  }
  const bitmap = (asset: Asset) => {
    const known = bitmaps.get(asset.file)
    if (known) return known
    const made = blob(asset)
      .then((file) => (file ? createImageBitmap(file) : null))
      .catch(() => null)
    bitmaps.set(asset.file, made)
    return made
  }
  return {
    blob,
    portrait(project, look) {
      const frame = firstFrame(look)
      const asset = frame && project.assets.find(({ id }) => id === frame.image)
      if (!frame || !asset) return null
      const key = `${asset.file} ${frame.x} ${frame.y} ${frame.w} ${frame.h}`
      const known = portraits.get(key)
      if (known) return known.url
      const entry: { url: string | null } = { url: null }
      portraits.set(key, entry)
      void bitmap(asset).then(async (image) => {
        if (!image || gone) return
        const scale = Math.min(1, LARGEST / Math.max(frame.w, frame.h))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(frame.w * scale))
        canvas.height = Math.max(1, Math.round(frame.h * scale))
        const pen = canvas.getContext('2d')
        if (!pen) return
        pen.imageSmoothingQuality = 'high'
        pen.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, canvas.width, canvas.height)
        const cut = await new Promise<Blob | null>((done) => canvas.toBlob(done))
        if (!cut || gone) return
        entry.url = URL.createObjectURL(cut)
        version++
        for (const listener of [...listeners]) listener()
      })
      return null
    },
    subscribe(changed) {
      listeners.add(changed)
      return () => {
        listeners.delete(changed)
      }
    },
    version: () => version,
    destroy() {
      gone = true
      for (const { url } of portraits.values()) if (url) URL.revokeObjectURL(url)
      for (const each of bitmaps.values()) void each.then((image) => image?.close())
      portraits.clear()
      listeners.clear()
    },
  }
}
export type PortraitOf = Pick<Thing, 'name' | 'kind' | 'looks'>
