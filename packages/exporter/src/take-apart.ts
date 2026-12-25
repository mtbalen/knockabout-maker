// An exported game, back as a project. It is read as text and bytes: no page is built and nothing in it runs. What is
// found goes through the reading of a .knock file, so an export has no easier way in.
import { LIMITS, REFUSALS, type ReadKnock, type RefusalCode, readKnock, writeZip } from '@knockabout/format'

const words = new TextEncoder()
const letters = new TextDecoder('latin1')
const PROJECT = words.encode('<script type="application/json" id="project">')
const FILE = words.encode('<script type="text/plain" data-file="')
const NAME_ENDS = words.encode('">')
const END = words.encode('</script>')
/** Base64 is a third longer than what it holds, and the player's own code comes on top. */
const MOST_BYTES = LIMITS.zipBytes * 1.4
const MOST_NAME = 240
/** What an export has beside the project and its files. */
const OURS = ['index.html', 'game.js', 'credits.txt']

const no = (code: RefusalCode, detail: string): ReadKnock => ({
  ...{ ok: false, code, message: REFUSALS[code], detail },
})
const isAt = (bytes: Uint8Array, mark: Uint8Array, at: number) =>
  at + mark.length <= bytes.length && mark.every((byte, i) => bytes[at + i] === byte)
function find(bytes: Uint8Array, mark: Uint8Array, from: number, to = bytes.length): number {
  for (
    let at = bytes.indexOf(mark[0] as number, from);
    at >= 0;
    at = bytes.indexOf(mark[0] as number, at + 1)
  ) {
    if (at + mark.length > to) return -1
    if (isAt(bytes, mark, at)) return at
  }
  return -1
}
/** A multiple of four, so that no piece ends inside a group. */
const PIECE = 4 * 8192
function fromBase64(text: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const out = new Uint8Array(Math.ceil(text.length / 4) * 3)
  let filled = 0
  try {
    for (let at = 0; at < text.length; at += PIECE) {
      const piece = atob(letters.decode(text.subarray(at, at + PIECE)))
      for (let i = 0; i < piece.length; i++) out[filled++] = piece.charCodeAt(i)
    }
  } catch {
    return null
  }
  return out.slice(0, filled)
}

/**
 * The project in a game that `prepareGame` exported, as one HTML file or as a zip. Never throws. It holds only what the
 * game used, and sounds have lost their recipes. Run it in a worker, as `readKnock`.
 */
export async function projectOfExport(bytes: Uint8Array): Promise<ReadKnock> {
  return bytes[0] === 0x50 && bytes[1] === 0x4b ? ofZip(bytes) : ofPage(bytes)
}

async function ofZip(bytes: Uint8Array): Promise<ReadKnock> {
  const read = await readKnock(bytes)
  // Without its page it is some other zip, and what is odd about it stays odd.
  if (!read.ok || !read.kept.files.has('index.html')) return read
  const files = new Map([...read.kept.files].filter(([name]) => !OURS.includes(name)))
  const problems = read.problems.filter(({ code }) => code !== 'label-damaged')
  return { ...read, kept: { ...read.kept, files }, problems }
}

async function ofPage(bytes: Uint8Array): Promise<ReadKnock> {
  if (bytes.length > MOST_BYTES) return no('too-big', `the page is ${bytes.length} bytes`)
  const start = find(bytes, PROJECT, 0)
  if (start < 0) return no('not-ours', 'no project in the page')
  const from = start + PROJECT.length
  const to = find(bytes, END, from)
  if (to < 0) return no('damaged', 'the project is cut short')
  if (to - from > LIMITS.projectBytes) return no('too-big', 'the project is too large')
  const entries = [{ name: 'project.json', bytes: bytes.subarray(from, to) }]
  // The files follow the project, one straight after the other.
  let at = to + END.length
  while (isAt(bytes, FILE, at)) {
    const name = at + FILE.length
    const nameEnds = find(bytes, NAME_ENDS, name, name + MOST_NAME + NAME_ENDS.length)
    const ends = nameEnds < 0 ? -1 : find(bytes, END, nameEnds)
    if (ends < 0) return no('damaged', 'a file in the page is cut short')
    const text = bytes.subarray(nameEnds + NAME_ENDS.length, ends)
    if (entries.length > LIMITS.assets) return no('too-big', 'too many files')
    // One that cannot be read counts as damaged, and the rest of the game still opens.
    const file = fromBase64(text) ?? new Uint8Array()
    entries.push({ name: letters.decode(bytes.subarray(name, nameEnds)), bytes: file })
    at = ends + END.length
  }
  const label = words.encode('{}')
  let zip: Uint8Array
  try {
    zip = writeZip([{ name: 'knock.json', bytes: label }, ...entries])
  } catch (error) {
    return no('unsafe', String(error))
  }
  return readKnock(zip)
}
