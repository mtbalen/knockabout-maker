// Lets the maker hear a sound in the editor. It plays the very bytes that go into the game.
let context: AudioContext | undefined
let playing: AudioBufferSourceNode | undefined
/** Counts the presses: only the last one may still start when its file has been read. */
let turn = 0

/**
 * While something is heard: else the silent switch of an iPhone keeps it quiet, and nobody knows why. Afterwards it is
 * given back, so that the music of another app is not kept off. Not every browser has this.
 */
const ask = (type: 'playback' | 'auto') => {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
  if (audioSession) audioSession.type = type
}

export function hush(): void {
  turn++
  playing?.stop()
  playing = undefined
  ask('auto')
}
/** Call it from a click or a key: before one, browsers keep sound off. False: it could not be played. */
export async function listen(
  read: Uint8Array<ArrayBuffer> | null | Promise<Uint8Array<ArrayBuffer> | null>,
  {
    volume = 100,
    loops = false,
    loop,
    onEnd,
  }: {
    volume?: number
    loops?: boolean
    /** Goes round between these, in seconds: what is outside them is only for the join. */
    loop?: { from: number; to: number }
    /** It came to its end by itself, or something else is heard now. */
    onEnd?(): void
  } = {},
): Promise<boolean> {
  hush()
  const mine = turn
  try {
    ask('playback')
    context ??= new AudioContext()
    // Safari only allows this straight away in the press, so before anything is waited for.
    void context.resume()
    const bytes = await read
    if (!bytes) {
      if (mine === turn) hush()
      return false
    }
    // It takes the bytes away, so it gets its own.
    const buffer = await context.decodeAudioData(bytes.slice().buffer)
    if (mine !== turn) return true
    const source = context.createBufferSource()
    const gain = context.createGain()
    // As in the game.
    gain.gain.value = volume / 100
    source.buffer = buffer
    source.loop = loops || loop !== undefined
    if (loop && loop.from < Math.min(loop.to, buffer.duration)) {
      source.loopStart = loop.from
      source.loopEnd = Math.min(loop.to, buffer.duration)
    }
    source.onended = () => {
      if (playing === source) hush()
      onEnd?.()
    }
    source.connect(gain).connect(context.destination)
    source.start(0, source.loopStart)
    playing = source
    return true
  } catch {
    if (mine === turn) hush()
    return false
  }
}
