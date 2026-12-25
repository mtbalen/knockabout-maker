// Local addresses after the #: spec 04 section 2. `#/p_abc/s_def/stage`
import { isId, type ProjectId, type SceneId } from '@knockabout/model'
import type { ViewState } from '../state/index.ts'

export type Route =
  { at: 'home' } | { at: 'bench'; project: ProjectId; scene?: SceneId; panes?: ViewState['panes'] }
const PANES = ['stage', 'both', 'rulebook'] as const

/** Anything we cannot read is Home. */
export function readRoute(hash: string): Route {
  const [project = '', scene = '', panes = ''] = hash.replace(/^#?\/?/, '').split('/')
  if (!isId(project, 'project')) return { at: 'home' }
  const shown = PANES.find((each) => each === panes)
  return {
    at: 'bench',
    project,
    ...(isId(scene, 'scene') ? { scene } : {}),
    ...(shown ? { panes: shown } : {}),
  }
}
export function writeRoute(route: Route): string {
  if (route.at === 'home') return '#/'
  const parts = [route.project, route.scene, route.scene && route.panes].filter(Boolean)
  return `#/${parts.join('/')}`
}
