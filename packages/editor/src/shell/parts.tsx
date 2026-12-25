// The places for the folders that other builders make. Swap each stand-in for the real part here, and nowhere else.
//
//   rulebook   RULEBOOK_COMMANDS and <Rulebook extra>; `extra` goes at the end of its header
//   play       <Play onStop extra link still>, in place of the Stage. Await `session.flush()` first; the shell does
//   sounds     SOUNDS_COMMANDS, <SoundsSheet onClose>, and useBringSound() for the Rulebook's juice
//   looks      <LookEditor id onDone>, in place of the Stage while a Look is selected
//   share      SHARE_COMMANDS and <Share onClose onSaveFile>, a sheet over the bench
import type { ComponentType, ReactNode } from 'react'
import { LookEditor } from '../looks/index.ts'
import { Play, type PlayLink, type Still } from '../play/index.ts'
import { Rulebook, type RulebookProps } from '../rulebook/index.ts'
import { Share } from '../share/index.ts'

export { drawingsKept, LOOK_COMMANDS } from '../looks/index.ts'
export { RULEBOOK_COMMANDS } from '../rulebook/index.ts'
export { SHARE_COMMANDS } from '../share/index.ts'
export { SOUNDS_COMMANDS } from '../sounds/index.ts'

export interface Parts {
  Rulebook: ComponentType<RulebookProps>
  Play: ComponentType<{ onStop(): void; extra: ReactNode; link: PlayLink; still?: Still | undefined }>
  Share: ComponentType<{ onClose(): void; onSaveFile(): void }>
  /** Null: not built yet. Nothing in the bench may point to it. */
  LookEditor: ComponentType<{ id: string; onDone(): void }> | null
}
export const parts: Parts = {
  Rulebook,
  Play,
  Share,
  LookEditor,
}
