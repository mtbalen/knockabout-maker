// Type any command, Thing or scene: spec 04 section 2. It also lists the keys of the pane it was opened from.

import type { Id, Thing } from '@knockabout/model'
import { useContext } from 'react'
import { Autocomplete, Menu, MenuItem, useFilter } from 'react-aria-components'
import { Dialog, Keys, type Pane, Portrait, Search, ShortcutContext, useBench } from './ui/index.ts'

interface Found {
  id: string
  words: string
  about: string
  keys?: string
  thing?: Thing
  run(): void
}
export function Finder(props: {
  pane: Pane | null
  places: readonly Omit<Found, 'id'>[]
  onClose(): void
  onValue(id: Id): void
}) {
  const { pane, places, onClose, onValue } = props
  const { bench, goTo, focusPane } = useBench()
  const registry = useContext(ShortcutContext)
  const { contains } = useFilter({ sensitivity: 'base' })
  const { project } = bench.project.get()
  const now = { project, view: bench.view.get() }
  const list: Omit<Found, 'id'>[] = []
  const seen = new Set<string>()
  for (const { keys, words, run } of registry?.forPane(pane) ?? []) {
    if (seen.has(words)) continue
    seen.add(words)
    // The key press is over, so what it does gets one that says nothing.
    list.push({ words, keys, about: '', run: () => void run(new KeyboardEvent('keydown')) })
  }
  for (const command of bench.commands.all()) {
    const args = command.finder?.args(now)
    if (command.finder && args !== null && !seen.has(command.finder.words))
      list.push({ words: command.finder.words, about: '', run: () => void bench.project.run(command, args) })
  }
  list.push(...places)
  for (const thing of project.things)
    list.push({
      ...{ words: thing.name, about: 'Thing', thing },
      run: () => {
        goTo({ selection: { kind: 'things', ids: [thing.id] } })
        focusPane('details')
      },
    })
  const here = project.scenes.find(({ id }) => id === now.view.scene)
  for (const { id, name } of [...project.values, ...(here?.values ?? [])])
    list.push({ words: name, about: 'Value', run: () => onValue(id) })
  for (const scene of project.scenes)
    list.push({
      words: scene.name,
      about: 'Scene',
      run: () => goTo({ scene: scene.id, selection: { kind: 'nothing' } }),
    })
  // Everyone knows what the arrows do, so they come last.
  const isArrow = ({ keys = '' }: { keys?: string }) =>
    /(up|down|left|right)$/.test(keys) && !keys.startsWith('page')
  list.sort((a, b) => Number(isArrow(a)) - Number(isArrow(b)))
  const items = list.map((each, i) => ({ ...each, id: String(i) }))
  return (
    <Dialog title="Finder" isOpen onClose={onClose}>
      <div className="finder">
        <Autocomplete filter={contains}>
          <Search
            label="Type what you want to do, or a name"
            value={undefined as never}
            onChange={() => {}}
            autoFocus
          />
          <Menu
            className="list"
            aria-label="Found"
            items={items}
            renderEmptyState={() => <p className="none">Nothing is called that.</p>}
          >
            {({ id, words, about, keys, thing, run }) => (
              <MenuItem
                id={id}
                className="item"
                textValue={`${words} ${about}`}
                onAction={() => {
                  onClose()
                  // After the dialog has given focus back.
                  setTimeout(run, 0)
                }}
              >
                {thing && <Portrait thing={thing} />}
                <span>{words}</span>
                {about && <span className="quiet small">{about}</span>}
                {keys && <Keys keys={keys} />}
              </MenuItem>
            )}
          </Menu>
        </Autocomplete>
      </div>
    </Dialog>
  )
}
