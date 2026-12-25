// Plays a game that is not open on the bench. The same sealed frame, with a bench of its own that nobody sees.
import type { ProjectDoc } from '@knockabout/model'
import { createPictures } from '../shell/ui/pictures.ts'
import { createBench } from '../state/index.ts'
import { createFrameHost, newSeed } from './frame-host.ts'
import { createPlayLink, type Marks, type SavedGames } from './link.ts'
import { type Moments, type PlaySession, startPlay } from './session.ts'

/** No Rulebook shows what fires. */
const NO_MARKS: Marks = {
  phase: () => null,
  ask() {},
  asked: () => null,
  add() {},
  setPhase() {},
  clear() {},
}
export function playAlone(
  place: HTMLElement,
  game: {
    project: ProjectDoc
    read(sha: string): Promise<Uint8Array<ArrayBuffer> | null>
    saved: SavedGames
    moments?: Moments
    key(key: 'out' | 'stop'): void
  },
): PlaySession {
  const bench = createBench({ project: game.project, commands: {}, readOnly: true })
  const pictures = createPictures(game.read)
  const link = createPlayLink(bench, NO_MARKS, game.saved)
  const session = startPlay({
    ...{ bench, link, newSeed, key: game.key },
    ...(game.moments ? { moments: game.moments } : {}),
    blob: (asset) => pictures.blob(asset),
    open: (told) => createFrameHost(place, told),
  })
  return {
    ...session,
    stop() {
      session.stop()
      link.dispose()
      pictures.destroy()
    },
  }
}
