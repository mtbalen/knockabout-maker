import { decodeCells } from './cells.ts'
import type {
  Asset,
  Block,
  Control,
  Group,
  GroupId,
  Id,
  Layer,
  Look,
  LookId,
  Path,
  ProjectDoc,
  Scene,
  SceneId,
  Thing,
  ThingId,
  Tileset,
  ValueDef,
} from './document.ts'
import { isAnyTrait, isGroupId, isThingId } from './ids.ts'
import { groupsWith, lookNamed, memberList } from './lookups.ts'

export type ValueHome = 'project' | 'scene' | 'thing' | 'group'
/** Spec 06 section 5. A larger one is treated as missing. */
const ASSET_LIMITS = { bytes: 50 * 1024 * 1024, side: 4096, seconds: 600 }
const FILE = /^assets\/[0-9a-f]{64}\.(png|webp|wav|mp3|ttf|otf|woff|woff2)$/
/** Living in a scene at once. Placed ones beyond it are not there in play. */
export const MAX_COPIES = 5_000
/** An input frame has 32 bits, 16 for each player. */
export const MAX_CONTROLS_EACH = 16

// One faulty part never stops a project from opening. It stays in the document, and is left out of the index,
// so everything that uses it treats it as missing.
export function assetProblem(asset: Asset): 'name' | 'size' | null {
  if (!FILE.test(asset.file)) return 'name'
  const within = (value: number | undefined, most: number) =>
    value === undefined || (value >= 0 && value <= most)
  const fits =
    within(asset.bytes, ASSET_LIMITS.bytes) &&
    within(asset.width, ASSET_LIMITS.side) &&
    within(asset.height, ASSET_LIMITS.side) &&
    within(asset.seconds, ASSET_LIMITS.seconds)
  return fits ? null : 'size'
}
export function startsAtOrigin(path: Path): boolean {
  return path.points[0]?.x === 0 && path.points[0].y === 0
}
/**
 * Has every control that would be a button on a touch screen been told not to be one? Then a phone can only steer, and
 * press what the game itself shows.
 */
export function noTouchButtons(controls: readonly Control[]): boolean {
  const buttons = controls.filter(({ player, role }) => player === 1 && (!role || role.startsWith('action')))
  return buttons.length > 0 && buttons.every(({ touch }) => touch === false)
}
/** The first 16 of each player, in project order. */
export function usableControls(controls: readonly Control[]): Control[] {
  const count = { 1: 0, 2: 0 }
  return controls.filter((control) => ++count[control.player] <= MAX_CONTROLS_EACH)
}
export interface ReadTiles {
  tileset: Tileset
  columns: number
  rows: number
  /** Row by row. 0 is empty, n is tile n - 1. */
  cells: Uint16Array
  blocks: readonly Block[]
}
/** A layer's tiles, decoded. Null if it has none, or they are damaged, or the tileset is missing. */
export function readTiles(index: ProjectIndex, layer: Layer): ReadTiles | null {
  const map = layer.tiles
  const tileset = map && index.tilesets.get(map.tileset)
  const cells = map && tilesProblem(map) === null ? decodeCells(map.cells) : null
  return map && tileset && cells
    ? { tileset, columns: map.columns, rows: map.rows, cells, blocks: map.blocks ?? [] }
    : null
}
export function tilesProblem(map: { columns: number; rows: number; cells: string }): string | null {
  if (!Number.isInteger(map.columns) || !Number.isInteger(map.rows) || map.columns < 1 || map.rows < 1) {
    return 'need a whole number of columns and rows'
  }
  const cells = decodeCells(map.cells)
  if (!cells) return 'are damaged'
  const wanted = map.columns * map.rows
  return cells.length === wanted ? null : `should fill ${wanted} cells, not ${cells.length}`
}

/** Everything usable in a project, by id. Build it once for each document; documents never change in place. */
export interface ProjectIndex {
  project: ProjectDoc
  scenes: ReadonlyMap<SceneId, Scene>
  layers: ReadonlyMap<Id, { layer: Layer; scene: SceneId; order: number }>
  things: ReadonlyMap<ThingId, Thing>
  looks: ReadonlyMap<Id, { look: Look; thing: ThingId }>
  groups: ReadonlyMap<GroupId, Group>
  values: ReadonlyMap<Id, { def: ValueDef; home: ValueHome; owner: Id }>
  controls: ReadonlyMap<Id, Control>
  tilesets: ReadonlyMap<Id, Tileset>
  paths: ReadonlyMap<Id, Path>
  assets: ReadonlyMap<Id, Asset>
}

export function indexProject(project: ProjectDoc): ProjectIndex {
  const byId = <T extends { id: Id }>(list: readonly T[]) => new Map(list.map((item) => [item.id, item]))
  const values = new Map<Id, { def: ValueDef; home: ValueHome; owner: Id }>()
  const addValues = (defs: readonly ValueDef[], home: ValueHome, owner: Id) => {
    for (const def of defs) values.set(def.id, { def, home, owner })
  }
  addValues(project.values, 'project', project.id)
  const layers = new Map<Id, { layer: Layer; scene: SceneId; order: number }>()
  for (const scene of project.scenes) {
    addValues(scene.values, 'scene', scene.id)
    scene.layers.forEach((layer, order) => {
      layers.set(layer.id, { layer, scene: scene.id, order })
    })
  }
  const looks = new Map<Id, { look: Look; thing: ThingId }>()
  for (const thing of project.things) {
    addValues(thing.values, 'thing', thing.id)
    for (const look of thing.looks) looks.set(look.id, { look, thing: thing.id })
  }
  for (const group of project.groups) addValues(group.values, 'group', group.id)
  return {
    project,
    scenes: byId(project.scenes),
    layers,
    things: byId(project.things),
    looks,
    groups: byId(project.groups),
    values,
    controls: byId(usableControls(project.controls)),
    tilesets: byId(project.tilesets),
    paths: byId(project.paths.filter(startsAtOrigin)),
    assets: byId(project.assets.filter((asset) => assetProblem(asset) === null)),
  }
}

/** Does a Thing, a Group or "anything Solid" exist? */
export function copiesExist(index: ProjectIndex, ref: string): boolean {
  if (isThingId(ref)) return index.things.has(ref)
  if (isGroupId(ref)) return index.groups.has(ref)
  return isAnyTrait(ref)
}
/** The Things a mention can stand for, in project order. For "anything Solid", those that own the trait. Missing members are left out. */
export function thingsIn(index: ProjectIndex, ref: string): readonly Thing[] {
  return memberList(index, ref)
}
/**
 * The Look a Copy of this Thing uses where a rule names `look`: that one if it is its own, otherwise its own Look with
 * the same name. This is how "show Wave on Crew" works for a Group. Undefined: the Copy does not change or match.
 */
export function lookFor(index: ProjectIndex, thing: ThingId, look: LookId): Look | undefined {
  const wanted = index.looks.get(look)
  if (!wanted || wanted.thing === thing) return wanted?.look
  return lookNamed(index, thing, wanted.look.name)
}
/** Every Value a Copy of this Thing holds: its own, then those of its Groups in project order. */
export function valuesOf(index: ProjectIndex, thing: Thing): ValueDef[] {
  const { groups } = index.project
  return [...thing.values, ...groupsWith(index, thing.id).flatMap((i) => groups[i]?.values ?? [])]
}
export function nameOf(index: ProjectIndex, id: string): string {
  return (index.things.get(id) ?? index.groups.get(id) ?? index.scenes.get(id))?.name ?? id
}
