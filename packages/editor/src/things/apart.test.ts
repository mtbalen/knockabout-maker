import type { Thing } from '@knockabout/model'
import { validate } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import { act, beach, rule } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import { forgetWords, rememberWords, sayingIt, setApart, twinOf, wordsBefore } from './apart.ts'
import { THINGS_COMMANDS } from './commands.ts'
import { apartWords } from './rules-about.ts'

/** Three letters: two that say what the Thing says, and one with words and a Value of its own. */
function letters() {
  const project = beach()
  const [scene] = project.scenes
  const [layer] = scene?.layers ?? []
  if (!scene || !layer) throw new Error('No scene')
  const letter: Thing = {
    ...{ id: 't_letter', name: 'Letter', plural: 'Letters', kind: 'text', looks: [], traits: [] },
    values: [{ id: 'v_worth', name: 'Worth', type: 'number', start: 1 }],
    text: { content: 'C', size: 20, colour: '#000000', align: 'centre', width: 160, height: 32 },
  }
  project.things.unshift(letter)
  project.groups.push({ id: 'g_all', name: 'All', things: ['t_letter'], values: [] })
  const at = (id: string, x: number) => ({ id, thing: 't_letter', layer: layer.id, x, y: 50 })
  scene.copies.push(
    at('c_c', 50),
    { ...at('c_a', 150), values: { v_worth: 5 } },
    { ...at('c_t', 250), text: 'T' },
  )
  const bench = createBench({ project, commands: { things: [...THINGS_COMMANDS] } })
  const now = () => bench.project.get().project
  const apart = (copies: string[], before?: string) => {
    const { twin, ids } = twinOf(now(), now().things.find(({ id }) => id === 't_letter') as Thing)
    bench.project.run(setApart, { scene: scene.id, copies, from: 't_letter', twin, ids, before })
    return twin
  }
  const copy = (id: string) => now().scenes[0]?.copies.find((each) => each.id === id)
  return { bench, now, apart, copy, scene: scene.id }
}
const says = (project: ReturnType<ReturnType<typeof letters>['now']>, id: string) =>
  project.things.find((each) => each.id === id)?.text?.content

describe('a Copy that becomes a Thing of its own', () => {
  test('only that Copy says the new words, the others say the old ones again, and one Undo takes it back', () => {
    const { bench, now, apart, copy } = letters()
    const change = THINGS_COMMANDS.find(({ id }) => id === 'things.changeText')
    if (!change) throw new Error('No command')
    bench.project.run(change, { id: 't_letter', set: { content: 'A' } })
    const was = now()
    const twin = apart(['c_a'], 'C')
    expect([twin.name, twin.plural]).toEqual(['Letter 2', undefined])
    expect([says(now(), 't_letter'), says(now(), twin.id)]).toEqual(['C', 'A'])
    expect(['c_c', 'c_a', 'c_t'].map((id) => copy(id)?.thing)).toEqual(['t_letter', twin.id, 't_letter'])
    expect(validate(now())).toMatchObject({ ok: true })
    // It stands beside the one that it came from.
    expect(
      now()
        .things.map(({ id }) => id)
        .slice(0, 2),
    ).toEqual(['t_letter', twin.id])
    bench.project.undo()
    expect(now()).toEqual(was)
  })
  test('without earlier words nothing of the others changes', () => {
    const { now, apart } = letters()
    apart(['c_a'])
    expect(says(now(), 't_letter')).toBe('C')
  })
  test('its own Values go along under new ids, and it is in the same Groups', () => {
    const { now, apart, copy } = letters()
    const twin = apart(['c_a'])
    const [value] = twin.values
    expect(value?.id).not.toBe('v_worth')
    expect(copy('c_a')?.values).toEqual({ [value?.id ?? '']: 5 })
    expect(now().groups.find(({ id }) => id === 'g_all')?.things).toEqual(['t_letter', twin.id])
  })
  test('its words show its own Value, not that of the first', () => {
    const { now } = letters()
    const [letter] = now().things as [Thing]
    const { twin } = twinOf(now(), {
      ...letter,
      text: {
        ...(letter.text as NonNullable<Thing['text']>),
        content: { f: '"v_worth " & [t_letter.v_worth]' },
      },
    })
    const id = twin.values[0]?.id
    expect(twin.text?.content).toEqual({ f: `"v_worth " & [${twin.id}.${id}]` })
  })
  test('a change reaches the Copies without words of their own', () => {
    const { now } = letters()
    expect(sayingIt(now(), 't_letter')).toBe(2)
  })
  test('the first words of a chosen Copy are remembered, until it is let go', () => {
    rememberWords('c_a', 'C')
    rememberWords('c_a', 'A')
    expect([wordsBefore('c_a'), wordsBefore('c_c'), wordsBefore(undefined)]).toEqual([
      'C',
      undefined,
      undefined,
    ])
    rememberWords('c_c', 'X')
    expect(wordsBefore('c_a')).toBeUndefined()
    forgetWords()
    expect(wordsBefore('c_c')).toBeUndefined()
  })
  test('it is said when rules do not go for it', () => {
    const { now } = letters()
    const [letter] = now().things as [Thing]
    const twin = { ...letter, name: 'Letter 2' }
    const about = (count: number) => {
      const project = structuredClone(now())
      for (let n = 0; n < count; n++)
        project.sharedRules.items.push(
          rule(`r_${n}`, [], [act(`x_${n}`, 'copy.remove', { who: { ref: 't_letter' } })]),
        )
      return apartWords(project, letter, twin)
    }
    expect(about(0)).toBe('Letter 2 is a Thing of its own now.')
    expect(about(1)).toBe('Letter 2 is a Thing of its own now. The rule about Letter does not go for it.')
    expect(about(2)).toBe('Letter 2 is a Thing of its own now. The 2 rules about Letter do not go for it.')
  })
})
