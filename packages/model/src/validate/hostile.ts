// Small files made to cost as much as they can. For the tests and nothing else.
import type { Condition, ProjectDoc, Rule, ThingRef } from '../document.ts'
import { act, beach, rule, when } from '../testing.ts'

type Look = ProjectDoc['things'][number]['looks'][number]
const many = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i))
function changed(change: (project: ProjectDoc) => void): ProjectDoc {
  const project = beach()
  change(project)
  return project
}
const first = <T>(list: T[]): T => {
  const [item] = list
  if (item === undefined) throw new Error('empty')
  return item
}
const names = (n: number) => many(n, (i) => `t_x${i}`)
const group = (id: string, things: string[]) => ({ id, name: id, things, values: [] })
const thing = (id: string, looks: Look[] = []) => ({
  id,
  name: id,
  kind: 'picture' as const,
  looks,
  traits: [],
  values: [],
})
const moving = (i: number, ref: ThingRef['ref']): Condition =>
  when(`x_w${i}`, 'copy.isMoving', { who: { ref } })

/** Each is sized so that work or memory growing with the square of n is hopeless. */
export const HOSTILE: Record<string, (n: number) => unknown> = {
  'wrong shapes everywhere': (n) => ({
    ...beach(),
    things: many(n, () => 0),
    groups: many(n, () => ({ a: 1 })),
  }),
  'wrong settings everywhere': (n) =>
    changed((p) => {
      Object.assign(first(p.things), {
        traits: [{ type: 'solid', on: true, settings: Object.fromEntries(many(n, (i) => [`k${i}`, null])) }],
      })
    }),
  'very many repairs': (n) =>
    changed((p) => p.paths.push({ id: 'h_x', name: 'x', points: many(n, () => ({ x: 1e9, y: 1e9 })) })),
  'very many warnings': (n) =>
    changed((p) =>
      p.groups.push(
        group(
          'g_x',
          many(n, () => 't_gone'),
        ),
      ),
    ),
  'very many unknown words': (n) =>
    changed((p) => {
      const given = Object.fromEntries(many(n, (i) => [`k${i}`, 0]))
      p.sharedRules.items = [rule('r_x', [], [act('x_a', 'copy.remove', given)])]
    }),
  'a long name, often': (n) =>
    changed((p) => {
      const one = first(p.things)
      one.name = 'x'.repeat(n * 10)
      one.traits = many(n, () => ({ type: 'solid', on: true, settings: {} }))
    }),
  'layers and Copies': (n) =>
    changed((p) => {
      const scene = first(p.scenes)
      const [layer, copy] = [first(scene.layers), first(scene.copies)]
      scene.layers = many(n, (i) => ({ ...layer, id: `l_x${i}` }))
      scene.copies = many(n, (i) => ({ ...copy, id: `c_x${i}`, layer: `l_x${n - 1}` }))
    }),
  'Copies, and a Group of many': (n) =>
    changed((p) => {
      const scene = first(p.scenes)
      const copy = first(scene.copies)
      p.groups = [group('g_x', [...names(n), copy.thing])]
      scene.copies = many(n, (i) => ({ ...copy, id: `c_x${i}` }))
    }),
  'one Copy, and very many Groups': (n) =>
    changed((p) => {
      const scene = first(p.scenes)
      const copy = first(scene.copies)
      p.groups = many(n, (i) => group(`g_x${i}`, [copy.thing]))
      scene.copies = many(n, (i) => ({ ...copy, id: `c_x${i}` }))
    }),
  'rules about a Group of many': (n) =>
    changed((p) => {
      p.things.push(...names(n).map((id) => thing(id)))
      p.groups = [group('g_x', names(n))]
      p.sharedRules.items = many(n, (i) =>
        rule(`r_x${i}`, [moving(i, 'g_x')], [act(`x_a${i}`, 'copy.createAt', { thing: 'g_x', x: 0, y: 0 })]),
      )
    }),
  'a member after its Group': (n) =>
    changed((p) => {
      p.groups = [group('g_x', [...names(n), 't_crab'])]
      p.sharedRules.items = many(n, (i) => rule(`r_x${i}`, [moving(i, 'g_x'), moving(i + n, 't_crab')], []))
    }),
  'one Look for a Group of many': (n) =>
    changed((p) => {
      const look = first(first(p.things).looks)
      p.things.push(...names(n).map((id, i) => thing(id, [{ ...look, id: `k_x${i}` }])))
      p.groups = [group('g_x', names(n))]
      p.sharedRules.items = many(n, (i) =>
        rule(`r_x${i}`, [], [act(`x_a${i}`, 'look.show', { who: { ref: 'g_x' }, look: `k_x${i}` })]),
      )
    }),
  'a rule with very many conditions': (n) =>
    changed((p) => {
      p.sharedRules.items = [
        rule(
          'r_x',
          many(n, (i) => moving(i, 't_crab')),
          [],
        ),
      ]
    }),
  'very many rules inside one': (n) =>
    changed((p) => {
      const inner = (i: number): Rule => rule(`r_x${i}`, [moving(i, 't_crab')], [])
      p.sharedRules.items = [rule('r_x', [], [], { rules: many(n, inner) })]
    }),
}
