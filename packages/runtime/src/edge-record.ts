// The clear edges of frames, measured once when a game is exported, so that the player's browser need not. A record is believed only for
// the very bytes it was measured on. For anything else the drawing measures by itself, as it does without one.
import type { AssetId, ProjectDoc } from '@knockabout/model'
import type { AssetSource, EdgeRecord } from './api.ts'
import { type Box, boxKey, byImage, readBoxes } from './presenter/render/trim.ts'

/** Null on a page that is not secure, such as one from http://. */
async function sha256(bytes: BufferSource): Promise<string | null> {
  const subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle
  if (!subtle) return null
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
const sumOf = (pictures: unknown) => sha256(new TextEncoder().encode(JSON.stringify(pictures)))

/** Measures every frame of a project. Null where there is nothing to gain, or no way to measure, as in Node. */
export async function recordEdges(project: ProjectDoc, assets: AssetSource): Promise<EdgeRecord | null> {
  if (project.picture !== 'smooth' || typeof createImageBitmap !== 'function') return null
  const pictures: Record<string, number[]> = {}
  const frames = project.things.flatMap(({ looks }) =>
    looks.flatMap(({ facings }) =>
      facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames : [])),
    ),
  )
  for (const [image, list] of byImage(frames)) {
    try {
      const file = await assets.get(image)
      const sum = await sha256(await file.arrayBuffer())
      if (!sum) return null
      const found = new Map<string, Box>()
      const bitmap = await createImageBitmap(file)
      readBoxes(bitmap, list, found)
      bitmap.close()
      const numbers = pictures[sum] ?? []
      const written = new Set<string>()
      for (const frame of list) {
        const [key, { x, y, w, h }] = [boxKey(frame), frame]
        const box = found.get(key)
        if (!box || written.has(key)) continue
        written.add(key)
        numbers.push(x, y, w, h, box.x, box.y, box.w, box.h)
      }
      if (numbers.length > 0) pictures[sum] = numbers
    } catch {
      // The player's browser will measure it, if it can read it.
    }
  }
  const sum = await sumOf(pictures)
  return sum && Object.keys(pictures).length > 0 ? { sum, pictures } : null
}

/** What a record says of these files. Nothing for a record that was changed, or for files it was not made from. */
export async function recordedEdges(
  record: EdgeRecord | undefined,
  images: ReadonlyMap<AssetId, Blob>,
): Promise<Map<Blob, Map<string, Box>>> {
  const all = new Map<Blob, Map<string, Box>>()
  try {
    if (!record || record.sum !== (await sumOf(record.pictures))) return all
    await Promise.all(
      [...images].map(async ([image, file]) => {
        const sum = await sha256(await file.arrayBuffer())
        const numbers = sum && Object.hasOwn(record.pictures, sum) ? record.pictures[sum] : undefined
        if (!numbers) return
        const boxes = new Map<string, Box>()
        for (let i = 0; i + 8 <= numbers.length; i += 8) {
          const [fx, fy, fw, fh, x, y, w, h] = numbers.slice(i, i + 8) as [
            ...[number, number, number, number],
            ...[number, number, number, number],
          ]
          if (x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= fw && y + h <= fh)
            boxes.set(boxKey({ image, x: fx, y: fy, w: fw, h: fh }), { x, y, w, h })
        }
        all.set(file, boxes)
      }),
    )
  } catch {
    // Measured instead.
    all.clear()
  }
  return all
}
