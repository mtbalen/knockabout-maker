// What goes into an exported game: only what it can use, and none of the maker's own notes.
import { isWebLink } from '@knockabout/format'
import type {
  Action,
  AnyOf,
  Condition,
  Id,
  Layer,
  ProjectDoc,
  Rule,
  Rulebook,
  Thing,
  ValueDef,
} from '@knockabout/model'

type Item = Rulebook['items'][number]

const withoutNote = <T extends { note?: string }>(item: T): T => {
  const { note: _, ...rest } = item
  return rest as T
}
const values = (list: readonly ValueDef[]) => list.map(withoutNote)

const isOn = ({ off }: { off?: boolean }) => !off
/** An empty branch means "always", so one whose conditions are all off has to stay. */
const condition = (step: Condition | AnyOf): Condition | AnyOf =>
  'any' in step ? { ...step, any: step.any.map((branch) => branch.filter(isOn)) } : step
const action = (step: Action): Action => {
  if (!step.juice?.off) return step
  const { preset, strength } = step.juice
  return { ...step, juice: { preset, strength, off: true } }
}
function rule(whole: Rule): Rule {
  const { off, note: _, ...rest } = whole
  // It keeps its place, because an "otherwise" below it depends on it.
  if (off) {
    const { kind, id, otherwise } = whole
    return { kind, id, off, ...(otherwise ? { otherwise } : {}), when: [], do: [] }
  }
  return {
    ...rest,
    when: whole.when.filter(isOn).map(condition),
    do: whole.do.filter(isOn).map(action),
    ...(whole.rules ? { rules: whole.rules.map(rule) } : {}),
  }
}
function items(list: readonly Item[]): Item[] {
  return list.flatMap((item): Item[] => {
    if (item.kind === 'note') return []
    if (item.kind === 'rule') return [rule(item)]
    const { collapsed: _, ...section } = item
    return [{ ...section, items: item.off ? [] : (items(item.items) as typeof item.items) }]
  })
}
const book = (rulebook: Rulebook): Rulebook => ({ ...rulebook, items: items(rulebook.items) })
const layer = ({ editor: _, ...rest }: Layer): Layer => rest

const ID = /(?<![A-Za-z0-9_-])[a-z]_[A-Za-z0-9_-]{1,32}/g
/** Every id that is named anywhere inside, formulas included. So a field that is new to us is not missed. */
function idsIn(from: unknown, found: (id: Id) => void) {
  const left: unknown[] = [from]
  while (left.length > 0) {
    const next = left.pop()
    if (typeof next === 'string') for (const [id] of next.matchAll(ID)) found(id)
    else if (Array.isArray(next)) for (const each of next) left.push(each)
    else if (typeof next === 'object' && next !== null)
      for (const [key, each] of Object.entries(next)) left.push(key, each)
  }
}

/** Follows ids from the scenes and the shared rules. A Group that is named brings its Things, which rules can make. */
function usedIds(project: ProjectDoc): ReadonlySet<Id> {
  const { scenes, sharedRules, things, groups, tilesets, paths, assets } = project
  const parts = new Map<Id, unknown>(
    [things, groups, tilesets, paths, assets.map(({ id }) => ({ id }))].flat().map((part) => [part.id, part]),
  )
  const used = new Set<Id>()
  const left: unknown[] = [scenes, sharedRules]
  while (left.length > 0)
    idsIn(left.pop(), (id) => {
      if (!parts.has(id) || used.has(id)) return
      used.add(id)
      left.push(parts.get(id))
    })
  return used
}

/** The same game, step for step. `project` is what validate() gave. */
export function trimProject(project: ProjectDoc): ProjectDoc {
  const plain: ProjectDoc = {
    ...project,
    scenes: project.scenes.map((scene) => ({
      ...scene,
      layers: scene.layers.map(layer),
      values: values(scene.values),
      rules: book(scene.rules),
    })),
    things: project.things.map((thing: Thing) => ({ ...withoutNote(thing), values: values(thing.values) })),
    groups: project.groups.map((group) => ({ ...group, values: values(group.values) })),
    values: values(project.values),
    palette: [],
    sharedRules: book(project.sharedRules),
  }
  const used = usedIds(plain)
  const isUsed = ({ id }: { id: Id }) => used.has(id)
  return {
    ...plain,
    things: plain.things.filter(isUsed),
    // A Group also gives Values to its Things, named or not.
    groups: plain.groups
      .map((group) => ({ ...group, things: group.things.filter((id) => used.has(id)) }))
      .filter((group) => group.things.length > 0 || isUsed(group)),
    tilesets: plain.tilesets.filter(isUsed),
    paths: plain.paths.filter(isUsed),
    // An address that is no web page may be a folder on the maker's computer.
    assets: plain.assets
      .filter(isUsed)
      .map(({ recipe: _, ...asset }) => (isWebLink(asset.sourceUrl) ? asset : { ...asset, sourceUrl: '' })),
  }
}
