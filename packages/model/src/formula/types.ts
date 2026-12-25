export type FormulaType = 'number' | 'text' | 'yesNo'
export type UnaryOp = '-' | 'not'
export type CompareOp = '=' | '!=' | '<' | '<=' | '>' | '>='
export type BinaryOp = '+' | '-' | '*' | '/' | '&' | 'and' | 'or' | CompareOp

/** Positions are UTF-16 offsets into the source, end not included. */
interface Span {
  at: number
  end: number
}
export type FormulaNode =
  | (Span & { kind: 'number'; value: number })
  | (Span & { kind: 'text'; value: string })
  | (Span & { kind: 'yesNo'; value: boolean })
  /** [id~as.path.path] */
  | (Span & { kind: 'name'; id: string; as?: 'other' | 'new'; path: string[] })
  | (Span & { kind: 'call'; fn: string; args: FormulaNode[] })
  | (Span & { kind: 'unary'; op: UnaryOp; of: FormulaNode })
  | (Span & { kind: 'binary'; op: BinaryOp; left: FormulaNode; right: FormulaNode })
export type NameNode = Extract<FormulaNode, { kind: 'name' }>
export type CallNode = Extract<FormulaNode, { kind: 'call' }>

export type FormulaErrorCode =
  | 'too-long'
  | 'too-deep'
  | 'bad-character'
  | 'open-text'
  | 'bad-name'
  | 'number-too-big'
  | 'expected-value'
  | 'expected-close'
  | 'unexpected'
  | 'unknown-function'
  | 'wrong-count'
  | 'wrong-type'
  | 'missing-name'
  | 'needs-copies'
  | 'bare-copies'
export interface FormulaError extends Span {
  code: FormulaErrorCode
  message: string
}
export type ParseResult = { ok: true; tree: FormulaNode } | { ok: false; error: FormulaError }

export const MAX_FORMULA_LENGTH = 1000
export const MAX_FORMULA_DEPTH = 64
