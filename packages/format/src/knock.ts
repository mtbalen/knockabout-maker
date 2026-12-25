// The .knock file: 06 section 5.
import {
  type Asset,
  type Finding,
  FORMAT,
  type ProjectDoc,
  readProject,
  type ValidateResult,
} from '@knockabout/model'
import { agrees, checkFile, type FileProblem, PixelBudget, tryUnpack } from './files.ts'
import { jsonBytes, jsonText, parseObject } from './json.ts'
import { LIMITS } from './limits.ts'
import { checkMedia, type Media } from './media.ts'
import { assetName } from './names.ts'
import { REFUSALS, Refusal, type RefusalCode, type Refused, refused, showName } from './words.ts'
import { isFolder, readDirectory, unpack, type ZipEntry } from './zip-read.ts'
import { type NewEntry, writeZip } from './zip-write.ts'

const LABEL = 'knock.json'
const PROJECT = 'project.json'
const THUMBNAIL = 'thumbnail.png'
const FIXED = new Set([LABEL, PROJECT, THUMBNAIL])

/**
 * What a newer Knockabout put in the file and this one does not know. Keep it with the project, wherever the
 * project is stored, and give it back when saving. Never use what is in it: nothing has checked it.
 */
export interface Kept {
  /** Other fields of knock.json. */
  label: Record<string, unknown>
  /** Other files in the zip, by name. */
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
}

/** Something wrong with one file. The rest of the game is fine. */
export interface FileFinding {
  code: FileProblem | 'differs' | 'label-damaged'
  /** For the maker. */
  message: string
  /** The name in the zip. */
  file: string
  /** The project's record of it, if it has one. */
  asset?: string
}

type Opened = Extract<ValidateResult, { ok: true }>
export interface OpenedKnock extends Opened {
  /** Every good file that the project lists, by its `file`. A record without one counts as missing. */
  assets: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
  /** What each of those files really is. */
  media: ReadonlyMap<string, Media>
  thumbnail?: Uint8Array<ArrayBuffer>
  kept: Kept
  /** What is wrong with the files. `findings` is about the project itself. */
  problems: FileFinding[]
  /** project.json as it was, before migration and repair: 06 section 10 keeps it as a version. */
  original: string
}
export type ReadKnock = OpenedKnock | (Refused & { findings?: Finding[] })

const PROBLEMS: Readonly<Record<FileFinding['code'], (name: string) => string>> = {
  missing: (name) => `“${name}” is not in this file. Add it again.`,
  'too-big': (name) => `“${name}” is too big, so it was left out. Use a smaller one.`,
  damaged: (name) => `“${name}” is damaged, so it was left out. Add it again.`,
  'not-allowed': (name) => `“${name}” is a kind of file we do not use, so it was left out.`,
  'wrong-type': (name) => `“${name}” is not what its name says, so it was left out. Add it again.`,
  broken: (name) => `“${name}” is damaged, so it was left out. Add it again.`,
  'too-large': (name) =>
    `“${name}” is wider or taller than ${LIMITS.side} pixels, so it was left out. Use a smaller one.`,
  'too-long': (name) =>
    `“${name}” is longer than ${LIMITS.seconds / 60} minutes, so it was left out. Use a shorter one.`,
  moving: (name) => `“${name}” is a moving picture, so it was left out. Use still pictures.`,
  'odd-kind': (name) => `“${name}” is a kind of sound we cannot play, so it was left out.`,
  differs: (name) => `“${name}” is not quite as this game describes it, so it may look or sound wrong.`,
  'label-damaged': () => 'A small part of this file was damaged, but your game is fine.',
}
function finding(code: FileFinding['code'], file: string, asset?: Asset): FileFinding {
  const message = PROBLEMS[code](showName(asset?.name ?? file))
  return { code, message, file, ...(asset ? { asset: asset.id } : {}) }
}

/** Left behind when a Mac or Windows zips a folder again. */
const isLitter = (name: string) =>
  isFolder(name) || /^__MACOSX\/|(?:^|\/)(?:\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(name)
/** 06 section 5: SVG is never stored. */
const isSvg = (name: string) => /\.svgz?$/i.test(name)

/** Which sentence fits when C1 refuses a project. */
function refusalOf(findings: readonly Finding[]): RefusalCode {
  const code = findings[0]?.code
  if (code === 'newer-format') return 'newer'
  // C1 names no place for a key like __proto__. Any other unknown field most likely comes from a newer version.
  if (code === 'unknown-field') return findings[0]?.path.length === 0 ? 'unsafe' : 'newer'
  if (code === 'over-limit') return 'too-big'
  return code === 'no-format' ? 'not-ours' : 'damaged'
}

function readLabel(file: Uint8Array, entry: ZipEntry | undefined, problems: FileFinding[]) {
  try {
    if (!entry) throw new Refusal('damaged', 'there is none')
    if (entry.size > LIMITS.labelBytes) throw new Refusal('too-big', 'it is too large')
    const label = parseObject(unpack(file, entry), LABEL)
    if (typeof label.minimumReader === 'number' && label.minimumReader > FORMAT)
      throw new Refusal('newer', `it needs format ${label.minimumReader}`)
    return label
  } catch (error) {
    if (!(error instanceof Refusal) || error.code === 'newer') throw error
    // The project carries its own format number, so nothing is lost without the label.
    problems.push(finding('label-damaged', LABEL))
    return {}
  }
}

/**
 * Opens a .knock file. Never throws, and never changes `file`. A file that is unsafe or cannot be understood
 * is refused whole. If only a picture or sound is bad, the game opens without it and `problems` says so.
 * Run it in a worker, and stop the worker after 20 seconds.
 */
export async function readKnock(file: Uint8Array): Promise<ReadKnock> {
  try {
    return await open(file)
  } catch (error) {
    return refused(error, 'damaged')
  }
}

function countAssets(names: Iterable<string>): void {
  if ([...names].filter((name) => assetName(name)).length > LIMITS.assets)
    throw new Refusal('too-big', 'too many pictures and sounds')
}

async function open(file: Uint8Array): Promise<ReadKnock> {
  const entries = new Map(readDirectory(file, LIMITS).map((entry) => [entry.name, entry]))
  countAssets(entries.keys())
  const problems: FileFinding[] = []
  const main = entries.get(PROJECT)
  if (!main) throw new Refusal('not-ours', 'no project.json')
  if (main.size > LIMITS.projectBytes) throw new Refusal('too-big', 'project.json is too large')
  const label = readLabel(file, entries.get(LABEL), problems)
  const original = jsonText(unpack(file, main), PROJECT)
  const checked = readProject(original)
  if (!checked.ok) {
    const detail = checked.findings.map(({ code, message }) => `${code}: ${message}`).join('\n')
    return {
      ...refused(new Refusal(refusalOf(checked.findings), detail), 'damaged'),
      findings: checked.findings,
    }
  }

  const assets = new Map<string, Uint8Array<ArrayBuffer>>()
  const media = new Map<string, Media>()
  const faulty = new Map<string, FileProblem>()
  const budget = new PixelBudget()
  const load = async (name: string): Promise<FileProblem | null> => {
    const entry = entries.get(name)
    if (isSvg(name)) return 'not-allowed'
    if (!entry) return 'missing'
    // A type from a newer version. The file is kept below, and C1 has warned about the record.
    if (!assetName(name)) return null
    const unpacked = tryUnpack(file, entry)
    if (!unpacked.ok) return unpacked.problem
    const seen = await checkFile(name, unpacked.bytes)
    if (!seen.ok) return seen.problem
    budget.add(seen.media)
    assets.set(name, unpacked.bytes)
    media.set(name, seen.media)
    return null
  }
  const listed = new Set<string>()
  for (const asset of checked.project.assets) {
    const name = asset.file
    if (!listed.has(name)) {
      listed.add(name)
      const problem = await load(name)
      if (problem) faulty.set(name, problem)
    }
    const problem = faulty.get(name)
    const bytes = assets.get(name)
    const is = media.get(name)
    if (problem) problems.push(finding(problem, name, asset))
    else if (bytes && is && !agrees(asset, bytes, is)) problems.push(finding('differs', name, asset))
  }

  const thumbnail = readThumbnail(file, entries.get(THUMBNAIL), problems)
  const keptFiles = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [name, entry] of entries) {
    if (FIXED.has(name) || assets.has(name) || faulty.has(name) || isLitter(name)) continue
    const unpacked = isSvg(name)
      ? { ok: false as const, problem: 'not-allowed' as const }
      : tryUnpack(file, entry)
    if (unpacked.ok) keptFiles.set(name, unpacked.bytes)
    else problems.push(finding(unpacked.problem, name))
  }
  const { format: _, app: __, minimumReader: ___, ...others } = label
  return {
    ...checked,
    assets,
    media,
    ...(thumbnail ? { thumbnail } : {}),
    kept: { label: others, files: keptFiles },
    problems,
    original,
  }
}

function readThumbnail(file: Uint8Array, entry: ZipEntry | undefined, problems: FileFinding[]) {
  if (!entry) return undefined
  const unpacked = tryUnpack(file, entry)
  const problem = unpacked.ok ? thumbnailProblem(unpacked.bytes) : unpacked.problem
  if (problem) problems.push(finding(problem, THUMBNAIL))
  return unpacked.ok && !problem ? unpacked.bytes : undefined
}
function thumbnailProblem(bytes: Uint8Array): FileProblem | null {
  const seen = checkMedia(bytes, 'png')
  return seen.ok ? null : seen.problem
}

export interface KnockToWrite {
  project: ProjectDoc
  /** Bytes by `file`. Those the project does not list are not written. */
  assets: ReadonlyMap<string, Uint8Array>
  thumbnail?: Uint8Array
  /** From `readKnock`, or from the store. */
  kept?: { label: Readonly<Record<string, unknown>>; files: ReadonlyMap<string, Uint8Array> }
  /** Our version, such as '0.3.0'. */
  app: string
}
export type WriteKnock =
  | {
      ok: true
      file: Uint8Array<ArrayBuffer>
      /** Files that were left out, because the reader would refuse them. Tell the maker. */
      problems: FileFinding[]
    }
  | (Refused & { findings?: Finding[] })

/**
 * Makes a .knock file. Never throws. The same input gives the same bytes in every browser, whatever order
 * fields and files were added in. Whatever it makes, `readKnock` opens.
 */
export async function writeKnock(input: KnockToWrite): Promise<WriteKnock> {
  try {
    return await save(input)
  } catch (error) {
    // Reading and saving share their checks, but not their sentences.
    const answer = refused(error, 'cannot-save')
    const code: RefusalCode = answer.code === 'too-big' ? 'too-big-to-save' : 'cannot-save'
    return { ...answer, code, message: REFUSALS[code] }
  }
}

async function save({ project, assets, thumbnail, kept, app }: KnockToWrite): Promise<WriteKnock> {
  const text = jsonBytes(project)
  if (text.length > LIMITS.projectBytes) throw new Refusal('too-big', 'project.json is too large')
  const checked = readProject(jsonText(text, PROJECT))
  if (!checked.ok) {
    const detail = checked.findings.map(({ code, message }) => `${code}: ${message}`).join('\n')
    const code = refusalOf(checked.findings) === 'too-big' ? 'too-big' : 'cannot-save'
    throw new Refusal(code, detail)
  }
  const problems: FileFinding[] = []
  const others = new Map(kept?.files)
  const files = new Map<string, Uint8Array>()
  const budget = new PixelBudget()
  const seen = new Set<string>()
  for (const asset of project.assets) {
    const name = asset.file
    if (seen.has(name)) continue
    seen.add(name)
    if (others.has(name) && !assetName(name)) continue
    // A file that was here before its record, perhaps, came in with the others.
    const bytes = assets.get(name) ?? others.get(name)
    const check = bytes ? await checkFile(name, bytes) : ({ ok: false, problem: 'missing' } as const)
    if (bytes && check.ok) {
      budget.add(check.media)
      files.set(name, bytes)
    } else if (!check.ok) problems.push(finding(check.problem, name, asset))
  }
  const byName = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]) => (a < b ? -1 : 1)
  const entries: NewEntry[] = [
    { name: LABEL, bytes: jsonBytes({ ...kept?.label, format: FORMAT, app, minimumReader: FORMAT }) },
    { name: PROJECT, bytes: text },
    ...[...files].sort(byName).map(([name, bytes]) => ({ name, bytes })),
  ]
  const wrong = thumbnail && thumbnailProblem(thumbnail)
  if (wrong) problems.push(finding(wrong, THUMBNAIL))
  else if (thumbnail) entries.push({ name: THUMBNAIL, bytes: thumbnail })
  for (const [name, bytes] of [...others].sort(byName)) {
    if (!FIXED.has(name) && !files.has(name)) entries.push({ name, bytes })
  }
  countAssets(entries.map(({ name }) => name))
  if (entries.reduce((sum, { bytes }) => sum + bytes.length, 0) > LIMITS.totalBytes)
    throw new Refusal('too-big', 'too much inside')
  const file = writeZip(entries)
  // Our own reader has the last word on names, counts and size.
  readDirectory(file, LIMITS)
  return { ok: true, file, problems }
}
