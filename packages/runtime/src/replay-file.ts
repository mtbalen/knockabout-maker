import { framesOf, type Replay } from './sim/core/replay.ts'

const through = async (bytes: Blob, change: CompressionStream | DecompressionStream) =>
  new Response(bytes.stream().pipeThrough(change))

/** A replay as a file: gzipped JSON. */
export async function encodeReplay(replay: Replay): Promise<Uint8Array> {
  const file = await through(new Blob([JSON.stringify(replay)]), new CompressionStream('gzip'))
  return new Uint8Array(await file.arrayBuffer())
}
/** Refuses anything that is not one of ours. */
export async function decodeReplay(file: Uint8Array<ArrayBuffer>): Promise<Replay> {
  const text = await (await through(new Blob([file]), new DecompressionStream('gzip'))).text()
  const replay = JSON.parse(text) as Replay
  if (replay?.format !== 1 || !Array.isArray(replay.hashes)) throw new Error('This is not a replay.')
  framesOf(replay) // Throws if it is damaged.
  return replay
}
