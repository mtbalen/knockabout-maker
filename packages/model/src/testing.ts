// Helpers for tests in this and other packages. Not exported from the package.
import type { Action, Condition, Param, ProjectDoc, Rule } from './document.ts'

export function rule(id: string, when: Rule['when'], act: Action[], more: Partial<Rule> = {}): Rule {
  return { kind: 'rule', id, when, do: act, ...more }
}
export function when(
  id: string,
  test: string | null,
  params: Record<string, Param> = {},
  more: Partial<Condition> = {},
): Condition {
  return { id, test, with: params, ...more }
}
export function act(
  id: string,
  word: string | null,
  params: Record<string, Param> = {},
  more: Partial<Action> = {},
): Action {
  return { id, act: word, with: params, ...more }
}

/** A small flat project with Bubbles, Crabs, Gulls, Shields and a Baddies group of Crab and Gull. */
export function beach(rules: Rule[] = []): ProjectDoc {
  const thing = (name: string, values: [string, number][] = []): ProjectDoc['things'][number] => ({
    id: `t_${name.toLowerCase()}`,
    name,
    kind: 'picture',
    looks: [
      {
        id: `k_${name.toLowerCase()}`,
        name: 'Usual',
        madeFor: 'both',
        facings: [{ frames: [{ image: 'a_all', x: 0, y: 0, w: 16, h: 16 }] }],
        fps: 1,
        repeats: 'loop',
        anchor: { x: 8, y: 8 },
        shape: { kind: 'box', x: -8, y: -8, w: 16, h: 16 },
        solidHeight: 16,
      },
    ],
    traits: [],
    values: values.map(([id, start]) => ({ id, name: id.slice(2), type: 'number', start })),
  })
  const names = ['bubble', 'crab', 'crab', 'gull', 'shield', 'splash']
  return {
    format: 1,
    id: 'p_beach',
    title: 'Beach',
    author: '',
    viewSize: { width: 640, height: 360 },
    picture: 'pixel',
    barColour: '#000000',
    firstScene: 's_beach',
    scenes: [
      {
        id: 's_beach',
        name: 'Beach',
        view: { kind: 'flat', tile: { width: 32, height: 32 } },
        width: 640,
        height: 360,
        background: '#aaccee',
        layers: [
          { id: 'l_main', name: 'Main', fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
        ],
        copies: names.map((name, i) => ({
          id: `c_${i}`,
          thing: `t_${name}`,
          layer: 'l_main',
          x: 40 * i,
          y: 100,
        })),
        values: [{ id: 'v_tide', name: 'Tide', type: 'number', start: 0 }],
        useSharedRules: true,
        rules: { items: rules },
        cameraStart: { x: 320, y: 180 },
      },
    ],
    things: [
      thing('Bubble', [['v_power', 1]]),
      thing('Crab', [
        ['v_health', 3],
        ['v_points', 5],
      ]),
      thing('Gull'),
      thing('Shield'),
      thing('Splash'),
    ],
    groups: [{ id: 'g_baddies', name: 'Baddies', things: ['t_crab', 't_gull'], values: [] }],
    values: [
      { id: 'v_score', name: 'Score', type: 'number', start: 0 },
      { id: 'v_open', name: 'Open', type: 'yesNo', start: false },
    ],
    controls: [
      { id: 'i_fire', name: 'Fire', player: 1, role: 'action1', keys: ['Space'], gamepad: ['south'] },
    ],
    tilesets: [],
    palette: [],
    sharedRules: { items: [] },
    paths: [],
    assets: [
      {
        id: 'a_all',
        name: 'All',
        kind: 'image',
        file: `assets/${'0'.repeat(64)}.png`,
        bytes: 1,
        author: '',
        sourceUrl: '',
        licence: 'CC0-1.0',
        origin: 'drawn',
        width: 16,
        height: 16,
      },
    ],
  }
}
