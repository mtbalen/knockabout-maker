import type { ProjectDoc } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import type { AnyCommand, Command, Commit, Edits, Selection } from './api.ts'
import { createBench, NOTHING, STEPS_KEPT } from './index.ts'
import {
  deleteCopies,
  deleteRule,
  deleteThing,
  EXAMPLES,
  moveCopies,
  placeCopy,
  putRule,
  renameProject,
  setThing,
} from './testing.ts'

const scene = 's_beach'
const twoRules = () => [
  rule(
    'r_a',
    [when('x_a', 'copy.touches', { a: { ref: 't_crab' }, b: { ref: 't_bubble' } })],
    [act('x_b', 'copy.remove', { who: { ref: 't_crab' } })],
  ),
  rule('r_b', [], []),
]
function start(extra: AnyCommand[] = [], readOnly = false) {
  const opened = beach(twoRules())
  const bench = createBench({
    project: opened,
    commands: { ...EXAMPLES, looks: extra },
    readOnly,
  })
  const { project, view } = bench
  const commits: Commit[] = []
  project.onCommit((commit) => commits.push(commit))
  const doc = () => project.get().project
  const xOf = (id: string) => doc().scenes[0]?.copies.find((copy) => copy.id === id)?.x
  return { bench, project, view, commits, doc, xOf, title: () => doc().title }
}
const text = (project: ProjectDoc) => JSON.stringify(project)
const move = (dx: number, ...ids: string[]) => ({ scene, ids, dx, dy: 0 })

describe('commands', () => {
  it('belong to the folder in their name, and are registered once', () => {
    const { bench } = start()
    const named = (id: string) => ({ ...renameProject, id }) as AnyCommand
    expect(() => bench.commands.register('stage', [named('shell.other')])).toThrow('not a name')
    expect(() => bench.commands.register('stage', [named('stageother')])).toThrow('not a name')
    expect(() => bench.commands.register('stage', [named('stage.new'), named('stage.moveCopies')])).toThrow(
      'Two',
    )
    expect(() => bench.commands.register('stage', [named('stage.new'), named('stage.new')])).toThrow('Two')
    // A refused list leaves nothing behind.
    expect(bench.commands.all().map(({ id }) => id)).toEqual(
      Object.values(EXAMPLES)
        .flat()
        .map(({ id }) => id),
    )
  })
  it('must be registered before they run', () => {
    const { project, commits } = start()
    expect(() => project.run({ ...renameProject }, { title: 'x' })).toThrow('not registered')
    expect(() => project.drag({ ...renameProject })).toThrow('not registered')
    expect(commits).toEqual([])
  })
  it('can be offered by the Finder', () => {
    const { bench, project, view } = start()
    const now = () => ({ project: project.get().project, view: view.get() })
    expect(deleteCopies.finder?.args(now())).toBeNull()
    view.set({ selection: { kind: 'copies', scene, ids: ['c_1'] } })
    expect(deleteCopies.finder?.args(now())).toEqual({ scene, ids: ['c_1'] })
    expect(bench.commands.all().filter(({ finder }) => finder)).toEqual([deleteCopies])
  })
  it('that would leave a project nobody could open are refused, and change nothing', () => {
    const bad = (id: string, run: (project: ProjectDoc) => unknown) =>
      ({ id: `looks.${id}`, label: () => id, run }) as Command<null>
    const shape = bad('shape', (project) => ({ ...project, title: 7 }))
    const newId = bad('newId', (project) => ({ ...project, id: 'p_other' }))
    const inPlace = bad('inPlace', (project) => Object.assign(project, { title: 'x' }))
    const throws = bad('throws', () => {
      throw new Error('oh')
    })
    const { project, commits } = start([shape, newId, inPlace, throws])
    project.run(renameProject, { title: 'Kept' })
    project.undo()
    const before = project.get()
    for (const command of [shape, newId, inPlace, throws]) {
      expect(() => project.run(command, null)).toThrow()
      const drag = project.drag(command)
      expect(() => {
        drag.preview(null)
        drag.commit()
      }).toThrow()
      drag.cancel()
    }
    expect(project.get()).toEqual({ ...before })
    expect(project.get().committed).toBe(before.committed)
    expect(project.get().redo).toBe('call the project Kept')
    expect(commits).toHaveLength(2)
  })
  it('have their numbers put right, and share what did not change', () => {
    const { project, xOf, doc } = start()
    const { things } = doc()
    expect(project.run(moveCopies, move(5_000_000, 'c_1'))).toBe('changed')
    expect(xOf('c_1')).toBe(1_000_000)
    expect(doc().things).toBe(things)
    // Pushing at the edge does nothing more.
    expect(project.run(moveCopies, move(5, 'c_1'))).toBe('unchanged')
    project.undo()
    expect(xOf('c_1')).toBe(40)
    expect(project.undo()).toBeNull()
  })
  it('keep the rest of the project as the same objects', () => {
    const { project, doc } = start()
    const before = doc()
    project.run(moveCopies, move(5, 'c_1'))
    expect(doc()).not.toBe(before)
    expect(doc().scenes[0]?.copies[1]).not.toBe(before.scenes[0]?.copies[1])
    expect(doc().scenes[0]?.copies[2]).toBe(before.scenes[0]?.copies[2])
    expect(doc().scenes[0]?.rules).toBe(before.scenes[0]?.rules)
    expect(doc().things).toBe(before.things)
  })
  it('that make no difference leave no step, and keep what can be redone', () => {
    const { project, commits } = start()
    project.run(renameProject, { title: 'A' })
    project.undo()
    expect(project.run(renameProject, { title: 'Beach' })).toBe('unchanged')
    expect(project.run(deleteCopies, { scene, ids: ['c_none'] })).toBe('unchanged')
    expect(project.get()).toMatchObject({ undo: null, redo: 'call the project A' })
    expect(commits.map(({ why }) => why)).toEqual(['edit', 'undo'])
  })
})

describe('history', () => {
  it('names each step, goes back and forth, and says where to look', () => {
    const { project, commits, xOf } = start()
    const first = project.get().committed
    project.run(moveCopies, move(8, 'c_1', 'c_2'))
    project.run(setThing, { id: 't_crab', change: { name: 'Pinch' } })
    const last = project.get().committed
    expect(project.steps()).toMatchObject([
      { label: 'move 2 Copies', done: true },
      { label: 'rename Crab to Pinch', done: true },
    ])
    expect(project.get()).toMatchObject({ undo: 'rename Crab to Pinch', redo: null })
    expect(project.undo()).toEqual({})
    const place = { scene, selection: { kind: 'copies', scene, ids: ['c_1', 'c_2'] } }
    expect(project.undo()).toEqual(place)
    expect(project.undo()).toBeNull()
    expect(project.get().committed).toBe(first)
    expect(project.get()).toMatchObject({ undo: null, redo: 'move 2 Copies' })
    expect(project.steps().map(({ done, label }) => [done, label])).toEqual([
      [false, 'move 2 Copies'],
      [false, 'rename Crab to Pinch'],
    ])
    expect(project.redo()).toEqual(place)
    expect(xOf('c_1')).toBe(48)
    project.redo()
    expect(project.redo()).toBeNull()
    expect(project.get().committed).toBe(last)
    expect(commits.map(({ why }) => why)).toEqual(['edit', 'edit', 'undo', 'undo', 'redo', 'redo'])
    expect(commits[2]).toMatchObject({ label: 'rename Crab to Pinch', before: last })
    expect(commits.at(-1)?.project).toBe(last)
  })
  it('forgets what was undone after a new edit', () => {
    const { project } = start()
    project.run(renameProject, { title: 'A' })
    project.undo()
    project.run(renameProject, { title: 'B' })
    expect(project.redo()).toBeNull()
    expect(project.steps().map(({ label }) => label)).toEqual(['call the project B'])
  })
  it(`holds the last ${STEPS_KEPT} steps`, () => {
    const { project, title } = start()
    expect(STEPS_KEPT).toBeGreaterThanOrEqual(200)
    for (let i = 1; i <= STEPS_KEPT + 5; i++) project.run(renameProject, { title: `${i}` })
    expect(project.steps()).toHaveLength(STEPS_KEPT)
    while (project.undo());
    expect(title()).toBe('5')
  })
  it('cannot be changed through a document or the args it was given', () => {
    const { project, doc, xOf } = start()
    const copy = { id: 'c_new', thing: 't_crab', layer: 'l_main', x: 1, y: 1, values: { v_health: 9 } }
    project.run(placeCopy, { scene, copy })
    expect(() => {
      copy.values.v_health = 1
    }).toThrow()
    expect(() => {
      doc().title = 'x'
    }).toThrow()
    expect(() => doc().scenes[0]?.copies.pop()).toThrow()
    // This command does not use Immer.
    project.run(renameProject, { title: 'A' })
    expect(() => {
      doc().title = 'x'
    }).toThrow()
    expect(xOf('c_new')).toBe(1)
  })
})

describe('merging', () => {
  const type = (project: Edits, title: string) => project.run(renameProject, { title }, { merge: 'title' })
  it('makes typing one step, until the field is left', () => {
    const { project, title, commits } = start()
    for (const word of ['T', 'Ti', 'Tide']) type(project, word)
    project.seal()
    for (const word of ['Tide ', 'Tide O']) type(project, word)
    expect(commits).toHaveLength(5)
    expect(project.steps().map(({ label }) => label)).toEqual([
      'call the project Tide',
      'call the project Tide O',
    ])
    project.undo()
    expect(title()).toBe('Tide')
    project.undo()
    expect(title()).toBe('Beach')
    project.redo()
    expect(title()).toBe('Tide')
  })
  it('names the whole step, not its last letter', () => {
    const { project } = start()
    for (const name of ['P', 'Pi', 'Pinch'])
      project.run(setThing, { id: 't_crab', change: { name } }, { merge: 'a' })
    expect(project.get().undo).toBe('rename Crab to Pinch')
  })
  it('stops at another field, another command, an unmerged edit, undo and redo', () => {
    const { project } = start()
    const steps = () => project.steps().length
    type(project, 'A')
    project.run(renameProject, { title: 'B' }, { merge: 'other' })
    expect(steps()).toBe(2)
    project.run(setThing, { id: 't_crab', change: { name: 'C' } }, { merge: 'other' })
    expect(steps()).toBe(3)
    project.run(setThing, { id: 't_crab', change: { name: 'D' } })
    project.run(setThing, { id: 't_crab', change: { name: 'E' } })
    expect(steps()).toBe(5)
    type(project, 'F')
    type(project, 'G')
    project.undo()
    project.redo()
    type(project, 'H')
    expect(steps()).toBe(7)
    project.undo()
    project.undo()
    project.run(setThing, { id: 't_crab', change: { name: 'E2' } })
    expect(steps()).toBe(6)
    project.undo()
    type(project, 'I')
    expect(
      project
        .steps()
        .map(({ label }) => label)
        .at(-1),
    ).toBe('call the project I')
    expect(steps()).toBe(6)
  })
  it('leaves no step if the words end as they began, and then starts afresh', () => {
    const { project, title } = start()
    type(project, 'One')
    project.seal()
    type(project, 'One!')
    expect(type(project, 'One')).toBe('changed')
    expect(project.steps()).toHaveLength(1)
    type(project, 'Two')
    expect(project.steps()).toHaveLength(2)
    project.undo()
    expect(title()).toBe('One')
  })
})

describe('a drag', () => {
  it('previews from where it started, and is one step', () => {
    const { project, xOf, commits } = start()
    const before = project.get().committed
    const drag = project.drag(moveCopies)
    for (const dx of [3, 9, 20]) drag.preview(move(dx, 'c_1'))
    expect(xOf('c_1')).toBe(60)
    expect(project.get()).toMatchObject({ dragging: true, undo: null })
    expect(project.get().committed).toBe(before)
    expect(commits).toEqual([])
    expect(drag.commit()).toBe('changed')
    expect(drag.active).toBe(false)
    expect(xOf('c_1')).toBe(60)
    expect(project.get()).toMatchObject({ dragging: false, undo: 'move Crab' })
    expect(commits).toHaveLength(1)
    drag.preview(move(99, 'c_1'))
    drag.cancel()
    expect(drag.commit()).toBe('unchanged')
    expect(xOf('c_1')).toBe(60)
    project.undo()
    expect(project.get().project).toBe(before)
  })
  it('never merges with the one before', () => {
    const { project } = start()
    for (let i = 0; i < 2; i++) {
      const drag = project.drag(moveCopies)
      drag.preview(move(1, 'c_1'))
      drag.commit()
    }
    expect(project.steps()).toHaveLength(2)
  })
  it('can be cancelled, or end where it began', () => {
    const { project } = start()
    const before = project.get().project
    const drag = project.drag(moveCopies)
    drag.preview(move(3, 'c_1'))
    drag.cancel()
    expect(project.get().project).toBe(before)
    const back = project.drag(moveCopies)
    back.preview(move(3, 'c_1'))
    back.preview(move(0, 'c_1'))
    expect(back.commit()).toBe('unchanged')
    expect(project.drag(moveCopies).commit()).toBe('unchanged')
    expect(project.get()).toMatchObject({ undo: null, dragging: false })
    expect(project.get().project).toBe(before)
  })
  it('is cancelled by Undo, which then undoes nothing else', () => {
    const { project, xOf, title } = start()
    project.run(renameProject, { title: 'A' })
    const drag = project.drag(moveCopies)
    drag.preview(move(3, 'c_1'))
    expect(project.undo()).toBeNull()
    expect(drag.active).toBe(false)
    expect([xOf('c_1'), title()]).toEqual([40, 'A'])
  })
  it('is committed first if something else edits or drags', () => {
    const { project } = start()
    const drag = project.drag(moveCopies)
    drag.preview(move(3, 'c_1'))
    project.run(renameProject, { title: 'A' })
    const other = project.drag(moveCopies)
    other.preview(move(4, 'c_1'))
    const third = project.drag(moveCopies)
    expect([drag.active, other.active, third.active]).toEqual([false, false, true])
    expect(project.steps().map(({ label }) => label)).toEqual([
      'move Crab',
      'call the project A',
      'move Crab',
    ])
  })
})

describe('an open step', () => {
  const half = (gaps: number) =>
    rule(
      'r_new',
      [],
      Array.from({ length: gaps }, (_, i) => act(`x_n${i}`, 'copy.remove', { who: null })),
    )
  it('lets each part be undone while open, and is one step afterwards', () => {
    const { project, doc } = start()
    project.run(renameProject, { title: 'A' })
    const before = project.get().committed
    const open = project.openStep('add a rule')
    for (const gaps of [0, 1, 2]) open.run(putRule, { scene, rule: half(gaps) })
    expect(project.steps()).toHaveLength(4)
    project.undo()
    expect(doc().scenes[0]?.rules.items[2]).toEqual(half(1))
    expect(open.active).toBe(true)
    open.close()
    expect(project.steps().map(({ label, done }) => [label, done])).toEqual([
      ['call the project A', true],
      ['add a rule', true],
      ['change a rule', false],
    ])
    project.redo()
    expect(doc().scenes[0]?.rules.items[2]).toEqual(half(2))
    project.undo()
    project.undo()
    expect(project.get().committed).toBe(before)
    project.redo()
    expect(doc().scenes[0]?.rules.items[2]).toEqual(half(1))
  })
  it('closes when something else is edited, dragged, opened, or when older work is undone', () => {
    const { project, title } = start()
    const one = project.openStep('one')
    one.run(putRule, { scene, rule: half(0) })
    one.run(putRule, { scene, rule: half(1) })
    project.run(renameProject, { title: 'A' })
    const two = project.openStep('two')
    two.run(renameProject, { title: 'B' })
    project.drag(moveCopies).cancel()
    const three = project.openStep('three')
    const four = project.openStep('four')
    expect([one, two, three, four].map(({ active }) => active)).toEqual([false, false, false, true])
    expect(project.steps().map(({ label }) => label)).toEqual(['one', 'call the project A', 'two'])
    four.run(renameProject, { title: 'C' })
    project.undo()
    expect(four.active).toBe(true)
    project.undo()
    expect(four.active).toBe(false)
    expect(title()).toBe('A')
  })
  it('takes edits as ordinary steps once closed', () => {
    const { project } = start()
    const open = project.openStep('one')
    open.close()
    open.close()
    open.run(renameProject, { title: 'A' })
    open.run(renameProject, { title: 'B' })
    expect(project.steps()).toHaveLength(2)
  })
  it('holds drags and typing, and never merges across its edges', () => {
    const { project, title } = start()
    project.run(renameProject, { title: 'A' }, { merge: 't' })
    const open = project.openStep('one')
    open.run(renameProject, { title: 'AB' }, { merge: 't' })
    open.run(renameProject, { title: 'ABC' }, { merge: 't' })
    const drag = open.drag(moveCopies)
    drag.preview(move(3, 'c_1'))
    expect(project.steps()).toHaveLength(2)
    open.close()
    expect(drag.active).toBe(false)
    expect(project.steps().map(({ label }) => label)).toEqual(['call the project A', 'one'])
    project.run(renameProject, { title: 'ABCD' }, { merge: 't' })
    expect(project.steps()).toHaveLength(3)
    project.undo()
    project.undo()
    expect(title()).toBe('A')
  })
  it('leaves nothing behind if it comes to nothing', () => {
    const { project } = start()
    const open = project.openStep('one')
    open.run(putRule, { scene, rule: half(0) })
    open.run(deleteRule, { scene, id: 'r_new' })
    open.close()
    expect(project.steps()).toEqual([])
    expect(project.get().checked.index.project).toBe(project.get().committed)
  })
})

describe('read-only', () => {
  it('refuses every edit, undo and redo, and lets go of a drag', () => {
    const { project, commits, view } = start()
    project.run(renameProject, { title: 'A' })
    project.run(renameProject, { title: 'B' })
    project.undo()
    const open = project.openStep('one')
    const drag = open.drag(moveCopies)
    drag.preview(move(3, 'c_1'))
    project.setReadOnly(true)
    const before = project.get()
    expect(before).toMatchObject({ readOnly: true, dragging: false })
    expect(before.project).toBe(before.committed)
    expect([drag.active, open.active]).toEqual([false, false])
    expect(drag.commit()).toBe('readOnly')
    expect(project.run(renameProject, { title: 'C' })).toBe('readOnly')
    expect(project.openStep('two').run(renameProject, { title: 'C' })).toBe('readOnly')
    expect(project.openStep('two').active).toBe(false)
    const late = project.drag(moveCopies)
    late.preview(move(3, 'c_1'))
    expect(late.active).toBe(false)
    expect(late.commit()).toBe('readOnly')
    expect([project.undo(), project.redo()]).toEqual([null, null])
    expect(project.get()).toBe(before)
    expect(commits).toHaveLength(3)
    view.set({ panes: 'stage' })
    expect(view.get().panes).toBe('stage')
    project.setReadOnly(false)
    expect(project.redo()).not.toBeNull()
  })
  it('can be so from the start', () => {
    expect(start([], true).project.run(renameProject, { title: 'A' })).toBe('readOnly')
  })
})

describe('listening', () => {
  it('gives the same snapshot until something changes, and tells of each change', () => {
    const { project } = start()
    const heard = vi.fn()
    const stop = project.subscribe(heard)
    const before = project.get()
    expect(project.get()).toBe(before)
    project.run(renameProject, { title: 'Beach' })
    expect(heard).not.toHaveBeenCalled()
    project.run(renameProject, { title: 'A' })
    expect(heard).toHaveBeenCalledTimes(1)
    expect(project.get()).not.toBe(before)
    stop()
    project.undo()
    expect(heard).toHaveBeenCalledTimes(1)
  })
  it('hears commits in order, even if a listener edits', () => {
    const { project } = start()
    const heard: string[] = []
    project.onCommit(({ project: { title } }) => {
      if (title === 'A') project.run(renameProject, { title: 'B' })
    })
    project.onCommit(({ project: { title } }) => heard.push(title))
    project.run(renameProject, { title: 'A' })
    expect(heard).toEqual(['A', 'B'])
  })
  it('is not stopped by a listener that fails', async () => {
    const { project, title } = start()
    const failures: unknown[] = []
    const others = process.listeners('uncaughtException')
    process.removeAllListeners('uncaughtException')
    process.once('uncaughtException', (error) => failures.push(error))
    const heard = vi.fn()
    project.onCommit(() => {
      throw new Error('listener')
    })
    project.onCommit(heard)
    expect(project.run(renameProject, { title: 'A' })).toBe('changed')
    await new Promise((done) => setTimeout(done))
    for (const other of others) process.on('uncaughtException', other)
    expect(title()).toBe('A')
    expect(heard).toHaveBeenCalledTimes(1)
    expect(failures).toMatchObject([{ message: 'listener' }])
  })
  it('checks each committed document, with an index of its own objects', () => {
    const { project } = start()
    expect(project.get().checked.unfinished.size).toBe(0)
    project.run(deleteThing, { id: 't_crab' })
    const { checked, committed } = project.get()
    expect([...checked.unfinished]).toEqual(['r_a'])
    expect(checked.index.project).toBe(committed)
    expect(checked.index.things.get('t_gull')).toBe(committed.things.find(({ id }) => id === 't_gull'))
    project.undo()
    expect(project.get().checked.unfinished.size).toBe(0)
  })
})

describe('the view', () => {
  const pick = (selection: Selection) => selection
  it('is never undone, and is the same object until it changes', () => {
    const { project, view } = start()
    const heard = vi.fn()
    view.subscribe(heard)
    project.run(renameProject, { title: 'A' })
    const before = view.get()
    view.set({ panes: 'both', selection: { kind: 'nothing' }, cameras: {} })
    expect(view.get()).toBe(before)
    expect(heard).not.toHaveBeenCalled()
    view.set({ panes: 'rulebook', cameras: { [scene]: { zoom: 2, x: 1, y: 1 } } })
    const played = view.get()
    project.undo()
    expect(view.get()).toBe(played)
    expect(heard).toHaveBeenCalledTimes(1)
    view.set(before)
    expect(view.get()).toEqual(before)
  })
  it.each<[Selection, Selection]>([
    [pick({ kind: 'copies', scene, ids: ['c_1', 'c_gone'] }), pick({ kind: 'copies', scene, ids: ['c_1'] })],
    [pick({ kind: 'copies', scene: 's_gone', ids: ['c_1'] }), NOTHING],
    [pick({ kind: 'things', ids: ['t_gone', 't_gull'] }), pick({ kind: 'things', ids: ['t_gull'] })],
    [pick({ kind: 'groups', ids: ['g_baddies'] }), pick({ kind: 'groups', ids: ['g_baddies'] })],
    [
      pick({ kind: 'layers', scene, ids: ['l_main', 'l_gone'] }),
      pick({ kind: 'layers', scene, ids: ['l_main'] }),
    ],
    [pick({ kind: 'look', id: 'k_crab' }), pick({ kind: 'look', id: 'k_crab' })],
    [pick({ kind: 'look', id: 'k_gone' }), NOTHING],
    [
      pick({ kind: 'rules', ids: ['r_in', 'r_note', 'r_deep', 'r_section', 'r_shared', 'r_gone'] }),
      pick({ kind: 'rules', ids: ['r_in', 'r_note', 'r_deep', 'r_section', 'r_shared'] }),
    ],
    [
      pick({ kind: 'points', path: 'h_walk', points: [0, 1, 2] }),
      pick({ kind: 'points', path: 'h_walk', points: [0, 1] }),
    ],
    [pick({ kind: 'points', path: 'h_gone', points: [0] }), NOTHING],
  ])('drops what has gone: %o', (selection, left) => {
    const project = beach([])
    project.paths = [
      {
        id: 'h_walk',
        name: 'Walk',
        points: [
          { x: 0, y: 0 },
          { x: 9, y: 0 },
        ],
      },
    ]
    project.sharedRules.items = [rule('r_shared', [], [])]
    project.scenes[0]?.rules.items.push({
      kind: 'section',
      id: 'r_section',
      name: 'S',
      items: [
        rule('r_in', [], [], { rules: [rule('r_deep', [], [])] }),
        { kind: 'note', id: 'r_note', text: '' },
      ],
    })
    const { project: state, view } = createBench({ project, commands: EXAMPLES })
    view.set({ selection })
    state.run(renameProject, { title: 'A' })
    expect(view.get().selection).toEqual(left)
  })
  it('leaves a scene and a layer that have gone', () => {
    const project = beach()
    const [first] = project.scenes
    project.scenes.push({
      ...structuredClone(first as NonNullable<typeof first>),
      id: 's_two',
      copies: [],
      values: [],
      layers: [
        { id: 'l_two', name: 'Two', fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
      ],
    })
    const cut: Command<null> = {
      id: 'shell.cut',
      label: () => 'delete a scene',
      run: (doc) => ({ ...doc, scenes: doc.scenes.slice(0, 1) }),
    }
    const camera = { zoom: 1, x: 0, y: 0 }
    const bench = createBench({
      project,
      commands: { shell: [cut] },
      view: { scene: 's_two', layer: 'l_two', cameras: { s_two: camera, s_beach: camera } },
    })
    expect(bench.view.get()).toMatchObject({ scene: 's_two', layer: 'l_two' })
    bench.project.run(cut, null)
    expect(bench.view.get()).toMatchObject({ scene, layer: null, cameras: { s_beach: camera } })
    expect(Object.keys(bench.view.get().cameras)).toEqual([scene])
  })
})

// Random sessions, against a plain list of texts that stands for what the history should hold.
describe('for any sequence of edits', () => {
  const copyId = fc.constantFrom('c_0', 'c_1', 'c_2', 'c_7', 'c_8')
  const thingId = fc.constantFrom('t_crab', 't_gull', 't_bubble')
  const word = fc.constantFrom('A', 'B', 'Beach', 'Crab')
  const bind = <A>(command: Command<A>, args: fc.Arbitrary<A>) =>
    args.map((value) => ({
      name: command.id,
      run: (edits: Edits, merge?: string) => edits.run(command, value, merge === undefined ? {} : { merge }),
      drag: (edits: Edits) => edits.drag(command),
      preview: (drag: ReturnType<Edits['drag']>) => drag.preview(value),
    }))
  const edit = fc.oneof(
    bind(renameProject, fc.record({ title: word })),
    bind(
      moveCopies,
      fc.record({
        scene: fc.constant(scene),
        ids: fc.array(copyId, { maxLength: 3 }),
        dx: fc.oneof(fc.integer({ min: -3, max: 3 }), fc.double({ noNaN: false })),
        dy: fc.integer({ min: -3, max: 3 }),
      }),
    ),
    bind(
      placeCopy,
      fc.record({
        scene: fc.constant(scene),
        copy: fc.record({
          id: copyId,
          thing: thingId,
          layer: fc.constant('l_main'),
          x: fc.nat(50),
          y: fc.nat(50),
        }),
      }),
    ),
    bind(deleteCopies, fc.record({ scene: fc.constant(scene), ids: fc.array(copyId, { maxLength: 3 }) })),
    bind(setThing, fc.record({ id: thingId, change: fc.record({ name: word, note: word }) })),
    bind(deleteThing, fc.record({ id: thingId })),
    bind(
      putRule,
      fc.record({
        scene: fc.constant(scene),
        rule: fc
          .record({ id: fc.constantFrom('r_a', 'r_n'), off: fc.boolean() })
          .map(({ id, off }) => rule(id, [], [], { off })),
      }),
    ),
    bind(deleteRule, fc.record({ scene: fc.constant(scene), id: fc.constantFrom('r_a', 'r_n') })),
  )
  const move = fc.oneof(
    { weight: 6, arbitrary: edit.map((e) => ({ do: 'run' as const, e })) },
    {
      weight: 3,
      arbitrary: fc
        .tuple(edit, fc.constantFrom('k', 'm'))
        .map(([e, key]) => ({ do: 'type' as const, e, key })),
    },
    {
      weight: 2,
      arbitrary: fc
        .tuple(edit, fc.constantFrom('commit', 'cancel', 'leave'))
        .map(([e, end]) => ({ do: 'drag' as const, e, end })),
    },
    {
      weight: 4,
      arbitrary: fc
        .constantFrom('undo', 'redo', 'seal', 'open', 'close')
        .map((what) => ({ do: what as 'undo' })),
    },
  )

  it('Undo gives exactly the earlier project, and Redo the later one', async () => {
    await fc.assert(
      fc.property(fc.array(move, { maxLength: 40 }), (moves) => {
        const { project, commits } = start()
        // What every document held when it was committed. History must never change one.
        const held = new Map<ProjectDoc, string>([[project.get().committed, text(project.get().committed)]])
        project.onCommit(({ project: doc }) => {
          if (!held.has(doc)) held.set(doc, text(doc))
        })
        const first = project.get().committed
        let open: ReturnType<typeof project.openStep> | null = null
        for (const step of moves) {
          const edits: Edits = open ?? project
          const before = project.get()
          if (step.do === 'run' || step.do === 'type') {
            const steps = project.steps().length
            const result = step.do === 'run' ? step.e.run(edits) : step.e.run(edits, step.key)
            // One edit, one Undo: exactly the project from before it, and one Redo brings it back.
            if (step.do === 'run' && result === 'changed' && !before.dragging) {
              const after = project.get().committed
              project.undo()
              expect(project.get().committed).toBe(before.committed)
              project.redo()
              expect(project.get().committed).toBe(after)
              expect(steps).toBeLessThanOrEqual(STEPS_KEPT)
            }
          } else if (step.do === 'drag') {
            const drag = step.e.drag(edits)
            const from = project.get().committed
            step.e.preview(drag as never)
            expect(project.get().committed).toBe(from)
            if (step.end === 'commit') drag.commit()
            if (step.end === 'cancel') {
              drag.cancel()
              expect(project.get().project).toBe(from)
            }
          } else if ((step.do as string) === 'undo') project.undo()
          else if ((step.do as string) === 'redo') project.redo()
          else if ((step.do as string) === 'seal') project.seal()
          else if ((step.do as string) === 'open') open = project.openStep('several')
          else open?.close()
        }
        open?.close()
        project.drag(renameProject).cancel()

        // All the way back, all the way forward, and back again: the same documents each time.
        const steps = project.steps()
        while (project.undo());
        expect(project.get().committed).toBe(first)
        const forward = [first]
        while (project.redo()) forward.push(project.get().committed)
        expect(forward).toHaveLength(steps.length + 1)
        const back = [project.get().committed]
        while (project.undo()) back.push(project.get().committed)
        expect(back.reverse()).toEqual(forward)
        // Every step made a difference, and nothing in the history was altered on the way.
        for (let i = 1; i < forward.length; i++) expect(text(forward[i]!)).not.toBe(text(forward[i - 1]!))
        for (const [doc, was] of held) expect(text(doc)).toBe(was)
        // Autosave, which only hears commits, has the newest document.
        expect(text(commits.at(-1)?.project ?? first)).toBe(text(project.get().committed))
        for (const [i, commit] of commits.entries())
          expect(text(commit.before)).toBe(text(i === 0 ? first : commits[i - 1]!.project))
      }),
      { numRuns: 400 },
    )
  }, 120_000)
})
