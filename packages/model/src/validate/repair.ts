// Puts right what can be put right without guessing at what the maker meant, and says so.
// It works on the fresh copy the schema made, so it may change it in place.
import { isTraitType, TRAITS } from '../catalogue/index.ts'
import type {
  Block,
  CopyPlacement,
  Id,
  Param,
  ProjectDoc,
  Rulebook,
  Scene,
  SettingData,
  Thing,
  TraitType,
  ValueData,
  ValueDef,
} from '../document.ts'
import { emptyLayer, emptyScene } from '../new-project.ts'
import { rulesIn } from '../rules/walk.ts'
import { type AddFinding, type FindingCode, short } from './findings.ts'

type Path = (string | number)[]
type Say = (code: FindingCode, path: Path, message: string) => void
const START: Record<ValueDef['type'], ValueData> = { number: 0, text: '', yesNo: false }
const typeName = (value: unknown): ValueDef['type'] | null =>
  typeof value === 'number'
    ? 'number'
    : typeof value === 'string'
      ? 'text'
      : typeof value === 'boolean'
        ? 'yesNo'
        : null

/** Limits the spec does not give; see docs/decisions.md. */
const FAR = 1_000_000
export const LIMITS = {
  viewSize: [16, 4096],
  scene: [1, 100_000],
  tile: [1, 1024],
  textSize: [1, 1000],
  fps: [0, 60],
  copySize: [0, 10_000],
  density: [0.25, 16],
  fullSpeed: [1, 1000],
  stepDistance: [4, 1000],
} as const

export function repair(project: ProjectDoc, add: AddFinding): void {
  const say: Say = (code, path, message) => add({ level: 'repair', code, path, message })

  /** Keeps a number finite and in range. */
  const fit = <K extends string>(
    object: { [P in K]?: number },
    key: K,
    [low, high]: readonly [number, number],
    fallback: number,
    path: Path,
    whole = false,
  ) => {
    const value = object[key]
    if (value === undefined) return
    let next: number = value
    if (!Number.isFinite(value)) {
      next = fallback
      say('not-finite', [...path, key], `This was not a number we can use. It is now ${fallback}.`)
    } else {
      const inside = Math.min(high, Math.max(low, value))
      next = whole ? Math.round(inside) : inside
      if (next !== value)
        say('out-of-range', [...path, key], `${value} is outside ${low} to ${high}. It is now ${next}.`)
    }
    object[key] = (next === 0 ? 0 : next) as (typeof object)[K]
  }
  const far = [-FAR, FAR] as const
  const fitPoint = (point: { x: number; y: number }, path: Path) => {
    fit(point, 'x', far, 0, path)
    fit(point, 'y', far, 0, path)
  }
  const fitValue = (def: ValueDef, path: Path) => {
    if (typeName(def.start) !== def.type) {
      def.start = START[def.type]
      say('wrong-type', [...path, 'start'], `${short(def.name)} started with the wrong kind of value.`)
    } else if (typeof def.start === 'number') fit(def as { start: number }, 'start', [-1e300, 1e300], 0, path)
  }

  // Scenes and layers first, because other repairs point at them.
  if (project.scenes.length === 0) {
    project.scenes.push(emptyScene())
    say('no-scenes', ['scenes'], 'The project had no scenes, so we added one.')
  }
  project.scenes.forEach((scene, s) => {
    if (scene.layers.length > 0) return
    scene.layers.push(emptyLayer())
    say('no-layers', ['scenes', s, 'layers'], `${short(scene.name)} had no layers, so we added one.`)
  })
  renameDuplicates(project, say)
  if (!project.scenes.some((scene) => scene.id === project.firstScene)) {
    project.firstScene = (project.scenes[0] as Scene).id
    say(
      'no-first-scene',
      ['firstScene'],
      'The first scene was missing, so the game starts with the first in the list.',
    )
  }

  fit(project.viewSize, 'width', LIMITS.viewSize, 640, ['viewSize'], true)
  fit(project.viewSize, 'height', LIMITS.viewSize, 360, ['viewSize'], true)
  if (project.palette.length > 32) {
    project.palette.length = 32
    say('too-many', ['palette'], 'A palette holds 32 colours. We kept the first 32.')
  }
  const valueTypes = new Map<Id, ValueDef['type']>()
  const fitValues = (defs: ValueDef[], path: Path) => {
    defs.forEach((def, i) => {
      fitValue(def, [...path, i])
      valueTypes.set(def.id, def.type)
    })
  }
  fitValues(project.values, ['values'])
  project.groups.forEach((group, i) => {
    fitValues(group.values, ['groups', i, 'values'])
  })
  const fitStarts = (record: Record<Id, ValueData> | undefined, path: Path) => {
    for (const [id, value] of Object.entries(record ?? {})) {
      const type = valueTypes.get(id)
      if (type === undefined) continue
      if (typeName(value) === type && (type !== 'number' || Number.isFinite(value))) continue
      delete (record as Record<Id, ValueData>)[id]
      say('wrong-type', [...path, id], 'This was the wrong kind of value, so the usual one is used.')
    }
  }
  const fitSettings = (type: string, settings: Record<string, SettingData>, path: Path) => {
    if (!isTraitType(type)) return
    const specs = TRAITS[type].settings
    for (const [key, value] of Object.entries(settings)) {
      const spec = Object.hasOwn(specs, key) ? specs[key] : undefined
      if (!spec) continue // An older version keeps a word it does not know.
      if (spec.type === 'number' && typeof value === 'number') {
        const usual = typeof spec.default === 'number' ? spec.default : 0
        fit(settings as Record<string, number>, key, [spec.min ?? -FAR, spec.max ?? FAR], usual, path)
        continue
      }
      const word = typeof value === 'string' && spec.options?.includes(value)
      const right =
        spec.type === 'yesNo'
          ? typeof value === 'boolean'
          : spec.type === 'option' || spec.type === 'number'
            ? word
            : typeof value === 'string'
      if (right) continue
      settings[key] = spec.default
      say(
        'wrong-type',
        [...path, key],
        `“${short(value)}” is not a setting for ${short(key)}, so the usual one is used.`,
      )
    }
  }

  project.things.forEach((thing, t) => {
    const path: Path = ['things', t]
    fitValues(thing.values, [...path, 'values'])
    fitStarts(thing.groupValues, [...path, 'groupValues'])
    fitTraits(thing, path, say)
    thing.traits.forEach((trait, i) => {
      fitSettings(trait.type, trait.settings, [...path, 'traits', i, 'settings'])
    })
    fitText(thing, path, say)
    if (thing.text) {
      fit(thing.text, 'size', LIMITS.textSize, 16, [...path, 'text'])
      fit(thing.text, 'width', [1, FAR], 160, [...path, 'text'])
      fit(thing.text, 'height', [1, FAR], 32, [...path, 'text'])
    }
    thing.looks.forEach((look, k) => {
      const at: Path = [...path, 'looks', k]
      fit(look, 'fps', LIMITS.fps, 8, at)
      fit(look, 'density', LIMITS.density, 1, at)
      fit(look, 'faces', far, 0, at)
      if (look.sound) {
        const { plays } = look.sound
        fit(look.sound, 'volume', [0, 100], 100, [...at, 'sound'])
        if (plays.kind === 'bySpeed')
          fit(plays, 'fullSpeed', LIMITS.fullSpeed, 200, [...at, 'sound', 'plays'])
        if (plays.kind === 'everyDistance')
          fit(plays, 'distance', LIMITS.stepDistance, 32, [...at, 'sound', 'plays'])
      }
      fit(look, 'solidHeight', [0, FAR], 0, at)
      fitPoint(look.anchor, [...at, 'anchor'])
      if (look.shape.kind !== 'none') fitPoint(look.shape, [...at, 'shape'])
      if (look.shape.kind === 'box') {
        fit(look.shape, 'w', [0, FAR], 16, [...at, 'shape'])
        fit(look.shape, 'h', [0, FAR], 16, [...at, 'shape'])
      } else if (look.shape.kind === 'circle') fit(look.shape, 'r', [0, FAR], 8, [...at, 'shape'])
      const drawn = look.facings.map(
        (facing) => facing !== null && 'frames' in facing && facing.frames.length > 0,
      )
      look.facings.forEach((facing, f) => {
        if (facing === null) return
        const where: Path = [...at, 'facings', f]
        if ('mirrorOf' in facing ? drawn[facing.mirrorOf] !== true || facing.mirrorOf === f : !drawn[f]) {
          look.facings[f] = null
          say('bad-mirror', where, 'This facing had no drawing of its own to use, so it counts as not drawn.')
        } else if ('frames' in facing) {
          facing.frames.forEach((frame, i) => {
            const on: Path = [...where, 'frames', i]
            for (const key of ['x', 'y'] as const) fit(frame, key, [0, FAR], 0, on, true)
            for (const key of ['w', 'h'] as const) fit(frame, key, [1, 4096], 16, on, true)
            fit(frame, 'hold', [1, 10_000], 1, on, true)
          })
        }
      })
    })
  })

  project.tilesets.forEach((tileset, i) => {
    const path: Path = ['tilesets', i]
    fit(tileset, 'tileWidth', LIMITS.tile, 32, path, true)
    fit(tileset, 'tileHeight', LIMITS.tile, 32, path, true)
    fit(tileset, 'density', LIMITS.density, 1, path)
    fit(tileset, 'margin', [0, 4096], 0, path, true)
    fit(tileset, 'spacing', [0, 4096], 0, path, true)
    tileset.tiles.forEach((tile, j) => {
      fit(tile, 'height', [0, FAR], 0, [...path, 'tiles', j])
    })
  })
  project.paths.forEach((line, i) => {
    line.points.forEach((point, j) => {
      fitPoint(point, ['paths', i, 'points', j])
    })
  })

  const heights = new Map(project.tilesets.map(({ id, tiles }) => [id, tiles.map((tile) => tile.height)]))
  project.scenes.forEach((scene, s) => {
    const path: Path = ['scenes', s]
    const layers = new Set(scene.layers.map((layer) => layer.id))
    fit(scene, 'width', LIMITS.scene, 640, path)
    fit(scene, 'height', LIMITS.scene, 360, path)
    fit(scene.view.tile, 'width', LIMITS.tile, 32, [...path, 'view', 'tile'], true)
    fit(scene.view.tile, 'height', LIMITS.tile, 32, [...path, 'view', 'tile'], true)
    fitPoint(scene.cameraStart, [...path, 'cameraStart'])
    fitValues(scene.values, [...path, 'values'])
    scene.layers.forEach((layer, i) => {
      const at: Path = [...path, 'layers', i]
      fit(layer, 'opacity', [0, 100], 100, at)
      fitPoint(layer.parallax, [...at, 'parallax'])
      if (layer.tiles?.blocks)
        layer.tiles.blocks = fitBlocks(
          heights.get(layer.tiles.tileset) ?? [],
          layer.tiles,
          [...at, 'tiles', 'blocks'],
          say,
        )
    })
    scene.copies.forEach((copy, i) => {
      const at: Path = [...path, 'copies', i]
      fitCopy(copy, scene, layers, at)
      fitStarts(copy.values, [...at, 'values'])
      for (const [type, change] of Object.entries(copy.traits ?? {})) {
        if (change.settings) fitSettings(type, change.settings, [...at, 'traits', type, 'settings'])
      }
    })
  })

  function fitCopy(copy: CopyPlacement, scene: Scene, layers: ReadonlySet<Id>, at: Path) {
    if (!layers.has(copy.layer)) {
      copy.layer = (scene.layers[0] as { id: Id }).id
      say('missing-layer', [...at, 'layer'], 'The layer was missing, so this is on the back layer.')
    }
    fitPoint(copy, at)
    fit(copy, 'height', [0, FAR], 0, at)
    fit(copy, 'facing', far, 0, at)
    fit(copy, 'z', far, 0, at)
    fit(copy, 'angle', far, 0, at)
    fit(copy, 'size', LIMITS.copySize, 100, at)
    fit(copy, 'opacity', [0, 100], 100, at)
    fit(copy, 'fill', [0, 100], 100, at)
  }

  const books: [Rulebook, Path][] = [
    [project.sharedRules, ['sharedRules']],
    ...project.scenes.map((scene, s): [Rulebook, Path] => [scene.rules, ['scenes', s, 'rules']]),
  ]
  for (const [book, start] of books) {
    for (const { rule, path } of rulesIn(book, 'shared', start)) {
      const steps = [...rule.when.flatMap((c) => ('any' in c ? c.any.flat() : [c])), ...rule.do]
      for (const step of steps) {
        for (const [key, value] of Object.entries(step.with)) {
          if (typeof value === 'number')
            fit(step.with as Record<string, number>, key, [-1e300, 1e300], 0, [...path, key])
        }
        const parts = 'juice' in step ? step.juice?.parts : undefined
        if (!parts) continue
        const at = [...path, 'juice', 'parts']
        if (parts.shake) {
          fit(parts.shake, 'pixels', [0, 12], 3, [...at, 'shake'])
          fit(parts.shake, 'seconds', [0, 2], 0.12, [...at, 'shake'])
        }
        if (parts.squash) {
          fit(parts.squash, 'percent', [0, 90], 20, [...at, 'squash'])
          fit(parts.squash, 'seconds', [0, 2], 0.15, [...at, 'squash'])
        }
        if (parts.flash) fit(parts.flash, 'seconds', [0, 1], 0.1, [...at, 'flash'])
        if (parts.burst) fit(parts.burst, 'count', [0, 500], 6, [...at, 'burst'], true)
        if (parts.sound) fit(parts.sound, 'volume', [0, 100], 60, [...at, 'sound'])
      }
      for (const [holder, key] of [
        [rule.pace, 'seconds'],
        [rule.loop, 'times'],
      ] as const) {
        const found = holder as Record<string, Param> | undefined
        if (typeof found?.[key] === 'number') fit(found as Record<string, number>, key, [0, 1e9], 1, path)
      }
    }
  }
}

function fitTraits(thing: Thing, path: Path, say: Say) {
  const seen = new Set<TraitType>()
  let mover = false
  thing.traits = thing.traits.filter((trait) => {
    if (seen.has(trait.type)) {
      say(
        'two-of-a-trait',
        [...path, 'traits'],
        `${short(thing.name)} had ${short(trait.type)} twice. We kept the first.`,
      )
      return false
    }
    seen.add(trait.type)
    if (trait.on && isTraitType(trait.type) && TRAITS[trait.type].mover) {
      if (mover) {
        trait.on = false
        say(
          'two-movers',
          [...path, 'traits'],
          `${short(thing.name)} had two movers on. Only the first is on now.`,
        )
      }
      mover = true
    }
    return true
  })
}

function fitText(thing: Thing, path: Path, say: Say) {
  if (thing.kind === 'picture') {
    if (!thing.text) return
    delete thing.text
    say('wrong-type', [...path, 'text'], `${short(thing.name)} is a picture, so its words were dropped.`)
    return
  }
  thing.text ??= {
    content: '',
    size: 16,
    colour: '#ffffff',
    align: 'centre',
    width: Number.NaN,
    height: Number.NaN,
  }
  const { width, height } = thing.text
  if (width > 0 && height > 0 && width < Number.POSITIVE_INFINITY && height < Number.POSITIVE_INFINITY) return
  thing.text.width = 160
  thing.text.height = 32
  say(
    'no-text-box',
    [...path, 'text'],
    `${short(thing.name)} had no size for its words, so it is now 160 by 32.`,
  )
}

/** Sorted by row, column, base; anything standing inside the block below it is dropped. */
function fitBlocks(
  heights: readonly number[],
  map: { columns: number; rows: number; blocks?: Block[] },
  path: Path,
  say: Say,
) {
  const sorted = (map.blocks ?? [])
    .filter(([column, row, at, tile]) => {
      const fits =
        Number.isInteger(column) &&
        Number.isInteger(row) &&
        Number.isInteger(tile) &&
        Number.isFinite(at) &&
        tile >= 1 &&
        at >= 0 &&
        column >= 0 &&
        row >= 0 &&
        column < map.columns &&
        row < map.rows
      if (!fits) say('out-of-range', path, 'A block was outside the map, so it was dropped.')
      return fits
    })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2])
  const kept: Block[] = []
  for (const block of sorted) {
    const below = kept.at(-1)
    const top = below ? below[2] + (heights[below[3] - 1] ?? 0) : 0
    if (
      below &&
      below[0] === block[0] &&
      below[1] === block[1] &&
      (block[2] < top || block[2] === below[2])
    ) {
      say(
        'blocks-overlap',
        path,
        `Two blocks overlapped at column ${block[0]}, row ${block[1]}. We kept the lower.`,
      )
    } else kept.push(block)
  }
  return kept
}

function renameDuplicates(project: ProjectDoc, say: Say) {
  const taken = new Set<Id>()
  const all: { owner: { id: Id }; path: Path }[] = []
  const add = (list: readonly { id: Id }[], path: Path) => {
    list.forEach((owner, i) => {
      all.push({ owner, path: [...path, i, 'id'] })
    })
  }
  all.push({ owner: project, path: ['id'] })
  add(project.scenes, ['scenes'])
  project.scenes.forEach((scene, s) => {
    add(scene.layers, ['scenes', s, 'layers'])
    add(scene.copies, ['scenes', s, 'copies'])
    add(scene.values, ['scenes', s, 'values'])
  })
  add(project.things, ['things'])
  project.things.forEach((thing, t) => {
    add(thing.looks, ['things', t, 'looks'])
    add(thing.values, ['things', t, 'values'])
  })
  add(project.groups, ['groups'])
  project.groups.forEach((group, g) => {
    add(group.values, ['groups', g, 'values'])
  })
  for (const key of ['values', 'controls', 'tilesets', 'paths', 'assets'] as const) add(project[key], [key])
  /** From top to bottom, as the maker sees them, so that the later of two equal ids is the one that changes. */
  const addItems = (items: Rulebook['items'], path: Path) => {
    items.forEach((item, i) => {
      const at = [...path, i]
      all.push({ owner: item, path: [...at, 'id'] })
      if (item.kind === 'section') addItems(item.items, [...at, 'items'])
      if (item.kind !== 'rule') return
      item.when.forEach((step, w) => {
        all.push({ owner: step, path: [...at, 'when', w, 'id'] })
        if ('any' in step)
          step.any.forEach((branch, b) => {
            add(branch, [...at, 'when', w, 'any', b])
          })
      })
      add(item.do, [...at, 'do'])
      addItems(item.rules ?? [], [...at, 'rules'])
    })
  }
  addItems(project.sharedRules.items, ['sharedRules', 'items'])
  project.scenes.forEach((scene, s) => {
    addItems(scene.rules.items, ['scenes', s, 'rules', 'items'])
  })
  // Every id is known before any new one is made up, so a new one never meets a later old one.
  const every = new Set(all.map(({ owner }) => owner.id))
  /** The next number to try for each base, so that many copies of one id do not count from 2 each time. */
  const next = new Map<Id, number>()
  for (const { owner, path } of all) {
    if (taken.has(owner.id)) {
      const old = owner.id
      const base = old.slice(0, 26)
      let n = next.get(base) ?? 2
      while (every.has(`${base}_${n}`)) n++
      next.set(base, n + 1)
      owner.id = `${base}_${n}`
      every.add(owner.id)
      say('duplicate-id', path, `Two things had the id ${old}. The later one is now ${owner.id}.`)
    }
    taken.add(owner.id)
  }
}
