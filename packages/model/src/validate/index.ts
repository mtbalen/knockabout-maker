import * as v from 'valibot'
import { isSaturatedRed, isTraitType, TRAITS } from '../catalogue/index.ts'
import type { ProjectDoc, RuleId } from '../document.ts'
import { isGroupId } from '../ids.ts'
import {
  assetProblem,
  copiesExist,
  indexProject,
  MAX_CONTROLS_EACH,
  MAX_COPIES,
  noTouchButtons,
  type ProjectIndex,
  startsAtOrigin,
  tilesProblem,
  usableControls,
} from '../project-index.ts'
import { allRules } from '../rules/walk.ts'
import { MAX_ERRORS } from './bounded.ts'
import { type AddFinding, type Finding, type FindingCode, Findings, short, showPath } from './findings.ts'
import { migrate } from './migrate.ts'
import { repair } from './repair.ts'
import { checkRules, exprType } from './rules.ts'
import { projectSchema } from './schema.ts'

export { type Finding, type FindingCode, type FindingLevel, showPath } from './findings.ts'
export { FORMAT, MIGRATIONS, type MigrateResult, type Migration, migrate } from './migrate.ts'

export type ValidateResult =
  | {
      ok: true
      /** A fresh copy, repaired. The input is never changed. */
      project: ProjectDoc
      index: ProjectIndex
      findings: Finding[]
      /** Rules the runtime must skip, with everything nested in them. */
      unfinished: ReadonlySet<RuleId>
      /** The format the file had before migration. */
      from: number
    }
  | { ok: false; findings: Finding[] }

/** Spec 06 section 5. */
export const MAX_JSON_CHARACTERS = 20 * 1024 * 1024
const MAX_DEPTH = 64
const MAX_ASSETS = 900
const MAX_TOTAL_BYTES = 250 * 1024 * 1024
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])

const refusal = (code: FindingCode, message: string, path: Finding['path'] = []): Finding => ({
  level: 'refuse',
  code,
  path,
  message,
})
const refuse = (...findings: Finding[]): ValidateResult => ({ ok: false, findings })

/** Without recursion, so a hostile file cannot exhaust the stack. */
function structureProblem(json: unknown): Finding | null {
  let level: unknown[] = [json]
  for (let depth = 0; level.length > 0; depth++) {
    if (depth > MAX_DEPTH)
      return refusal('over-limit', `The project is nested more than ${MAX_DEPTH} levels deep.`)
    const next: unknown[] = []
    for (const value of level) {
      if (typeof value !== 'object' || value === null) continue
      if (!Array.isArray(value)) {
        for (const key of Object.getOwnPropertyNames(value)) {
          if (FORBIDDEN.has(key))
            return refusal('unknown-field', `The project holds a field named ${short(key)}.`)
        }
      }
      for (const inner of Object.values(value)) next.push(inner)
    }
    level = next
  }
  return null
}

function shapeFinding(issue: v.BaseIssue<unknown>): Finding {
  const path = (issue.path ?? []).map((part) => part.key as string | number)
  const where = showPath(path) || 'The project'
  if (issue.expected === 'never') return refusal('unknown-field', `${where} is a field we do not know.`, path)
  if (issue.received === 'undefined') return refusal('wrong-shape', `${where} is missing.`, path)
  const said = issue.message.startsWith('should')
    ? issue.message
    : `should be ${issue.expected ?? 'something else'}`
  return refusal('wrong-shape', `${where} ${said}.`, path)
}

/** Only totals that would make the file unsafe to read. */
function limitProblems(project: ProjectDoc): Finding[] {
  const out: Finding[] = []
  if (project.assets.length > MAX_ASSETS) {
    out.push(
      refusal('over-limit', `A project holds at most ${MAX_ASSETS} pictures, sounds and fonts.`, ['assets']),
    )
  }
  const total = project.assets.reduce((sum, asset) => sum + (assetProblem(asset) ? 0 : asset.bytes), 0)
  if (total > MAX_TOTAL_BYTES) {
    out.push(refusal('over-limit', 'The pictures and sounds add up to more than 250 MB.', ['assets']))
  }
  return out
}

/** Parts that are present but cannot be used. They stay in the document and count as missing. */
function unusableParts(project: ProjectDoc, add: AddFinding): void {
  const warn = (code: FindingCode, message: string, path: Finding['path']) =>
    add({ level: 'warn', code, path, message })
  project.assets.forEach((asset, i) => {
    const problem = assetProblem(asset)
    if (problem === 'name')
      warn('bad-file-name', `${short(asset.name)} has a file name we cannot use.`, ['assets', i, 'file'])
    if (problem === 'size') warn('over-limit', `${short(asset.name)} is too large to use.`, ['assets', i])
  })
  const usable = new Set(usableControls(project.controls))
  project.controls.forEach((control, i) => {
    if (usable.has(control)) return
    warn(
      'over-limit',
      `${short(control.name)} is beyond the ${MAX_CONTROLS_EACH} controls a player can have.`,
      ['controls', i],
    )
  })
  project.things.forEach((thing, t) => {
    thing.looks.forEach((look, i) => {
      if (look.faces === undefined || look.facings.length === 1) return
      const message = `${short(look.name)} is drawn in ${look.facings.length} directions, so where it faces is not used.`
      warn('faces-of-many', message, ['things', t, 'looks', i, 'faces'])
    })
  })
  if (noTouchButtons(project.controls)) {
    const message =
      'No control has a button on a touch screen. On a phone one can only press what the game itself shows.'
    warn('no-touch-buttons', message, ['controls'])
  }
  project.paths.forEach((line, i) => {
    if (!startsAtOrigin(line)) {
      warn('bad-path', `${short(line.name)} does not start at (0, 0), so nothing will follow it.`, [
        'paths',
        i,
        'points',
        0,
      ])
    }
  })
  project.scenes.forEach((scene, s) => {
    if (scene.copies.length > MAX_COPIES) {
      const message = `${short(scene.name)} has more than ${MAX_COPIES} Copies. Those after that will be missing in play.`
      warn('over-limit', message, ['scenes', s, 'copies'])
    }
    scene.layers.forEach((layer, l) => {
      const problem = layer.tiles && tilesProblem(layer.tiles)
      if (problem)
        warn('bad-tiles', `The tiles of ${short(layer.name)} ${problem}.`, [
          'scenes',
          s,
          'layers',
          l,
          'tiles',
        ])
    })
  })
  for (const { rule, path } of allRules(project)) {
    for (const act of rule.do) {
      const colour = act.juice?.parts?.flash?.colour
      if (!colour || !isSaturatedRed(colour)) continue
      const message =
        'Strong red flashes can cause seizures, so this flash is not shown. Choose another colour.'
      add({ level: 'warn', code: 'red-flash', path, message, rule: rule.id, step: act.id })
    }
  }
}

/** Missing things outside rules, and other oddities. The game runs with 02 section 2's stand-ins. */
function documentFindings(index: ProjectIndex, add: AddFinding): void {
  const { project } = index
  const warn = (code: FindingCode, message: string, path: Finding['path']) =>
    add({ level: 'warn', code, path, message })
  const need = (found: unknown, what: string, path: Finding['path']) => {
    if (!found) warn('missing-reference', `This ${what} is missing.`, path)
  }
  const words = (expr: unknown, place: string, path: Finding['path']) => {
    if (typeof expr !== 'object' || expr === null) return
    const type = exprType(index, place, expr as { f: string })
    if (Array.isArray(type))
      add({ level: 'unfinished', code: type[0], path, message: `${type[1]} The words will be empty.` })
  }
  const traitSettings = (
    type: string,
    settings: Readonly<Record<string, unknown>> | undefined,
    path: Finding['path'],
  ) => {
    if (!isTraitType(type)) {
      warn('unknown-word', `This version does not know the trait ${short(type)}. It is kept.`, path)
      return
    }
    for (const [key, value] of Object.entries(settings ?? {})) {
      const spec = Object.hasOwn(TRAITS[type].settings, key) ? TRAITS[type].settings[key] : undefined
      if (!spec) {
        warn('unknown-word', `This version does not know the setting ${short(key)}. It is kept.`, [
          ...path,
          key,
        ])
        continue
      }
      if (typeof value !== 'string' || value === '' || spec.options?.includes(value)) continue
      if (spec.type === 'path') need(index.paths.has(value), 'path', [...path, key])
      if (spec.type === 'control') need(index.controls.has(value), 'control', [...path, key])
      if (spec.type === 'thing') need(copiesExist(index, value), 'Thing or Group', [...path, key])
    }
  }

  const pixelDensity = (name: string, density = 1, path: Finding['path']) => {
    if (project.picture !== 'pixel' || density === 1) return
    warn('density-in-pixels', `This is a pixel project, so ${short(name)} will lose its finer detail.`, path)
  }
  const names = new Set<string>()
  project.things.forEach((thing, t) => {
    const path = ['things', t]
    if (names.has(thing.name))
      warn('same-name', `Two Things are called ${short(thing.name)}.`, [...path, 'name'])
    names.add(thing.name)
    thing.looks.forEach((look, k) => {
      const at = [...path, 'looks', k]
      if (look.sound) {
        const kind = index.assets.get(look.sound.sound)?.kind
        need(kind === 'sound' || kind === 'music', 'sound', [...at, 'sound'])
      }
      pixelDensity(look.name, look.density, [...at, 'density'])
      look.facings.forEach((facing, f) => {
        if (!facing || !('frames' in facing)) return
        facing.frames.forEach((frame, i) => {
          need(index.assets.has(frame.image), 'picture', [...path, 'looks', k, 'facings', f, 'frames', i])
        })
      })
    })
    thing.traits.forEach((trait, i) => {
      traitSettings(trait.type, trait.settings, [...path, 'traits', i, 'settings'])
    })
    if (thing.text) {
      words(thing.text.content, 'thing', [...path, 'text', 'content'])
      if (thing.text.font) need(index.assets.has(thing.text.font), 'font', [...path, 'text', 'font'])
    }
  })
  project.groups.forEach((group, g) => {
    group.things.forEach((id, i) => {
      need(index.things.has(id), 'Thing', ['groups', g, 'things', i])
    })
  })
  project.tilesets.forEach((tileset, i) => {
    need(index.assets.has(tileset.image), 'picture', ['tilesets', i, 'image'])
    const { name, tileWidth, tileHeight, density = 1 } = tileset
    pixelDensity(name, density, ['tilesets', i, 'density'])
    if (!Number.isInteger(tileWidth / density) || !Number.isInteger(tileHeight / density)) {
      const size = `${tileWidth / density} by ${tileHeight / density}`
      warn('uneven-tiles', `One tile of ${short(name)} is ${size} in the game, so gaps may show.`, [
        'tilesets',
        i,
      ])
    }
  })
  project.scenes.forEach((scene, s) => {
    scene.fadeFor?.forEach((ref, i) => {
      if (ref === 'player') return
      const what = isGroupId(ref) ? 'Group' : 'Thing'
      need(copiesExist(index, ref), what, ['scenes', s, 'fadeFor', i])
    })
    if (scene.music) need(index.assets.has(scene.music), 'music', ['scenes', s, 'music'])
    scene.layers.forEach((layer, l) => {
      if (layer.tiles)
        need(index.tilesets.has(layer.tiles.tileset), 'tileset', ['scenes', s, 'layers', l, 'tiles'])
    })
    scene.copies.forEach((copy, c) => {
      const path = ['scenes', s, 'copies', c]
      need(index.things.has(copy.thing), 'Thing', [...path, 'thing'])
      if (copy.look) need(index.looks.get(copy.look)?.thing === copy.thing, 'Look', [...path, 'look'])
      if (copy.text !== undefined) words(copy.text, scene.id, [...path, 'text'])
      for (const [type, change] of Object.entries(copy.traits ?? {})) {
        traitSettings(type, change.settings, [...path, 'traits', type, 'settings'])
      }
    })
  })
  project.assets.forEach((asset, i) => {
    if (asset.licence === 'custom' && !asset.licenceText) {
      warn('no-licence-text', `${short(asset.name)} has its own licence but no licence text.`, ['assets', i])
    }
  })
  for (const { rule, path } of allRules(project)) {
    for (const act of rule.do) {
      const sound = act.juice?.parts?.sound?.sound
      const played =
        act.act === 'sound.play' ? act.with.sound : act.act === 'music.play' ? act.with.music : undefined
      for (const id of [sound, played]) {
        if (typeof id !== 'string' || index.assets.has(id)) continue
        const message = 'This sound is missing, so it will be silent.'
        add({ level: 'warn', code: 'missing-reference', path, message, rule: rule.id, step: act.id })
      }
    }
  }
}

/** Checks parsed JSON. Runs on opening, on hot replace, and in the editor after each edit. Never throws. */
export function validate(json: unknown): ValidateResult {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return refuse(refusal('not-json', 'This is not a Knockabout project.'))
  }
  const structure = structureProblem(json)
  if (structure) return refuse(structure)
  const migrated = migrate(json as Record<string, unknown>)
  if (!migrated.ok) return refuse(refusal(migrated.code, migrated.message, ['format']))
  const shaped = v.safeParse(projectSchema, migrated.json)
  if (!shaped.success) {
    const errors = shaped.issues.slice(0, MAX_ERRORS).map(shapeFinding)
    if (shaped.issues.length > MAX_ERRORS)
      errors.push(refusal('more', `There is more wrong. These are the first ${MAX_ERRORS} mistakes.`))
    return refuse(...errors)
  }
  const project = shaped.output
  const limits = limitProblems(project)
  if (limits.length > 0) return refuse(...limits)
  const found = new Findings()
  repair(project, found.add)
  const index = indexProject(project)
  unusableParts(project, found.add)
  documentFindings(index, found.add)
  checkRules(index, found.add)
  const { list: findings, unfinished } = found
  return { ok: true, project, index, findings, unfinished, from: migrated.from }
}

/** Checks the text of project.json. */
export function readProject(source: string): ValidateResult {
  if (source.length > MAX_JSON_CHARACTERS)
    return refuse(refusal('over-limit', 'The project file is larger than 20 MB.'))
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch {
    return refuse(refusal('not-json', 'This is not a Knockabout project, or it is damaged.'))
  }
  return validate(json)
}
