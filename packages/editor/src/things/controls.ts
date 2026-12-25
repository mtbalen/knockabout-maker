// The controls a new game starts with: spec 03 section 8. A trait that listens to a player needs them to be there.
import { type Control, newId, type ProjectDoc, TRAITS, type TraitType } from '@knockabout/model'

type Role = NonNullable<Control['role']>
const PADS: Record<Role, string[]> = {
  left: ['dpadLeft', 'leftStickLeft'],
  right: ['dpadRight', 'leftStickRight'],
  up: ['dpadUp', 'leftStickUp'],
  down: ['dpadDown', 'leftStickDown'],
  action1: ['south'],
  action2: ['west'],
  pause: ['start'],
}
const NAMES: Record<Role, string> = {
  ...{ left: 'Left', right: 'Right', up: 'Up', down: 'Down' },
  ...{ action1: 'Action 1', action2: 'Action 2', pause: 'Pause' },
}
const KEYS: Record<1 | 2, Record<Role, string[]>> = {
  1: {
    ...{ left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] },
    ...{ up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'] },
    ...{
      action1: ['Space', 'KeyZ'],
      action2: ['KeyX', 'ShiftLeft', 'ShiftRight'],
      pause: ['Escape', 'KeyP'],
    },
  },
  2: {
    ...{ left: ['KeyJ'], right: ['KeyL'], up: ['KeyI'], down: ['KeyK'] },
    ...{ action1: ['KeyO'], action2: ['KeyU'], pause: [] },
  },
}
const ROLES = Object.keys(NAMES) as Role[]

/** What this player has no control for yet. */
export function missingControls(project: ProjectDoc, player: 1 | 2, random: () => number): Control[] {
  const has = new Set(project.controls.filter((each) => each.player === player).map(({ role }) => role))
  return ROLES.filter((role) => !has.has(role) && !(player === 2 && role === 'pause')).map((role) => ({
    id: newId('control', random),
    name: player === 1 ? NAMES[role] : `${NAMES[role]} (player 2)`,
    player,
    role,
    keys: [...KEYS[player][role]],
    gamepad: [...PADS[role]],
  }))
}
/** The controls that a trait needs, and the project lacks, once a setting reads `controlledBy`. */
export function controlsFor(
  project: ProjectDoc,
  type: TraitType,
  by: unknown,
  random: () => number,
): Control[] {
  const listens = by ?? TRAITS[type].settings.controlledBy?.default
  if (listens !== 'player1' && listens !== 'player2') return []
  return missingControls(project, listens === 'player1' ? 1 : 2, random)
}
