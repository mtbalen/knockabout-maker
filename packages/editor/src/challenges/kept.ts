// Which of the games in this browser came with something to try, and what was there at the start. In this browser, as the
// first lesson is. The words are kept too, so a new release changes nothing under somebody's hands.
import type { ProjectDoc } from '@knockabout/model'
import { createLocal } from '../shell/ui/local.ts'
import { begun, type Kept } from './checks.ts'
import { CHALLENGES } from './texts.ts'

export interface Game {
  project: string
  list: readonly Kept[]
  open: boolean
  folded: boolean
}
const KEY = 'knockabout-challenges'
/** Older ones are forgotten. */
const MOST = 20
export function readGames(words: string | null): readonly Game[] {
  try {
    const all = JSON.parse(words ?? '[]') as Game[]
    return all.filter(
      ({ project, list }) =>
        typeof project === 'string' &&
        Array.isArray(list) &&
        list.every((each) => typeof each?.words === 'string'),
    )
  } catch {
    return []
  }
}
const stored = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
export const games = createLocal<{ all: readonly Game[] }>({ all: readGames(stored()) })
games.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(games.get().all))
  } catch {
    // It holds until the page closes.
  }
})
/** A sample has been opened as a game. */
export function beginChallenges(project: ProjectDoc, sample: string, texts = CHALLENGES) {
  const list = begun(project, texts[sample] ?? [])
  if (list.length === 0) return
  const game: Game = { project: project.id, list, open: true, folded: false }
  games.set({ all: [game, ...games.get().all.filter((each) => each.project !== project.id)].slice(0, MOST) })
}
export const changeGame = (project: string, set: Partial<Pick<Game, 'open' | 'folded'>>) =>
  games.set({ all: games.get().all.map((each) => (each.project === project ? { ...each, ...set } : each)) })
export const hasChallenges = (project: string) => games.get().all.some((each) => each.project === project)
