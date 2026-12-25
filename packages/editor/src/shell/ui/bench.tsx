// What a pane reads and says. The shell wraps the bench in <BenchProvider>; every pane uses the hooks.
import type { ProjectSession } from '@knockabout/store'
import { createContext, type ReactNode, useCallback, useContext, useSyncExternalStore } from 'react'
import type { Bench, Place, ProjectSnapshot, ViewState } from '../../state/index.ts'
import type { Pictures } from './pictures.ts'

export interface OpenBench {
  bench: Bench
  /** Where it is stored. Null in a pane's own tests. */
  session: ProjectSession | null
  pictures: Pictures
  /** Says something to a screen reader, politely. "Crab 3, X 212, Y 96". */
  announce(words: string): void
  /** Shows a strip under the top bar, and reads it out. It goes away at the next edit, or after a while. */
  tell(
    words: ReactNode,
    options?: { bad?: boolean; actions?: readonly { words: string; run(): void }[] },
  ): void
  /** Moves the bench to a place: another scene, a selection. */
  goTo(place: Place): void
  /** Moves focus to a pane. */
  focusPane(pane: 'things' | 'stage' | 'details' | 'rulebook' | 'play'): void
}
const Context = createContext<OpenBench | null>(null)
export const BenchProvider = Context.Provider
const Playing = createContext(false)
/** Around what stays in sight while a game runs on the bench. */
export const PlayingProvider = Playing.Provider
export const useIsPlaying = () => useContext(Playing)

export function useBench(): OpenBench {
  const found = useContext(Context)
  if (!found) throw new Error('This belongs inside <BenchProvider>')
  return found
}
/**
 * Part of the project's snapshot. The component is drawn again only when `select` gives another object, so select the
 * smallest part, and never make a new object or list in it: `useProject((now) => now.project.things)`.
 */
export function useProject<T>(select: (now: ProjectSnapshot) => T): T {
  const { project } = useBench().bench
  return useSyncExternalStore(
    useCallback((changed) => project.subscribe(changed), [project]),
    () => select(project.get()),
  )
}
/** The same, for how the bench looks: `useView((view) => view.selection)`. */
export function useView<T>(select: (view: ViewState) => T): T {
  const { view } = useBench().bench
  return useSyncExternalStore(
    useCallback((changed) => view.subscribe(changed), [view]),
    () => select(view.get()),
  )
}
