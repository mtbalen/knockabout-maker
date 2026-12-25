// The Stage's own menu: right click, or Enter on what is selected.
import type { ScreenPoint } from '@knockabout/runtime/view'
import { countOf } from '../shell/ui/count.ts'
import type { MenuEntry, MenuList } from '../shell/ui/index.ts'
import type { Bench } from '../state/index.ts'
import type { Hand } from './hand.ts'
import { copyNames } from './words.ts'

export function stageMenu(hand: Hand, bench: Bench, at: ScreenPoint): MenuList {
  const { project } = bench.project.get()
  const scene = hand.scene()
  const chosen = new Set(hand.selectedIds())
  const copies = scene.copies.filter(({ id }) => chosen.has(id))
  const names = copyNames(project, scene)
  const pile = hand.copiesAt(at)
  const act = (id: string, words: string, run: () => void, keys?: string): MenuEntry => ({
    ...{ id, words, run },
    ...(keys ? { keys } : {}),
  })
  const kinds = [...new Set(copies.map(({ thing }) => thing))]
  const only = kinds.length === 1 ? project.things.find(({ id }) => id === kinds[0]) : undefined
  const every = only && scene.copies.filter(({ thing }) => thing === only.id).length
  const plural = only && countOf(2, only).slice(2)
  const list: (MenuEntry | 'line' | { heading: string; entries: MenuEntry[] })[] = []
  if (pile.length > 1)
    list.push({
      heading: 'Here, front to back',
      entries: pile.map((copy) => ({
        ...act(`at ${copy.id}`, names.get(copy.id) ?? '', () => hand.choose(copy)),
        isChosen: chosen.has(copy.id),
      })),
    })
  if (copies.length > 0) {
    if (pile.length > 1) list.push('line')
    list.push(
      act('pick', 'Pick up', () => hand.pickUp()),
      ...(scene.view.kind === 'isometric' ? [act('top', 'Put on top', () => hand.putOnTop())] : []),
      ...(copies.length === 1
        ? [
            act('path', hand.paths.open() ? 'Go on drawing its path' : 'Draw a path', () =>
              hand.paths.start(),
            ),
          ]
        : []),
      act('duplicate', 'Duplicate', () => hand.duplicate(), 'shift+d'),
      act('copy', 'Copy', () => hand.copy(), 'mod+c'),
      act('cut', 'Cut', () => hand.cut(), 'mod+x'),
    )
  }
  list.push(act('paste', 'Paste', () => hand.paste(), 'mod+v'))
  if (only && every && every > copies.length)
    list.push(act('every', `Select all ${plural} (${every})`, () => hand.selectEvery(only.id)))
  if (scene.copies.length > 0) list.push(act('all', 'Select everything', () => hand.selectAll(), 'mod+a'))
  if (copies.length > 0)
    list.push('line', { ...act('delete', 'Delete', () => hand.remove(), 'delete'), bad: true })
  return list
}
