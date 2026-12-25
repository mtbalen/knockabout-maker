// Turns a project into a game that runs without Knockabout: one HTML file, or a zip for a web host. Spec 06 section 7.
// It works in the browser and in Node, makes no request, and never changes the project.
import { assetName, checkMedia, cleanMedia, LIMITS, sha256, writeZip } from '@knockabout/format'
import { type Asset, type ProjectDoc, validate } from '@knockabout/model'
import { recordEdges } from '@knockabout/runtime'
import { type Credits, creditsOf, creditsText, isUnstated } from './credits.ts'
import { hostedPage, singlePage } from './page-text.ts'
import type { GameParts } from './parts.ts'
import { trimProject } from './trim.ts'
import { CANNOT, LARGE, missingWords, sizeWords, unfinishedWords } from './words.ts'

export { type Credits, creditsText, isUnstated } from './credits.ts'
export type { GameParts } from './parts.ts'
export { projectOfExport } from './take-apart.ts'

export interface GameToExport {
  project: ProjectDoc
  /** By the name in the asset's record. */
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
  parts: GameParts
  /** A small square PNG. */
  icon?: Uint8Array<ArrayBuffer> | null
  /** Leaves CC0 files out of the credits. */
  hideFree?: boolean
}
export interface Export {
  bytes: Blob
  size: number
  /** What may surprise the player. It runs all the same. */
  warnings: string[]
}
export interface PreparedGame {
  ok: true
  /** As it goes out: only what the game uses. */
  project: ProjectDoc
  credits: Credits
  /** What is unfinished or missing. It runs all the same. */
  problems: string[]
  /** Files used, of which nobody has said who made them. */
  unstated: Asset[]
  single(): Export
  zip(): Export | { refused: string }
}
export type Prepared = PreparedGame | { ok: false; message: string; detail: string }

/** Spec 06 section 7: phones and email are less forgiving than computers. */
export const LARGE_BYTES = 25_000_000
/** What itch.io takes. */
export const HOST = { files: 1000, path: 240, total: 500_000_000, file: 200_000_000 }
const ICON_BYTES = 200_000

interface CleanFile {
  file: string
  bytes: Uint8Array<ArrayBuffer>
}
/**
 * The file as it goes out: without the place, time and camera that it may tell of, and so with a new name. Null if it
 * is not here, or not what its record says: then the game runs without it.
 */
async function cleaned(asset: Asset, bytes: Uint8Array<ArrayBuffer> | undefined): Promise<CleanFile | null> {
  const name = assetName(asset.file)
  if (!name || !bytes || bytes.length > LIMITS.fileBytes) return null
  if (!checkMedia(bytes, name.extension).ok || (await sha256(bytes)) !== name.sha256) return null
  const clean = cleanMedia(bytes, name.extension)?.bytes
  if (!clean || !checkMedia(clean, name.extension).ok) return null
  if (clean === bytes) return { file: asset.file, bytes }
  return { file: `assets/${await sha256(clean)}.${name.extension}`, bytes: clean }
}
const goodIcon = (icon: Uint8Array<ArrayBuffer> | null | undefined): Uint8Array | null =>
  icon && icon.length <= ICON_BYTES && checkMedia(icon, 'png').ok
    ? (cleanMedia(icon, 'png')?.bytes ?? null)
    : null

export async function prepareGame(game: GameToExport): Promise<Prepared> {
  const checked = validate(game.project)
  if (!checked.ok) return { ok: false, message: CANNOT, detail: checked.findings[0]?.message ?? '' }
  const trimmed = trimProject(checked.project)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const missing: Asset[] = []
  const known = new Map<string, CleanFile | null>()
  const assets: Asset[] = []
  for (const asset of trimmed.assets) {
    const found = known.get(asset.file)
    const clean = found === undefined ? await cleaned(asset, game.files.get(asset.file)) : found
    known.set(asset.file, clean)
    if (clean) files.set(clean.file, clean.bytes)
    else missing.push(asset)
    assets.push(clean ? { ...asset, file: clean.file, bytes: clean.bytes.length } : asset)
  }
  const project = { ...trimmed, assets }
  const { parts, hideFree = false } = game
  const credits = creditsOf(project, { hideFree, programs: parts.programs })
  const edges = await recordEdges(project, {
    async get(id) {
      const bytes = files.get(assets.find((asset) => asset.id === id)?.file ?? '')
      if (!bytes) throw new Error('No such file.')
      return new Blob([bytes])
    },
  })
  const text = { title: project.title, credits, parts, icon: goodIcon(game.icon), edges }
  const warn = (size: number) => (size > LARGE_BYTES ? [LARGE] : [])
  return {
    ok: true,
    ...{ project, credits, unstated: project.assets.filter(isUnstated) },
    problems: [...unfinishedWords(checked.project, checked.unfinished), ...missingWords(missing)],
    single() {
      const bytes = new Blob(singlePage(text, project, files), { type: 'text/html' })
      return { bytes, size: bytes.size, warnings: warn(bytes.size) }
    },
    zip() {
      const words = new TextEncoder()
      const entries = [
        { name: 'index.html', bytes: words.encode(hostedPage(text)) },
        { name: 'game.js', bytes: words.encode(parts.script) },
        { name: 'project.json', bytes: words.encode(JSON.stringify(project)) },
        { name: 'credits.txt', bytes: words.encode(creditsText(credits)) },
        ...[...files].map(([name, bytes]) => ({ name, bytes })),
      ]
      const refused = hostProblem(entries)
      if (refused) return { refused }
      const bytes = new Blob([writeZip(entries)], { type: 'application/zip' })
      return { bytes, size: bytes.size, warnings: warn(bytes.size) }
    },
  }
}

/** Why a web host such as itch.io would not take it. */
export function hostProblem(
  entries: readonly { name: string; bytes: { length: number } }[],
  most = HOST,
): string | null {
  const total = entries.reduce((sum, { bytes }) => sum + bytes.length, 0)
  const large = entries.some(({ bytes }) => bytes.length > most.file)
  if (large || total > most.total)
    return `This game is ${sizeWords(total)}, which is too big for a web host such as itch.io. Take out some large pictures or long music, then try again.`
  if (entries.length > most.files)
    return `This game has ${entries.length} files, and a web host such as itch.io takes ${most.files}. Take out some pictures or sounds, then try again.`
  if (entries.some(({ name }) => name.length > most.path)) return CANNOT
  return null
}
