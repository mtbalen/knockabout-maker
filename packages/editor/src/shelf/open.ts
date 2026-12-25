// Whether the Shelf is open, and what it was opened for. Any part of the editor may open it.
import type { ThingId } from '@knockabout/model'
import { createLocal } from '../shell/ui/local.ts'

export type Want =
  /** Everything: what is chosen becomes a new Thing, tiles, a backdrop, a sound of the game, or this scene's music. */
  | { for: 'game'; show?: 'pictures' | 'sounds' | 'music' | 'offline'; typed?: string }
  /** Tiles for Paint. */
  | { for: 'tiles' }
  /** One tile, all over this scene. */
  | { for: 'ground' }
  /** What stands behind this scene. */
  | { for: 'backdrop' }
  /** This scene's music. */
  | { for: 'music' }
  /** Another picture for a Thing that is there. */
  | { for: 'picture'; thing: ThingId }

export const shelf = createLocal<{ want: Want | null }>({ want: null })
export const openShelf = (want: Want = { for: 'game' }) => shelf.set({ want })
export const closeShelf = () => shelf.set({ want: null })
