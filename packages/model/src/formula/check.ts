import type { ThingRef } from '../document.ts'
import { namesCopies } from '../ids.ts'
import { COPY_FUNCTIONS, FUNCTIONS } from './names.ts'
import type { FormulaError, FormulaErrorCode, FormulaNode, FormulaType, NameNode } from './types.ts'

/** What a formula can see. Returns the type, or words saying what is wrong. */
export interface FormulaScope {
  nameType(name: NameNode): { type: FormulaType } | { problem: string }
}
export type CheckedFormula = { ok: true; type: FormulaType } | { ok: false; error: FormulaError }

class Mistake {
  readonly error: FormulaError
  constructor(node: FormulaNode, code: FormulaErrorCode, message: string) {
    this.error = { code, message, at: node.at, end: node.end }
  }
}
export const TYPE_WORDS: Record<FormulaType, string> = {
  number: 'a number',
  text: 'text',
  yesNo: 'yes or no',
}

function typeOf(node: FormulaNode, scope: FormulaScope): FormulaType {
  const want = (n: FormulaNode, type: FormulaType) => {
    const got = typeOf(n, scope)
    if (got !== type) {
      throw new Mistake(n, 'wrong-type', `This is ${TYPE_WORDS[got]}, but ${TYPE_WORDS[type]} is needed.`)
    }
  }
  switch (node.kind) {
    case 'number':
    case 'text':
    case 'yesNo':
      return node.kind
    case 'name': {
      if (namesCopies(node.id) && node.path.length === 0) {
        throw new Mistake(
          node,
          'bare-copies',
          'Say what to read from it, such as its x or one of its Values.',
        )
      }
      const found = scope.nameType(node)
      if ('problem' in found) throw new Mistake(node, 'missing-name', found.problem)
      return found.type
    }
    case 'unary': {
      const type = node.op === 'not' ? 'yesNo' : 'number'
      want(node.of, type)
      return type
    }
    case 'binary': {
      const { op, left, right } = node
      if (op === '&') {
        typeOf(left, scope)
        typeOf(right, scope)
        return 'text'
      }
      if (op === '=' || op === '!=') {
        want(right, typeOf(left, scope))
        return 'yesNo'
      }
      const logic = op === 'and' || op === 'or'
      want(left, logic ? 'yesNo' : 'number')
      want(right, logic ? 'yesNo' : 'number')
      return logic || op === '<' || op === '<=' || op === '>' || op === '>=' ? 'yesNo' : 'number'
    }
    case 'call': {
      const spec = Object.hasOwn(FUNCTIONS, node.fn) ? FUNCTIONS[node.fn] : undefined
      if (!spec) throw new Mistake(node, 'unknown-function', `There is no “${node.fn}”.`)
      const most = spec.args.length
      const least = most - (spec.optional ?? 0)
      if (node.args.length < least || (node.args.length > most && !spec.more)) {
        const count = spec.more ? `${least} or more` : least === most ? `${least}` : `${least} or ${most}`
        throw new Mistake(node, 'wrong-count', `${node.fn} takes ${count} parts, not ${node.args.length}.`)
      }
      let same: FormulaType | undefined
      node.args.forEach((arg, i) => {
        const kind = spec.args[Math.min(i, most - 1)]
        if (kind === 'copies') {
          if (arg.kind !== 'name' || !namesCopies(arg.id) || arg.path.length > 0) {
            throw new Mistake(
              arg,
              'needs-copies',
              `${node.fn} takes the name of a Thing or Group and nothing else.`,
            )
          }
          // Every Copy has an x, so asking for it tells us whether the Thing exists.
          const found = scope.nameType({ ...arg, path: ['x'] })
          if ('problem' in found) throw new Mistake(arg, 'missing-name', found.problem)
        } else if (kind === 'copyValue') {
          if (arg.kind !== 'name' || !namesCopies(arg.id) || arg.path.length === 0) {
            throw new Mistake(arg, 'needs-copies', `${node.fn} takes one number from a Thing or Group.`)
          }
          want(arg, 'number')
        } else if (kind === 'same') {
          if (same) want(arg, same)
          else same = typeOf(arg, scope)
        } else if (kind) want(arg, kind)
      })
      return spec.result === 'same' ? (same as FormulaType) : spec.result
    }
  }
}

export function checkFormula(tree: FormulaNode, scope: FormulaScope): CheckedFormula {
  try {
    return { ok: true, type: typeOf(tree, scope) }
  } catch (mistake) {
    if (mistake instanceof Mistake) return { ok: false, error: mistake.error }
    throw mistake
  }
}

/** Every name in the tree, left to right. */
export function formulaNames(tree: FormulaNode): NameNode[] {
  switch (tree.kind) {
    case 'name':
      return [tree]
    case 'unary':
      return formulaNames(tree.of)
    case 'binary':
      return [...formulaNames(tree.left), ...formulaNames(tree.right)]
    case 'call':
      return tree.args.flatMap(formulaNames)
    default:
      return []
  }
}

/** What a formula asks picked() about. */
export function pickedMentions(tree: FormulaNode): ThingRef[] {
  switch (tree.kind) {
    case 'unary':
      return pickedMentions(tree.of)
    case 'binary':
      return [...pickedMentions(tree.left), ...pickedMentions(tree.right)]
    case 'call': {
      const [arg] = tree.args
      if (tree.fn !== 'picked') return tree.args.flatMap(pickedMentions)
      return arg?.kind === 'name' ? [{ ref: arg.id, ...(arg.as ? { as: arg.as } : {}) }] : []
    }
    default:
      return []
  }
}

/** The Copies a formula reads one at a time. Those inside count, picked, total and so on are left out. */
export function formulaMentions(tree: FormulaNode): ThingRef[] {
  switch (tree.kind) {
    case 'name':
      return namesCopies(tree.id) ? [{ ref: tree.id, ...(tree.as ? { as: tree.as } : {}) }] : []
    case 'unary':
      return formulaMentions(tree.of)
    case 'binary':
      return [...formulaMentions(tree.left), ...formulaMentions(tree.right)]
    case 'call':
      return COPY_FUNCTIONS.has(tree.fn) ? [] : tree.args.flatMap(formulaMentions)
    default:
      return []
  }
}
