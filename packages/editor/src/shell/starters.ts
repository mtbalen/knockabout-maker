// What Home can start: spec 04 section 2. The sample games will come as files, from examples/.

import { sha256 } from '@knockabout/format'
import {
  type Action,
  type Asset,
  type Condition,
  type CopyPlacement,
  type Id,
  type Look,
  newId,
  newProject,
  type ProjectDoc,
  type Rule,
  type Scene,
  type Thing,
} from '@knockabout/model'
import type { AssetFiles } from '@knockabout/store'
import { onMeadow } from '../shelf/meadow.ts'
import { emptyMap, gridOf, type Painted, paintCells, rectangleOf, stackOn } from '../stage/index.ts'
import {
  assetOfDrawing,
  chance,
  DRAWING_DENSITY,
  type Drawing,
  type Keep,
  missingControls,
  PICTURES,
  plainTiles,
  thingOfPicture,
  WARDROBE,
} from '../things/index.ts'

export type StarterId = 'empty' | 'sideOn' | 'fromAbove' | 'isometric' | 'moth' | 'lesson'
export interface Started {
  project: ProjectDoc
  files: AssetFiles
}
/** Holds the files until there is a project to put them in. */
function basket(): { keep: Keep; files: Map<string, Uint8Array<ArrayBuffer>> } {
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const keep: Keep = {
    async addAsset(bytes) {
      const sha = await sha256(bytes)
      files.set(sha, bytes)
      return sha
    },
  }
  return { keep, files }
}

/** A scene of its own ids: "Scene 2" of a project, or the first of a new one. */
export function newScene(name: string, view: Scene['view']['kind'], viewSize: ProjectDoc['viewSize']): Scene {
  const isometric = view === 'isometric'
  const { width, height } = isometric ? { width: 512, height: 512 } : viewSize
  const layer = (words: string, fixed: boolean) => ({
    ...{
      id: newId('layer', chance),
      name: words,
      fixed,
      parallax: { x: 1, y: 1 },
      opacity: 100,
      visible: true,
    },
  })
  return {
    ...{
      id: newId('scene', chance),
      name,
      view: { kind: view, tile: { width: 32, height: 32 } },
      width,
      height,
    },
    ...{
      background: isometric ? '#2b3a42' : '#cfe3ea',
      layers: [layer('Main', false), layer('Scores', true)],
    },
    ...{ copies: [], values: [], useSharedRules: true, rules: { items: [] } },
    cameraStart: { x: width / 2, y: height / 2 },
    ...(isometric ? { fadeFor: ['player' as const] } : {}),
  }
}
const TITLES: Record<StarterId, string> = {
  ...{ empty: 'Untitled', sideOn: 'Side-on game', fromAbove: 'Game from above' },
  ...{ isometric: 'Isometric game', moth: 'Moth Supper', lesson: 'My first game' },
}

/** A whole new project. `taken` are the titles that are there already. */
export async function start(id: StarterId, taken: readonly { name: string }[] = []): Promise<Started> {
  const { keep, files } = basket()
  const title = titleFrom(TITLES[id], taken)
  const base = newProject(newId('project', chance), title)
  const view = id === 'isometric' ? 'isometric' : 'flat'
  const scene = newScene('Scene 1', view, base.viewSize)
  let project: ProjectDoc = {
    ...base,
    controls: missingControls(base, 1, chance),
    ...{ scenes: [scene], firstScene: scene.id },
  }
  if (id === 'moth') await mothSupper(project, keep)
  else if (id !== 'empty') {
    const meadow = id === 'sideOn' ? await onMeadow(project, STEPS, keep) : null
    if (meadow) project = structuredClone(meadow)
    else await ground(project, id, keep)
    // The first lesson begins with nobody there.
    if (id !== 'lesson') await hero(project, id, keep)
  }
  return { project, files }
}
export function titleFrom(title: string, taken: readonly { name: string }[]): string {
  const names = new Set(taken.map(({ name }) => name))
  if (!names.has(title)) return title
  let n = 2
  while (names.has(`${title} ${n}`)) n++
  return `${title} ${n}`
}

async function ground(project: ProjectDoc, id: StarterId, keep: Keep) {
  const [scene] = project.scenes as [Scene]
  const { asset, tileset } = await plainTiles(scene.view, keep, [])
  project.assets.push(asset)
  project.tilesets.push(tileset)
  const grid = gridOf(scene)
  const all = rectangleOf({ column: 0, row: 0 }, { column: grid.columns, row: grid.rows }, grid)
  const floor = all.filter(({ row }) => row >= grid.rows - 2)
  const [main] = scene.layers as [Scene['layers'][number]]
  const painted: Painted[] =
    id === 'sideOn'
      ? floor.map(({ column, row }) => [column, row, EARTH])
      : all.map(({ column, row }) => [column, row, GRASS])
  // Something to jump on, and something to walk round.
  if (id === 'sideOn') {
    for (const { row, from, to } of STEPS)
      for (let column = from; column <= to; column++) painted.push([column, row, PLANK])
    // Walls, or the crab would run off the end of the ground and fall for ever.
    for (const { column, row } of all)
      if (column === 0 || column === grid.columns - 1) painted.push([column, row, STONE])
  }
  main.tiles = paintCells(emptyMap(tileset.id, grid), painted)
  // Blocks on the grass, not in its place: a crate fades while it hides the Crab, and "Take off" finds it.
  if (id === 'isometric') main.tiles = stackOn(main.tiles, tileset, BLOCKS, CRATE)
}
/** Numbers of our plain tiles, which count from 1. Crate is an isometric one. */
const [GRASS, EARTH, STONE, PLANK, CRATE] = [1, 5, 7, 8, 5]
/** Each step is 64 px above the last, and a jump is 72. */
const STEPS = [
  { row: 8, from: 5, to: 7 },
  { row: 6, from: 10, to: 12 },
]
const BLOCKS = [
  { column: 5, row: 6 },
  { column: 10, row: 5 },
  { column: 10, row: 6 },
  { column: 6, row: 11 },
]

/** Somebody who answers the arrow keys, so that the first Play is already a game. */
async function hero(project: ProjectDoc, id: StarterId, keep: Keep) {
  const [scene] = project.scenes as [Scene]
  // What stands behind the scene has layers of its own, below this one.
  const main = scene.layers.find(({ tiles }) => tiles) as Scene['layers'][number]
  const made = await assetOfDrawing(drawing('Crab'), keep, project.assets)
  project.assets.push(made.asset)
  const crab = thingOfPicture('Crab', made, DRAWING_DENSITY / (drawing('Crab').part ?? 1), scene.view)
  const sideOn = id === 'sideOn'
  crab.traits.push({ type: sideOn ? 'platformWalker' : 'topDownMover', on: true, settings: {} })
  // An isometric ground is larger than the view, so it goes along, or the Crab would walk out of sight.
  if (id === 'isometric') crab.traits.push({ type: 'cameraTarget', on: true, settings: {} })
  project.things.push(crab)
  const shape = crab.looks[0]?.shape
  const feet = shape?.kind === 'box' ? shape.y + shape.h : 0
  const floor = (gridOf(scene).rows - 2) * scene.view.tile.height
  scene.copies.push({
    ...{ id: newId('placement', chance), thing: crab.id, layer: main.id },
    ...(sideOn ? { x: 96, y: floor - feet } : { x: scene.width / 2, y: scene.height / 2 }),
  })
}

const drawing = (name: string) => PICTURES.find((each) => each.name === name) as Drawing
const step = <T extends object>(more: T) => ({ id: newId('step', chance), ...more })
const when = (test: string, params: Condition['with'], more: Partial<Condition> = {}): Condition =>
  step({ test, with: params, ...more })
const act = (word: string, params: Action['with']): Action => step({ act: word, with: params })
const rule = (conditions: Condition[], actions: Action[]): Rule => ({
  ...{ kind: 'rule', id: newId('rule', chance), when: conditions, do: actions },
})

/** 01 section 5.1, cut down: one scene, six rules. */
async function mothSupper(project: ProjectDoc, keep: Keep) {
  const [scene] = project.scenes as [Scene]
  Object.assign(scene, { name: 'Wardrobe', background: '#31273f' })
  const [main, words] = scene.layers as [Scene['layers'][number], Scene['layers'][number]]
  const back = { ...main, id: newId('layer', chance), name: 'Wardrobe', editor: { locked: true } }
  scene.layers.unshift(back)
  const make = async (picture: Drawing, name: string, density = DRAWING_DENSITY) => {
    const made = await assetOfDrawing(picture, keep, project.assets)
    project.assets.push(made.asset as Asset)
    const thing = thingOfPicture(name, made, density, scene.view)
    project.things.push(thing)
    return thing
  }
  const crumb = await make(drawing('Moth'), 'Crumb')
  const jumper = await make(drawing('Jumper'), 'Jumper')
  const ball = await make(drawing('Mothball'), 'Mothball')
  const wardrobe = await make(WARDROBE, 'Wardrobe', 2)
  ;(wardrobe.looks[0] as Look).shape = { kind: 'none' }
  ;(ball.looks[0] as Look).shape = { kind: 'circle', x: 0, y: 0, r: 16 }
  crumb.traits.push(
    { type: 'topDownMover', on: true, settings: { topSpeed: 190 } },
    { type: 'screenWrap', on: true, settings: {} },
  )
  ball.traits.push({ type: 'bouncer', on: true, settings: { speed: 90, startAngle: 'random' } })
  const message: Thing = {
    ...{ id: newId('thing', chance), name: 'Message', kind: 'text', looks: [], traits: [], values: [] },
    text: {
      content: 'Eat every jumper',
      size: 20,
      colour: '#ffffff',
      align: 'centre',
      width: 420,
      height: 32,
    },
  }
  project.things.push(message)
  const put = (thing: Thing, x: number, y: number, layer = main.id): CopyPlacement => ({
    ...{ id: newId('placement', chance), thing: thing.id, layer, x, y },
  })
  scene.copies.push(put(wardrobe, 320, 180, back.id), put(crumb, 320, 192))
  for (const [x, y] of [
    [96, 96],
    [416, 96],
    [544, 128],
    [224, 256],
    [480, 288],
  ] as const)
    scene.copies.push(put(jumper, x, y))
  scene.copies.push(put(ball, 96, 224), put(ball, 576, 224), put(message, 320, 340, words.id))

  const [score, over]: [Id, Id] = [newId('value', chance), newId('value', chance)]
  project.values.push(
    { id: score, name: 'Score', type: 'number', start: 0 },
    { id: over, name: 'Supper is over', type: 'yesNo', start: false },
  )
  const it = ({ id }: Thing) => ({ ref: id })
  const notOver = () => when('value.isYes', { value: { value: over } }, { not: true })
  scene.rules.items.push(
    {
      ...{ kind: 'section', id: newId('rule', chance), name: 'Supper' },
      items: [
        rule(
          [when('copy.touches', { a: it(crumb), b: it(jumper) })],
          [
            act('copy.remove', { who: it(jumper) }),
            act('value.add', { amount: 10, value: { value: score } }),
            act('copy.changeProperty', { who: it(crumb), property: 'size', by: 20 }),
          ],
        ),
      ],
    },
    {
      ...{ kind: 'section', id: newId('rule', chance), name: 'Endings' },
      items: [
        rule(
          [when('copy.touches', { a: it(ball), b: it(crumb) }), notOver()],
          [
            act('copy.remove', { who: it(crumb) }),
            act('text.set', { who: it(message), text: 'Mothballed!' }),
            act('value.set', { value: { value: over }, to: true }),
            act('timer.start', { name: 'Again', seconds: 2 }),
          ],
        ),
        rule(
          [when('copy.noneLeft', { who: it(jumper) }), notOver()],
          [
            act('text.set', { who: it(message), text: { f: `"All eaten! Score " & [${score}]` } }),
            act('value.set', { value: { value: over }, to: true }),
            act('timer.start', { name: 'Again', seconds: 2 }),
          ],
        ),
        rule([when('timer.finishes', { name: 'Again' })], [act('game.restart', {})]),
      ],
    },
  )
}
