// The files of a project, as downloaded. They are kept, so that a lost context can be made good without the network.
import type { AssetId, ProjectDoc } from '@knockabout/model'
import type { AssetSource } from '../../api.ts'

export interface Files {
  images: Map<AssetId, Blob>
  fonts: Map<AssetId, Blob>
  missing: AssetId[]
}
/** PNG or WebP, by its first bytes. Nothing else is in the format: spec 06. */
async function isPicture(file: Blob): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const says = (at: number, text: string) =>
    [...text].every((letter, i) => b[at + i] === letter.charCodeAt(0))
  return says(1, 'PNG') || (says(0, 'RIFF') && says(8, 'WEBP'))
}
/** Files already here for the same asset are not asked for again. */
export async function readFiles(
  project: ProjectDoc,
  source: AssetSource,
  have: { source: AssetSource; names: ReadonlyMap<AssetId, string>; files: Files } | null,
): Promise<Files> {
  const files: Files = { images: new Map(), fonts: new Map(), missing: [] }
  await Promise.all(
    project.assets.map(async ({ id, kind, file: name }) => {
      if (kind !== 'image' && kind !== 'font') return
      const to = kind === 'image' ? files.images : files.fonts
      const from = kind === 'image' ? have?.files.images : have?.files.fonts
      const old = have?.source === source && have.names.get(id) === name ? from?.get(id) : undefined
      try {
        const file = old ?? (await source.get(id))
        if (file.size === 0 || (kind === 'image' && !old && !(await isPicture(file)))) files.missing.push(id)
        else to.set(id, file)
      } catch {
        files.missing.push(id)
      }
    }),
  )
  return files
}
export const namesOf = (project: ProjectDoc) => new Map(project.assets.map(({ id, file }) => [id, file]))
