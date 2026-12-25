// The script and the style of an exported game, as text. `gamePartsPlugin()` of `@knockabout/exporter/build` puts the
// real ones in place of this file.
import type { Notice } from './credits.ts'

export interface GameParts {
  script: string
  /** For the policy: `'sha256-…'`. */
  scriptHash: string
  style: string
  styleHash: string
  /** Licences of the programs inside the script. */
  programs: Notice[]
}
const absent = (): never => {
  throw new Error('gamePartsPlugin() is missing from the Vite configuration.')
}
export const PARTS: GameParts = absent()
