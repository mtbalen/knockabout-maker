// The grammar in spec 02 section 11, as a hand-written parser. It never throws, whatever the text.
import type {
  BinaryOp,
  CompareOp,
  FormulaError,
  FormulaErrorCode,
  FormulaNode,
  ParseResult,
} from './types.ts'
import { MAX_FORMULA_DEPTH, MAX_FORMULA_LENGTH } from './types.ts'

type Token = { at: number; end: number } & (
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'name'; id: string; as?: 'other' | 'new'; path: string[] }
  | { kind: 'word'; word: string }
  | { kind: 'sign'; sign: string }
  | { kind: 'end' }
)

const SPACE = /[ \t\r\n]+/y
const NUMBER = /[0-9]+(?:\.[0-9]+)?/y
const TEXT = /"(?:[^"\\]|\\["\\n])*"/y
const NAME = /\[([A-Za-z0-9_-]+)(?:~(other|new))?((?:\.[A-Za-z0-9_-]+)*)\]/y
const WORD = /[a-z][A-Za-z0-9]*/y
const SIGN = /<=|>=|!=|[-+*/&=<>(),]/y

class Trouble {
  readonly error: FormulaError
  constructor(code: FormulaErrorCode, message: string, at: number, end: number) {
    this.error = { code, message, at, end }
  }
}

type Reader = (match: RegExpExecArray, at: number, end: number) => Token
const READERS: [RegExp, Reader][] = [
  [
    NUMBER,
    ([digits], at, end) => {
      const value = Number(digits)
      if (!Number.isFinite(value)) throw new Trouble('number-too-big', 'This number is too big.', at, end)
      return { kind: 'number', value, at, end }
    },
  ],
  [
    TEXT,
    ([quoted], at, end) => {
      const value = quoted.slice(1, -1).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c))
      return { kind: 'text', value, at, end }
    },
  ],
  [
    NAME,
    ([, id, as, path], at, end) => ({
      kind: 'name',
      id: id as string,
      ...(as ? { as: as as 'other' | 'new' } : {}),
      path: path ? path.slice(1).split('.') : [],
      at,
      end,
    }),
  ],
  [WORD, ([word], at, end) => ({ kind: 'word', word, at, end })],
  [SIGN, ([sign], at, end) => ({ kind: 'sign', sign, at, end })],
]

function noToken(source: string, at: number): Trouble {
  if (source[at] === '"') {
    return new Trouble(
      'open-text',
      'This text has no closing quote, or a \\ that means nothing.',
      at,
      source.length,
    )
  }
  if (source[at] === '[') return new Trouble('bad-name', 'This name is not finished.', at, source.length)
  return new Trouble('bad-character', `“${source[at]}” does not belong in a formula.`, at, at + 1)
}

function tokens(source: string): Token[] {
  const out: Token[] = []
  const match = (pattern: RegExp, at: number) => {
    pattern.lastIndex = at
    return pattern.exec(source)
  }
  let at = 0
  while (at < source.length) {
    const space = match(SPACE, at)
    if (space) {
      at += space[0].length
      continue
    }
    let token: Token | null = null
    for (const [pattern, read] of READERS) {
      const found = match(pattern, at)
      if (!found) continue
      token = read(found, at, at + found[0].length)
      break
    }
    if (!token) throw noToken(source, at)
    out.push(token)
    at = token.end
  }
  out.push({ kind: 'end', at: source.length, end: source.length })
  return out
}

const COMPARE = new Set(['=', '!=', '<', '<=', '>', '>='])
const RESERVED = new Set(['and', 'or', 'not', 'yes', 'no'])

function parseTokens(list: Token[]): FormulaNode {
  let next = 0
  let depth = 0
  const peek = () => list[next] as Token
  const isSign = (...signs: string[]) => {
    const t = peek()
    return t.kind === 'sign' && signs.includes(t.sign)
  }
  const isWord = (word: string) => {
    const t = peek()
    return t.kind === 'word' && t.word === word
  }
  const deeper = <T>(inner: () => T): T => {
    if (++depth > MAX_FORMULA_DEPTH) {
      throw new Trouble('too-deep', `Formulas nest at most ${MAX_FORMULA_DEPTH} deep.`, peek().at, peek().end)
    }
    const result = inner()
    depth--
    return result
  }
  const join = (op: BinaryOp, left: FormulaNode, right: FormulaNode): FormulaNode => ({
    kind: 'binary',
    op,
    left,
    right,
    at: left.at,
    end: right.end,
  })
  const chain =
    (inner: () => FormulaNode, ...signs: string[]) =>
    () => {
      let left = inner()
      while (isSign(...signs)) {
        const op = (list[next++] as { sign: string }).sign as BinaryOp
        left = join(op, left, inner())
      }
      return left
    }
  const wordChain = (inner: () => FormulaNode, word: 'and' | 'or') => () => {
    let left = inner()
    while (isWord(word)) {
      next++
      left = join(word, left, inner())
    }
    return left
  }
  const close = (what: string) => {
    if (!isSign(')'))
      throw new Trouble('expected-close', `A closing bracket is missing ${what}.`, peek().at, peek().end)
    return (list[next++] as Token).end
  }

  const primary = (): FormulaNode => {
    const t = peek()
    if (t.kind === 'number' || t.kind === 'text' || t.kind === 'name') {
      next++
      return t
    }
    if (t.kind === 'word' && (t.word === 'yes' || t.word === 'no')) {
      next++
      return { kind: 'yesNo', value: t.word === 'yes', at: t.at, end: t.end }
    }
    if (t.kind === 'word' && !RESERVED.has(t.word)) {
      next++
      if (!isSign('(')) {
        throw new Trouble(
          'unexpected',
          `“${t.word}” is not a name. Put names in [ ] or text in quotes.`,
          t.at,
          t.end,
        )
      }
      next++
      return deeper(() => {
        const args: FormulaNode[] = []
        if (!isSign(')')) {
          args.push(or())
          while (isSign(',')) {
            next++
            args.push(or())
          }
        }
        return { kind: 'call', fn: t.word, args, at: t.at, end: close(`after ${t.word}(`) }
      })
    }
    if (isSign('(')) {
      next++
      return deeper(() => {
        const inner = or()
        const end = close('here')
        return { ...inner, at: t.at, end }
      })
    }
    throw new Trouble('expected-value', 'A number, a name or some text is missing here.', t.at, t.end)
  }
  const sign = (): FormulaNode => {
    if (!isSign('-')) return primary()
    const { at } = list[next++] as Token
    const of = deeper(sign)
    return { kind: 'unary', op: '-', of, at, end: of.end }
  }
  const joined = chain(chain(chain(sign, '*', '/'), '+', '-'), '&')
  const comparison = (): FormulaNode => {
    const left = joined()
    const t = peek()
    if (t.kind !== 'sign' || !COMPARE.has(t.sign)) return left
    next++
    return join(t.sign as CompareOp, left, joined())
  }
  const not = (): FormulaNode => {
    if (!isWord('not')) return comparison()
    const { at } = list[next++] as Token
    const of = deeper(not)
    return { kind: 'unary', op: 'not', of, at, end: of.end }
  }
  const or: () => FormulaNode = wordChain(wordChain(not, 'and'), 'or')

  const tree = or()
  if (peek().kind !== 'end') {
    throw new Trouble(
      'unexpected',
      'The formula should end here, or an operator is missing.',
      peek().at,
      peek().end,
    )
  }
  return tree
}

export function parseFormula(source: string): ParseResult {
  if (source.length > MAX_FORMULA_LENGTH) {
    const message = `Formulas hold at most ${MAX_FORMULA_LENGTH} characters.`
    return { ok: false, error: { code: 'too-long', message, at: MAX_FORMULA_LENGTH, end: source.length } }
  }
  try {
    return { ok: true, tree: parseTokens(tokens(source)) }
  } catch (trouble) {
    if (trouble instanceof Trouble) return { ok: false, error: trouble.error }
    throw trouble
  }
}

const LEVEL: Record<BinaryOp, number> = {
  or: 1,
  and: 2,
  '=': 4,
  '!=': 4,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '&': 5,
  '+': 6,
  '-': 6,
  '*': 7,
  '/': 7,
}
const levelOf = (n: FormulaNode): number =>
  n.kind === 'binary' ? LEVEL[n.op] : n.kind === 'unary' ? (n.op === 'not' ? 3 : 8) : 9

/** Plain decimal digits, because the grammar has no exponents. Nor has it a word for what is not finite: that is 0. */
function digits(value: number): string {
  if (!Number.isFinite(value)) return '0'
  if (value < 0) return `-${digits(-value)}`
  const text = String(value)
  const parts = /^([0-9]+)(?:\.([0-9]+))?e([+-][0-9]+)$/.exec(text)
  if (!parts) return text
  const whole = parts[1] as string
  const part = parts[2] ?? ''
  const power = Number(parts[3])
  if (power < 0) return `0.${'0'.repeat(-power - whole.length)}${whole}${part}`
  return whole + part.padEnd(power, '0')
}

/**
 * Writes a tree back as text, with only the brackets it needs. Parsing the result gives the same tree,
 * but for a number below 0, which the grammar reads as minus a number.
 */
export function formatFormula(node: FormulaNode): string {
  const wrap = (n: FormulaNode, least: number) =>
    levelOf(n) < least ? `(${formatFormula(n)})` : formatFormula(n)
  switch (node.kind) {
    case 'number':
      return digits(node.value)
    case 'text':
      return `"${node.value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\n')}"`
    case 'yesNo':
      return node.value ? 'yes' : 'no'
    case 'name':
      return `[${node.id}${node.as ? `~${node.as}` : ''}${node.path.map((p) => `.${p}`).join('')}]`
    case 'call':
      return `${node.fn}(${node.args.map(formatFormula).join(', ')})`
    case 'unary':
      return node.op === 'not' ? `not ${wrap(node.of, 3)}` : `-${wrap(node.of, 8)}`
    case 'binary': {
      const level = LEVEL[node.op]
      // Comparisons do not chain, so both sides need the next level up.
      return `${wrap(node.left, level === 4 ? 5 : level)} ${node.op} ${wrap(node.right, level + 1)}`
    }
  }
}
