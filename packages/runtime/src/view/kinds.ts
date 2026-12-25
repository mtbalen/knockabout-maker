import type { SceneView } from '@knockabout/model'
import * as flat from './flat.ts'
import * as isometric from './isometric.ts'

/** The two kinds of view. Both have the same functions. */
export const of = (view: SceneView) => (view.kind === 'flat' ? flat : isometric)
