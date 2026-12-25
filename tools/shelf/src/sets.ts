// Reads one set of pictures, as README.md lays it out. What is wrong is said in plain words, all of it at once, for the
// person or the model that drew it.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Facing, Look, Thing, Tileset, TraitAttachment } from '@knockabout/model'
import {
  blank,
  drawSvg,
  type Picture,
  part,
  paste,
  readPng,
  solidPart,
  svgProblem,
  svgSize,
} from './pictures.ts'
import { GROUPS, ownedName, SLUG, STYLES, TRAIT_NAMES, trait, VIEWS } from './words.ts'

export type Json = Record<string, unknown>
type View = (typeof VIEWS)[number]
interface Common {
  id: string
  name: string
  description: string
  words: string[]
  group: string
  sounds: string[]
  /** Sources of the models that it is rendered from. */
  from: string[]
}
/** A shot ends at something solid or outside the scene, and not after 3 seconds: placed by hand, it would just vanish. */
const BY_ITSELF: Partial<Record<TraitAttachment['type'], TraitAttachment['settings']>> = {
  projectile: { lifetime: 0 },
}
/** Seen from the side, whoever goes left is the same picture the other way round. In eight directions, so that one who flies steeply still looks where it goes. */
const LEFT_TOO: readonly Facing[] = [null, null, null, { mirrorOf: 0 }, null, null, null]
/** What walks, swims or drives. Not shots and balls: they turn round with their angle, and only a Look with one facing does. */
const goesLeft = (group: string, traits: readonly { type: string }[]) =>
  !traits.some(({ type }) => type === 'projectile') &&
  (['People', 'Creatures', 'Vehicles'].includes(group) ||
    traits.some(({ type }) =>
      ['platformWalker', 'topDownMover', 'chaser', 'pathFollower', 'car'].includes(type),
    ))
export interface Sheet {
  picture: Picture
  density: number
}
export type ReadyItem = Common &
  (
    | { kind: 'thing'; sheet: Sheet; thing: Thing }
    | { kind: 'tiles'; sheet: Sheet; tileset: Tileset; first?: number }
    | { kind: 'backdrop'; colour: string; layers: { sheet: Sheet; follows: number }[] }
  )
export interface ReadySet {
  set: string
  title: string
  about: string
  source: string
  style: (typeof STYLES)[number]
  view: View
  items: ReadyItem[]
}
export interface Read {
  set: ReadySet | null
  /** It cannot go in. */
  wrong: string[]
  /** It can, but somebody should look. */
  look: string[]
}
/** Picture pixels per unit for what is drawn here. */
const DRAWN = 4
const BACKDROP = 2
const MOST = 4096

const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)
type Box = { x: number; y: number; w: number; h: number }
/** Megabytes of one Thing's frames, unpacked. */
const HEAVY = 16
/** What is drawn in any of these, in whole units, with one unit of room. All of the frame if nothing is drawn. */
function boundsOf(frames: readonly Picture[], unit: number): Box {
  const { width = 0, height = 0 } = frames[0] ?? {}
  const seen = frames.flatMap((frame) => solidPart(frame) ?? [])
  if (seen.length === 0) return { x: 0, y: 0, w: width, h: height }
  const from = (n: number) => Math.max(0, (Math.floor(n / unit) - 1) * unit)
  const to = (n: number, most: number) => Math.min(most, (Math.ceil(n / unit) + 1) * unit)
  const [x, y] = [from(Math.min(...seen.map((one) => one.x))), from(Math.min(...seen.map((one) => one.y)))]
  return {
    ...{ x, y },
    w: to(Math.max(...seen.map((one) => one.x + one.w)), width) - x,
    h: to(Math.max(...seen.map((one) => one.y + one.h)), height) - y,
  }
}
/** Looks that show the same frame get one cut around them all, where that takes less room: then the frame is kept once. */
export function sharedCuts(looks: readonly (readonly Picture[])[], alone: readonly Box[]): Box[] {
  const names = looks.map((frames) =>
    frames.map(({ width, data }) => `${width} ${createHash('sha256').update(data).digest('hex')}`),
  )
  const room = (cuts: readonly Box[]) =>
    [
      ...new Map(
        names.flatMap((own, n) => {
          const { x, y, w, h } = cuts[n] as Box
          return own.map((name) => [`${name} ${x} ${y} ${w} ${h}`, w * h] as const)
        }),
      ).values(),
    ].reduce((sum, each) => sum + each, 0)
  let best = [...alone]
  for (let n = 1; n < looks.length; n++)
    for (let m = 0; m < n; m++) {
      if (!names[n]?.some((name) => names[m]?.includes(name))) continue
      const [a, b] = [best[m] as Box, best[n] as Box]
      const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
      const both = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
      // All that have one of the two cuts by now go along.
      const tried = best.map((cut, i) => (i === m || i === n || cut === a || cut === b ? both : cut))
      if (room(tried) < room(best)) best = tried
    }
  return best
}
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== ''
const numbers = (x: unknown, count: number): x is number[] =>
  Array.isArray(x) && x.length === count && x.every((n) => typeof n === 'number' && Number.isFinite(n))

export async function readSet(folder: string): Promise<Read> {
  const wrong: string[] = []
  const look: string[] = []
  const say = (where: string, what: string) => void wrong.push(where === '' ? what : `${where}: ${what}`)
  const nothing = (where: string, what: string): null => {
    say(where, what)
    return null
  }
  const main = join(folder, 'set.json')
  if (!existsSync(main)) return { set: null, wrong: [`There is no set.json in ${folder}.`], look }
  let json: unknown
  try {
    json = JSON.parse(readFileSync(main, 'utf8'))
  } catch (error) {
    return { set: null, wrong: [`set.json is not JSON: ${(error as Error).message}`], look }
  }
  if (!isObject(json)) return { set: null, wrong: ['set.json must be an object: { … }'], look }
  const { set, title, about, source, style, view, density, items } = json
  const KNOWN = ['set', 'title', 'about', 'source', 'style', 'view', 'density', 'items', '$schema']
  for (const key of Object.keys(json)) if (!KNOWN.includes(key)) say('', `"${key}" is not known`)
  const name = folder
    .replace(/[/\\]+$/, '')
    .split(/[/\\]/)
    .at(-1)
  if (!isText(set) || !SLUG.test(set) || set.length > 40)
    say('', '"set" must be small letters, digits and hyphens')
  else if (set !== name) say('', `"set" is "${set}", but the folder is called "${name}"`)
  if (!isText(title)) say('', '"title" is missing')
  if (!isText(about)) say('', '"about" is missing: one line')
  if (!isText(source) || !SLUG.test(source))
    say('', '"source" is missing. For our own pictures: "knockabout-art"')
  if (!STYLES.includes(style as never)) say('', `"style" must be one of ${STYLES.join(', ')}`)
  if (!VIEWS.includes(view as never)) say('', `"view" must be one of ${VIEWS.join(', ')}`)
  if (density !== undefined && !(typeof density === 'number' && density >= 0.25 && density <= 16))
    say('', '"density" must be a number from 0.25 to 16')
  if (!Array.isArray(items) || items.length === 0) say('', '"items" must be a list of what is in the set')
  if (wrong.length > 0) return { set: null, wrong, look }

  const used = new Set<string>(['set.json'])
  const isIsometric = view === 'isometric'
  const pngDensity = (density as number | undefined) ?? (style === 'pixel' ? 1 : DRAWN)
  const drawnFiles = new Map<string, Promise<Picture | null>>()
  /** One file, at the size it has in the game. */
  const load = (where: string, file: unknown, scale: number, at: number): Promise<Picture | null> => {
    if (!isText(file) || /^[/\\]|\.\.|\\/.test(file)) {
      say(where, `${JSON.stringify(file)} is not a file name in this folder`)
      return Promise.resolve(null)
    }
    used.add(file)
    const path = join(folder, file)
    if (!existsSync(path)) {
      say(where, `the file ${file} is not there`)
      return Promise.resolve(null)
    }
    const key = `${file} ${scale} ${at}`
    const known = drawnFiles.get(key)
    if (known) return known
    const reading = (async () => {
      if (/\.svg$/i.test(file)) {
        const svg = readFileSync(path, 'utf8')
        const problem = svgProblem(svg)
        const size = svgSize(svg)
        if (problem || !size) return void say(where, `${file} ${problem}`)
        const width = Math.round(size.width * scale * at)
        const height = Math.round(size.height * scale * at)
        if (width > MOST || height > MOST)
          return void say(where, `${file} would be ${width} × ${height} pixels, and ${MOST} is the most`)
        const drawn = await drawSvg(svg, width)
        if (drawn.height === height) return drawn
        const whole = blank(width, height)
        paste(whole, part(drawn, 0, 0, width, Math.min(height, drawn.height)), 0, 0)
        return whole
      }
      if (!/\.png$/i.test(file)) return void say(where, `${file} must be an SVG or a PNG`)
      if (scale !== 1) return void say(where, '"scale" is for SVG only')
      const png = readPng(readFileSync(path))
      if (Math.max(png.width, png.height) > MOST)
        return void say(where, `${file} is larger than ${MOST} pixels`)
      return png
    })().then(
      (picture) => picture ?? null,
      (error: Error) => {
        say(where, `${file} cannot be read: ${error.message ?? String(error)}`)
        return null
      },
    )
    drawnFiles.set(key, reading)
    return reading
  }
  /** A list of files, or a strip. Null: something is wrong, and it was said. */
  const framesOf = async (where: string, what: unknown, scale: number): Promise<Picture[] | null> => {
    if (Array.isArray(what) && what.length > 0) {
      const all = await Promise.all(what.map((file) => load(where, file, scale, DRAWN)))
      return all.includes(null) ? null : (all as Picture[])
    }
    if (isObject(what) && isText(what.strip)) {
      const { strip, count } = what
      if (!(Number.isInteger(count) && (count as number) > 0))
        return nothing(where, 'a strip needs "count", the number of its frames')
      const whole = await load(where, strip, scale, DRAWN)
      if (!whole) return null
      const wide = whole.width / (count as number)
      if (!Number.isInteger(wide))
        return nothing(where, `${strip} is ${whole.width} pixels wide, which is not ${count} equal frames`)
      return Array.from({ length: count as number }, (_, i) => part(whole, i * wide, 0, wide, whole.height))
    }
    say(where, '"frames" must be a list of files, or { "strip": file, "count": number }')
    return null
  }

  const ids = new Set<string>()
  const names = new Set<string>()
  const ready: ReadyItem[] = []
  for (const [i, item] of (items as unknown[]).entries()) {
    if (!isObject(item)) {
      say(`items[${i}]`, 'must be an object')
      continue
    }
    const where = isText(item.id) ? item.id : `items[${i}]`
    const before = wrong.length
    if (!isText(item.id) || !SLUG.test(item.id)) say(where, '"id" must be small letters, digits and hyphens')
    else if (ids.has(item.id)) say(where, 'this id is used twice')
    if (`${set}-${item.id}`.length > 60) say(where, 'set and id together are longer than 60 letters')
    ids.add(where)
    if (!isText(item.name)) say(where, '"name" is missing')
    else {
      if (names.has(item.name.toLowerCase())) say(where, `the name ${item.name} is used twice`)
      names.add(item.name.toLowerCase())
      if (item.name.length > 32) say(where, `the name ${item.name} is too long: 32 letters at most`)
      if (item.name[0] !== item.name[0]?.toUpperCase()) say(where, 'the name must begin with a capital')
    }
    if (!isText(item.description))
      say(where, '"description" is missing: one line for those who cannot see it')
    else if (item.description.length > 160) say(where, 'the description is longer than 160 letters')
    if (!isText(item.words)) say(where, '"words" is missing: what else somebody might type')
    if (!GROUPS.includes(item.group as never)) say(where, `"group" must be one of: ${GROUPS.join(', ')}`)
    const owned = ownedName(`${item.id} ${item.name} ${item.description} ${item.words}`)
    if (owned) say(where, `"${owned}" belongs to somebody`)
    for (const list of ['from', 'sounds'] as const)
      if (item[list] !== undefined && !(Array.isArray(item[list]) && item[list].every(isText)))
        say(where, `"${list}" must be a list of words`)
    const known = ['id', 'kind', 'name', 'description', 'words', 'group', 'from', 'sounds']
    const more = {
      thing: ['looks', 'traits', 'body', 'ground', 'scale', 'anchor', 'solidHeight'],
      tiles: ['tile', 'columns', 'file', 'files', 'tiles', 'first'],
      backdrop: ['size', 'colour', 'layers'],
    }
    const { kind } = item
    if (kind !== 'thing' && kind !== 'tiles' && kind !== 'backdrop') {
      say(where, '"kind" must be thing, tiles or backdrop')
      continue
    }
    for (const key of Object.keys(item))
      if (![...known, ...more[kind]].includes(key)) say(where, `"${key}" is not known`)
    const common: Common = {
      id: `${set}-${item.id}`,
      name: String(item.name).trim(),
      description: String(item.description).trim(),
      words: String(item.words)
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean),
      group: String(item.group),
      from: (item.from as string[] | undefined) ?? [],
      sounds: (item.sounds as string[] | undefined) ?? [],
    }
    const made =
      kind === 'thing'
        ? await thingOf(where, item, common)
        : kind === 'tiles'
          ? await tilesOf(where, item, common)
          : await backdropOf(where, item, common)
    if (made && wrong.length === before) ready.push(made)
  }

  async function thingOf(where: string, item: Json, common: Common): Promise<ReadyItem | null> {
    const { looks, traits = [], body, ground, scale = 1, anchor, solidHeight } = item
    if (!(typeof scale === 'number' && scale > 0 && scale <= 16)) {
      say(where, '"scale" must be a number')
      return null
    }
    if (!Array.isArray(looks) || looks.length === 0) {
      say(where, '"looks" must have at least one Look')
      return null
    }
    type Row = Picture[] | { mirrorOf: number }
    const read: { look: Json; rows: Row[]; uses: string }[] = []
    const lookNames = new Set<string>()
    let isSvg = false
    for (const [n, one] of looks.entries()) {
      if (!isObject(one)) {
        say(where, `looks[${n}] must be an object`)
        continue
      }
      const at = `${where}, Look ${isText(one.name) ? one.name : n + 1}`
      if (!isText(one.name)) say(at, '"name" is missing')
      else if (lookNames.has(one.name)) say(at, 'this name is used twice')
      else lookNames.add(one.name)
      const keys = ['name', 'fps', 'repeats', 'letsThrough', 'frames', 'facings']
      for (const key of Object.keys(one)) if (!keys.includes(key)) say(at, `"${key}" is not known`)
      if (one.fps !== undefined && !(typeof one.fps === 'number' && one.fps > 0 && one.fps <= 60))
        say(at, '"fps" must be a number from 1 to 60')
      if (one.repeats !== undefined && !['loop', 'once', 'backAndForth'].includes(one.repeats as string))
        say(at, '"repeats" must be loop, once or backAndForth')
      isSvg ||= /\.svg"/i.test(JSON.stringify(one))
      let rows: (Row | null)[]
      if (one.facings !== undefined) {
        if (one.frames !== undefined) say(at, 'give either "frames" or "facings"')
        if (isObject(one.facings) && isText(one.facings.sheet)) {
          const { sheet, columns, rows: count } = one.facings
          const whole = await load(at, sheet, scale, DRAWN)
          const [w, h] = [(whole?.width ?? 0) / Number(columns), (whole?.height ?? 0) / Number(count)]
          if (!whole) continue
          if (!Number.isInteger(w) || !Number.isInteger(h) || w === 0) {
            say(at, `${sheet} does not divide into ${columns} columns and ${count} rows`)
            continue
          }
          const drawn = Array.from({ length: Number(count) }, (_, r) =>
            Array.from({ length: Number(columns) }, (_, c) => part(whole, c * w, r * h, w, h)),
          )
          const { order } = one.facings
          if (order !== undefined && !Array.isArray(order)) {
            say(at, '"order" must be a list: for each facing its row, or { "mirrorOf": facing }')
            continue
          }
          rows = ((order as unknown[] | undefined) ?? drawn.map((_, r) => r)).map((each): Row | null => {
            if (isObject(each) && typeof each.mirrorOf === 'number') return { mirrorOf: each.mirrorOf }
            return drawn[each as number] ?? nothing(at, `${sheet} has no row ${JSON.stringify(each)}`)
          })
        } else if (Array.isArray(one.facings)) {
          rows = await Promise.all(
            one.facings.map(async (each): Promise<Row | null> => {
              if (isObject(each) && typeof each.mirrorOf === 'number') return { mirrorOf: each.mirrorOf }
              return framesOf(at, each, scale)
            }),
          )
        } else {
          say(at, '"facings" must be a list, or { "sheet", "columns", "rows" }')
          continue
        }
        if (![1, 4, 8].includes(rows.length))
          say(at, `there are ${rows.length} facings, and it must be 4 or 8`)
        for (const row of rows)
          if (row && 'mirrorOf' in row && !Array.isArray(rows[row.mirrorOf]))
            say(at, `there is no facing ${row.mirrorOf} with frames of its own to mirror`)
      } else rows = [await framesOf(at, one.frames, scale)]
      if (rows.every((row) => row !== null))
        read.push({ look: one, rows: rows as Row[], uses: JSON.stringify(one.frames ?? one.facings) })
    }
    const all = read.flatMap(({ rows }) => rows.flatMap((row) => (Array.isArray(row) ? row : [])))
    const [first] = all
    if (!first || read.length < looks.length) return null
    const { width, height } = first
    const odd = all.find((each) => each.width !== width || each.height !== height)
    if (odd) {
      say(where, `its frames differ in size: ${width} × ${height} and ${odd.width} × ${odd.height} pixels`)
      return null
    }
    for (const { look: one, rows } of read) {
      const count = Math.max(...rows.map((row) => (Array.isArray(row) ? row.length : 0)))
      if (count > 1 && one.fps === undefined)
        say(`${where}, Look ${one.name}`, 'it has several frames, so it needs "fps"')
    }
    const dense = isSvg ? DRAWN : pngDensity
    // Each Look is cut to what is drawn in any of its frames: a whole number of units, so that its anchor moves as far.
    const alone = read.map(({ rows }) =>
      boundsOf(
        rows.flatMap((row) => (Array.isArray(row) ? row : [])),
        dense,
      ),
    )
    const cuts = sharedCuts(
      read.map(({ rows }) => rows.flatMap((row) => (Array.isArray(row) ? row : []))),
      alone,
    )
    // Equal frames are kept once. Those of one Look lie together, in rows.
    const kept: { frame: Picture; x: number; y: number }[] = []
    let [right, top, tall, wide] = [0, 0, 0, 0]
    const placeOf = (frame: Picture) => {
      const known = kept.findIndex(
        (each) => each.frame.width === frame.width && Buffer.compare(each.frame.data, frame.data) === 0,
      )
      if (known >= 0) return known
      if (right + frame.width > MOST) [right, top, tall] = [0, top + tall, 0]
      kept.push({ frame, x: right, y: top })
      right += frame.width
      wide = Math.max(wide, right)
      tall = Math.max(tall, frame.height)
      return kept.length - 1
    }
    const places = read.map(({ rows }, n) => {
      const { x, y, w, h } = cuts[n] as Box
      return rows.map((row) =>
        Array.isArray(row)
          ? row.map((frame) => placeOf(part(frame, x, y, w, h)))
          : { mirrorOf: row.mirrorOf },
      )
    })
    if (top + tall > MOST) {
      say(where, 'all its frames together are too large for one picture. Use fewer or smaller frames')
      return null
    }
    const sheet = blank(wide, top + tall)
    for (const { frame, x, y } of kept) paste(sheet, frame, x, y)
    const memory = (sheet.width * sheet.height * 4) / 1e6
    if (memory > HEAVY)
      look.push(
        `${where}: its frames take ${Math.round(memory)} MB in a game. ${HEAVY} is enough for a phone`,
      )

    const solid = solidPart(first)
    if (!solid) {
      say(where, 'its first frame is empty')
      return null
    }
    const [w, h] = [width / dense, height / dense]
    if (Math.max(w, h) > 256 && item.group !== 'Buildings')
      look.push(`${where}: it is ${w} × ${h} units, larger than half the screen`)
    if (Math.max(w, h) < 8) look.push(`${where}: it is only ${w} × ${h} units`)
    const isEdged = (item.group as string) === 'Ground and blocks' || (traits as unknown[]).includes('solid')
    if (!isEdged && style !== 'pixel') {
      const cut = all.some((frame) => {
        const seen = solidPart(frame)
        return (
          seen && (seen.x === 0 || seen.y === 0 || seen.x + seen.w === width || seen.y + seen.h === height)
        )
      })
      if (cut) look.push(`${where}: the drawing touches the edge of its frame, so a line may be cut off`)
    }
    const s = { x: solid.x / dense, y: solid.y / dense, w: solid.w / dense, h: solid.h / dense }
    const foot = s.y + s.h
    const own = numbers(anchor, 2) ? { x: anchor[0] as number, y: anchor[1] as number } : null
    if (anchor !== undefined && !own) say(where, '"anchor" must be [x, y]')
    const middle = isIsometric
      ? { x: s.x + s.w / 2, y: foot - Math.min(s.w, s.h) / 6 }
      : { x: w / 2, y: h / 2 }
    const at = own ?? middle
    const round = (n: number) => Math.round(n * 4) / 4
    let shape: Look['shape']
    if (ground !== undefined) {
      if (!isIsometric) say(where, '"ground" is for isometric sets. Use "body"')
      if (body !== undefined) say(where, 'give "ground" or "body", not both')
      if (typeof ground === 'number' && ground > 0) shape = { kind: 'circle', x: 0, y: 0, r: ground }
      else if (numbers(ground, 4) && (ground[2] as number) > 0 && (ground[3] as number) > 0) {
        const [x, y, gw, gh] = ground as [number, number, number, number]
        if (x > 0 || y > 0 || x + gw < 0 || y + gh < 0)
          look.push(`${where}: the anchor is outside "ground". Is that meant?`)
        shape = { kind: 'box', x, y, w: gw, h: gh }
      } else {
        say(where, '"ground" must be [x, y, width, height] from the anchor, or the radius of a circle')
        return null
      }
    } else if (body === 'none') shape = { kind: 'none' }
    else if (body === 'round') {
      const centre = isIsometric
        ? { x: 0, y: 0 }
        : { x: round(s.x + s.w / 2 - at.x), y: round(s.y + s.h / 2 - at.y) }
      shape = {
        kind: 'circle',
        ...centre,
        r: Math.max(1, round((isIsometric ? s.w * 0.6 : (s.w + s.h) / 2) / 2)),
      }
    } else if (body === undefined) {
      const side = Math.max(4, Math.round(s.w * 0.6))
      shape = isIsometric
        ? { kind: 'box', x: -side / 2, y: -side / 2, w: side, h: side }
        : {
            kind: 'box',
            x: round(s.x - at.x),
            y: round(s.y - at.y),
            w: Math.max(1, round(s.w)),
            h: Math.max(1, round(s.h)),
          }
    } else if (numbers(body, 4) && (body[2] as number) > 0 && (body[3] as number) > 0) {
      const [x, y, bw, bh] = body.map((n) => n * (isSvg ? scale : 1)) as [number, number, number, number]
      if (x < 0 || y < 0 || x + bw > w || y + bh > h)
        say(where, `"body" goes over the edge of the frame, ${w} × ${h}`)
      shape = isIsometric
        ? { kind: 'box', x: -bw / 2, y: -bw / 2, w: bw, h: bw }
        : { kind: 'box', x: x - at.x, y: y - at.y, w: bw, h: bh }
    } else {
      say(where, '"body" must be [x, y, width, height], "round" or "none"')
      return null
    }
    const attached: TraitAttachment[] = []
    if (!Array.isArray(traits)) say(where, '"traits" must be a list')
    else
      for (const each of traits) {
        const { type, settings = {} }: Json = isObject(each) ? each : { type: each }
        const spec = trait(String(type))
        if (!spec) {
          say(where, `there is no trait ${JSON.stringify(type)}. There are: ${TRAIT_NAMES.join(', ')}`)
          continue
        }
        if (!spec.views.includes(isIsometric ? 'isometric' : 'flat'))
          say(where, `${spec.type} does not work in an isometric scene`)
        for (const key of Object.keys(settings as object))
          if (!Object.hasOwn(spec.settings, key))
            say(where, `${spec.type} has no setting ${key}. It has: ${Object.keys(spec.settings).join(', ')}`)
        attached.push({
          ...{ type: spec.type, on: true },
          settings: { ...BY_ITSELF[spec.type], ...(settings as TraitAttachment['settings']) },
        })
      }
    if (solidHeight !== undefined && !(typeof solidHeight === 'number' && solidHeight >= 0))
      say(where, '"solidHeight" must be a number')
    const image = `a_${short(common.id)}`
    const turns = view === 'side' && goesLeft(common.group, attached)
    const thing: Thing = {
      id: `t_${short(common.id)}`,
      name: common.name,
      kind: 'picture',
      looks: read.map(({ look: one }, n): Look => {
        const rows = places[n] as (number[] | { mirrorOf: number })[]
        return {
          id: `k_${n + 1}`,
          name: String(one.name),
          madeFor: isIsometric ? 'isometric' : 'both',
          facings: [
            ...rows.map(
              (row): Facing =>
                Array.isArray(row)
                  ? {
                      frames: row.map((place) => {
                        const { frame, x, y } = kept[place] as (typeof kept)[number]
                        return { image, x, y, w: frame.width, h: frame.height }
                      }),
                    }
                  : { mirrorOf: row.mirrorOf },
            ),
            ...(turns && rows.length === 1 ? LEFT_TOO : []),
          ],
          fps: (one.fps as number | undefined) ?? 8,
          repeats: (one.repeats as Look['repeats'] | undefined) ?? 'loop',
          ...(dense === 1 ? {} : { density: dense }),
          anchor: {
            x: round(at.x) - (cuts[n] as Box).x / dense,
            y: round(at.y) - (cuts[n] as Box).y / dense,
          },
          shape: one.letsThrough === true ? { kind: 'none' } : shape,
          solidHeight: (solidHeight as number | undefined) ?? Math.max(1, Math.round(s.h * 0.8)),
        }
      }),
      traits: attached,
      values: [],
    }
    return { ...common, kind: 'thing', sheet: { picture: sheet, density: dense }, thing }
  }

  async function tilesOf(where: string, item: Json, common: Common): Promise<ReadyItem | null> {
    const { tile, columns, file, files, tiles, first } = item
    if (!numbers(tile, 2)) {
      say(where, '"tile" must be [width, height], such as [32, 32]')
      return null
    }
    if (!Array.isArray(tiles) || tiles.length === 0) {
      say(where, '"tiles" must say for each tile: full, ledge or open')
      return null
    }
    const kinds = tiles.map((each) => {
      const { shape, height } = isObject(each) ? each : { shape: each, height: undefined }
      if (shape !== 'full' && shape !== 'ledge' && shape !== 'open')
        say(where, `${JSON.stringify(shape)} is not full, ledge or open`)
      if (height !== undefined && !(typeof height === 'number' && height >= 0))
        say(where, 'a height must be a number')
      return {
        shape: shape as 'full' | 'ledge' | 'open',
        height: (height as number | undefined) ?? (isIsometric && shape === 'full' ? 32 : 0),
      }
    })
    const isTile = Number.isInteger(first) && Number(first) >= 1 && Number(first) <= tiles.length
    if (first !== undefined && !isTile) say(where, `"first" must be a tile, 1 to ${tiles.length}`)
    const isSvg = /\.svg$/i.test(String(file ?? (files as unknown[] | undefined)?.[0]))
    const dense = isSvg ? DRAWN : pngDensity
    const [w, h] = [(tile[0] as number) * dense, (tile[1] as number) * dense]
    let picture: Picture | null = null
    if (file !== undefined) {
      picture = await load(where, file, 1, DRAWN)
      if (!picture) return null
      const rows = Math.ceil(tiles.length / Number(columns))
      if (
        !Number.isInteger(columns) ||
        picture.width !== w * Number(columns) ||
        picture.height !== h * rows
      ) {
        say(
          where,
          `${file} is ${picture.width / dense} × ${picture.height / dense} units. ${tiles.length} tiles in ${columns} columns are ${(tile[0] as number) * Number(columns)} × ${(tile[1] as number) * rows}`,
        )
        return null
      }
    } else if (Array.isArray(files)) {
      const each = await Promise.all(files.map((one) => load(where, one, 1, DRAWN)))
      if (files.length !== tiles.length)
        say(where, `there are ${files.length} files and ${tiles.length} tiles`)
      if (each.includes(null)) return null
      if (each.some((one) => one?.width !== w || one?.height !== h)) {
        say(where, `each tile must be ${tile[0]} × ${tile[1]} units`)
        return null
      }
      const across = Math.min(each.length, 8)
      picture = blank(across * w, Math.ceil(each.length / across) * h)
      for (const [n, one] of each.entries())
        paste(picture, one as Picture, (n % across) * w, Math.floor(n / across) * h)
    } else {
      say(where, '"file" is missing')
      return null
    }
    const tileset: Tileset = {
      ...{ id: `u_${short(common.id)}`, name: common.name, image: `a_${short(common.id)}` },
      ...{ view: isIsometric ? 'isometric' : 'flat', tileWidth: w, tileHeight: h, margin: 0, spacing: 0 },
      ...(dense === 1 ? {} : { density: dense }),
      tiles: kinds,
    }
    const start = isTile ? { first: first as number } : {}
    return { ...common, kind: 'tiles', sheet: { picture, density: dense }, tileset, ...start }
  }

  async function backdropOf(where: string, item: Json, common: Common): Promise<ReadyItem | null> {
    const { size, colour, layers } = item
    if (!numbers(size, 2) || size[0] !== 640 || size[1] !== 360) say(where, '"size" must be [640, 360]')
    if (!/^#[0-9a-f]{6}$/i.test(String(colour))) say(where, '"colour" must be like "#1b2340"')
    if (!Array.isArray(layers) || layers.length < 1 || layers.length > 4) {
      say(where, '"layers" must have 1 to 4 layers, back to front')
      return null
    }
    const read = await Promise.all(
      layers.map(async (layer, n) => {
        if (!isObject(layer)) return null
        const { follows, file } = layer
        if (!(typeof follows === 'number' && follows >= 0 && follows <= 1))
          say(where, `layer ${n + 1} needs "follows", from 0 to 1`)
        const picture = await load(where, file, 1, BACKDROP)
        if (!picture) return null
        const dense = /\.svg$/i.test(String(file)) ? BACKDROP : style === 'pixel' ? pngDensity : BACKDROP
        if (picture.width !== 640 * dense || picture.height !== 360 * dense) {
          say(where, `${file} must be 640 × 360 units`)
          return null
        }
        if (n === 0) {
          for (let at = 3; at < picture.data.length; at += 4)
            if ((picture.data[at] as number) < 255) {
              say(where, `${file} is the layer at the back, but one can see through it`)
              break
            }
        } else if (typeof follows === 'number' && follows > 0) {
          const seam = seamOf(picture)
          if (seam > 12)
            look.push(
              `${where}: the left and right edges of ${file} do not meet (${Math.round(seam)} of 255)`,
            )
        }
        return { sheet: { picture, density: dense }, follows: Number(follows) }
      }),
    )
    if (read.includes(null)) return null
    return {
      ...{ ...common, kind: 'backdrop', colour: String(colour).toLowerCase() },
      layers: read as { sheet: Sheet; follows: number }[],
    }
  }

  const walk = (at: string): string[] =>
    readdirSync(at).flatMap((file) => {
      const path = join(at, file)
      return statSync(path).isDirectory() ? walk(path) : [relative(folder, path).split(sep).join('/')]
    })
  for (const file of walk(folder))
    if (!used.has(file) && !file.split('/').at(-1)?.startsWith('.'))
      say('', `${file} is not named in set.json`)
  if (ready.length < 12) look.push(`There are ${ready.length} good items. A set has 12 to 60.`)
  if (ready.length > 60) look.push(`There are ${ready.length} items. More than 60 is two sets.`)
  return {
    set: {
      ...{ set: set as string, title: title as string, about: about as string, source: source as string },
      ...{ style: style as ReadySet['style'], view: view as View, items: ready },
    },
    wrong,
    look,
  }
}

/** Ids inside a pack: letters, digits and hyphens, 32 at most. A project gives new ones. */
const short = (id: string) => id.slice(0, 32)

/** How different the first and last columns are, row by row: 0 to 255. */
export function seamOf({ width, height, data }: Picture): number {
  let sum = 0
  for (let y = 0; y < height; y++) {
    const [a, b] = [y * width * 4, (y * width + width - 1) * 4]
    const seen = (at: number, c: number) =>
      c === 3 ? (data[at + 3] as number) : ((data[at + c] as number) * (data[at + 3] as number)) / 255
    sum += Math.max(...[0, 1, 2, 3].map((c) => Math.abs(seen(a, c) - seen(b, c))))
  }
  return sum / height
}
