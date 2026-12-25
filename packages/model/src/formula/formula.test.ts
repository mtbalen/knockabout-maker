import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { indexProject } from '../project-index.ts'
import { beach } from '../testing.ts'
import { checkFormula, formulaNames } from './check.ts'
import { formatFormula, parseFormula } from './parse.ts'
import { projectScope } from './scope.ts'
import type { BinaryOp, FormulaNode } from './types.ts'

/** A tree without positions, written shortly. A number below 0 is minus a number, as the grammar has it. */
function brief(node: FormulaNode): unknown {
  switch (node.kind) {
    case 'number':
      return node.value < 0 ? ['-', -node.value] : node.value
    case 'text':
    case 'yesNo':
      return node.value
    case 'name':
      return `[${[node.as ? `${node.id}~${node.as}` : node.id, ...node.path].join('.')}]`
    case 'call':
      return [node.fn, ...node.args.map(brief)]
    case 'unary':
      return [node.op, brief(node.of)]
    case 'binary':
      return [node.op, brief(node.left), brief(node.right)]
  }
}
const parsed = (source: string) => {
  const result = parseFormula(source)
  if (!result.ok) throw new Error(result.error.message)
  return brief(result.tree)
}
const errorOf = (source: string) => {
  const result = parseFormula(source)
  return result.ok ? null : result.error.code
}

describe('parsing', () => {
  it.each<[string, unknown]>([
    ['1 + 2 * 3', ['+', 1, ['*', 2, 3]]],
    ['(1 + 2) * 3', ['*', ['+', 1, 2], 3]],
    ['10 - 4 - 3', ['-', ['-', 10, 4], 3]],
    ['--2.50', ['-', ['-', 2.5]]],
    ['not yes and no or yes', ['or', ['and', ['not', true], false], true]],
    ['"a" & 1 + 1 = "a2"', ['=', ['&', 'a', ['+', 1, 1]], 'a2']],
    ['not 1 = 2', ['not', ['=', 1, 2]]],
    ['[v_score]', '[v_score]'],
    ['[t_crab~other.v_health]<=3', ['<=', '[t_crab~other.v_health]', 3]],
    ['[t_swab.platformWalker.jumpHeight]', '[t_swab.platformWalker.jumpHeight]'],
    ['max(0.3, 2 - [v_level] / 10)', ['max', 0.3, ['-', 2, ['/', '[v_level]', 10]]]],
    ['"say \\"hi\\"\\n\\\\"', 'say "hi"\n\\'],
    ['length("")', ['length', '']],
    ['1 +\n2', ['+', 1, 2]],
  ])('%s', (source, tree) => {
    expect(parsed(source)).toEqual(tree)
  })

  it.each<[string, string]>([
    ['', 'expected-value'],
    ['1 +', 'expected-value'],
    ['(1', 'expected-close'],
    ['min(1, 2', 'expected-close'],
    ['1 2', 'unexpected'],
    ['1 < 2 < 3', 'unexpected'],
    ['score', 'unexpected'],
    ['"open', 'open-text'],
    ['"bad \\q"', 'open-text'],
    ['[v_score', 'bad-name'],
    ['[v score]', 'bad-name'],
    ['[t_crab~mine.x]', 'bad-name'],
    ['1 % 2', 'bad-character'],
    ['.5', 'bad-character'],
    ['9'.repeat(400), 'number-too-big'],
    ['1'.repeat(1001), 'too-long'],
    ['Min(1, 2)', 'bad-character'],
    ['1e5', 'unexpected'],
    [`${'('.repeat(65)}1${')'.repeat(65)}`, 'too-deep'],
    ['-'.repeat(65).concat('1'), 'too-deep'],
  ])('refuses %s', (source, code) => {
    expect(errorOf(source)).toBe(code)
  })

  it('accepts 64 levels, and long chains that do not nest', () => {
    expect(errorOf(`${'('.repeat(64)}1${')'.repeat(64)}`)).toBeNull()
    expect(errorOf(Array(300).fill('1').join('+'))).toBeNull()
    expect(errorOf(Array(70).fill('(1)').join(' + '))).toBeNull()
    expect(errorOf(`${'1+'.repeat(499)}1 `)).toBeNull()
  })

  it('says where the trouble is', () => {
    expect(parseFormula('1 + $')).toMatchObject({ ok: false, error: { at: 4, end: 5 } })
    expect(parseFormula('1'.repeat(1001))).toMatchObject({ ok: false, error: { at: 1000, end: 1001 } })
    expect(parseFormula('1 + 2')).toMatchObject({
      ok: true,
      tree: { at: 0, end: 5, right: { at: 4, end: 5 } },
    })
  })

  it('never throws, whatever the text', async () => {
    const pieces = [
      '(',
      ')',
      '[',
      ']',
      '"',
      '\\',
      '~',
      '.',
      ',',
      '-',
      '+',
      '*',
      '/',
      '&',
      '<',
      '=',
      '!',
      ' ',
      'not ',
      'and ',
    ]
    const words = [
      'min',
      'if',
      'yes',
      '[t_a.x]',
      '[v_b]',
      '"t"',
      '1',
      '2.5',
      '9e9',
      '\n',
      '\u0000',
      '\ud800',
      '💥',
    ]
    const noise = fc
      .array(fc.constantFrom(...pieces, ...words), { maxLength: 200 })
      .map((parts) => parts.join(''))
    await fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary', maxLength: 1200 }), noise), (source) => {
        const result = parseFormula(source)
        if (result.ok) return true
        const { at, end, message } = result.error
        return at >= 0 && end >= at && end <= source.length && message.length > 0
      }),
      { numRuns: 5000 },
    )
  })

  it.each([
    [-1e21, '-1000000000000000000000'],
    [-1.5e-7, '-0.00000015'],
    [Number.NaN, '0'],
    [Number.NEGATIVE_INFINITY, '0'],
  ])('writes %d as %s', (value, text) => {
    expect(formatFormula({ kind: 'number', value, at: 0, end: 0 })).toBe(text)
  })
  it('writes any tree back as text that parses to the same tree', async () => {
    const span = { at: 0, end: 0 }
    const leaf = fc.oneof(
      fc
        .double({ noNaN: true, noDefaultInfinity: true })
        .map((value) => ({ ...span, kind: 'number' as const, value: value + 0 })),
      fc.string({ maxLength: 8 }).map((value) => ({ ...span, kind: 'text' as const, value })),
      fc.boolean().map((value) => ({ ...span, kind: 'yesNo' as const, value })),
      fc
        .constantFrom('t_crab', 't_gull')
        .map((id) => ({ ...span, kind: 'name' as const, id, as: 'other' as const, path: ['x'] })),
    )
    const ops: BinaryOp[] = ['+', '-', '*', '/', '&', 'and', 'or', '=', '!=', '<', '<=', '>', '>=']
    const { tree } = fc.letrec<{ tree: FormulaNode }>((tie) => ({
      tree: fc.oneof(
        { maxDepth: 5, withCrossShrink: true },
        leaf,
        fc.record({
          at: fc.constant(0),
          end: fc.constant(0),
          kind: fc.constant('binary' as const),
          op: fc.constantFrom(...ops),
          left: tie('tree'),
          right: tie('tree'),
        }),
        fc.record({
          at: fc.constant(0),
          end: fc.constant(0),
          kind: fc.constant('unary' as const),
          op: fc.constantFrom('-' as const, 'not' as const),
          of: tie('tree'),
        }),
        fc
          .array(tie('tree'), { maxLength: 3 })
          .map((args) => ({ ...span, kind: 'call' as const, fn: 'max', args })),
      ),
    }))
    await fc.assert(
      fc.property(tree, (node) => {
        const source = formatFormula(node)
        fc.pre(source.length <= 1000)
        expect(parsed(source)).toEqual(brief(node))
      }),
      { numRuns: 2000 },
    )
  })
})

describe('types', () => {
  const index = indexProject(beach())
  const typeIn = (place: string) => (source: string) => {
    const result = parseFormula(source)
    if (!result.ok) return result.error.code
    const checked = checkFormula(result.tree, projectScope(index, place))
    return checked.ok ? checked.type : checked.error.code
  }
  const type = typeIn('s_beach')

  it.each<[string, string]>([
    ['1 + [v_score]', 'number'],
    ['[t_crab.v_health] < 3', 'yesNo'],
    ['"Score: " & [v_score]', 'text'],
    ['yes & no', 'text'],
    ['if([v_open], "a", "b")', 'text'],
    ['count([g_baddies])', 'number'],
    ['picked([t_crab~other]) * 10', 'number'],
    ['total([t_crab.v_points])', 'number'],
    ['[scene.time] + [pointer.x] + [camera.y] + [speech.choice] + [loop.index]', 'number'],
    ['[t_crab.look]', 'text'],
    ['[t_crab.visible]', 'yesNo'],
    ['[t_crab.bouncer.slowDown]', 'number'],
    ['[t_crab.pathFollower.progress]', 'number'],
    ['[t_crab.topDownMover.controlledBy]', 'text'],
    ['[any_solid.x]', 'number'],
    ['round(1.234, 2)', 'number'],
    ['timeLeft("Tide") > 3 and not [v_open]', 'yesNo'],
    ['timeLeft("Nap", [t_crab])', 'number'],
    ['timeLeft("Nap", [g_baddies~other])', 'number'],
  ])('%s is %s', (source, expected) => {
    expect(type(source)).toBe(expected)
  })

  it.each<[string, string]>([
    ['1 + "a"', 'wrong-type'],
    ['1 = "1"', 'wrong-type'],
    ['not 1', 'wrong-type'],
    ['if(yes, 1, "b")', 'wrong-type'],
    ['nothing(1)', 'unknown-function'],
    ['hasOwnProperty(1)', 'unknown-function'],
    ['abs()', 'wrong-count'],
    ['abs(1, 2)', 'wrong-count'],
    ['round(1, 2, 3)', 'wrong-count'],
    ['min(1, 2, "a")', 'wrong-type'],
    ['total([t_crab])', 'needs-copies'],
    ['"a" & [v_gone]', 'missing-name'],
    ['clamp(1, 2)', 'wrong-count'],
    ['[t_crab]', 'bare-copies'],
    ['count([t_crab.x])', 'needs-copies'],
    ['timeLeft("Nap", [t_crab.x])', 'needs-copies'],
    ['timeLeft("Nap", [t_gone])', 'missing-name'],
    ['timeLeft([t_crab])', 'bare-copies'],
    ['total([v_score])', 'needs-copies'],
    ['[v_gone]', 'missing-name'],
    ['[t_gone.x]', 'missing-name'],
    ['count([t_gone])', 'missing-name'],
    ['[t_crab.v_score]', 'missing-name'],
    ['[t_crab.constructor]', 'missing-name'],
    ['[t_crab.bouncer.wobble]', 'missing-name'],
    ['[v_health]', 'missing-name'],
    ['[scene.colour]', 'missing-name'],
    ['[t_crab.bouncer.speed.extra]', 'missing-name'],
    ['[t_crab.x.y]', 'missing-name'],
    ['[v_score.x]', 'missing-name'],
    ['[scene.time.extra]', 'missing-name'],
    ['[scene~other.time]', 'missing-name'],
  ])('%s fails with %s', (source, expected) => {
    expect(type(source)).toBe(expected)
  })

  it('keeps Scene Values out of shared rules and other scenes', () => {
    expect(type('[v_tide]')).toBe('number')
    expect(typeIn('shared')('[v_tide]')).toBe('missing-name')
    expect(typeIn('s_other')('[v_tide]')).toBe('missing-name')
    expect(typeIn('thing')('[v_tide]')).toBe('number')
  })
})

it('gives the names in a formula from left to right', () => {
  const result = parseFormula('[v_score] + [t_crab.x] * [v_open]')
  expect(result.ok && formulaNames(result.tree).map(({ id }) => id)).toEqual(['v_score', 't_crab', 'v_open'])
})
