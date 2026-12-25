// Copying rules between scenes and projects. What is copied carries the names it speaks of, so that a paste elsewhere
// can find its own Crab. It comes from outside, so it is checked like a file.
import {
  type Action,
  type Condition,
  type Id,
  indexProject,
  type ProjectDoc,
  validate,
} from '@knockabout/model'
import { swapId } from './commands.ts'
import { bookOf, changeBook, type Random, type Row, renewRows, renewStep } from './rule-edits.ts'
import type { Book, Step } from './sentence.ts'

export const CLIP_TYPE = 'application/x-knockabout-rules'
type Kind = 'thing' | 'group' | 'value' | 'scene' | 'look' | 'layer' | 'control' | 'asset'
interface Named {
  id: Id
  kind: Kind
  name: string
  /** The Thing or Group a Value or Look belongs to. */
  of?: string
}
export type Clip = { knockabout: 'rules'; names: Named[] } & ({ rows: Row[] } | { steps: Step[] })

function everyName(project: ProjectDoc): Named[] {
  const index = indexProject(project)
  const owner = (id: Id) => (index.things.get(id) ?? index.groups.get(id))?.name
  const plain = (kind: Kind, list: readonly { id: Id; name: string }[]) =>
    list.map(({ id, name }): Named => ({ id, kind, name }))
  return [
    ...plain('thing', project.things),
    ...plain('group', project.groups),
    ...plain('scene', project.scenes),
    ...plain('control', project.controls),
    ...plain('asset', project.assets),
    ...project.scenes.flatMap(({ layers }) => plain('layer', layers)),
    ...[...index.values].map(([id, { def, owner: by }]): Named => {
      const of = owner(by)
      return { id, kind: 'value', name: def.name, ...(of ? { of } : {}) }
    }),
    ...[...index.looks].map(([id, { look, thing }]): Named => {
      const of = owner(thing)
      return { id, kind: 'look', name: look.name, ...(of ? { of } : {}) }
    }),
  ]
}
/** Every id in a rule, in its formulas too. */
function idsIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') for (const [id] of value.matchAll(/\b[a-z]_[\w-]+/g)) out.add(id)
  else if (typeof value === 'object' && value !== null)
    for (const inner of Object.values(value)) idsIn(inner, out)
  return out
}
export function makeClip(project: ProjectDoc, what: { rows: Row[] } | { steps: Step[] }): Clip {
  const ids = idsIn(what)
  return { knockabout: 'rules', names: everyName(project).filter(({ id }) => ids.has(id)), ...what }
}

const MOST = 2_000_000
export function readClip(text: string): Clip | null {
  if (text.length > MOST) return null
  try {
    const clip = JSON.parse(text) as Partial<Clip> & { rows?: unknown; steps?: unknown }
    if (clip?.knockabout !== 'rules' || !Array.isArray(clip.names)) return null
    if (!Array.isArray(clip.rows) && !Array.isArray(clip.steps)) return null
    const named = clip.names.every((each) => typeof each?.id === 'string' && typeof each?.name === 'string')
    return named ? (clip as Clip) : null
  } catch {
    return null
  }
}

export interface Fitted<T> {
  what: T
  /** Names that this project does not have. */
  missing: Named[]
}
/** Finds this project's own Things and Values for the names in a clip. */
export function fitClip<T>(project: ProjectDoc, clip: Clip, what: T): Fitted<T> {
  const here = everyName(project)
  const ids = new Set(here.map(({ id }) => id))
  const missing: Named[] = []
  let fitted = what
  for (const name of clip.names) {
    if (ids.has(name.id)) continue
    const match = here.find(
      (each) => each.kind === name.kind && each.name === name.name && each.of === name.of,
    )
    if (match) fitted = swapId(fitted, name.id, match.id)
    else missing.push(name)
  }
  return { what: fitted, missing }
}
/** What could stand in for a missing name. */
export const standIns = (project: ProjectDoc, { kind }: Named): Named[] =>
  everyName(project).filter((each) => each.kind === kind || (kind === 'thing' && each.kind === 'group'))

/** New rows with new ids, or null if they are not rules at all. */
export function pasteRows(project: ProjectDoc, book: Book, clip: Clip, random: Random): Fitted<Row[]> | null {
  if (!('rows' in clip)) return null
  try {
    const fitted = fitClip(project, clip, renewRows(clip.rows, random))
    return isSound(project, book, (rows) => [...rows, ...fitted.what]) ? fitted : null
  } catch {
    return null
  }
}
export function pasteSteps(project: ProjectDoc, clip: Clip, random: Random): Fitted<Step[]> | null {
  if (!('steps' in clip)) return null
  try {
    const fitted = fitClip(
      project,
      clip,
      clip.steps.map((step) => renewStep(step, random)),
    )
    const when = fitted.what.filter((step): step is Condition => 'test' in step)
    const acts = fitted.what.filter((step): step is Action => 'act' in step)
    if (when.length + acts.length !== fitted.what.length) return null
    const sound = isSound(project, 'shared', (rows) => [
      ...rows,
      { kind: 'rule', id: 'r_clip', when, do: acts },
    ])
    return sound ? fitted : null
  } catch {
    return null
  }
}
/** Would the project still open with this in it? */
function isSound(project: ProjectDoc, book: Book, change: (rows: Row[]) => Row[]): boolean {
  return bookOf(project, book) !== undefined && validate(changeBook(project, book, change)).ok
}
