import { projectOfExport } from '@knockabout/exporter'
import { readKnock } from '@knockabout/format'
import type { ReadAnswer } from './files.ts'

// The page's own types stand in for a worker's: `postMessage` of one takes no origin.
const page = globalThis as unknown as {
  onmessage: (event: MessageEvent<ArrayBuffer>) => void
  postMessage(answer: ReadAnswer): void
}
/** An exported game holds a project too, as a page or as a zip with a page in it. */
async function read(bytes: Uint8Array) {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  const file = isZip ? await readKnock(bytes) : null
  if (file && !(file.ok && file.kept.files.has('index.html'))) return { read: file, exported: false }
  return { read: await projectOfExport(bytes), exported: true }
}
page.onmessage = async ({ data }) => {
  const { read: found, exported } = await read(new Uint8Array(data))
  page.postMessage(
    found.ok
      ? { project: found.project, assets: found.assets, problems: found.problems, exported }
      : { refused: found.message, notOurs: found.code === 'not-ours' },
  )
}
