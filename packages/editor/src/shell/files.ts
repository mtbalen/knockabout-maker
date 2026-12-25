// .knock files, to and from the store. Reading is done in a worker that is stopped after 20 seconds: 06 section 5.
import { type OpenedKnock, REFUSALS, showName, writeKnock } from '@knockabout/format'
import type { ProjectDoc } from '@knockabout/model'
import type { AssetFiles, IncomingFile, ProjectSession, SaveFileResult } from '@knockabout/store'

export const APP_VERSION = '0.0.0'
const LONGEST = 20_000

export type ReadAnswer =
  | (Pick<OpenedKnock, 'project' | 'assets' | 'problems'> & { exported: boolean })
  | { refused: string; notOurs?: boolean }
/** `exported`: it is a game that was made for playing, and holds only what that needs. */
export type ReadFile =
  { ok: true; file: IncomingFile; problems: string[]; exported: boolean } | { ok: false; words: string }

export async function readFile(file: File, handle?: FileSystemFileHandle): Promise<ReadFile> {
  const bytes = await file.arrayBuffer().catch(() => null)
  if (!bytes) return { ok: false, words: `${file.name} could not be read. Is it still there?` }
  const worker = new Worker(new URL('./read-file.worker.ts', import.meta.url), { type: 'module' })
  const answer = await new Promise<ReadAnswer>((done) => {
    const timer = setTimeout(() => done({ refused: REFUSALS['too-big'] }), LONGEST)
    worker.onmessage = ({ data }: MessageEvent<ReadAnswer>) => {
      clearTimeout(timer)
      done(data)
    }
    worker.onerror = () => {
      clearTimeout(timer)
      done({ refused: REFUSALS.damaged })
    }
    worker.postMessage(bytes, [bytes])
  })
  worker.terminate()
  if ('refused' in answer) {
    const words = `There is no Knockabout game in ${showName(file.name)}. Look for a file that ends in .knock, or for the .html or .zip of a game that was shared from Knockabout.`
    return { ok: false, words: answer.notOurs && !/\.knock$/i.test(file.name) ? words : answer.refused }
  }
  return {
    ok: true,
    exported: answer.exported,
    problems: answer.problems.map(({ message }) => message),
    file: {
      ...{
        project: answer.project,
        assets: bySha(answer.assets),
        name: file.name,
        modifiedAt: file.lastModified,
      },
      ...(handle ? { handle } : {}),
    },
  }
}
/** `format` names a file by its place in the zip, and the store by its hash. */
const bySha = (assets: OpenedKnock['assets']): AssetFiles =>
  new Map([...assets].map(([name, bytes]) => [name.replace(/^assets\/|\.\w+$/g, ''), bytes]))

export interface Saved {
  result: SaveFileResult
  /** Files that had to be left out, or why it failed. */
  problems: string[]
}
const nameOf = (project: ProjectDoc) => `${fileName(project.title)}.knock`
async function fileOf(session: ProjectSession, project: ProjectDoc) {
  const { files } = await session.assets(project)
  const assets = new Map(
    project.assets.flatMap(({ file }) => {
      const bytes = files.get(file.replace(/^assets\/|\.\w+$/g, ''))
      return bytes ? [[file, bytes] as const] : []
    }),
  )
  return writeKnock({ project, assets, app: APP_VERSION })
}
export interface SaveWay {
  elsewhere?: boolean
  overwrite?: boolean
  downloads?: boolean
}
/** Whether this browser can write a file where one chooses. The others only have downloads. */
export const canWriteFiles = () => 'showSaveFilePicker' in window
/** Call it straight from a click: the browser shows its dialog only then. `onChosen`: the place is known. */
export async function saveProject(
  session: ProjectSession,
  latest: () => ProjectDoc,
  { onChosen, ...options }: SaveWay & { onChosen?(): void } = {},
): Promise<Saved> {
  let problems: string[] = []
  const result = await session.saveFile({
    ...options,
    name: nameOf(latest()),
    async make() {
      onChosen?.()
      const written = await fileOf(session, latest())
      if (!written.ok) {
        problems = [written.message]
        throw new Error(written.detail)
      }
      problems = written.problems.map(({ message }) => message)
      return written.file
    },
  })
  return { result, problems }
}
/** A title that every system takes as a file's name. */
export const fileName = (title: string) =>
  title
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these are what Windows refuses
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 80) || 'Untitled'
