// The Things strip, and its full list: spec 04 section 2.
import { type Group, newId, type ProjectDoc, type Thing } from '@knockabout/model'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Check,
  countOf,
  DoneField,
  Icon,
  IconButton,
  MenuButton,
  type MenuList,
  Portrait,
  Search,
  type Typing,
  useBench,
  useProject,
  useShortcuts,
  useView,
} from '../shell/ui/index.ts'
import { twinOf } from './apart.ts'
import { addGroup, addThing, changeGroup, deleteGroup, deleteThing, moveThing } from './commands.ts'
import { startDragging } from './dragging.ts'
import { chance, freeName } from './make.ts'
import { NewThing } from './new-thing.tsx'
import { rulesAbout } from './rules-about.ts'
import './things.css'

/** Uses of a Thing, for "Crab is in 3 scenes and 9 rules". */
export function usesOf(project: ProjectDoc, id: string) {
  const scenes = project.scenes.filter(({ copies }) => copies.some(({ thing }) => thing === id)).length
  const copies = project.scenes.reduce(
    (sum, scene) => sum + scene.copies.filter(({ thing }) => thing === id).length,
    0,
  )
  return { scenes, copies }
}
export function useThingActions() {
  const { bench, tell, announce } = useBench()
  const select = (id: string) => bench.view.set({ selection: { kind: 'things', ids: [id] } })
  return {
    select,
    remove(id: string) {
      const { project } = bench.project.get()
      const thing = project.things.find((each) => each.id === id)
      if (!thing) return
      const { scenes } = usesOf(project, id)
      if (bench.project.run(deleteThing, { id }) !== 'changed') return
      // Those that are left: its walk has gone with it.
      const rules = rulesAbout(bench.project.get().project, id)
      const where = [
        scenes > 0 && `${scenes} ${scenes === 1 ? 'scene' : 'scenes'}`,
        rules > 0 && `${rules} ${rules === 1 ? 'rule' : 'rules'}`,
      ]
        .filter(Boolean)
        .join(' and ')
      const after = rules > 0 ? ` ${rules === 1 ? 'That rule is' : 'Those rules are'} now unfinished.` : ''
      tell(where ? `${thing.name} is deleted. It was in ${where}.${after}` : `${thing.name} is deleted.`, {
        actions: [{ words: 'Undo', run: () => bench.project.undo() }],
      })
    },
    duplicate(id: string) {
      const { project } = bench.project.get()
      const thing = project.things.find((each) => each.id === id)
      if (!thing) return
      const { twin } = twinOf(project, thing)
      bench.project.run(addThing, { thing: twin })
      select(twin.id)
    },
    move(id: string, way: 1 | -1) {
      const { things } = bench.project.get().project
      const to = things.findIndex((each) => each.id === id) + way
      if (to < 0 || to >= things.length) return
      bench.project.run(moveThing, { id, to })
      announce(`${things.find((each) => each.id === id)?.name}, now ${to + 1} of ${things.length}`)
    },
  }
}

function useThingKeys(openNew: () => void) {
  const { bench } = useBench()
  const act = useThingActions()
  const one = (run: (id: string) => void) => () => {
    const { selection } = bench.view.get()
    if (selection.kind !== 'things' || !selection.ids[0]) return false
    run(selection.ids[0])
    return true
  }
  useShortcuts('things', [
    { keys: 'n', words: 'New Thing', run: openNew },
    { keys: 'shift+d', words: 'Duplicate', run: one(act.duplicate) },
    { keys: 'delete', words: 'Delete', run: one(act.remove) },
    { keys: 'alt+up', words: 'Move up the list', run: one((id) => act.move(id, -1)) },
    { keys: 'alt+down', words: 'Move down the list', run: one((id) => act.move(id, 1)) },
    {
      ...{ keys: 'esc', words: 'Choose nothing' },
      run: () => {
        if (bench.view.get().selection.kind === 'nothing') return false
        bench.view.set({ selection: { kind: 'nothing' } })
        return true
      },
    },
  ])
}

/** Arrows go up and down a list of buttons, and one of them is in the Tab order. */
function useArrows() {
  return (event: KeyboardEvent<HTMLElement>) => {
    const way = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key]
    if (way === undefined || event.altKey) return
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-thing]')]
    const now = all.indexOf(document.activeElement as HTMLElement)
    if (now < 0) return
    event.preventDefault()
    event.stopPropagation()
    all[Math.min(all.length - 1, Math.max(0, now + way))]?.focus()
  }
}

export function ThingsPane() {
  const things = useProject(({ project }) => project.things)
  const selection = useView((view) => view.selection)
  const docked = useView((view) => view.thingsOpen)
  const [open, setOpen] = useState(false)
  const strip = useRef<HTMLElement>(null)
  const all = useRef<HTMLButtonElement>(null)
  const arrows = useArrows()
  const act = useThingActions()
  useThingKeys(() => strip.current?.querySelector<HTMLElement>('.new-thing')?.click())
  const chosen = selection.kind === 'things' ? selection.ids : []
  const inUse = useChosenThings()
  const tabStop = things.find(({ id }) => chosen.includes(id))?.id ?? things[0]?.id
  if (docked) return <ThingsList docked onClose={() => {}} paneRef={strip} />
  return (
    <>
      <nav className="things" data-pane="things" aria-label="Things" ref={strip}>
        <h2>Things</h2>
        <ul onKeyDown={arrows}>
          {things.map((thing) => (
            <li key={thing.id}>
              <button
                type="button"
                data-thing={thing.id}
                tabIndex={thing.id === tabStop ? 0 : -1}
                aria-pressed={chosen.includes(thing.id)}
                className={inUse.has(thing.id) ? 'in-use' : ''}
                title={thing.name}
                onPointerDown={(event) => {
                  if (event.button === 0) startDragging(thing, event)
                }}
                onClick={() => act.select(thing.id)}
              >
                <Portrait thing={thing} size={38} />
                <span>{thing.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {things.length === 0 && <p className="quiet none">Nothing yet</p>}
        <button type="button" ref={all} className="all" onClick={() => setOpen(true)}>
          All {things.length}
        </button>
        <NewThing />
      </nav>
      {open && (
        <ThingsList
          onClose={() => {
            setOpen(false)
            all.current?.focus()
          }}
        />
      )}
    </>
  )
}
/** The Things of the selected Copies: they get a mark in the strip. */
function useChosenThings(): ReadonlySet<string> {
  const selection = useView((view) => view.selection)
  const project = useProject((now) => now.project)
  return useMemo(() => {
    if (selection.kind !== 'copies') return new Set()
    const wanted = new Set(selection.ids)
    const scene = project.scenes.find(({ id }) => id === selection.scene)
    return new Set(scene?.copies.filter(({ id }) => wanted.has(id)).map(({ thing }) => thing))
  }, [selection, project])
}

function ThingsList(props: {
  docked?: boolean
  onClose(): void
  paneRef?: React.RefObject<HTMLElement | null>
}) {
  const { docked = false, onClose, paneRef } = props
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const selection = useView((view) => view.selection)
  const scene = useView((view) => view.scene)
  const [search, setSearch] = useState('')
  const box = useRef<HTMLElement>(null)
  const arrows = useArrows()
  const act = useThingActions()
  useEffect(() => {
    if (!docked) box.current?.querySelector('input')?.focus()
  }, [docked])
  useShortcuts('things', [
    { keys: 'f', words: 'Search Things', run: () => box.current?.querySelector('input')?.focus() },
    {
      ...{ keys: 'esc', words: 'Close the list' },
      run: () => {
        if (docked) return false
        onClose()
        return true
      },
    },
  ])
  const wanted = search.trim().toLowerCase()
  const things = project.things.filter(({ name }) => name.toLowerCase().includes(wanted))
  const chosen = selection.kind === 'things' ? selection.ids : []
  const counts = new Map<string, number>()
  for (const { thing } of project.scenes.find(({ id }) => id === scene)?.copies ?? [])
    counts.set(thing, (counts.get(thing) ?? 0) + 1)
  const tabStop = things.find(({ id }) => chosen.includes(id))?.id ?? things[0]?.id
  const newGroup = () => {
    const group: Group = {
      ...{ id: newId('group', chance), name: freeName(project.groups, 'Group') },
      ...{ things: [...chosen], values: [] },
    }
    bench.project.run(addGroup, { group })
    bench.view.set({ selection: { kind: 'groups', ids: [group.id] } })
  }
  const menu = (thing: Thing): MenuList => [
    { id: 'duplicate', words: 'Duplicate', keys: 'shift+d', run: () => act.duplicate(thing.id) },
    { id: 'up', words: 'Move up', keys: 'alt+up', run: () => act.move(thing.id, -1) },
    { id: 'down', words: 'Move down', keys: 'alt+down', run: () => act.move(thing.id, 1) },
    'line',
    { id: 'delete', words: 'Delete', keys: 'delete', bad: true, run: () => act.remove(thing.id) },
  ]
  return (
    <nav
      className={`things-list${docked ? ' docked' : ''}`}
      data-pane="things"
      aria-label="All Things"
      ref={(element) => {
        box.current = element
        if (paneRef) paneRef.current = element
      }}
    >
      <header className="pane-head">
        <h2>Things</h2>
        <span className="push" />
        <Check
          isSelected={docked}
          onChange={(keep) => {
            bench.view.set({ thingsOpen: keep })
            if (keep) onClose()
          }}
        >
          Keep open
        </Check>
        {!docked && (
          <IconButton small look="bare" icon="close" name="Close the list" keys="esc" onPress={onClose} />
        )}
      </header>
      <div className="find">
        <Search label="Find a Thing" value={search} onChange={setSearch} />
      </div>
      <div className="rows">
        <ul onKeyDown={arrows}>
          {things.map((thing) => (
            <li key={thing.id}>
              <button
                type="button"
                data-thing={thing.id}
                tabIndex={thing.id === tabStop ? 0 : -1}
                aria-pressed={chosen.includes(thing.id)}
                onPointerDown={(event) => {
                  if (event.button === 0) startDragging(thing, event)
                }}
                onClick={() => act.select(thing.id)}
              >
                <Portrait thing={thing} size={28} />
                <span>{thing.name}</span>
                <span className="n">
                  {counts.get(thing.id) ?? 0}
                  <span className="unseen"> in this scene</span>
                </span>
              </button>
              <MenuButton small look="bare" label={`Menu of ${thing.name}`} list={menu(thing)} />
            </li>
          ))}
        </ul>
        {things.length === 0 && (
          <p className="quiet none">{wanted ? 'No Thing has that name.' : 'Nothing yet. Press New.'}</p>
        )}
        <h3>Groups</h3>
        <ul>
          {project.groups.map((group) => (
            <li key={group.id}>
              <button
                type="button"
                aria-pressed={selection.kind === 'groups' && selection.ids.includes(group.id)}
                onClick={() => bench.view.set({ selection: { kind: 'groups', ids: [group.id] } })}
              >
                <span>{group.name}</span>
                <span className="n">{group.things.length}</span>
              </button>
            </li>
          ))}
        </ul>
        {project.groups.length === 0 && (
          <p className="quiet none small">A Group lets one rule speak of several Things.</p>
        )}
      </div>
      <footer>
        <NewThing wide />
        <Button onPress={newGroup}>
          <Icon name="plus" /> Group
        </Button>
      </footer>
    </nav>
  )
}

/** Details of a Group: its name and members. */
export function GroupDetails({ group }: { group: Group }) {
  const { bench, tell } = useBench()
  const things = useProject(({ project }) => project.things)
  const members = things.filter(({ id }) => group.things.includes(id))
  const change = (set: Partial<Pick<Group, 'name' | 'things'>>, typing?: Typing) =>
    bench.project.run(changeGroup, { id: group.id, set }, typing)
  return (
    <div className="columns">
      <section>
        <h3>This Group</h3>
        <DoneField
          label="Name"
          isName
          value={group.name}
          onChange={(name, typing) => change({ name }, typing)}
        />
        <p className="quiet small">
          {members.length === 0
            ? 'It is empty.'
            : members.map((thing) => countOf(2, thing).slice(2)).join(', ')}
        </p>
        <Button
          small
          look="bad"
          onPress={() => {
            bench.project.run(deleteGroup, { id: group.id })
            tell(`${group.name} is deleted. Its Things are still here.`, {
              actions: [{ words: 'Undo', run: () => bench.project.undo() }],
            })
          }}
        >
          Delete this Group
        </Button>
      </section>
      <section className="wide">
        <h3>Who is in it</h3>
        <div className="members">
          {things.map((thing) => (
            <Check
              key={thing.id}
              isSelected={group.things.includes(thing.id)}
              onChange={(on) =>
                change({
                  things: on ? [...group.things, thing.id] : group.things.filter((id) => id !== thing.id),
                })
              }
            >
              <Portrait thing={thing} /> {thing.name}
            </Check>
          ))}
        </div>
      </section>
    </div>
  )
}
