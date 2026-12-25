// What the player may press, for the menu.
import type { ProjectDoc } from '@knockabout/model'
import { controlsUsed } from '@knockabout/runtime'

const WORDS: Readonly<Record<string, string>> = {
  ...{ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' },
  ...{
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
  },
}
const wordOf = (code: string) => WORDS[code] ?? code.replace(/^(Key|Digit)/, '')

/** Only controls that some scene uses, and have a key. */
export function keyList(project: ProjectDoc): { name: string; keys: string[] }[] {
  const used = new Set(project.scenes.flatMap(({ id }) => controlsUsed(project, id)))
  const two = project.controls.some(({ id, player }) => player === 2 && used.has(id))
  return project.controls
    .filter(({ id, keys }) => used.has(id) && keys.length > 0)
    .map(({ name, player, keys }) => ({
      name: two ? `Player ${player}: ${name}` : name,
      keys: keys.map(wordOf),
    }))
}
