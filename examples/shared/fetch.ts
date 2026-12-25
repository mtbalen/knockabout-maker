// Brings pictures, sounds and music into a game's folder, from where they were made. It needs git, cwebp and ffmpeg.
// Pictures are stored as lossless WebP, so every visible pixel stays as it was drawn, at less than half the size.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const ENCODE = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact']

export interface Recording {
  id: string
  name: string
  /** The folder in assets-src that has SOURCE.json, and the file in it. */
  from: string
  file: string
  /** What ffmpeg does to it. */
  filter: string
  note?: string
}
/** `here` is the game's folder, `art` where its pictures are on the branch of that name. */
export function fetchInto(here: string, art: string) {
  const assetsSource = process.argv[2] ?? ''
  if (assetsSource === '') throw new Error('Say where the folder assets-src is.')
  const work = mkdtempSync(join(tmpdir(), 'knockabout-'))
  const run = (tool: string, ...given: string[]) =>
    execFileSync(tool, given, { cwd: here, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'inherit'] })
  const ffmpeg = (...given: string[]) => run('ffmpeg', '-y', '-loglevel', 'error', ...given)
  const show = (branch: string, path: string) => run('git', 'show', `${branch}:${path}`)
  const png = (name: string) => join(work, `${name}.png`)
  const webp = (name: string) => {
    const to = join(here, 'art', `${name}.webp`)
    run('cwebp', '-quiet', '-lossless', '-m', '6', png(name), '-o', to)
    const bytes = readFileSync(to)
    return { file: `${name}.webp`, bytes: bytes.length, sha256: sha256(bytes) }
  }
  for (const folder of ['art', 'sounds', 'music']) mkdirSync(join(here, folder), { recursive: true })

  /** Pictures as they were drawn, with their records. Those of `renamed` get the name in front here. */
  function pictures(names: string[], renamed: Record<string, string> = {}) {
    const licence = `${art}/LICENCE.md`
    if (run('git', 'ls-tree', '--full-tree', 'art', licence).length > 0)
      writeFileSync(join(here, 'art/LICENCE.md'), show('art', licence))
    for (const [name, from] of [...names.map((name) => [name, name] as const), ...Object.entries(renamed)]) {
      writeFileSync(png(name), show('art', `${art}/${from}.png`))
      const record = JSON.parse(show('art', `${art}/${from}.json`).toString())
      const { file, sha256: drawn, ...size } = record.image
      record.image = { ...webp(name), ...size, drawnAs: { file, sha256: drawn } }
      const shape = record.look?.shape
      if (shape && !shape.kind) record.look.shape = { kind: 'box', ...shape }
      writeFileSync(join(here, 'art', `${name}.json`), json(record))
    }
  }
  /** One picture made from others by a filter of ffmpeg, such as all the tiles of a set. */
  function combine(name: string, from: string[], filter: string, size: [number, number], more = {}) {
    const inputs = from.flatMap((each) => ['-i', png(each)])
    ffmpeg(...inputs, '-filter_complex', filter, '-frames:v', '1', '-pix_fmt', 'rgba', png(name))
    const image = { ...webp(name), width: size[0], height: size[1] }
    const { source } = read(join(here, 'art', `${from[0]}.json`))
    writeFileSync(
      join(here, 'art', `${name}.json`),
      json({ id: name, ...more, madeFrom: from, image, source }),
    )
  }

  const sourceOf = (folder: string) => {
    const { files: _files, skipped: _skipped, ...source } = read(join(assetsSource, folder, 'SOURCE.json'))
    return source
  }
  /** Approved ones from the sound maker, and recordings cut to length. */
  function sounds(made: string[], recordings: Recording[] = []) {
    const folder = 'packages/soundmaker/game-sounds'
    const all = JSON.parse(show('soundmaker', `${folder}/record.json`).toString())
    const items = made.map((name) => all.items.find((item: { id: string }) => item.id === `${name}-1`))
    for (const { id, files } of items) {
      const wav = show('soundmaker', `${folder}/wav/${id}.wav`)
      if (sha256(wav) !== files[0].sha256) throw new Error(`${id} is not the sound in its record.`)
      writeFileSync(join(here, 'sounds', `${id}.wav`), wav)
    }
    for (const { id, name, from, file, filter, note } of recordings) {
      const [source, input] = [sourceOf(from), join(assetsSource, from, 'files', file)]
      const to = join(here, 'sounds', `${id}.wav`)
      ffmpeg('-i', input, '-af', filter, '-ac', '1', '-ar', '44100', ...ENCODE, to)
      const bytes = readFileSync(to)
      const seconds = (bytes.length - 44) / 2 / 44100
      items.push({
        ...{
          id,
          name,
          files: [{ from: file, fromSha256: sha256(readFileSync(input)), sha256: sha256(bytes) }],
        },
        ...{ audio: { seconds }, change: filter, ...(note ? { note } : {}) },
        pack: { author: { name: source.author }, sourceUrl: source.url, licence: source.licence, source },
      })
    }
    writeFileSync(join(here, 'sounds/record.json'), json({ pack: all.pack, items }))
  }

  /**
   * Older iPhones cannot play Ogg, and an MP3 has silence at its ends: spec 05 section 7. So the loop is wrapped, a
   * quarter of a second of its end before it and as much of its start after it, and goes round inside that.
   */
  function music(
    track: string,
    {
      name,
      from,
      file,
      mix,
      note,
    }: { name: string; from: string; file: string; mix?: string; note?: string },
    record = track,
  ) {
    const input = join(assetsSource, from, 'files', file)
    const wav = join(work, 'music.wav')
    const given = mix ? ['-filter_complex', mix] : []
    ffmpeg('-i', input, ...given, '-ar', '44100', '-ac', '2', wav)
    const asked = ['-v', 'error', '-show_entries', 'stream=duration_ts', '-of', 'csv=p=0', wav]
    const samples = Number(run('ffprobe', ...asked).toString())
    const lead = 11025
    const wrap = [
      `[0]atrim=start_sample=${samples - lead}[a]`,
      '[0]anull[b]',
      `[0]atrim=end_sample=${lead}[c]`,
      '[a][b][c]concat=n=3:v=0:a=1',
    ].join(';')
    const mp3 = join(here, 'music', `${track}.mp3`)
    ffmpeg('-i', wav, '-filter_complex', wrap, '-b:a', '128k', ...ENCODE, mp3)
    const bytes = readFileSync(mp3)
    const result = {
      ...{ file: `${track}.mp3`, name, from: file, fromSha256: sha256(readFileSync(input)) },
      ...{ sha256: sha256(bytes), bytes: bytes.length, loopStart: 0.25, loopEnd: 0.25 + samples / 44100 },
      seconds: (samples + 2 * lead) / 44100,
      change: `Made an MP3, wrapped so that it goes round smoothly.${mix ? ` Mixed: ${mix}` : ''}`,
      ...(note ? { note } : {}),
      source: sourceOf(from),
    }
    writeFileSync(join(here, `music/${record}.json`), json(result))
  }
  const done = () => rmSync(work, { recursive: true })
  return { pictures, combine, sounds, music, done, sound: (id: string) => join(here, 'sounds', `${id}.wav`) }
}
