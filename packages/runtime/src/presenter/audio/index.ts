// Sound: spec 03 section 9. It reads the world after each step and never changes it.
import type { AssetId, ProjectDoc } from '@knockabout/model'
import type { AssetSource, PlayerPreferences } from '../../api.ts'
import type { ReadWorld } from '../../sim/core/world.ts'
import { makeAudio } from './output.ts'

export interface AudioOutput {
  /** Gives back the sounds that could not be found. Called again after a live edit, as for the picture. */
  load(project: ProjectDoc, assets: AssetSource): Promise<AssetId[]>
  /** Once for each step played live: the step's sounds and juice, and a change of music. */
  play(world: ReadWorld): void
  /** Instead of play() for each sixtieth of a second after the game has ended: quiet music, and no new sounds. */
  rest(world: ReadWorld): void
  /** After a restore: the music it had, from the right place, and no sounds. */
  resumeAt(world: ReadWorld): void
  setPreferences(preferences: PlayerPreferences): void
  pause(): void
  resume(): void
  stop(): void
  onBlocked(handler: (blocked: boolean) => void): void
  destroy(): void
}
export function createAudio(): AudioOutput {
  return makeAudio({
    createContext: () => {
      try {
        return new AudioContext()
      } catch {
        return null // The game goes on without sound.
      }
    },
    claim(sounding) {
      const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
      if (audioSession) audioSession.type = sounding ? 'playback' : 'auto'
    },
    window,
    later(ms, work) {
      const id = setTimeout(work, ms)
      return () => clearTimeout(id)
    },
    createElement: (url) => new Audio(url),
    random: Math.random,
  })
}
