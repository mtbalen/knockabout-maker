import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { type FromPlayer, LIMITS, type Report, readFromEditor, readFromPlayer, readGives } from './bridge.ts'

const REPORT: Report = {
  ...{ kind: 'report', run: 1, report: 1, step: 12, scene: 's_one', copies: 3, lost: 't_crab' },
  values: { v_score: 10, v_name: 'Ann', v_over: false },
  trace: [
    { step: 11, scene: 's_one', rules: [] },
    {
      ...{ step: 12, scene: 's_one', anew: true },
      gone: [
        { thing: 't_star', why: 'rule', rule: 'r_eat' },
        { thing: 't_crab', why: 'time', seconds: 1.5 },
        { thing: 't_bat', why: 'outside' },
      ],
      rules: [
        {
          ...{ rule: 'r_eat', fired: true, picked: [], failed: null },
          nobody: [
            { step: 'x_eat', who: 't_star~other', why: 'none' },
            { step: 'r_eat', who: 'any_solid', why: 'gone' },
          ],
        },
        {
          ...{ rule: 'r_win', fired: false, picked: [] },
          failed: { step: 'x_win1', values: { left: 40, why: 'off' }, count: 2 },
        },
      ],
    },
  ],
  ...{ troubles: [{ code: 'copies.many', rule: null }], saved: { v_best: 40 } },
}
const ENDED: FromPlayer = {
  ...{ kind: 'ended', run: 1 },
  end: { result: 'won', words: 'You win!', score: { name: 'Score', text: '12' } },
}
const HONEST: FromPlayer[] = [
  { kind: 'ready' },
  { kind: 'answer', n: 3, ok: true, gives: null },
  { kind: 'answer', n: 3, ok: false, why: 'Not paused' },
  { kind: 'state', run: 1, running: true, why: null, rule: null, code: null },
  { kind: 'state', run: 1, running: false, why: 'runaway', rule: 'r_eat', code: 'runaway.loops' },
  { kind: 'sound', blocked: true },
  { kind: 'key', key: 'out' },
  { kind: 'key', key: 'again' },
  { kind: 'ended', run: 1, end: null },
  { kind: 'moment', run: 1, text: '{}' },
  { kind: 'moment', run: 1, text: null },
  ENDED,
  REPORT,
]
/** The report with one thing changed, by path. */
const withChange = (path: string, to: unknown): unknown => {
  const copy = structuredClone(REPORT) as unknown as Record<string, unknown>
  const keys = path.split('.')
  let at = copy
  for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>
  at[keys.at(-1) as string] = to
  return copy
}

describe('from the frame', () => {
  it('reads what an honest frame sends, unchanged', () => {
    for (const message of HONEST) expect(readFromPlayer(structuredClone(message))).toEqual(message)
  })
  it('refuses an end that no game has', () => {
    const { end } = ENDED as { end: object }
    const long = 'a'.repeat(LIMITS.shown + 1)
    const score = { name: 'Score', text: '1' }
    for (const change of [
      ...[
        { result: 'draw' },
        { result: null },
        { words: 7 },
        { words: long },
        { score: '12' },
        { score: undefined },
      ],
      ...[
        { ...score, name: long },
        { ...score, text: long },
        { ...score, text: 1 },
      ].map((score) => ({ score })),
    ])
      expect(readFromPlayer({ ...ENDED, end: { ...end, ...change } })).toBeNull()
    expect(readFromPlayer({ ...ENDED, run: '1' })).toBeNull()
    expect(readFromPlayer({ ...ENDED, end: undefined })).toBeNull()
    expect(readFromPlayer({ ...ENDED, end: { ...end, html: '<b>' } })).toEqual(ENDED)
    expect(readFromPlayer({ kind: 'key', key: 'other' })).toBeNull()
  })
  it('leaves out what it does not know', () => {
    expect(readFromPlayer({ kind: 'ready', html: '<b>' })).toEqual({ kind: 'ready' })
    const read = readFromPlayer(withChange('trace.0.extra', { a: 1 })) as Report
    expect(read).toEqual(REPORT)
  })
  it.each([
    ['run', -1],
    ['report', 0],
    ['step', 1.5],
    ['step', '12'],
    ['step', -2],
    ['scene', 'one'],
    ['scene', 't_one'],
    ['copies', Number.NaN],
    ['values', []],
    ['values', null],
    ['values.v_score', Number.POSITIVE_INFINITY],
    ['values.v_score', { valueOf: 1 }],
    ['values.v_name', 'x'.repeat(LIMITS.shown + 1)],
    ['values.score', 1],
    ['values.constructor', 1],
    ['lost', 's_one'],
    ['lost', undefined],
    ['trace', {}],
    ['trace.0.step', 12],
    ['trace.0.scene', 's_'],
    ['trace.1.rules', 'r_eat'],
    ['trace.1.rules.0.rule', 'x_eat'],
    ['trace.1.rules.0.fired', 1],
    ['trace.1.rules.1.failed', undefined],
    ['trace.1.rules.0.nobody', null],
    ['trace.1.rules.0.nobody.0.step', 't_star'],
    ['trace.1.rules.0.nobody.0.who', 'left'],
    ['trace.1.rules.0.nobody.0.who', 't_star~all'],
    ['trace.1.rules.0.nobody.0.who', 'any_thing'],
    ['trace.1.rules.0.nobody.0.why', 'late'],
    ['trace.1.gone', 4],
    ['trace.1.gone.0.thing', 'r_eat'],
    ['trace.1.gone.0.why', 'magic'],
    ['trace.1.gone.0.rule', undefined],
    ['trace.1.gone.1.seconds', '<b>'],
    ['trace.1.anew', 1],
    ['trace.1.rules.1.failed.step', 'v_win'],
    ['trace.1.rules.1.failed.values', { 'a b': 1 }],
    ['trace.1.rules.1.failed.count', -1],
    ['troubles', Array(LIMITS.troubles + 1).fill({ code: 'a', rule: null })],
    ['troubles.0.code', '<img src=x>'],
    ['troubles.0.rule', 'r_ no'],
    ['saved', { best: 1 }],
    ['saved', 4],
    ['saved.v_best', 'x'.repeat(LIMITS.text + 1)],
  ])('refuses a report with a bad %s', (path, to) => {
    expect(readFromPlayer(withChange(path, to))).toBeNull()
  })
  it('reads the facts about a condition as the runtime names them, and no others', () => {
    const told = (key: string) => {
      const failed = { step: 'x_one', values: { [key]: 1 }, count: 0 }
      return readFromPlayer(
        withChange('trace', [
          { step: 1, scene: 's_one', rules: [{ rule: 'r_a', fired: false, picked: [], failed }] },
        ]),
      )
    }
    for (const key of ['left', 't_crab', 'g_all', 'any_solid', 't_crab~other', 't_crab~new'])
      expect(told(key)).not.toBeNull()
    for (const key of ['left~other', 't_crab~', 't_crab~x', 't_crab~other~new', 'v_score', '', '__proto__x'])
      expect(told(key)).toBeNull()
  })
  it('refuses too much', () => {
    const steps = (count: number, rules: number) =>
      Array.from({ length: count }, (_, step) => ({
        ...{ step, scene: 's_one' },
        rules: Array(rules).fill({ rule: 'r_a', fired: true, picked: [], failed: null }),
      }))
    expect(readFromPlayer(withChange('trace', steps(LIMITS.steps, 30)))).not.toBeNull()
    const found = (count: number) => {
      const nobody = Array(count).fill({ step: 'x_a', who: 't_a', why: 'none' })
      const entry = { rule: 'r_a', fired: true, picked: [], failed: null, nobody }
      return Array.from({ length: 2 }, (_, step) => ({ ...{ step, scene: 's_one' }, rules: [entry] }))
    }
    expect(readFromPlayer(withChange('trace', found(LIMITS.entries / 2 - 1)))).not.toBeNull()
    expect(readFromPlayer(withChange('trace', found(LIMITS.entries / 2)))).toBeNull()
    const gone = Array(LIMITS.entries).fill({ thing: 't_a', why: 'outside' })
    const went = (step: number, count: number) => ({
      ...{ step, scene: 's_one', rules: [] },
      gone: gone.slice(0, count),
    })
    expect(readFromPlayer(withChange('trace', [went(1, 9), went(2, 9)]))).not.toBeNull()
    expect(readFromPlayer(withChange('trace', [went(1, 9), went(2, LIMITS.entries)]))).toBeNull()
    expect(readFromPlayer(withChange('trace', steps(LIMITS.steps + 1, 0)))).toBeNull()
    expect(readFromPlayer(withChange('trace', steps(LIMITS.steps, 34)))).toBeNull()
    const texts = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`v_${i}`, 'x'.repeat(LIMITS.text)]))
    expect(readFromPlayer(withChange('saved', texts(100)))).not.toBeNull()
    expect(readFromPlayer(withChange('saved', texts(101)))).toBeNull()
    const many = Object.fromEntries(Array.from({ length: LIMITS.values + 1 }, (_, i) => [`v_${i}`, 0]))
    expect(readFromPlayer(withChange('values', many))).toBeNull()
  })
  it.each([
    [null],
    ['ready'],
    [[]],
    [{}],
    [{ kind: 'toString' }],
    [{ kind: '__proto__' }],
    [{ kind: 'answer', n: 0, ok: true, gives: null }],
    [{ kind: 'answer', n: 1, ok: 'yes', gives: null }],
    [{ kind: 'answer', n: 1, ok: false, why: 'x'.repeat(501) }],
    [{ kind: 'state', run: 1, running: false, why: 'bored', rule: null, code: null }],
    [{ kind: 'state', run: 1, running: false, why: null, rule: null, code: 'a b' }],
    [{ kind: 'state', run: 1, running: false, why: null, rule: 'eat', code: null }],
    [{ kind: 'sound', blocked: null }],
    [{ kind: 'key', key: 'Enter' }],
  ])('refuses %j', (message) => {
    expect(readFromPlayer(message)).toBeNull()
  })
  it('never throws, and gives only what it knows', async () => {
    const kind = fc.constantFrom('ready', 'answer', 'state', 'report', 'sound', 'key', 'other')
    const keys = ['n', 'ok', 'run', 'step', 'trace', 'values', 'saved', 'troubles', 'scene', 'key'] as const
    const any = fc.record(
      { kind, ...Object.fromEntries(keys.map((key) => [key, fc.anything()])) },
      { requiredKeys: ['kind'] },
    )
    await fc.assert(
      fc.property(any, (message) => {
        const read = readFromPlayer(message)
        if (read) expect(HONEST.map((each) => each.kind)).toContain(read.kind)
      }),
      { numRuns: 2000 },
    )
  })
})
describe('answers', () => {
  it('hold what was asked for', () => {
    expect(readGives('load', { ok: true, missing: ['a_moth'], more: 1 })).toEqual({
      ...{ ok: true, missing: ['a_moth'] },
    })
    expect(readGives('edit', { ok: true, needsRestart: false })).toEqual({ ok: true, needsRestart: false })
    expect(readGives('pause', null)).toBeNull()
  })
  it('that do not are refused', () => {
    expect(readGives('load', { ok: true, missing: ['t_moth'] })).toBeUndefined()
    expect(readGives('load', null)).toBeUndefined()
    expect(readGives('edit', { ok: true })).toBeUndefined()
    expect(readGives('pause', 'yes')).toBeUndefined()
    expect(readGives('start', undefined)).toBeUndefined()
  })
})
describe('from the editor', () => {
  const project = { format: 1 }
  it('reads each question', () => {
    const start = { run: 1, scene: 's_one', seed: 5, saved: {}, paused: false }
    for (const [ask, rest] of Object.entries({
      load: { project, files: [['a_moth', new Blob(['x'])]] },
      ...{ start, pause: {}, resume: {}, step: { count: 1 }, edit: { project, files: [] } },
      ...{ explain: { rule: 'r_a' }, pauseWhen: { rule: null } },
    })) {
      const message = { kind: 'ask', n: 1, ask, ...rest }
      expect(readFromEditor(message)).toBe(message)
    }
    expect(readFromEditor({ kind: 'seen', report: 4 })).toEqual({ kind: 'seen', report: 4 })
  })
  it.each([
    [undefined],
    [{ kind: 'seen' }],
    [{ kind: 'ask', ask: 'pause' }],
    [{ kind: 'ask', n: 1, ask: 'toString' }],
    [{ kind: 'ask', n: 1, ask: 'load', project, files: [['a_moth', 'text']] }],
    [{ kind: 'ask', n: 1, ask: 'load', project: null, files: [] }],
    [{ kind: 'ask', n: 1, ask: 'step', count: 0 }],
    [{ kind: 'ask', n: 1, ask: 'step', count: 601 }],
    [{ kind: 'ask', n: 1, ask: 'start', run: 1, scene: 's_one', seed: 5, saved: null, paused: false }],
    [{ kind: 'ask', n: 1, ask: 'explain' }],
  ])('refuses %j', (message) => {
    expect(readFromEditor(message)).toBeNull()
  })
})
