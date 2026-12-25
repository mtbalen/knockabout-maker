import { decodeCells } from '@knockabout/model'
import type { PickHit } from '@knockabout/runtime'
import { beforeEach, describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import { THINGS_COMMANDS } from '../things/index.ts'
import { STAGE_COMMANDS, stackBlocks } from './commands.ts'
import { toPane } from './geometry.ts'
import { createHand } from './hand.ts'
import { resetTools, tools } from './tools.ts'

/** The beach with a hand that points at nothing. */
function desk(change: (project: ReturnType<typeof beach>) => void = () => {}) {
  const project = beach()
  change(project)
  const bench = createBench({
    project,
    commands: { stage: [...STAGE_COMMANDS], things: [...THINGS_COMMANDS] },
  })
  const said: string[] = []
  const offered: { words: string; run(): void }[] = []
  /** What the pointer is over. */
  const under: string[] = []
  const hand = createHand({
    ...{ bench, tools, random: Math.random },
    pick: () => under.map((placement) => ({ kind: 'copy', placement }) as unknown as PickHit),
    announce: (words) => said.push(words),
    tell: (words, more) => {
      said.push(words)
      offered.splice(0, offered.length, ...(more?.actions ?? []))
    },
  })
  const crabs = () => hand.scene().copies.filter(({ thing }) => thing === 't_crab')
  const choose = () =>
    bench.view.set({
      selection: { kind: 'copies', scene: hand.scene().id, ids: crabs().map(({ id }) => id) },
    })
  return { bench, hand, said, offered, under, crabs, choose }
}
beforeEach(resetTools)

describe('the hand', () => {
  test('held arrows are one step, and move whole pixels', () => {
    const { bench, hand, crabs, choose } = desk()
    const before = crabs()
    choose()
    for (let n = 0; n < 5; n++) hand.nudge('right', false)
    expect(crabs().map(({ x }) => x)).toEqual(before.map(({ x }) => x + 5))
    bench.project.undo()
    expect(crabs()).toEqual(before)
  })
  test('deleting takes every selected one, and undo gives them back', () => {
    const { bench, hand, crabs, choose } = desk()
    choose()
    hand.remove()
    expect(crabs()).toHaveLength(0)
    bench.project.undo()
    expect(crabs()).toHaveLength(2)
  })
  test('pasted Copies are new ones, with ids of their own', () => {
    const { hand, crabs, choose } = desk()
    choose()
    hand.copy()
    hand.paste()
    hand.paste()
    expect(new Set(crabs().map(({ id }) => id)).size).toBe(6)
  })
  test('the cursor stays inside the scene', () => {
    const { hand } = desk()
    tools.set({ tool: 'brush' })
    for (let n = 0; n < 60; n++) hand.moveCursor('left', false)
    expect(hand.state.get().cursor?.column).toBe(0)
    for (let n = 0; n < 60; n++) hand.moveCursor('right', true)
    expect(hand.state.get().cursor?.column).toBe(19)
  })
  test('the ghost stands exactly where a click puts the Copy, and a locked layer has none', () => {
    const { bench, hand, crabs } = desk()
    bench.view.set({ selection: { kind: 'things', ids: ['t_crab'] } })
    const [at, keys] = [
      { x: 207, y: 143 },
      { shift: false, alt: false },
    ]
    hand.move(at, keys)
    const { ghost } = hand.state.get()
    if (!ghost) throw new Error('There is no ghost')
    const before = new Set(crabs().map(({ id }) => id))
    hand.down(at, keys, false)
    hand.up(at, keys)
    const [placed] = crabs().filter(({ id }) => !before.has(id))
    if (!placed) throw new Error('Nothing was placed')
    const pane = toPane(placed, hand.camera(), hand.state.get().size)
    expect(pane.x).toBeGreaterThan(ghost.x0)
    expect(pane.x).toBeLessThan(ghost.x1)
    expect((ghost.x0 + ghost.x1) / 2).toBeCloseTo(pane.x, 0)
    hand.move(at, keys)
    expect(hand.state.get().ghost).not.toBeNull()
    hand.leave()
    expect(hand.state.get().ghost).toBeNull()
    const locked = desk((project) => {
      for (const layer of project.scenes[0]?.layers ?? []) layer.editor = { locked: true }
    })
    locked.bench.view.set({ selection: { kind: 'things', ids: ['t_crab'] } })
    locked.hand.move(at, keys)
    expect(locked.hand.state.get().ghost).toBeNull()
  })
  test('a second click in the same place says that one hides the other, with Undo', () => {
    const { bench, hand, crabs, said, offered } = desk()
    bench.view.set({ selection: { kind: 'things', ids: ['t_crab'] } })
    const click = (x: number, y: number) => {
      hand.down({ x, y }, { shift: false, alt: false }, false)
      hand.up({ x, y }, { shift: false, alt: false })
    }
    const words = 'Crab 4 lies right on Crab 3, so you see only one.'
    click(207, 143)
    expect(said).not.toContain(words)
    click(207, 143)
    expect(crabs()).toHaveLength(4)
    expect(said.at(-1)).toBe(words)
    offered[0]?.run()
    expect(crabs()).toHaveLength(3)
    // The same by keys, twice at the cursor.
    hand.placeAtCursor()
    said.length = 0
    hand.placeAtCursor()
    expect(said.at(-1)).toMatch(/^Crab \d lies right on Crab \d/)
  })
  test('zoom has its ends', () => {
    const { hand } = desk()
    for (let n = 0; n < 40; n++) hand.zoomStep(1)
    expect(hand.camera().zoom).toBe(8)
    for (let n = 0; n < 40; n++) hand.zoomStep(-1)
    expect(hand.camera().zoom).toBe(0.25)
  })

  const NONE = { shift: false, alt: false }
  const crab = (hand: ReturnType<typeof desk>['hand'], id = 'c_1') => {
    const copy = hand.scene().copies.find((each) => each.id === id)
    if (!copy) throw new Error('No crab')
    return copy
  }
  /** Presses on the crab, and goes by so many pixels of the pane. */
  const pull = (hand: ReturnType<typeof desk>['hand'], dx: number, keys = NONE) => {
    const at = { x: 300, y: 200 }
    hand.down(at, keys, false)
    hand.move({ x: at.x + dx, y: at.y }, keys)
    hand.up({ x: at.x + dx, y: at.y }, keys)
  }
  test('a hand that shakes on a click moves nothing', () => {
    const { hand, under } = desk((project) => {
      const [, copy] = project.scenes[0]?.copies ?? []
      if (copy) copy.x = 43
    })
    under.push('c_1')
    pull(hand, 2)
    expect(crab(hand).x).toBe(43)
    pull(hand, 60)
    expect(crab(hand).x).not.toBe(43)
  })
  test('a drag keeps to the grid, and Alt does not', () => {
    const { hand, under } = desk()
    under.push('c_1')
    pull(hand, 150)
    const free = desk()
    free.under.push('c_1')
    pull(free.hand, 150, { shift: false, alt: true })
    expect(crab(free.hand).x).toBe(Math.round(40 + 150 / free.hand.camera().zoom))
    expect(crab(hand).x).not.toBe(crab(free.hand).x)
  })
  test('Esc while carried puts it back', () => {
    const { bench, hand, choose } = desk()
    choose()
    hand.pickUp()
    hand.move({ x: 500, y: 300 }, NONE)
    expect(hand.escape()).toBe(true)
    expect(crab(hand).x).toBe(40)
    expect(bench.project.get().dragging).toBe(false)
  })
  test('a locked layer gives no Copies to the pointer', () => {
    const { hand, under } = desk((project) => {
      const [layer] = project.scenes[0]?.layers ?? []
      if (layer) layer.editor = { locked: true }
    })
    under.push('c_1')
    expect(hand.copiesAt({ x: 300, y: 200 })).toEqual([])
    hand.selectAll()
    expect(hand.selectedIds()).toEqual([])
  })
  test('what is pasted is selected, and what was copied is not', () => {
    const { hand, choose } = desk()
    choose()
    hand.copy()
    hand.paste()
    expect(hand.selectedIds()).toHaveLength(2)
    expect(hand.selectedIds()).not.toContain('c_1')
  })
  test('filling skips squares that have one, and asks above a thousand', () => {
    const { bench, hand } = desk((project) => {
      Object.assign(project.scenes[0] ?? {}, { width: 1280, height: 1280 })
    })
    bench.view.set({ selection: { kind: 'things', ids: ['t_gull'] } })
    tools.set({ tool: 'fill' })
    hand.applyCursor()
    expect(hand.state.get().asking?.copies).toHaveLength(1599)
    expect(hand.scene().copies).toHaveLength(6)
    hand.answer(true)
    expect(hand.scene().copies).toHaveLength(1605)
  })
  test('put on top rests on the highest thing beneath', () => {
    const { bench, hand } = desk((project) => {
      const [scene] = project.scenes
      if (scene) scene.view = { kind: 'isometric', tile: { width: 32, height: 32 } }
      for (const copy of scene?.copies ?? []) copy.x = 100
    })
    bench.view.set({ selection: { kind: 'copies', scene: 's_beach', ids: ['c_1'] } })
    hand.putOnTop()
    expect(crab(hand).height).toBe(16)
  })
  test('turning goes by 15 degrees', () => {
    const { bench, hand } = desk()
    bench.view.set({ selection: { kind: 'copies', scene: 's_beach', ids: ['c_1'] } })
    const [size, turn] = [
      hand.handles().find(({ part }) => part === 'size'),
      hand.handles().find(({ part }) => part === 'turn'),
    ]
    if (!size || !turn) throw new Error('No handles')
    // From above it to its right, level with its middle: a quarter turn.
    const zoom = hand.camera().zoom
    hand.down(turn.at, NONE, false)
    hand.up({ x: turn.at.x + 80, y: size.at.y - 8 * zoom }, NONE)
    expect(crab(hand).angle).toBe(90)
  })
})

describe('another set of tiles than the layer has', () => {
  const setOf = (id: string, name: string) => ({
    ...{
      id,
      name,
      image: 'a_none',
      view: 'flat' as const,
      tileWidth: 32,
      tileHeight: 32,
      margin: 0,
      spacing: 0,
    },
    tiles: [1, 2, 3].map(() => ({ shape: 'open' as const, height: 0 })),
  })
  /** The first set is painted on the layer in use, and the second is in hand. */
  function painted() {
    const it = desk((project) => project.tilesets.push(setOf('u_old', 'Old'), setOf('u_new', 'New')))
    const paint = (tileset: string, tile: number, column: number) => {
      tools.set({ tool: 'brush', tileset, stamp: { columns: 1, rows: 1, tiles: [tile] } })
      it.hand.state.set({ cursor: { column, row: 0 } })
      it.hand.applyCursor()
    }
    const cells = (at = it.hand.layer()) => [...(decodeCells(at.tiles?.cells ?? '') ?? [])].slice(0, 3)
    paint('u_old', 1, 0)
    paint('u_old', 2, 1)
    return { ...it, paint, cells }
  }
  test('throws nothing away, and offers to go over what is there', () => {
    const { bench, hand, said, offered, paint, cells } = painted()
    const [old, before] = [hand.layer(), bench.project.get().project]
    paint('u_new', 3, 1)
    expect(bench.project.get().project).toBe(before)
    expect(said.at(-1)).toBe(`${old.name} is painted with Old. A layer holds one set.`)
    offered.find(({ words }) => words === 'Paint over them')?.run()
    // The layer in use keeps its Copies and is free. What was on it is right behind.
    expect(hand.layer().id).toBe(old.id)
    const { layers } = hand.scene()
    const behind = layers[layers.findIndex(({ id }) => id === old.id) - 1]
    expect(behind?.name).toBe('Old')
    // Also when the game is opened again and nothing is chosen, new Things and tiles go in front.
    bench.view.set({ layer: null })
    expect(hand.layer().id).toBe(old.id)
    expect(cells(behind)).toEqual([1, 2, 0])
    paint('u_new', 3, 1)
    expect(cells()).toEqual([0, 3, 0])
    bench.project.undo()
    bench.project.undo()
    expect(bench.project.get().project).toEqual(before)
  })
  test('or to repaint what is there, in one step', () => {
    const { bench, hand, offered, paint, cells } = painted()
    paint('u_new', 3, 2)
    offered.find(({ words }) => words.endsWith('with tile 3'))?.run()
    expect(cells()).toEqual([3, 3, 0])
    expect(hand.layer().tiles?.tileset).toBe('u_new')
    bench.project.undo()
    expect(cells()).toEqual([1, 2, 0])
    expect(hand.layer().tiles?.tileset).toBe('u_old')
  })
  test('blocks are not repainted, as others may have another height', () => {
    const { bench, hand, offered, paint } = painted()
    const { scene, layer } = { scene: hand.scene().id, layer: hand.layer().id }
    bench.project.run(stackBlocks, {
      scene,
      layer,
      tileset: 'u_old',
      cells: [{ column: 0, row: 0 }],
      tile: 1,
    })
    paint('u_new', 3, 2)
    expect(offered.map(({ words }) => words)).toEqual(['Paint over them'])
  })
  test('the eraser takes what is there, and an emptied layer takes any', () => {
    const { hand, paint, cells } = painted()
    for (const column of [0, 1]) {
      tools.set({ tool: 'eraser', tileset: 'u_new' })
      hand.state.set({ cursor: { column, row: 0 } })
      hand.applyCursor()
      if (column === 0) expect(cells()).toEqual([0, 2, 0])
    }
    paint('u_new', 3, 2)
    expect(cells()).toEqual([0, 0, 3])
  })
})
