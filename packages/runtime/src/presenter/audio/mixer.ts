// The sound graph: voice -> music or effects -> master. Spec 03 section 9. It is told what to play and when, and
// never asks what has finished: every length is known. So tests can plan a whole minute and render it at once.
import { Level } from './level.ts'

/** Who asked. `play` is a rule's own sound. It may take the place of any other, and no other may take its place. */
export type VoiceKind = 'play' | 'juice' | 'step' | 'loop'
export const VOICES = 32
export const PER_SOUND = 4
export const JUICE_VOICES = 8
/** Long enough not to click, short enough not to be heard. */
const CUT = 0.012
/** Any change of the volume of a sound that goes on. */
export const EASE = 0.1
export const CROSSFADE = 1

interface Voice {
  kind: VoiceKind
  buffer: AudioBuffer
  source: AudioBufferSourceNode
  volume: Level
  speed: Level
  /** When it falls silent by itself. */
  ends: number
}
/** Where a sound repeats, in seconds of its file. */
export interface LoopPart {
  start: number
  end: number
}
export function loopPart(asset: { loopStart?: number; loopEnd?: number }, seconds: number): LoopPart {
  const end = Math.min(asset.loopEnd ?? seconds, seconds)
  const start = Math.max(0, asset.loopStart ?? 0)
  return start < end ? { start, end } : { start: 0, end: seconds }
}
/** Up to here, what comes before the loop is only the join that 05 adds. Beyond, it is an opening to be heard. */
const JOIN = 0.5
/** Where in the file a track is, this long after it began. */
export function placeIn({ start, end }: LoopPart, elapsed: number): number {
  const from = start <= JOIN ? start : 0
  const at = from + Math.max(0, elapsed)
  return at < end ? at : start + ((at - end) % (end - start))
}

/** A piece of music that is playing, from a buffer or from a media element. */
interface Track {
  fade: Level
  /** From 0 to 1, evenly: the fade follows its sine, so that two crossing tracks keep the same power. */
  amount: Level
  end(time: number): void
}
/** Quarter of a sine in short straight lines. */
const CURVE = 24
const nothing = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }

export interface Loop {
  set(volume: number, speed: number, time: number): void
  stop(time: number): void
  /** A rule's sound needed its place. */
  readonly ended: (time: number) => boolean
}
export interface Mixer {
  /** False if there was no room. */
  play(
    kind: 'play' | 'juice' | 'step',
    buffer: AudioBuffer,
    volume: number,
    speed: number,
    time: number,
  ): boolean
  /** Starts silent: set() brings it in. Null if there is no room. */
  loop(buffer: AudioBuffer, part: LoopPart, speed: number, time: number): Loop | null
  /** What rules and juice asked for. Sounds of Looks go on. */
  stopEffects(time: number): void
  /** Crossfades to this. Null is silence. */
  music(next: MusicStart | null, time: number, seconds?: number): void
  setVolumes(volumes: { master: number; music: number; effects: number }, time: number): void
  /** Everything stops at once. */
  silence(time: number): void
  /** For pausing: the whole output, down or up. */
  curtain(open: boolean, time: number, seconds: number): void
  /** How many voices sound at this time. */
  count(time: number, kind?: VoiceKind): number
}
export type MusicStart =
  | { buffer: AudioBuffer; part: LoopPart; elapsed: number }
  /** For tracks too long to decode. `stop` is called when it has faded out. */
  | { node: AudioNode; stop: (time: number) => void }

export function makeMixer(context: BaseAudioContext, start: number): Mixer {
  const gain = (to: AudioNode, value: number, time: number): [GainNode, Level] => {
    const node = context.createGain()
    node.connect(to)
    return [node, new Level(node.gain, value, time)]
  }
  const [curtainNode, curtain] = gain(context.destination, 1, start)
  const [masterNode, master] = gain(curtainNode, 1, start)
  const [musicNode, music] = gain(masterNode, 1, start)
  const [effectsNode, effects] = gain(masterNode, 1, start)
  let voices: Voice[] = []
  let tracks: Track[] = []

  const alive = (time: number) => {
    voices = voices.filter((voice) => voice.ends > time)
    return voices
  }
  const cut = (voice: Voice, time: number, seconds = CUT) => {
    voices = voices.filter((other) => other !== voice)
    voice.ends = time
    voice.volume.go(0, time, seconds)
    voice.source.stop(time + seconds + 0.005)
  }
  /** Oldest first: voices are kept in the order they began. */
  const oldest = (...tests: ((voice: Voice) => boolean)[]) => {
    for (const test of tests) {
      const found = voices.find(test)
      if (found) return found
    }
    return null
  }
  /** Makes a place, or says there is none. */
  const makeRoom = (kind: VoiceKind, buffer: AudioBuffer, time: number): boolean => {
    alive(time)
    const mine = (voice: Voice) => voice.kind === kind
    const looks = (voice: Voice) => voice.kind === 'loop' || voice.kind === 'step'
    const same = (voice: Voice) => voice.buffer === buffer && voice.kind !== 'loop'
    if (kind !== 'loop' && voices.filter(same).length >= PER_SOUND) {
      const place = kind === 'play' ? oldest(same) : oldest((voice) => mine(voice) && same(voice))
      if (!place) return false
      cut(place, time)
    }
    if (kind === 'juice' && voices.filter(mine).length >= JUICE_VOICES) {
      cut(oldest(mine) as Voice, time)
    }
    if (voices.length < VOICES) return true
    const place =
      kind === 'play'
        ? oldest(looks, () => true)
        : kind === 'juice'
          ? oldest(looks, mine)
          : kind === 'step'
            ? oldest(mine)
            : null
    if (!place) return false
    cut(place, time)
    return true
  }
  const begin = (
    kind: VoiceKind,
    buffer: AudioBuffer,
    at: { volume: number; speed: number; loop: LoopPart | null },
    time: number,
  ): Voice => {
    const source = context.createBufferSource()
    source.buffer = buffer
    const [node, volume] = gain(effectsNode, at.volume, time)
    source.connect(node)
    const speed = new Level(source.playbackRate, at.speed, time)
    if (at.loop) {
      source.loop = true
      source.loopStart = at.loop.start
      source.loopEnd = at.loop.end
    }
    source.onended = () => node.disconnect()
    source.start(time, at.loop?.start ?? 0)
    const ends = at.loop ? Number.POSITIVE_INFINITY : time + buffer.duration / at.speed
    const voice = { kind, buffer, source, volume, speed, ends }
    voices.push(voice)
    return voice
  }

  const fadeTrack = (track: Track, to: 0 | 1, time: number, seconds: number) => {
    const from = track.amount.at(time)
    track.amount.go(to, time, seconds)
    const points = Array.from({ length: CURVE }, (_, i) => {
      const k = (i + 1) / CURVE
      return { time: time + seconds * k, value: Math.sin(((from + (to - from) * k) * Math.PI) / 2) }
    })
    track.fade.follow(points, time)
  }
  const endTrack = (track: Track, time: number, seconds: number) => {
    fadeTrack(track, 0, time, seconds)
    track.end(time + seconds)
  }
  const beginTrack = (next: MusicStart, time: number): Track => {
    const [node, fade] = gain(musicNode, 0, time)
    const amount = new Level(nothing, 0, time)
    if ('node' in next) {
      next.node.connect(node)
      return { fade, amount, end: next.stop }
    }
    const source = context.createBufferSource()
    source.buffer = next.buffer
    source.loop = true
    source.loopStart = next.part.start
    source.loopEnd = next.part.end
    source.connect(node)
    source.onended = () => node.disconnect()
    source.start(time, placeIn(next.part, next.elapsed))
    return { fade, amount, end: (when) => source.stop(when + 0.005) }
  }

  return {
    play(kind, buffer, volume, speed, time) {
      if (!makeRoom(kind, buffer, time)) return false
      begin(kind, buffer, { volume, speed, loop: null }, time)
      return true
    },
    loop(buffer, part, speed, time) {
      if (!makeRoom('loop', buffer, time)) return null
      const voice = begin('loop', buffer, { volume: 0, speed, loop: part }, time)
      const ended = (now: number) => voice.ends <= now
      return {
        ended,
        set(level, rate, now) {
          if (ended(now)) return
          // Small changes cannot be heard, and most steps change nothing.
          if (Math.abs(level - voice.volume.target) > 0.004) voice.volume.go(level, now, EASE)
          if (Math.abs(rate - voice.speed.target) > 0.002) voice.speed.go(rate, now, EASE)
        },
        stop(now) {
          if (!ended(now)) cut(voice, now, EASE)
        },
      }
    },
    stopEffects(time) {
      for (const voice of alive(time)) if (voice.kind === 'play' || voice.kind === 'juice') cut(voice, time)
    },
    music(next, time, seconds = CROSSFADE) {
      const sounding = tracks.filter((track) => track.amount.at(time) > 0 || track.amount.target > 0)
      // At most two: one that is still fading from before goes quickly.
      const leaving = sounding.at(-1)
      for (const track of sounding)
        endTrack(track, time, track === leaving ? seconds : Math.min(seconds, 0.03))
      tracks = leaving ? [leaving] : []
      if (!next) return
      const track = beginTrack(next, time)
      // Out of silence it begins at once, so that its first beat is heard.
      fadeTrack(track, 1, time, leaving ? seconds : CUT)
      tracks.push(track)
    },
    setVolumes(volumes, time) {
      master.go(volumes.master, time, 0.05)
      music.go(volumes.music, time, 0.05)
      effects.go(volumes.effects, time, 0.05)
    },
    silence(time) {
      for (const voice of alive(time)) cut(voice, time)
      for (const track of tracks) endTrack(track, time, CUT)
      tracks = []
    },
    curtain(open, time, seconds) {
      curtain.go(open ? 1 : 0, time, seconds)
    },
    count: (time, kind) => alive(time).filter((voice) => !kind || voice.kind === kind).length,
  }
}
