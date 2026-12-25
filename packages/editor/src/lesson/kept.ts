// The game that the lesson is about, and how far it is. In this browser, because a lesson goes on tomorrow too; what is
// done is read from the game itself, all but having played it.
import { createLocal } from '../shell/ui/local.ts'

export interface Lesson {
  project: string | null
  open: boolean
  folded: boolean
  /** Its last step, which no game can tell. */
  played: boolean
}
const KEY = 'knockabout-lesson'
const NONE: Lesson = { project: null, open: false, folded: false, played: false }
export function readLesson(words: string | null): Lesson {
  try {
    const { project, open, folded, played } = JSON.parse(words ?? '{}') as Partial<Lesson>
    if (typeof project !== 'string') return NONE
    return { project, open: open === true, folded: folded === true, played: played === true }
  } catch {
    return NONE
  }
}
const stored = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
export const lesson = createLocal<Lesson>(readLesson(stored()))
lesson.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(lesson.get()))
  } catch {
    // It holds until the page closes.
  }
})
export const beginLesson = (project: string) =>
  lesson.set({ project, open: true, folded: false, played: false })
export const openLesson = () => lesson.set({ open: true, folded: false })
/** Whether this game is the one of the lesson. */
export const isLesson = (project: string) => lesson.get().project === project
/** The game to go on with, unless the lesson was finished, or the game is gone. */
export const unfinished = (
  projects: readonly { id: string }[],
  { project, played }: Lesson,
): string | null => (!played && projects.some(({ id }) => id === project) ? project : null)
