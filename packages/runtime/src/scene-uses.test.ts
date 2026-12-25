import { indexProject, newProject, type Scene } from '@knockabout/model'
import { expect, it } from 'vitest'
import { beach, rule } from '../../model/src/testing.ts'
import { looksUsed, scenesNext } from './scene-uses.ts'

it('finds the scenes that rules can go to', () => {
  const doc = newProject('p_test', 'Test')
  const [first] = doc.scenes as [Scene]
  const act = (word: string, params: object = {}, more: object = {}) => ({
    id: `x_${word}`,
    act: word,
    with: params,
    ...more,
  })
  const rule = (id: string, acts: object[], more: object = {}) => ({
    kind: 'rule',
    id,
    when: [],
    do: acts,
    ...more,
  })
  const scene = (id: string, items: object[] = [], more: object = {}) =>
    ({ ...first, id, rules: { items }, ...more }) as unknown as Scene
  const next = (from: Scene, shared: object[] = []) => {
    const scenes = [scene('s_1'), from, scene('s_3'), scene('s_4')]
    const all = { ...doc, scenes, firstScene: 's_1', sharedRules: { items: shared } }
    return scenesNext(indexProject(all as typeof doc), from)
  }
  const go = (to: string, more = {}) => act('scene.go', { scene: to }, more)
  expect(next(scene('s_2'))).toEqual([])
  expect(next(scene('s_2', [rule('r_1', [go('s_4'), go('s_1'), act('scene.next'), go('s_4')])]))).toEqual([
    // As they stand in the project, from this one on.
    ...['s_3', 's_4', 's_1'],
  ])
  expect(next(scene('s_2', [rule('r_1', [act('game.restart'), go('s_3')])]))).toEqual(['s_3', 's_1'])
  // Itself, one that is gone, and what is off.
  expect(
    next(
      scene('s_2', [rule('r_1', [go('s_2'), go('s_gone'), act('scene.restart'), go('s_3', { off: true })])]),
    ),
  ).toEqual([])
  expect(next(scene('s_2', [rule('r_1', [go('s_3')], { off: true })]))).toEqual([])
  expect(next(scene('s_2', [rule('r_1', [], { rules: [rule('r_2', [go('s_3')])] })]))).toEqual(['s_3'])
  // Rules of the project count where the scene uses them.
  const shared = [rule('r_s', [go('s_4')])]
  expect(next(scene('s_2', [], { useSharedRules: true }), shared)).toEqual(['s_4'])
  expect(next(scene('s_2', [], { useSharedRules: false }), shared)).toEqual([])
})

it('finds the Looks that Copies can have: at the start, and by rules', () => {
  const show = (look: string, who: string | null, more: object = {}) => ({
    id: `x_${look}`,
    act: 'look.show',
    with: { look, who: who && { ref: who }, start: 'unlessShown' },
    ...more,
  })
  const used = (acts: object[], change: (doc: ReturnType<typeof beach>) => void = () => {}) => {
    const doc = beach([rule('r_1', [], acts as never)])
    for (const { id, looks } of doc.things) {
      const [first] = looks
      // Each has Usual, Run, Fall and Iso.
      if (first)
        for (const name of ['Run', 'Fall', 'Iso'])
          looks.push({
            ...first,
            id: `k_${id.slice(2)}_${name.toLowerCase()}`,
            name,
            madeFor: name === 'Iso' ? 'isometric' : 'both',
          })
    }
    change(doc)
    const index = indexProject(doc)
    const all = looksUsed(index, doc.scenes[0] as Scene)
    return Object.fromEntries(
      [...all].map(([id, looks]) => [id.slice(2), [...looks].map(({ name }) => name).join()]),
    )
  }
  const plain = { bubble: 'Usual', crab: 'Usual', gull: 'Usual', shield: 'Usual', splash: 'Usual' }
  expect(used([])).toEqual(plain)
  expect(used([show('k_crab_run', 't_crab')])).toEqual({ ...plain, crab: 'Usual,Run' })
  // By name, for every member of a Group, or anything with a trait.
  expect(used([show('k_crab_run', 'g_baddies')])).toMatchObject({ crab: 'Usual,Run', gull: 'Usual,Run' })
  expect(used([show('k_crab_run', 'any_solid')])).toMatchObject({ crab: 'Usual,Run', shield: 'Usual,Run' })
  expect(used([show('k_crab_run', 't_crab', { off: true })])).toEqual(plain)
  expect(used([], (doc) => Object.assign(doc.scenes[0]?.copies[1] ?? {}, { look: 'k_crab_fall' }))).toEqual({
    ...plain,
    crab: 'Usual,Fall',
  })
  // The first that is made for the scene, and the first of all.
  expect(
    used([], (doc) => {
      if (doc.scenes[0]) doc.scenes[0].view.kind = 'isometric'
      Object.assign(doc.things[1]?.looks[0] ?? {}, { madeFor: 'flat' })
      Object.assign(doc.things[1]?.looks[1] ?? {}, { madeFor: 'flat' })
    }),
  ).toEqual({ ...plain, crab: 'Fall,Usual' })
  // Only what is created by a rule.
  expect(
    used(
      [{ id: 'x_1', act: 'copy.create', with: { thing: 't_gull' } }, show('k_gull_run', 't_gull')],
      (doc) => {
        if (doc.scenes[0]) doc.scenes[0].copies = []
      },
    ),
  ).toEqual({ gull: 'Usual,Run' })
})
