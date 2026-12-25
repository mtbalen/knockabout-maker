// The table of spec 03 section 6, "Combining". This file must stay pure: it may import from @knockabout/model only,
// because sim/core uses it while making a Copy.
import { type SceneView, TRAITS, type TraitAttachment, type TraitType } from '@knockabout/model'

export interface TraitProblem {
  /** The trait that must stay off: the later of the two. */
  trait: TraitType
  with: TraitType | null
  /**
   * A key for the editor's words: 'contradictory', 'pushesUnclear', 'viewEdge', 'oneMover', 'ledgeStaysPut',
   * 'wrapsUnclear' or 'dragUnclear'.
   */
  reason: string
}
type Attached = Pick<TraitAttachment, 'type' | 'on' | 'settings'>

/** Pairs that never work together, in either order. Movers with movers are not here: that is one rule for all. */
const REFUSED: readonly (readonly [TraitType, TraitType, string])[] = [
  ['solid', 'oneWayLedge', 'contradictory'],
  ['solid', 'platformWalker', 'pushesUnclear'],
  ['solid', 'bouncer', 'pushesUnclear'],
  ['solid', 'chaser', 'pushesUnclear'],
  ['solid', 'projectile', 'pushesUnclear'],
  ['solid', 'car', 'pushesUnclear'],
  ['oneWayLedge', 'platformWalker', 'pushesUnclear'],
  ['oneWayLedge', 'bouncer', 'pushesUnclear'],
  ['oneWayLedge', 'chaser', 'pushesUnclear'],
  ['oneWayLedge', 'projectile', 'pushesUnclear'],
  ['oneWayLedge', 'car', 'pushesUnclear'],
  ['oneWayLedge', 'topDownMover', 'ledgeStaysPut'],
  ['oneWayLedge', 'draggable', 'ledgeStaysPut'],
  ['screenWrap', 'solid', 'wrapsUnclear'],
  ['screenWrap', 'oneWayLedge', 'wrapsUnclear'],
  ['screenWrap', 'pathFollower', 'wrapsUnclear'],
  ['projectile', 'draggable', 'dragUnclear'],
]
function clash(a: TraitType, b: TraitType): string | null {
  if (TRAITS[a].mover && TRAITS[b].mover) return 'oneMover'
  return REFUSED.find(([one, two]) => (one === a && two === b) || (one === b && two === a))?.[2] ?? null
}

/** Judges the traits that are on. Resting ones are never a problem. Also for the editor, before a trait is added. */
export function checkTraits(traits: readonly Attached[], view: SceneView): TraitProblem[] {
  const problems: TraitProblem[] = []
  // A trait that has been refused is off, so it cannot be the reason for refusing another.
  const working: TraitType[] = []
  for (const { type, on, settings } of traits) {
    if (!on || !Object.hasOwn(TRAITS, type) || !TRAITS[type].views.includes(view.kind)) continue
    let problem: TraitProblem | null = null
    for (const other of working) {
      const reason = clash(other, type)
      if (reason && !problem) problem = { trait: type, with: other, reason }
    }
    if (!problem && type === 'screenWrap' && view.kind === 'isometric' && settings.edge === 'view') {
      problem = { trait: type, with: null, reason: 'viewEdge' }
    }
    if (problem) problems.push(problem)
    else working.push(type)
  }
  return problems
}
