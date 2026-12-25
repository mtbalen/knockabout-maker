// Games for the tests. Their pictures are drawn here, so that the page needs no files.
import type { Asset, ProjectDoc, Rule } from '@knockabout/model'
import moth from '../../../packages/model/fixtures/tiny-moth-supper.json' with { type: 'json' }
import { act, beach, rule, when } from '../../../packages/model/src/testing.ts'

const add = (id: string, value: string, amount: number) => act(id, 'value.add', { value: { value }, amount })
const crowded = (project: ProjectDoc, count: number) => {
  const [scene] = project.scenes
  if (scene)
    scene.copies = Array.from({ length: count }, (_, i) => ({
      ...{ id: `c_${i}`, thing: i % 2 ? 't_crab' : 't_gull', layer: 'l_main' },
      ...{ x: 300 + (i % 40), y: 160 + (i % 37) },
    }))
  return project
}
const endless = (id: string, more: Rule[] = []) =>
  rule(id, [], [add(`x_${id}`, 'v_score', 1)], { loop: { kind: 'repeat', times: 1e9 }, rules: more })

export const PROJECTS: Record<string, () => unknown> = {
  moth: () => moth,
  /** Ends after a second and a half, and counts the runs in a saved Value. */
  ending() {
    const project = beach([
      rule('r_runs', [when('x_0', 'scene.starts')], [add('x_00', 'v_runs', 1)]),
      rule('r_count', [], [add('x_1', 'v_score', 1)]),
      rule(
        'r_end',
        [when('x_2', 'value.compare', { left: { f: '[v_score]' }, op: '=', right: 90 })],
        [act('x_3', 'game.end', { result: 'won' })],
      ),
    ])
    project.values.push({ id: 'v_runs', name: 'Runs', type: 'number', start: 0, saved: true })
    return project
  },
  /** Loops in loops, for ever. */
  loops: () => beach([endless('r_a', [endless('r_b', [endless('r_c')])]), endless('r_d'), endless('r_e')]),
  /** Everything that a rule can make the frame tell, in every step. */
  noisy() {
    const project = beach([
      rule(
        'r_noise',
        [],
        [
          add('x_1', 'v_best', 1),
          act('x_2', 'value.set', { value: { value: 'v_name' }, to: { f: 'pad(1, 3000)' } }),
          act('x_3', 'copy.createAt', { thing: 't_crab', x: 5, y: 5 }),
        ],
      ),
      ...Array.from({ length: 200 }, (_, i) => rule(`r_n${i}`, [], [add(`x_n${i}`, 'v_score', 1)])),
    ])
    project.values.push(
      { id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true },
      {
        id: 'v_name',
        name: 'Name',
        type: 'text',
        start: '<img src=x onerror="document.title=1">',
        saved: true,
      },
    )
    return project
  },
  /** As many Copies in one heap as there may be, and rules that compare them all. */
  heap: () =>
    crowded(
      beach(
        Array.from({ length: 20 }, (_, i) =>
          rule(
            `r_${i}`,
            [when(`x_${i}a`, 'copy.touches', { a: { ref: 't_crab' }, b: { ref: 't_gull' } })],
            [act(`x_${i}b`, 'copy.moveBy', { who: { ref: 't_crab' }, dx: 0, dy: 0 })],
          ),
        ),
      ),
      5000,
    ),
}
const COLOURS = ['#e9b872', '#d6543c', '#eef0fa', '#8aa35c']
export async function pictureOf(asset: Asset, project: ProjectDoc): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = asset.width ?? 16
  canvas.height = asset.height ?? 16
  const pen = canvas.getContext('2d')
  if (!pen) return null
  pen.fillStyle = COLOURS[project.assets.indexOf(asset) % COLOURS.length] as string
  pen.fillRect(0, 0, canvas.width, canvas.height)
  return new Promise((done) => canvas.toBlob(done))
}
