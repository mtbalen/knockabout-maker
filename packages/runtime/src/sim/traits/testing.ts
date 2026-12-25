// For the tests of this folder: rooms without rules, and a way to play them.
import {
  type CopyPlacement,
  encodeCells,
  newProject,
  type ProjectDoc,
  type SettingData,
  type TraitType,
} from '@knockabout/model'
import { type CopyState, endRule, startRule, type TraitState, traitOf, type World } from '../core/index.ts'
import { type InputFrame, noInput } from '../core/input.ts'
import { newGame, newWorld, type Phase, standardPhases, stepWorld } from '../core/step.ts'

// ---- Rooms

type Settings = Record<string, SettingData>
export interface ThingPlan {
  traits?: Partial<Record<TraitType, Settings>>
  /** Traits that start off. */
  off?: TraitType[]
  /** Left, top, width, height from the anchor. */
  box?: [number, number, number, number]
  shape?: 'none'
  /** Solid height. */
  tall?: number
  facings?: 1 | 4 | 8 | 16
  /** Where its picture looks while it is not turned. */
  faces?: number
  kind?: 'picture' | 'button'
  frames?: number
  fps?: number
  repeats?: 'loop' | 'once'
}
export interface RoomPlan {
  view?: 'flat' | 'isometric'
  width?: number
  height?: number
  things: Record<string, ThingPlan>
  copies: [name: string, x: number, y: number, more?: Partial<CopyPlacement>][]
  paths?: Record<string, [number, number][]>
  groups?: Record<string, string[]>
  /** Rows of 32 px squares: '#' full, '-' ledge, anything else open. */
  tiles?: string[]
  camera?: { x: number; y: number }
  /** Pairs of Things that a rule asks about, so that their contacts are kept. */
  asks?: [string, string][]
}
export const KEYS = ['left', 'right', 'up', 'down', 'action1', 'action2'] as const
export type Key = (typeof KEYS)[number] | `${(typeof KEYS)[number]}2`
export const thingId = (name: string): string => `t_${name.toLowerCase()}`

export function room(plan: RoomPlan): ProjectDoc {
  const project = newProject('p_room', 'Room')
  const [scene] = project.scenes
  if (!scene) return project
  scene.width = plan.width ?? 640
  scene.height = plan.height ?? 360
  scene.view.kind = plan.view ?? 'flat'
  if (plan.camera) scene.cameraStart = plan.camera
  scene.layers.push(
    { ...scene.layers[0]!, id: 'l_second', name: 'Second' },
    { ...scene.layers[0]!, id: 'l_fixed', name: 'Fixed', fixed: true },
  )
  project.controls = ([1, 2] as const).flatMap((player) =>
    KEYS.map((role) => ({
      id: `i_${role}${player === 2 ? 2 : ''}`,
      name: role,
      player,
      role,
      keys: [],
      gamepad: [],
    })),
  )
  project.paths = Object.entries(plan.paths ?? {}).map(([name, points]) => ({
    id: `h_${name}`,
    name,
    points: points.map(([x, y]) => ({ x, y })),
  }))
  project.groups = Object.entries(plan.groups ?? {}).map(([name, things]) => ({
    id: `g_${name}`,
    name,
    things: things.map(thingId),
    values: [],
  }))
  project.things = Object.entries(plan.things).map(([name, thing]) => {
    const [x, y, w, h] = thing.box ?? [-8, -8, 16, 16]
    const frames = Array.from({ length: thing.frames ?? 1 }, () => ({ image: 'a_none', x: 0, y: 0, w, h }))
    const out: ProjectDoc['things'][number] = {
      id: thingId(name),
      name,
      kind: thing.kind ?? 'picture',
      looks: [
        {
          id: `k_${name.toLowerCase()}`,
          name: 'Usual',
          madeFor: 'both',
          facings: Array.from({ length: thing.facings ?? 1 }, () => ({ frames })),
          fps: thing.fps ?? 1,
          repeats: thing.repeats ?? 'loop',
          anchor: { x: -x, y: -y },
          shape: thing.shape === 'none' ? { kind: 'none' } : { kind: 'box', x, y, w, h },
          solidHeight: thing.tall ?? 16,
          ...(thing.faces === undefined ? {} : { faces: thing.faces }),
        },
      ],
      traits: Object.entries(thing.traits ?? {}).map(([type, settings]) => ({
        type: type as TraitType,
        on: !thing.off?.includes(type as TraitType),
        settings,
      })),
      values: [],
    }
    if (thing.kind === 'button') {
      out.text = { content: '', size: 12, colour: '#000000', align: 'left', width: w, height: h }
    }
    return out
  })
  scene.copies = plan.copies.map(([name, x, y, more], i) => ({
    id: `c_${i}`,
    thing: thingId(name),
    layer: 'l_main',
    x,
    y,
    ...more,
  }))
  if (plan.tiles) {
    const rows = plan.tiles
    const columns = rows[0]?.length ?? 0
    project.tilesets = [
      {
        id: 'u_room',
        name: 'Room',
        image: 'a_none',
        view: scene.view.kind,
        tileWidth: 32,
        tileHeight: 32,
        margin: 0,
        spacing: 0,
        tiles: [
          { shape: 'full', height: 32 },
          { shape: 'ledge', height: 32 },
        ],
      },
    ]
    const cells = Uint16Array.from(
      rows.flatMap((row) => [...row].map((c) => (c === '#' ? 1 : c === '-' ? 2 : 0))),
    )
    scene.layers[0]!.tiles = { tileset: 'u_room', columns, rows: rows.length, cells: encodeCells(cells) }
  }
  scene.rules.items = (plan.asks ?? []).map(([a, b], i) => ({
    kind: 'rule',
    id: `r_${i}`,
    when: [
      {
        id: `x_${i}`,
        test: 'copy.isTouching',
        with: { a: { ref: thingId(a) as `t_${string}` }, b: { ref: thingId(b) as `t_${string}` } },
      },
    ],
    do: [],
  }))
  return project
}

// ---- Playing

export interface Pointer {
  x: number
  y: number
  state?: 'down' | 'up' | 'hover'
  id?: number
}
type Rule = (world: World, play: Play) => void
export class Play {
  world: World
  /** Every moment that the rules could see: step, id, serial, number. */
  log: { step: number; id: string; copy: number | null; number: number }[] = []
  /** Runs in the rules phase of each step. */
  rules: Rule | null = null
  codes: string[] = []
  private phases: Phase[]

  constructor(project: ProjectDoc, seed = 1) {
    this.world = newWorld(newGame(project), { seed })
    this.phases = standardPhases().map((phase) =>
      phase.name === 'runRules' ? { ...phase, run: () => this.runRules() } : phase,
    )
    this.step()
  }
  private runRules(): void {
    const { world } = this
    for (const { id, copy, number } of world.moments) this.log.push({ step: world.step, id, copy, number })
    if (!this.rules) return
    startRule(world, 'r_test')
    this.rules(world, this)
    endRule(world)
  }
  frame(keys: readonly Key[] = [], more: Partial<InputFrame> = {}): InputFrame {
    let held = 0
    for (const key of keys) held |= this.world.game.controls.get(`i_${key}`) ?? 0
    return { ...noInput(), held, ...more }
  }
  step(count = 1, keys: readonly Key[] = [], more: Partial<InputFrame> = {}): this {
    for (let i = 0; i < count; i++) {
      stepWorld(this.world, this.frame(keys, more), this.phases)
      for (const { code } of this.world.diagnostics) this.codes.push(code)
    }
    return this
  }
  point(...pointers: Pointer[]): this {
    const list = pointers.map(({ x, y, state = 'down', id = 1 }) => ({ id, state, x: x * 16, y: y * 16 }))
    return this.step(1, [], { pointers: list })
  }
  /** Runs once, in the rules phase of the next step, and takes that step. */
  rule(act: Rule, keys: readonly Key[] = []): this {
    const kept = this.rules
    this.rules = act
    this.step(1, keys)
    this.rules = kept
    return this
  }
  /** Opens a question that the scene does not wait for. It takes Action 1, Up, Down and the pointer. */
  ask(): this {
    this.world.speech.open = {
      ...{ box: 1, speaker: 1, thing: '', text: '?', name: 'Again', waits: false },
      choices: ['Yes', 'No', '', ''],
    }
    return this
  }
  all(name: string): CopyState[] {
    return this.world.copies.filter((copy) => copy.thing === thingId(name))
  }
  one(name: string, i = 0): CopyState {
    const copy = this.all(name)[i]
    if (!copy) throw new Error(`No ${name} ${i}`)
    return copy
  }
  trait(name: string, type: TraitType, i = 0): TraitState {
    return traitOf(this.one(name, i), type) as TraitState
  }
  /** The steps in which a moment came. */
  steps(id: string): number[] {
    return this.log.filter((entry) => entry.id === id).map(({ step }) => step)
  }
}
