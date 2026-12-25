// Makes a game from its project, as Share in the editor does. Everything goes to the folder dist of the game:
//   <name>.html    the game in one file, which opens by a double click
//   <name>.zip     the same for a web host; site/ is what is in it
//   <folder>.knock the project, for the editor
// It stops if the model has anything at all to say about the project.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { prepareGame } from '@knockabout/exporter'
import { gameParts } from '@knockabout/exporter/build'
import { writeKnock } from '@knockabout/format'
import { type ProjectDoc, validate } from '@knockabout/model'

function stop(about: unknown): never {
  console.error(about)
  process.exit(1)
}
/** `here` is the folder of the game. */
export async function makeGame(
  here: string,
  name: string,
  project: ProjectDoc,
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>,
  /** Warnings that this game has on purpose, by code. */
  expected: readonly string[] = [],
) {
  const isMeant = (one: { level: string; code: string }) =>
    one.level === 'warn' && expected.includes(one.code)
  const findings = validate(JSON.parse(JSON.stringify(project))).findings.filter((one) => !isMeant(one))
  if (findings.length > 0) stop(findings)
  const game = await prepareGame({ project, files, parts: await gameParts() })
  if (!game.ok) stop(game)
  if (game.problems.length > 0 || game.unstated.length > 0) stop([game.problems, game.unstated])
  const zip = game.zip()
  if ('refused' in zip) stop(zip.refused)
  const knock = await writeKnock({ project, assets: files, app: '0.0.0' })
  if (!knock.ok || knock.problems.length > 0) stop(knock)

  const dist = join(here, 'dist')
  const write = async (file: string, bytes: Blob) =>
    writeFileSync(join(dist, file), new Uint8Array(await bytes.arrayBuffer()))
  rmSync(join(dist, 'site'), { recursive: true, force: true })
  mkdirSync(dist, { recursive: true })
  const single = game.single()
  await write(`${name}.html`, single.bytes)
  await write(`${name}.zip`, zip.bytes)
  execFileSync('unzip', ['-q', join(dist, `${name}.zip`), '-d', join(dist, 'site')])
  writeFileSync(join(dist, `${basename(here)}.knock`), knock.file)
  const size = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`
  console.log(
    `No findings. ${files.size} files; one page of ${size(single.size)}, a zip of ${size(zip.size)}.`,
  )
}
