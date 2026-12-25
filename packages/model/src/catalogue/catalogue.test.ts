import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ACTION_BY_ID,
  ACTIONS,
  CONDITION_BY_ID,
  CONDITIONS,
  JUICE_PRESETS,
  juiceVolume,
  TRAIT_TYPES,
  TRAITS,
} from './index.ts'

const all = [...CONDITION_BY_ID.values(), ...ACTION_BY_ID.values()]
const spec = readFileSync(new URL('../../../../docs/spec/02-rules-and-model.md', import.meta.url), 'utf8')
/** Ids in the first column of the tables of one numbered section. */
const idsIn = (from: string, to: string) =>
  spec
    .slice(spec.indexOf(from), spec.indexOf(to))
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .flatMap((line) => [...(line.split('|')[1] ?? '').matchAll(/`([a-zA-Z]+\.[a-zA-Z]+)`/g)].map((m) => m[1]))

describe('catalogue', () => {
  it('has exactly the conditions of spec 02 section 9', () => {
    expect(CONDITIONS.map((entry) => entry.id).filter((id) => id !== 'always')).toEqual(
      idsIn('## 9. ', '## 10. '),
    )
  })
  it('has exactly the actions of spec 02 section 10, and juice.play', () => {
    const wanted = new Set([...idsIn('## 10. ', '## 11. '), 'juice.play'])
    expect(new Set(ACTIONS.map((entry) => entry.id))).toEqual(wanted)
  })
  it('names every setting of spec 02 section 12, and no others', () => {
    const rows = spec
      .slice(spec.indexOf('## 12. '), spec.indexOf('## 13. '))
      .split('\n')
      .filter((line) => /^\| `[a-zA-Z]+` \|/.test(line))
      .map((line) => line.split('|').map((cell) => cell.trim()))
    expect(rows.map((row) => row[1]?.replaceAll('`', ''))).toEqual([...TRAIT_TYPES])
    for (const row of rows) {
      const type = (row[1] as string).replaceAll('`', '') as (typeof TRAIT_TYPES)[number]
      expect(Object.keys(TRAITS[type].settings)).toEqual((row[2] as string).replaceAll('*', '').split(', '))
      const words = [...`${row[4]} ${row[5]}`.matchAll(/`([a-zA-Z]+)`/g)].map((m) => `${type}.${m[1]}`)
      expect([...TRAITS[type].conditions, ...TRAITS[type].actions].map((entry) => entry.id)).toEqual(words)
    }
  })
  it('uses each id once', () => {
    const ids = [
      ...CONDITIONS,
      ...ACTIONS,
      ...TRAIT_TYPES.flatMap((t) => [...TRAITS[t].conditions, ...TRAITS[t].actions]),
    ]
    expect(new Set(ids.map((entry) => entry.id)).size).toBe(ids.length)
    expect(all).toHaveLength(ids.length)
  })
  it('shows every gap in its sentence, and no gap that does not exist', () => {
    for (const entry of all) {
      for (const sentence of [entry.sentence, entry.sentenceNot, entry.sentenceMover]) {
        if (sentence === undefined) continue
        const gaps = [...sentence.matchAll(/\[(\w+)\]/g)].map((m) => m[1])
        expect(gaps.sort(), entry.id).toEqual(Object.keys(entry.params).sort())
      }
    }
  })
  it('allows "not" on ongoing conditions only', () => {
    const noNot = all.filter((e) => e.kind === 'ongoing' && e.sentenceNot === undefined).map((e) => e.id)
    expect(noNot).toEqual([
      'always',
      'pointer.isOver',
      'pointer.isOverNone',
      'value.compare',
      'random.chance',
      'pick.nearest',
    ])
    expect(all.filter((e) => e.kind !== 'ongoing' && e.sentenceNot !== undefined)).toEqual([])
  })
  it('says which conditions pick nothing though they mention something', () => {
    const quiet = all.filter(
      (e) => e.side === 'when' && !e.picks && Object.values(e.params).some((p) => p.kind === 'thing'),
    )
    expect(quiet.map((e) => e.id)).toEqual(['pointer.isOverNone', 'copy.noneLeft'])
  })
  it('gives settings defaults that they accept', () => {
    for (const type of TRAIT_TYPES) {
      for (const [key, s] of Object.entries(TRAITS[type].settings)) {
        const at = `${type}.${key}`
        if (typeof s.default === 'number')
          expect(s.default >= (s.min ?? 0) && s.default <= (s.max ?? 0), at).toBe(true)
        else if (s.type === 'option' || s.type === 'number') expect(s.options, at).toContain(s.default)
        else expect(typeof s.default, at).toBe(s.type === 'yesNo' ? 'boolean' : 'string')
      }
    }
  })
  it('has juice presets with real bursts and the volumes of spec 07', () => {
    const bursts = ACTION_BY_ID.get('effect.burst')?.params.preset?.options
    for (const preset of Object.values(JUICE_PRESETS)) expect(bursts).toContain(preset.burst.preset)
    expect(([1, 2, 3, 4, 5] as const).map(juiceVolume)).toEqual([24, 42, 60, 84, 100])
  })
})

it('Car has the settings of spec 09 section 1, with their defaults and ranges', () => {
  const text = readFileSync(new URL('../../../../docs/spec/09-car-mover.md', import.meta.url), 'utf8')
  const rows = text
    .slice(text.indexOf('## 1. '), text.indexOf('## 2. '))
    .split('\n')
    .filter((line) => /`\w+` \|/.test(line))
  const { settings } = TRAITS.car
  expect(rows).toHaveLength(Object.keys(settings).length)
  for (const row of rows) {
    const [, , name = '', usual = '', range = ''] = row
      .split('|')
      .map((cell) => cell.trim().replaceAll('`', ''))
    const spec = settings[name]
    if (spec?.type === 'number') {
      expect([spec.default, `${spec.min} to ${spec.max}`], name).toEqual([Number.parseFloat(usual), range])
    } else if (spec?.type === 'yesNo') expect(spec.default, name).toBe(usual.startsWith('on'))
  }
  expect([
    settings.controlledBy?.default,
    settings.steering?.default,
    settings.slideControl?.default,
  ]).toEqual(['player1', 'automatic', 'action1'])
})
