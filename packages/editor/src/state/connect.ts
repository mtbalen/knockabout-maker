import type { ProjectSession } from '@knockabout/store'
import type { ProjectState } from './api.ts'

/**
 * Joins the open project to its place in the browser: each commit is autosaved, and editing stops when another tab
 * takes over. Gives a function that parts them. Before Play, still await `session.flush()`.
 */
export function connect(
  project: ProjectState,
  session: Pick<ProjectSession, 'get' | 'subscribe' | 'changed'>,
): () => void {
  const look = () => project.setReadOnly(session.get().mode !== 'editing')
  look()
  const parts = [session.subscribe(look), project.onCommit((commit) => session.changed(commit.project))]
  return () => {
    for (const part of parts) part()
  }
}
