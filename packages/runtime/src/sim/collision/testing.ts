// Small worlds for the tests of this folder.
import {
  type Block,
  encodeCells,
  type Look,
  newProject,
  type ProjectDoc,
  type Rule,
  type SettingData,
  type Thing,
  type TraitType,
} from '@knockabout/model'
import { noInput } from '../core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../core/step.ts'
import type { World } from '../core/world.ts'

export type State = World['copies'][number]
export interface TestThing {
  /** From the position: x, y, width, height. A circle: x, y, r. */
  box?: [number, number, number, number]
  circle?: [number, number, number]
  tall?: number
  traits?: Partial<Record<TraitType, Record<string, SettingData>>>
  /** More Looks, with these boxes. */
  looks?: Record<string, [number, number, number, number]>
}
export interface TestRoom {
  view?: 'flat' | 'isometric'
  tile?: number
  /** Height of a tile, if it is not square. */
  tileHigh?: number
  width?: number
  height?: number
  /** Rows of text: '#' full, '-' ledge, '.' open. Full tiles are `tileTall` high. */
  map?: string[]
  mapOn?: string
  tileTall?: number
  /** Tile 1 is full, 2 is a ledge. */
  blocks?: Block[]
  things: Record<string, TestThing>
  /** Thing, x, y, and more. */
  copies: [string, number, number, Partial<ProjectDoc['scenes'][number]['copies'][number]>?][]
  /** Conditions a rule asks about: [test, thing, thing]. */
  asks?: [string, string, string][]
  groups?: Record<string, string[]>
}

const LAYERS = { l_main: [false, 1], l_other: [false, 1], l_far: [false, 0.5], l_hud: [true, 1] } as const

function lookOf(id: string, { circle, tall = 0 }: TestThing, box?: [number, number, number, number]): Look {
  const shape: Look['shape'] = circle
    ? { kind: 'circle', x: circle[0], y: circle[1], r: circle[2] }
    : box
      ? { kind: 'box', x: box[0], y: box[1], w: box[2], h: box[3] }
      : { kind: 'none' }
  return {
    id,
    name: id,
    madeFor: 'both',
    facings: [{ frames: [] }],
    fps: 1,
    repeats: 'loop',
    anchor: { x: 0, y: 0 },
    shape,
    solidHeight: tall,
  }
}
export function roomProject(room: TestRoom): ProjectDoc {
  const project = newProject('p_test', 'Test')
  const scene = project.scenes[0]!
  const tile = room.tile ?? 16
  Object.assign(scene, { width: room.width ?? 640, height: room.height ?? 360 })
  scene.view = { kind: room.view ?? 'flat', tile: { width: tile, height: room.tileHigh ?? tile } }
  scene.layers = Object.entries(LAYERS).map(([id, [fixed, speed]]) => ({
    id,
    name: id,
    fixed,
    parallax: { x: speed, y: speed },
    opacity: 100,
    visible: true,
  }))
  if (room.map || room.blocks) {
    const map = room.map ?? ['.'.repeat(Math.ceil(scene.width / tile))]
    const [columns, rows] = [map[0]!.length, room.map ? map.length : Math.ceil(scene.height / tile)]
    const cells = new Uint16Array(columns * rows)
    map.forEach((line, row) => {
      ;[...line].forEach((letter, column) => {
        cells[row * columns + column] = '.#-'.indexOf(letter)
      })
    })
    const tall = room.tileTall ?? 16
    project.tilesets = [
      {
        id: 'u_test',
        name: 'Test',
        image: 'a_none',
        view: scene.view.kind,
        tileWidth: tile,
        tileHeight: tile,
        margin: 0,
        spacing: 0,
        tiles: [
          { shape: 'full', height: tall },
          { shape: 'ledge', height: tall },
        ],
      },
    ]
    const layer = scene.layers.find(({ id }) => id === (room.mapOn ?? 'l_main'))!
    // Rooms count tiles from 0. The document counts them from 1, in blocks as in cells.
    const blocks = (room.blocks ?? []).map(([c, r, at, tile]): Block => [c, r, at, tile + 1])
    layer.tiles = { tileset: 'u_test', columns, rows, cells: encodeCells(cells), blocks }
  }
  project.things = Object.entries(room.things).map(
    ([name, thing]): Thing => ({
      id: `t_${name}`,
      name,
      kind: 'picture',
      looks: [
        lookOf(`k_${name}`, thing, thing.box),
        ...Object.entries(thing.looks ?? {}).map(([look, box]) => lookOf(`k_${look}`, thing, box)),
      ],
      traits: Object.entries(thing.traits ?? {}).map(([type, settings]) => ({
        type: type as TraitType,
        on: true,
        settings,
      })),
      values: [],
    }),
  )
  project.groups = Object.entries(room.groups ?? {}).map(([name, things]) => ({
    id: `g_${name}`,
    name,
    things: things.map((thing) => `t_${thing}`),
    values: [],
  }))
  scene.copies = room.copies.map(([name, x, y, more], i) => ({
    id: `c_${i}`,
    thing: `t_${name}`,
    layer: 'l_main',
    x,
    y,
    ...more,
  }))
  scene.rules.items = (room.asks ?? []).map(
    ([test, a, b], i): Rule => ({
      kind: 'rule',
      id: `r_${i}`,
      when: [
        { id: `x_${i}`, test, with: { a: { ref: a as `t_${string}` }, b: { ref: b as `t_${string}` } } },
      ],
      do: [],
    }),
  )
  return project
}
/** The room after its first step. Copies are in the order given. */
export function makeRoom(room: TestRoom): World {
  const world = newWorld(newGame(roomProject(room)), { seed: 1 })
  nextStep(world)
  return world
}
/** One step. `move` stands in for sim/traits in phase 3, and `aim` in phase 2. */
export function nextStep(world: World, move?: (world: World) => void, aim?: (world: World) => void): void {
  const mine: Record<string, typeof move> = { moveCopies: move, setIntentions: aim }
  const phases = standardPhases().map((phase) => ({ ...phase, run: mine[phase.name] ?? phase.run }))
  stepWorld(world, noInput(), phases)
}
export const copyAt = (world: World, i: number): State => world.copies[i]!
export function place(copy: State, { x, y, height }: { x: number; y: number; height: number }): void {
  copy.x = x
  copy.y = y
  copy.height = height
}
