// Makes the files of the Share sheet, in this browser.
import type { Export, PreparedGame } from '@knockabout/exporter'
import type { Look, ProjectDoc } from '@knockabout/model'
import type { ProjectSession } from '@knockabout/store'
import { firstFrame, type Pictures } from '../shell/ui/index.ts'

const SIDE = 180

/** Whom the player plays, or else the first Copy with a picture. */
export function faceOf(project: ProjectDoc): Look | null {
  const first = project.scenes.find(({ id }) => id === project.firstScene)
  const scenes = [...(first ? [first] : []), ...project.scenes]
  const placed = new Set(scenes.flatMap(({ copies }) => copies.map(({ thing }) => thing)))
  const things = [...placed].flatMap((id) => {
    const thing = project.things.find((each) => each.id === id)
    return thing && firstFrame(thing.looks[0]) ? [thing] : []
  })
  const isPlayer = (type: string) => ['platformWalker', 'topDownMover', 'car', 'cameraTarget'].includes(type)
  const face = things.find(({ traits }) => traits.some(({ type }) => isPlayer(type))) ?? things[0]
  return face?.looks[0] ?? null
}
/** The icon of the game. Null if there is no picture, or it cannot be read. */
async function iconOf(project: ProjectDoc, pictures: Pictures): Promise<Uint8Array<ArrayBuffer> | null> {
  const look = faceOf(project)
  const frame = look && firstFrame(look)
  const asset = frame && project.assets.find(({ id }) => id === frame.image)
  const file = asset ? await pictures.blob(asset) : null
  if (!frame || !file) return null
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = SIDE
  canvas.height = SIDE
  const pen = canvas.getContext('2d')
  if (!pen) return null
  pen.fillStyle = project.scenes.find(({ id }) => id === project.firstScene)?.background ?? '#ffffff'
  pen.fillRect(0, 0, SIDE, SIDE)
  const scale = (SIDE - 20) / Math.max(frame.w, frame.h)
  const [w, h] = [frame.w * scale, frame.h * scale]
  pen.imageSmoothingEnabled = project.picture === 'smooth'
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(image, frame.x, frame.y, frame.w, frame.h, (SIDE - w) / 2, (SIDE - h) / 2, w, h)
  image.close()
  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  return made ? new Uint8Array(await made.arrayBuffer()) : null
}

/** Loaded only when it is wanted: the game's own program is most of it, and Home should not wait for that. */
export async function prepare(
  { project, hideFree }: { project: ProjectDoc; hideFree: boolean },
  { session, pictures }: { session: ProjectSession; pictures: Pictures },
) {
  const [{ prepareGame }, { PARTS }, { files: kept }, icon] = await Promise.all([
    import('@knockabout/exporter'),
    import('@knockabout/exporter/parts'),
    session.assets(project),
    iconOf(project, pictures).catch(() => null),
  ])
  const files = new Map(
    project.assets.flatMap(({ file }) => {
      const bytes = kept.get(file.replace(/^assets\/|\.\w+$/g, ''))
      return bytes ? [[file, bytes] as const] : []
    }),
  )
  return prepareGame({ project, files, parts: PARTS, icon, hideFree })
}
export interface Made {
  game: PreparedGame
  single: Export
  zip: Export | { refused: string }
}

/** The browser puts it with the user's downloads, or asks where. */
export function download(bytes: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(bytes)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
