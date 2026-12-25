// Between a formula as it is stored, `[v_score] / 2`, and as people type it, "Score / 2". Spec 02 section 11.
import {
  COPY_READS,
  checkFormula,
  copiesExist,
  type FormulaError,
  type FormulaNode,
  type FormulaType,
  FUNCTIONS,
  formatFormula,
  type Param,
  parseFormula,
  projectScope,
  TRAITS,
} from '@knockabout/model'
import { copiesName, formulaPieces, GAME_NAMES, insideWords, possessive, textOf } from './names.ts'
import { joinedParts, type Reading } from './sentence.ts'
import { distance } from './spelling.ts'
import { COMPARE_WORDS } from './words.ts'

export interface KnownName {
  words: string
  /** `[v_score]` */
  code: string
  type: FormulaType | 'copies'
  /** For its portrait. */
  thing?: string
}
export type Expr = number | boolean | string | { f: string }

const scopes = new WeakMap<object, Map<string, KnownName[]>>()
/** Every name a formula in this Rulebook may use: Values first, then each Thing's own. */
export function namesFor({ index, book }: Reading): readonly KnownName[] {
  const books = scopes.get(index) ?? new Map<string, KnownName[]>()
  scopes.set(index, books)
  const known = books.get(book)
  if (known) return known
  const { project } = index
  const out: KnownName[] = []
  const scene = project.scenes.find(({ id }) => id === book)
  for (const def of [...project.values, ...(scene?.values ?? [])]) {
    out.push({ words: def.name, code: `[${def.id}]`, type: def.type })
  }
  const owners = [...project.things, ...project.groups]
  const inside = (id: string, as: '' | 'other' | 'new', path: string, type: FormulaType) => {
    const base = copiesName(index, id) ?? id
    const words = as ? `the ${as} ${base}` : base
    out.push({
      words: `${possessive(words, !as && id.startsWith('g_'))} ${insideWords(index, path.split('.')) ?? path}`,
      code: `[${id}${as && `~${as}`}.${path}]`,
      type,
      thing: id,
    })
  }
  const ways = ['', 'other', 'new'] as const
  for (const as of ways) {
    for (const owner of owners) for (const def of owner.values) inside(owner.id, as, def.id, def.type)
    for (const thing of project.things)
      for (const group of project.groups)
        if (group.things.includes(thing.id))
          for (const def of group.values) inside(thing.id, as, def.id, def.type)
  }
  for (const as of ways)
    for (const { id } of owners)
      for (const [property, type] of Object.entries(COPY_READS)) inside(id, as, property, type)
  for (const as of ways) {
    for (const { id } of owners) {
      const words = `${as && `the ${as} `}${copiesName(index, id)}`
      out.push({ words, code: `[${id}${as && `~${as}`}]`, type: 'copies', thing: id })
    }
  }
  for (const [code, words] of GAME_NAMES) out.push({ words, code: `[${code}]`, type: 'number' })
  for (const thing of project.things) {
    for (const { type } of thing.traits) {
      if (!Object.hasOwn(TRAITS, type)) continue
      const { settings, readings } = TRAITS[type]
      for (const [key, spec] of Object.entries(settings)) {
        const kind = spec.type === 'number' || spec.type === 'yesNo' ? spec.type : 'text'
        inside(thing.id, '', `${type}.${key}`, kind)
      }
      for (const [key, kind] of Object.entries(readings)) inside(thing.id, '', `${type}.${key}`, kind)
    }
  }
  books.set(book, out)
  return out
}

const plainWords = (reading: Reading) => (ref: { ref: string; as?: 'other' | 'new' }) => {
  const base = copiesName(reading.index, ref.ref) ?? ref.ref
  return { words: ref.as ? `the ${ref.as} ${base}` : base, many: !ref.as && ref.ref.startsWith('g_') }
}
/** What to show in the field: the names as words, and in [ ] if they would be misread. */
export function formulaToText(reading: Reading, source: string): string {
  const pieces = formulaPieces(reading.index, source, plainWords(reading))
  const plain = textOf(pieces)
  const again = textToFormula(reading, plain)
  if (again.source === source) return plain
  return pieces.map(({ text, chip }) => (chip ? `[${text}]` : text)).join('')
}

export interface TypedFormula {
  /** With names as ids. Words that are no name stay as they were typed. */
  source: string
  /** For each part of `source`, where it was typed. */
  parts: { from: number; at: number; length: number; typed: number }[]
  /** The first word that is not a name. */
  unknown: { word: string; at: number } | null
}
const LETTER = /[\p{L}\p{N}_]/u

/** Reads typed words. The longest name that fits wins, so names may hold spaces and signs. */
export function textToFormula(reading: Reading, text: string): TypedFormula {
  const byStart = startsOf(namesFor(reading))
  const lower = text.toLowerCase()
  const out: TypedFormula = { source: '', parts: [], unknown: null }
  const put = (code: string, at: number, typed: number) => {
    out.parts.push({ from: out.source.length, at, length: code.length, typed })
    out.source += code
  }
  const nameAt = (at: number, end?: string): KnownName | undefined => {
    for (const name of byStart.get(lower[at] ?? '') ?? []) {
      const { length } = name.words
      if (!lower.startsWith(name.words.toLowerCase(), at)) continue
      const next = text[at + length] ?? ''
      if (end !== undefined ? next !== end : LETTER.test(next) && LETTER.test(name.words.at(-1) ?? ''))
        continue
      // "Crab's" goes on: it is not the bare name.
      if (end === undefined && name.type === 'copies' && next === "'") continue
      return name
    }
    return undefined
  }
  let at = 0
  while (at < text.length) {
    const char = text[at] as string
    if (char === '"' || char === '“') {
      const quoted = /^["“](?:[^"“”\\]|\\.)*["”]?/.exec(text.slice(at))?.[0] ?? char
      const closed = quoted.length > 1 && /["”]$/.test(quoted)
      put(closed ? `"${quoted.slice(1, -1)}"` : `"${quoted.slice(1)}`, at, quoted.length)
      at += quoted.length
      continue
    }
    if (char === '[') {
      const name = nameAt(at + 1, ']')
      if (name) {
        put(name.code, at, name.words.length + 2)
        at += name.words.length + 2
        continue
      }
    }
    if (LETTER.test(char) && !/\d/.test(char)) {
      const word = /^[\p{L}\p{N}_]+/u.exec(text.slice(at))?.[0] ?? char
      const isCall = /^\s*\(/.test(text.slice(at + word.length)) && Object.hasOwn(FUNCTIONS, word)
      const name = isCall ? undefined : nameAt(at)
      if (name) {
        put(name.code, at, name.words.length)
        at += name.words.length
        continue
      }
      if (!isCall && !['and', 'or', 'not', 'yes', 'no'].includes(word)) out.unknown ??= { word, at }
      put(word, at, word.length)
      at += word.length
      continue
    }
    const sign = { '×': '*', '÷': '/', '–': '-', '−': '-', '’': "'" }[char]
    put(sign ?? char, at, 1)
    at++
  }
  return out
}
const startCache = new WeakMap<readonly KnownName[], Map<string, KnownName[]>>()
function startsOf(names: readonly KnownName[]): Map<string, KnownName[]> {
  const known = startCache.get(names)
  if (known) return known
  const out = new Map<string, KnownName[]>()
  for (const name of names) {
    const start = name.words[0]?.toLowerCase() ?? ''
    out.set(start, [...(out.get(start) ?? []), name])
  }
  for (const list of out.values()) list.sort((a, b) => b.words.length - a.words.length)
  startCache.set(names, out)
  return out
}

export type Verdict =
  | { ok: true; value: Expr; type: FormulaType }
  /** `value` is what to keep if the maker leaves it so: nothing is lost, and the rule waits. */
  | {
      ok: false
      message: string
      at: number
      end: number
      value: Expr | null
      /** A name that nothing has yet, which could be made. */
      missing?: { name: string; at: number; end: number }
    }

type Refused = Extract<Verdict, { ok: false }>

const TOO_LONG = 'This is very long. Keep part of it in a Value, and use that.'
const TYPE_ASKS: Record<FormulaType, string> = {
  number: 'a number',
  text: 'some words',
  yesNo: 'yes or no',
}
/** Checks what was typed in a gap for a number, some words in quotes, or yes or no. */
export function readFormula(
  reading: Reading,
  text: string,
  wants: FormulaType | 'any',
): (Exclude<Verdict, Refused> & { tree: FormulaNode }) | Refused {
  if (text.trim() === '') {
    const message =
      wants === 'number'
        ? 'Type a number, or choose a name below.'
        : 'Type something, or choose a name below.'
    return { ok: false, message, at: 0, end: 0, value: null }
  }
  const typed = textToFormula(reading, text)
  const source = typed.source.trim()
  const shift = typed.source.length - typed.source.trimStart().length
  const where = (at: number, end: number) => ({
    at: typedPlace(typed, at + shift),
    end: typedPlace(typed, end + shift),
  })
  const parsed = parseFormula(source)
  const fail = (message: string, at: number, end: number): Refused => ({
    ok: false,
    message,
    at,
    end,
    value: { f: source },
  })
  if (typed.unknown) {
    const { word, at } = typed.unknown
    // "high score + 1": the whole name, as far as a sign.
    const name = /^[\p{L}\p{N}_ ]+/u.exec(text.slice(at))?.[0].trimEnd() ?? word
    return {
      ...fail(unknownWords(reading, word, text, at), at, at + word.length),
      missing: { name, at, end: at + name.length },
    }
  }
  if (!parsed.ok) {
    const { at, end } = where(parsed.error.at, parsed.error.end)
    return fail(kindWords(parsed.error, text, at, end), at, end)
  }
  const checked = checkFormula(parsed.tree, projectScope(reading.index, reading.book))
  if (!checked.ok) {
    const { at, end } = where(checked.error.at, checked.error.end)
    return fail(kindWords(checked.error, text, at, end), at, end)
  }
  if (wants !== 'any' && checked.type !== wants) {
    return fail(`This gap needs ${TYPE_ASKS[wants]}, and that is ${TYPE_ASKS[checked.type]}.`, 0, text.length)
  }
  const { tree } = parsed
  return { ok: true, value: plainValue(tree) ?? { f: source }, type: checked.type, tree }
}
function typedPlace({ parts }: TypedFormula, at: number): number {
  const part = parts.findLast(({ from }) => from <= at)
  if (!part) return 0
  const inside = at - part.from
  return part.at + (inside >= part.length ? part.typed : inside === 0 ? 0 : Math.min(inside, part.typed))
}
function plainValue(tree: FormulaNode): Expr | null {
  if (tree.kind === 'number' || tree.kind === 'yesNo' || tree.kind === 'text') return tree.value
  if (tree.kind === 'unary' && tree.op === '-' && tree.of.kind === 'number') return -tree.of.value
  return null
}

function kindWords(error: FormulaError, text: string, at: number, end: number): string {
  const there = text.slice(at, end).trim()
  const before = text.slice(0, at).trimEnd()
  switch (error.code) {
    case 'expected-value': {
      const last = before.at(-1) ?? ''
      if (there === '')
        return last
          ? `This stops too soon. Add a number or a name after “${last}”.`
          : 'Type a number, or choose a name below.'
      return `Something is missing before “${there}”. Put a number or a name there.`
    }
    case 'expected-close':
      return 'A bracket is still open. Add “)” to close it.'
    case 'open-text':
      return 'These words need a quote mark at both ends, like "hello".'
    case 'unexpected':
      return there
        ? `Something is missing between “${lastWord(before)}” and “${there}”. Try + or - there.`
        : 'Something is missing here. Try + or -.'
    case 'bad-character':
    case 'bad-name':
      return `“${there || text.slice(at, at + 1)}” does not work here. Use numbers, names, + - * / and brackets.`
    case 'bare-copies':
      return `Say what about ${there}: its x, its size, or one of its Values. For how many there are, use count(${there}).`
    case 'too-long':
      return TOO_LONG
    default:
      return error.message
  }
}
const lastWord = (text: string) => /[^\s]+$/.exec(text)?.[0] ?? text

function unknownWords(reading: Reading, word: string, text: string, at: number): string {
  const near = closest(word, text.slice(at), reading)
  return `“${word}” is not a name in this game.${near ? ` Did you mean ${near}?` : ' Choose one below, or put words in quotes.'}`
}
/** The name or function with the fewest letters different, if they are few enough. */
function closest(word: string, rest: string, reading: Reading): string | null {
  let best: string | null = null
  let least = Math.max(1, Math.floor(word.length / 3)) + 0.5
  for (const name of [...namesFor(reading).map(({ words }) => words), ...Object.keys(FUNCTIONS)]) {
    const wanted = name.includes(' ') ? rest.slice(0, name.length) : word
    const far = distance(wanted.toLowerCase(), name.toLowerCase(), least)
    if (far < least) {
      best = name
      least = far
    }
  }
  return best
}
// ---- Words with names in them: "All eaten! Score [Score]"

/** What to show in a field for words. A real "[" is written "[[". */
export function wordsToText(reading: Reading, value: Param): string {
  if (typeof value === 'string') return value.replaceAll('[', '[[')
  if (typeof value !== 'object' || value === null || !('f' in value))
    return value === null ? '' : String(value)
  const parsed = parseFormula(value.f)
  if (!parsed.ok) return `[${value.f}]`
  return joinedParts(parsed.tree)
    .map((part) =>
      part.kind === 'text'
        ? part.value.replaceAll('[', '[[')
        : `[${formulaToText(reading, value.f.slice(part.at, part.end))}]`,
    )
    .join('')
}
/** Reads such words. Plain words stay plain; anything else becomes a formula that joins its parts. */
export function readWords(reading: Reading, text: string): Verdict {
  const parts: FormulaNode[] = []
  let plain = ''
  const node = (value: string): FormulaNode => ({ kind: 'text', value, at: 0, end: 0 })
  let problem: Verdict | null = null
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== '[') {
      plain += text[at]
      continue
    }
    if (text[at + 1] === '[') {
      plain += '['
      at++
      continue
    }
    const end = closing(text, at)
    const inner = text.slice(at + 1, end < 0 ? undefined : end)
    if (end < 0) {
      problem ??= { ok: false, message: 'Close the name with “]”.', at, end: text.length, value: null }
      break
    }
    const read = readFormula(reading, inner, 'any')
    if (!read.ok) {
      const { missing } = read
      const from = at + 1
      problem ??= {
        ...read,
        at: from + read.at,
        end: from + read.end,
        ...(missing ? { missing: { ...missing, at: from + missing.at, end: from + missing.end } } : {}),
      }
    }
    if (read.ok) {
      if (plain !== '') parts.push(node(plain))
      plain = ''
      parts.push(read.tree)
    }
    at = end
  }
  // Kept as it was typed, so nothing is lost.
  if (problem && !problem.ok) return { ...problem, value: text.replaceAll('[[', '[') }
  if (parts.length === 0) return { ok: true, value: plain, type: 'text' }
  if (plain !== '') parts.push(node(plain))
  if (parts.length === 1) parts.unshift(node(''))
  const [first, ...rest] = parts as [FormulaNode, ...FormulaNode[]]
  const tree = rest.reduce<FormulaNode>(
    (left, right) => ({ kind: 'binary', op: '&', left, right, at: 0, end: 0 }),
    first,
  )
  // Each part can be read, but all of them together may be too long. So many names are, whatever they are called.
  const f = parts.length > 1000 ? null : formatFormula(tree)
  if (f !== null && parseFormula(f).ok) return { ok: true, value: { f }, type: 'text' }
  return { ok: false, message: TOO_LONG, at: 0, end: text.length, value: text.replaceAll('[[', '[') }
}
/** The "]" that ends the name begun at `from`, passing over names in brackets inside it. */
function closing(text: string, from: number): number {
  let depth = 0
  for (let i = from; i < text.length; i++) {
    if (text[i] === '[') depth++
    if (text[i] === ']' && --depth === 0) return i
  }
  return -1
}

export interface Suggestion {
  /** What it looks like in the list. */
  words: string
  /** What goes into the field, and where the caret then stands, from its end. */
  insert: string
  back: number
  hint?: string
  thing?: string
}
const FUNCTION_HINTS: Readonly<Record<string, string>> = {
  random: 'any number between two',
  randomWhole: 'a whole number between two, like dice',
  count: 'how many there are',
  picked: 'how many this rule picked',
  round: 'the nearest whole number',
  min: 'the smallest of these',
  max: 'the largest of these',
  clamp: 'kept between two numbers',
  distance: 'from one place to another',
  if: 'one thing or another',
  timeLeft: 'seconds left on a timer, or on one that a Thing has',
  total: 'all of them added up',
  highest: 'the largest any of them has',
  lowest: 'the smallest any of them has',
  average: 'the usual amount',
  floor: 'rounded down',
  ceil: 'rounded up',
  abs: 'without its minus sign',
}
const USUAL = ['random', 'randomWhole', 'count', 'round', 'min', 'max']

/** Names and functions for the word at the caret. `mentioned` come first: the Things this rule speaks of. */
export function suggestions(
  reading: Reading,
  text: string,
  caret: number,
  mentioned: ReadonlySet<string>,
  wants: FormulaType | 'any',
  canName: { other: boolean; made: ReadonlySet<string> },
): { from: number; list: Suggestion[] } {
  const start = /(?:^|[-+*/&=<>(,×÷[])\s*([^-+*/&=<>(),×÷[\]"]*)$/.exec(text.slice(0, caret))
  const word = (start?.[1] ?? '').trimStart()
  const from = caret - word.length
  const tokens = word.toLowerCase().split(/\s+/).filter(Boolean)
  const fits = (words: string) => {
    const all = words.toLowerCase().split(/[\s']+/)
    return tokens.every((token) => all.some((each) => each.startsWith(token)))
  }
  const inCopies = /\b(?:(?:count|picked)\(\s*|timeLeft\([^()]*,)[^()]*$/.test(text.slice(0, caret))
  const scored: [number, Suggestion][] = []
  for (const name of namesFor(reading)) {
    if ((name.type === 'copies') !== inCopies) continue
    if (name.code.includes('~other') && !canName.other) continue
    if (name.code.includes('~new') && !(name.thing && canName.made.has(name.thing))) continue
    if (name.thing && !copiesExist(reading.index, name.thing)) continue
    if (!fits(name.words)) continue
    const mine = name.thing !== undefined && mentioned.has(name.thing)
    const value = /[[.]v_/.test(name.code)
    // Without a word typed, only what people usually mean: Values, and those of the Things in this rule.
    if (
      tokens.length === 0 &&
      !inCopies &&
      !(value && (!name.thing || mine)) &&
      !(mine && /\.(x|y|size)\]/.test(name.code))
    )
      continue
    const wrong = wants !== 'any' && wants !== 'text' && name.type !== wants && name.type !== 'copies'
    const score =
      (wrong ? 8 : 0) +
      (value ? 0 : 2) +
      (name.thing && !mine ? 3 : 0) +
      (name.words.toLowerCase() === word.toLowerCase() ? -9 : 0)
    scored.push([
      score,
      { words: name.words, insert: name.words, back: 0, ...(name.thing ? { thing: name.thing } : {}) },
    ])
  }
  if (!inCopies) {
    for (const [fn, spec] of Object.entries(FUNCTIONS)) {
      if (tokens.length === 0 ? !USUAL.includes(fn) : !fits(`${fn} ${FUNCTION_HINTS[fn] ?? ''}`)) continue
      const hint = FUNCTION_HINTS[fn]
      const commas = spec.args.length > 1 ? '…, …' : '…'
      scored.push([5, { words: `${fn}(${commas})`, insert: `${fn}()`, back: 1, ...(hint ? { hint } : {}) }])
    }
  }
  scored.sort((a, b) => a[0] - b[0])
  return { from, list: scored.slice(0, 24).map(([, suggestion]) => suggestion) }
}
/** For the search in the picker: "is below" and "<" both mean it. */
export const COMPARES = Object.entries(COMPARE_WORDS)
