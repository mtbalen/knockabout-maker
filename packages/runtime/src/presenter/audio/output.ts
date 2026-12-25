// Joins the game to the sound graph: what to play after each step, unlocking, pausing, and being off.
import type { AssetId } from '@knockabout/model'
import type { PlayerPreferences } from '../../api.ts'
import type { ReadWorld } from '../../sim/core/world.ts'
import type { AudioOutput } from './index.ts'
import { makeJuiceListener } from './juice-sounds.ts'
import { isAudio, isStreamed, makeLibrary } from './library.ts'
import { makeLookListener } from './looks.ts'
import { type Loop, loopPart, type Mixer, type MusicStart, makeMixer, placeIn } from './mixer.ts'

/** What sound needs from the page. Tests give a simulated one. */
export interface AudioPage {
  /** Null where there is no Web Audio. */
  createContext(): AudioContext | null
  /**
   * Says that sound is what this page is for, or no longer is. Only Safari listens. Without it the silent switch of an iPhone keeps a
   * game quiet, and nobody knows why. It stops the music of other apps, so it is asked for only while there is something to hear.
   */
  claim(sounding: boolean): void
  window: EventTarget
  /** Calls back after some milliseconds, unless cancelled. */
  later(ms: number, work: () => void): () => void
  createElement(url: string): HTMLAudioElement
  /** From 0 to 1. For small changes of pitch only. */
  random(): number
}

/** What lets a browser start sound. Phones count the end of a touch, not its start. */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
/** How long a browser may take to start before we say that it is waiting for the player. Milliseconds. */
const PATIENCE = 1000
/** Effects asked for before it has started all sound at once when it does, so only the first few steps' are kept. */
const EARLY = 18
const CURTAIN = 0.02
/** A track asked for this lately starts at its beginning, even if it was slow to decode. Steps. */
const LATELY = 120
/** How loud the music is once the game has ended. */
const AFTER = 0.4

interface Stream {
  element: HTMLAudioElement
  part: { start: number; end: number }
}

export function makeAudio(page: AudioPage): AudioOutput {
  let context: AudioContext | null = null
  let mixer: Mixer | null = null
  let volume: PlayerPreferences['volume'] = { master: 100, music: 100, effects: 100 }
  /** The game is running, so sound should be. */
  let wanted = false
  let destroyed = false
  /** The game has sounds. If not, the sound card is left alone. */
  let needed = false
  let blocked = false
  let tell: (blocked: boolean) => void = () => {}
  let cancelTimer = () => {}
  const library = makeLibrary()
  const looks = makeLookListener()
  const juice = makeJuiceListener()
  const loops = new Map<string, Loop>()
  /** The music that was asked for last, whether or not it is ready. */
  let music: { track: AssetId | null; since: number } | null = null
  let musicVolume = 100
  /** The game has ended. */
  let over = false
  let request = 0
  /** Steps since we asked the browser to start. */
  let early = 0
  const streams = new Set<Stream>()

  const isOn = () => volume.master > 0 && (volume.music > 0 || volume.effects > 0)
  const now = () => context?.currentTime ?? 0

  // ---- Starting and stopping the browser's sound

  const setBlocked = (next: boolean) => {
    if (blocked === next) return
    blocked = next
    // What was asked for meanwhile would all sound at once when the player taps.
    if (next) hush()
    tell(next)
  }
  const wake = () => {
    if (!context || !wanted) return
    early = 0
    page.claim(true)
    context.resume().catch(() => {})
    for (const { element } of streams) element.play().catch(() => {})
  }
  const quieten = () => {
    if (!context) return
    context.suspend().catch(() => {})
    page.claim(false)
  }
  const watch = () => {
    cancelTimer()
    cancelTimer = page.later(PATIENCE, () => {
      if (wanted && isOn() && context) setBlocked(context.state !== 'running')
    })
  }
  const onState = () => {
    if (!context || !wanted || !isOn()) return
    if (context.state === 'running') setBlocked(false)
    // Something took it away, such as a phone call.
    else watch()
  }
  const onGesture = () => {
    if (!wanted || !isOn() || !context || context.state === 'running') return
    wake()
  }
  const open = (): boolean => {
    if (context) return true
    if (destroyed || !needed) return false
    context = page.createContext()
    if (!context) return false
    mixer = makeMixer(context, context.currentTime)
    // Silent until the game runs.
    mixer.curtain(false, context.currentTime, 0)
    setLevels()
    context.addEventListener('statechange', onState)
    if (!wanted) context.suspend().catch(() => {})
    return true
  }
  const begin = () => {
    wake()
    watch()
    mixer?.curtain(true, now(), CURTAIN)
  }
  const setLevels = () => {
    const of = (percent: number) => Math.min(100, Math.max(0, percent)) / 100
    mixer?.setVolumes(
      {
        master: of(volume.master),
        music: of(volume.music) * of(musicVolume) * (over ? AFTER : 1),
        effects: of(volume.effects),
      },
      now(),
    )
  }
  const decoder = (data: ArrayBuffer) => (context as AudioContext).decodeAudioData(data)

  // ---- Music

  const forgetMusic = () => {
    request++
    music = null
  }
  const stream = async (track: AssetId, elapsed: number): Promise<MusicStart | null> => {
    const asset = library.asset(track)
    const blob = await library.blob(track)
    if (!asset || !blob || !context) return null
    const url = URL.createObjectURL(blob)
    const element = page.createElement(url)
    element.loop = true
    const part = loopPart(asset, asset.seconds ?? Number.POSITIVE_INFINITY)
    element.currentTime = placeIn(part, elapsed)
    const node = context.createMediaElementSource(element)
    const mine: Stream = { element, part }
    const stop = (time: number) => {
      page.later(Math.max(0, time - now()) * 1000 + 20, () => {
        streams.delete(mine)
        element.pause()
        node.disconnect()
        URL.revokeObjectURL(url)
      })
    }
    streams.add(mine)
    if (wanted) element.play().catch(() => {})
    return { node, stop }
  }
  const startMusic = (track: AssetId | null, elapsed: number) => {
    const mine = ++request
    const asset = track === null ? null : library.asset(track)
    if (track === null || !asset) {
      mixer?.music(null, now())
      return
    }
    const asked = now()
    const start = (next: MusicStart | null) => {
      if (mine === request) mixer?.music(next, now())
      else if (next && 'node' in next) next.stop(now())
    }
    if (isStreamed(asset)) {
      stream(track, elapsed).then(start, () => start(null))
      return
    }
    const fromBuffer = () => {
      const sound = library.ready(track)
      start(sound && { ...sound, elapsed: elapsed === 0 ? 0 : elapsed + now() - asked })
    }
    if (library.ready(track)) fromBuffer()
    else library.decode(track).then(fromBuffer, () => start(null))
  }
  const followMusic = (world: ReadWorld, exactly: boolean) => {
    const { track, since, volume: loud } = world.music
    if (loud !== musicVolume) {
      musicVolume = loud
      setLevels()
    }
    if (volume.music <= 0 || (music && music.track === track && music.since === since)) return
    const steps = Math.max(0, world.step - since)
    library.keepMusic([music?.track ?? null, track])
    music = { track, since }
    startMusic(track, exactly || steps > LATELY ? steps / 60 : 0)
  }
  /** The loop of a long track is not exact. A small gap is accepted. */
  const turnStreams = () => {
    for (const { element, part } of streams) {
      const over = element.currentTime - part.end
      if (over >= 0) element.currentTime = part.start + (over % (part.end - part.start))
    }
  }

  // ---- Effects

  const vary = (by: number) => 1 + (page.random() * 2 - 1) * by
  const playEffects = (world: ReadWorld, to: Mixer) => {
    // The same sound asked for twice in a step plays once, as loud as the louder.
    const asked = new Map<AssetId, number>()
    for (const cue of world.cues) {
      if (cue.kind === 'stopSounds') {
        asked.clear()
        to.stopEffects(now())
      }
      if (cue.kind === 'sound') asked.set(cue.sound, Math.max(cue.volume / 100, asked.get(cue.sound) ?? 0))
    }
    const once = (kind: 'play' | 'juice' | 'step', id: AssetId, level: number, speed: number) => {
      const sound = library.ready(id)
      if (sound && level > 0) to.play(kind, sound.buffer, level, speed, now())
    }
    for (const [id, level] of asked) once('play', id, level, 1)
    const heard = new Set<AssetId>()
    for (const { sound, volume: level } of juice.hear(world)) {
      // Several at the very same moment would only be one loud one.
      once('juice', sound, level, heard.has(sound) ? vary(0.05) : 1)
      heard.add(sound)
    }
    const { loops: wantedLoops, steps } = looks.hear(world)
    for (const { sound, volume: level } of steps) once('step', sound, level, vary(0.05))
    const keep = new Set<string>()
    for (const { serial, sound, volume: level, speed } of wantedLoops) {
      const key = `${serial} ${sound}`
      const ready = library.ready(sound)
      if (!ready) continue
      let loop = loops.get(key)
      if (!loop || loop.ended(now())) {
        const fresh = to.loop(ready.buffer, ready.part, speed, now())
        if (!fresh) continue
        loop = fresh
        loops.set(key, loop)
      }
      loop.set(level, speed, now())
      keep.add(key)
    }
    for (const [key, loop] of loops) {
      if (keep.has(key)) continue
      loop.stop(now())
      loops.delete(key)
    }
  }
  const stopLoops = () => {
    for (const loop of loops.values()) loop.stop(now())
    loops.clear()
  }
  const setOver = (next: boolean) => {
    if (over === next) return
    over = next
    setLevels()
  }
  /** Everything stops, and the next step begins again from what the world says. */
  const hush = () => {
    setOver(false)
    mixer?.silence(now())
    loops.clear()
    looks.forget()
    juice.forget()
    forgetMusic()
  }

  for (const name of GESTURES) page.window.addEventListener(name, onGesture, { capture: true, passive: true })
  return {
    async load(project, assets) {
      needed = project.assets.some(isAudio)
      const opened = context !== null
      if (isOn() && open()) {
        // An edit gave a running game its first sound.
        if (!opened && wanted) begin()
        await library.setDecoder(decoder)
      }
      return library.load(project, assets)
    },
    play(world) {
      // Off, paused, or waiting for the player: nothing is worked out at all.
      if (!wanted || blocked || !mixer || !isOn()) return
      followMusic(world, false)
      if (streams.size > 0) turnStreams()
      if (context?.state !== 'running' && ++early > EARLY) return
      if (volume.effects > 0) playEffects(world, mixer)
    },
    rest(world) {
      if (!wanted || blocked || !mixer || !isOn()) return
      setOver(true)
      stopLoops()
      followMusic(world, false)
      if (streams.size > 0) turnStreams()
    },
    resumeAt(world) {
      hush()
      if (isOn() && mixer) followMusic(world, true)
    },
    setPreferences({ volume: next }) {
      const before = { ...volume, on: isOn() }
      volume = { ...next }
      if (!isOn()) {
        if (!before.on) return
        hush()
        cancelTimer()
        setBlocked(false)
        library.setDecoder(null).catch(() => {})
        quieten()
        return
      }
      if (!open()) return
      setLevels()
      if (volume.effects <= 0 && before.effects > 0) {
        mixer?.stopEffects(now())
        stopLoops()
      }
      if (volume.music <= 0 && music) {
        mixer?.music(null, now(), 0.05)
        forgetMusic()
      }
      if (before.on) return
      library.setDecoder(decoder).catch(() => {})
      if (!wanted) return
      begin()
    },
    pause() {
      wanted = false
      cancelTimer()
      if (!context) return
      // Down first, or stopping in the middle of a wave clicks.
      mixer?.curtain(false, now(), CURTAIN)
      cancelTimer = page.later(CURTAIN * 1000 + 30, () => {
        quieten()
        for (const { element } of streams) element.pause()
      })
    },
    resume() {
      wanted = true
      if (!isOn() || !open()) return
      begin()
    },
    stop() {
      hush()
    },
    onBlocked(handler) {
      tell = handler
    },
    destroy() {
      hush()
      destroyed = true
      wanted = false
      cancelTimer()
      for (const name of GESTURES) page.window.removeEventListener(name, onGesture, { capture: true })
      for (const { element } of streams) element.pause()
      context?.removeEventListener('statechange', onState)
      if (context) {
        context.close().catch(() => {})
        page.claim(false)
      }
      context = null
      mixer = null
    },
  }
}
