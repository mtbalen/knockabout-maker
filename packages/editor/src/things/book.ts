// Where the rules go that come with a Thing.
import type { ProjectDoc } from '@knockabout/model'
import type { Draft } from 'immer'

/** The rules are where they are seen at once, unless the Thing may walk in several scenes. */
export const bookFor = (project: Draft<ProjectDoc>): Draft<ProjectDoc['sharedRules']> => {
  const [scene, second] = project.scenes
  return !scene || second ? project.sharedRules : scene.rules
}
