// Play: spec 04 section 5. The shell makes one link for each open project, `createPlayLink(bench, createMarks(…))`.
// It gives `link` to <Play>, in place of the Stage, and `link.rulebook` to the Rulebook.
export { playAlone } from './alone.ts'
export { createPlayLink, type Marks, type PlayLink, type SavedGames } from './link.ts'
export { Play, type PlayProps, type Still } from './play.tsx'
export type { PlaySession } from './session.ts'
