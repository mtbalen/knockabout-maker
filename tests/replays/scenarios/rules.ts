// Belongs to A: packages/runtime/src/sim/rules. Two games made only of rules: every kind of condition and action that
// needs no trait, in a flat scene and in an isometric one. Where collision is still a stand-in, contacts are made here.
import type { Action, Condition, Param, ProjectDoc, Rule, Thing } from '../../../packages/model/src/index.ts'
import { bodyOf } from '../../../packages/runtime/src/sim/core/index.ts'
import { type Phase, standardPhases } from '../../../packages/runtime/src/sim/core/step.ts'
import type { Scenario } from '../scenario.ts'

type Params = Record<string, Param>
const f = (formula: string) => ({ f: formula })
const R = (ref: string, as?: 'other' | 'new'): Param => ({ ref, ...(as ? { as } : {}) }) as Param
const V = (value: string, of?: string): Param => ({ value, ...(of ? { of: { ref: of } } : {}) }) as Param

function makeProject(isometric: boolean): ProjectDoc {
  let ids = 0
  const id = (letter: string) => `${letter}_${++ids}`
  const when = (test: string, params: Params = {}, not = false): Condition => ({
    id: id('x'),
    test,
    with: params,
    ...(not ? { not } : {}),
  })
  const act = (name: string, params: Params = {}): Action => ({ id: id('x'), act: name, with: params })
  const rule = (conditions: Rule['when'], actions: Action[], more: Partial<Rule> = {}): Rule => ({
    ...{ kind: 'rule', id: id('r'), when: conditions, do: actions },
    ...more,
  })
  const thing = (name: string, w: number, more: Partial<Thing> = {}): Thing => ({
    id: `t_${name}`,
    name,
    kind: 'picture',
    looks: ['usual', 'wave'].map((look) => ({
      id: `k_${name}_${look}`,
      name: look,
      madeFor: 'both',
      facings: Array.from({ length: 8 }, () => ({ frames: [{ image: 'a_none', x: 0, y: 0, w, h: w }] })),
      fps: 6,
      repeats: look === 'wave' ? 'once' : 'loop',
      anchor: { x: w / 2, y: w / 2 },
      shape: { kind: 'box', x: -w / 2, y: -w / 2, w, h: w },
      solidHeight: w,
    })),
    traits: [],
    values: [],
    ...more,
  })
  const number = (name: string, start = 0) => ({ id: `v_${name}`, name, type: 'number' as const, start })
  const [crab, bubble, diver, splash] = [R('t_crab'), R('t_bubble'), R('t_diver'), R('t_splash')]
  const every = (seconds: Param) => when('time.every', { seconds })
  const compare = (left: Param, op: string, right: Param) => when('value.compare', { left, op, right })
  const each = (ref: string): Partial<Rule> => ({ loop: { kind: 'each', of: { ref } as never } })
  const rules: Rule[] = [
    rule(
      [when('scene.starts')],
      [
        act('timer.start', { name: 'Tide', seconds: 3 }),
        act('copy.createAt', { thing: 'g_baddies', x: f('random(50, 400)'), y: 60 }),
      ],
    ),
    rule(
      [every(f('max(0.2, 1 - [v_score] / 200)'))],
      [
        act('copy.create', { thing: 't_bubble', at: diver, ahead: 12 }),
        act('copy.launch', { who: R('t_bubble', 'new'), direction: f('random(0, 360)'), speed: 90 }),
        act('value.set', { value: V('v_power', 't_bubble'), to: f('randomWhole(1, 3)') }),
      ],
    ),
    // Bubbles have no mover of their own here.
    rule(
      [when('always')],
      [
        act('copy.moveBy', { who: bubble, dx: f('[t_bubble.speedX] / 60'), dy: f('[t_bubble.speedY] / 60') }),
        act('copy.moveBy', {
          who: R('g_baddies'),
          dx: f('sin([scene.time] * 90) * 2'),
          dy: f('cos([g_baddies.homeX]) / 2'),
        }),
      ],
    ),
    rule(
      [when('copy.touches', { a: bubble, b: R('g_baddies') })],
      [
        act('value.take', { value: V('v_health', 'g_baddies'), amount: f('[t_bubble.v_power]') }),
        act('copy.remove', { who: bubble }),
        act('look.show', { look: 'k_crab_wave', who: R('g_baddies') }),
        act('copy.pointAt', { who: R('g_baddies'), target: diver }),
      ],
      {
        rules: [
          rule(
            [compare(f('[g_baddies.v_health]'), '<=', 0)],
            [
              act('copy.create', { thing: 't_splash', at: R('g_baddies') }),
              act('copy.startTimer', { who: R('t_splash', 'new'), name: 'Go', seconds: 0.4 }),
              act('copy.remove', { who: R('g_baddies') }),
            ],
          ),
          rule([], [act('value.add', { value: V('v_score'), amount: 1 })], { otherwise: true }),
        ],
      },
    ),
    rule(
      [when('copy.timerFinishes', { who: splash, name: 'Go' })],
      [
        act('copy.remove', { who: splash }),
        act('value.add', { value: V('v_score'), amount: f('10 * picked([t_splash])') }),
      ],
    ),
    rule([when('copy.isOutside', { who: bubble, side: 'any' })], [act('copy.remove', { who: bubble })]),
    rule(
      [when('copy.isNear', { a: R('g_baddies'), distance: 70, b: R('g_baddies', 'other') })],
      [act('copy.changeProperty', { who: R('g_baddies'), property: 'angle', by: 3 })],
      { ...each('g_baddies'), pace: { kind: 'atMostEvery', seconds: 0.3 } },
    ),
    rule(
      [
        { id: id('x'), any: [[when('input.held', { control: 'i_a' })], [when('pointer.held')]] },
        when('pick.nearest', { which: 'nearest', who: crab, to: diver }),
      ],
      [act('copy.moveToCopy', { who: diver, target: crab, ahead: 6 })],
      { pace: { kind: 'once' } },
    ),
    rule(
      [when('copy.isNear', { a: diver, distance: 90, b: crab }, true)],
      [
        act('copy.setProperty', {
          who: diver,
          property: 'opacity',
          to: f('50 + mod([scene.time] * 10, 50)'),
        }),
      ],
    ),
    rule(
      [when('timer.finishes', { name: 'Tide' })],
      [
        act('speech.say', {
          who: diver,
          text: f('"Score: " & [v_score] & " " & upper("points")'),
          freeze: 'sceneWaits',
        }),
        act('speech.ask', {
          who: diver,
          text: 'Again?',
          choice1: 'Yes',
          choice2: 'No',
          name: 'Again',
          freeze: 'sceneCarriesOn',
        }),
        act('timer.start', { name: 'Tide', seconds: 2 }),
      ],
    ),
    rule(
      [when('speech.answered', { name: 'Again', choice: 1 })],
      [act('value.add', { value: V('v_best'), amount: 1 })],
    ),
    rule(
      [when('copy.appears', { who: crab }), when('random.chance', { percent: 60 })],
      [
        act('copy.toFront', { who: crab }),
        ...(isometric ? [act('copy.setHeight', { who: crab, height: 40, seconds: 1 })] : []),
      ],
    ),
    rule(
      [when('copy.isOver', { a: crab, b: diver })],
      [act('value.add', { value: V('v_score'), amount: 2 })],
      {
        loop: { kind: 'repeat', times: 3 },
      },
    ),
    rule(
      [compare(f('count([g_baddies])'), '<', 7)],
      [
        act('copy.createAt', {
          thing: 'g_baddies',
          x: f('[t_diver.x] + randomWhole(-80, 80)'),
          y: f('[t_diver.y] + 30'),
        }),
      ],
    ),
    rule([compare(f('[scene.time]'), '>', 14)], [act('scene.next')]),
  ]
  const layer = (sceneId: string) => ({
    id: `l_${sceneId}`,
    name: 'Main',
    fixed: false,
    parallax: { x: 1, y: 1 },
    opacity: 100,
    visible: true,
  })
  const scene = (n: number) => ({
    id: `s_${n}`,
    name: `Scene ${n}`,
    view: { kind: isometric ? 'isometric' : 'flat', tile: { width: 32, height: 32 } },
    ...{ width: 480, height: 270, background: '#1c1a24', layers: [layer(String(n))] },
    copies: Array.from({ length: 9 }, (_, i) => ({
      ...{
        id: `c_${n}_${i}`,
        thing: ['t_crab', 't_gull', 't_diver', 't_sign'][i === 8 ? 3 : i === 4 ? 2 : i % 2] as string,
      },
      ...{ layer: `l_${n}`, x: 40 + i * 47, y: 100 + ((i * n * 31) % 90) },
    })),
    ...{ values: [], useSharedRules: true, rules: { items: [] }, cameraStart: { x: 240, y: 135 } },
  })
  return {
    ...{ format: 1, id: 'p_rules', title: 'Rules', author: '', viewSize: { width: 480, height: 270 } },
    ...{ picture: 'smooth', barColour: '#000000', firstScene: 's_1', scenes: [scene(1), scene(2)] },
    things: [
      thing('crab', 16),
      thing('gull', 20),
      thing('diver', 24),
      thing('bubble', 8, { values: [number('power', 1)] }),
      thing('splash', 12),
      {
        ...thing('sign', 16, { looks: [] }),
        kind: 'text',
        text: {
          content: f('"Score " & pad([v_score], 4)'),
          size: 16,
          colour: '#ffffff',
          align: 'left',
          width: 90,
          height: 20,
        },
      },
    ],
    groups: [
      { id: 'g_baddies', name: 'Baddies', things: ['t_crab', 't_gull'], values: [number('health', 4)] },
    ],
    values: [number('score'), { ...number('best'), saved: true }],
    controls: [
      { id: 'i_a', name: 'A', player: 1, role: 'action1', keys: [], gamepad: [] },
      { id: 'i_up', name: 'Up', player: 1, role: 'up', keys: [], gamepad: [] },
      { id: 'i_down', name: 'Down', player: 1, role: 'down', keys: [], gamepad: [] },
    ],
    ...{ tilesets: [], palette: [], sharedRules: { items: rules }, paths: [], assets: [] },
  } as ProjectDoc
}

/** Contacts of whole boxes, found the slow way. */
const findBoxes: Phase['run'] = (world) => {
  const all = world.copies.flatMap((copy) => {
    const body = copy.removed ? null : bodyOf(world, copy)
    return body ? [{ serial: copy.serial, body }] : []
  })
  const before = world.contacts.touching
  const touching: typeof before = []
  for (const [i, { serial: a, body: p }] of all.entries()) {
    for (const { serial: b, body: q } of all.slice(i + 1)) {
      if (p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1)
        touching.push({ a, b, time: 0, side: null })
    }
  }
  const missing = (from: typeof before, list: typeof before) =>
    from.filter((c) => !list.some((d) => d.a === c.a && d.b === c.b))
  const here = (serial: number) => all.some((copy) => copy.serial === serial)
  world.contacts = {
    touching,
    began: missing(touching, before),
    ended: missing(before, touching).filter(({ a, b }) => here(a) && here(b)),
  }
}
const nothing = () => {}
/** Without the traits, so that a change there does not move the hashes. */
const mine: Record<string, Phase['run']> = {
  ...{ findContacts: findBoxes, moveHighlight: nothing, setIntentions: nothing, moveCopies: nothing },
  ...{ settleCopies: nothing, finishMoving: nothing },
}
const phases = () => standardPhases().map((phase) => ({ ...phase, run: mine[phase.name] ?? phase.run }))

/** Its camera follows a Copy while rules zoom, one zoom cutting off another. */
function zooming(isometric: boolean): ProjectDoc {
  const project = makeProject(isometric)
  const crab = project.things.find(({ id }) => id === 't_crab')
  crab?.traits.push({ type: 'cameraTarget', on: true, settings: { deadZoneWidth: 10 } })
  const zoom = (every: number, to: string, seconds: number): Rule => ({
    ...{ kind: 'rule', id: `r_zoom${every * 10}`, when: [], pace: { kind: 'atMostEvery', seconds: every } },
    do: [{ id: `x_zoom${every * 10}`, act: 'camera.zoom', with: { zoom: f(to), seconds } }],
  })
  project.sharedRules.items.push(
    zoom(1.5, 'random(50, 250)', 0.8),
    zoom(2.2, '100', 0.5),
    zoom(3.1, '[camera.zoom] + 40', 0),
  )
  return project
}
/** Looks that rules start again, pass by, and play at speeds that change. Some play once, and rules hear them finish. */
function showing(): ProjectDoc {
  const project = makeProject(false)
  for (const { looks } of project.things) {
    looks.forEach((look, i) => {
      const [first] = look.facings
      const [frame] = first && 'frames' in first ? first.frames : []
      if (frame)
        Object.assign(look, {
          fps: 7,
          repeats: i % 2 ? 'once' : 'loop',
          facings: [{ frames: Array(5).fill(frame) }],
        })
    })
  }
  let ids = 0
  const id = (letter: string) => `${letter}_look${++ids}`
  const when = (test: string, params: Params): Condition => ({ id: id('x'), test, with: params })
  const act = (name: string, params: Params): Action => ({ id: id('x'), act: name, with: params })
  const rule = (conditions: Rule['when'], actions: Action[]): Rule => ({
    ...{ kind: 'rule', id: id('r'), when: conditions, do: actions },
  })
  const who = R('g_baddies')
  const show = (name: string, start?: string) =>
    act('look.show', { who, look: `k_crab_${name}`, ...(start ? { start } : {}) })
  const every = (seconds: number) => when('time.every', { seconds })
  project.sharedRules.items.push(
    rule([every(1.3)], [act('look.speed', { who, speed: f('random(0, 300)') })]),
    rule([every(2.1)], [show('wave', 'fromTheBeginning')]),
    rule([every(0.4), when('look.is', { who, look: 'k_crab_wave' })], [show('usual'), show('wave')]),
    rule(
      [when('look.finishes', { who, look: 'k_crab_wave' })],
      [show('usual'), act('copy.moveBy', { who, dx: 3, dy: 0 })],
    ),
  )
  return project
}
/** Places by chance, among the walls that the real collision knows, in the scene and in a view that moves. */
function somewhere(isometric: boolean): ProjectDoc {
  const project = makeProject(isometric)
  const bubble = project.things.find(({ id }) => id === 't_bubble')
  if (!bubble) throw new Error('There is no Bubble.')
  bubble.traits.push({ type: 'solid', on: true, settings: {} })
  let ids = 0
  const id = (letter: string) => `${letter}_place${++ids}`
  const rule = (seconds: number, name: string, params: Params): Rule => ({
    ...{ kind: 'rule', id: id('r') },
    when: [{ id: id('x'), test: 'time.every', with: { seconds } }],
    do: [{ id: id('x'), act: name, with: params }],
  })
  const who = R('t_crab')
  project.sharedRules.items = [
    rule(0.5, 'copy.createSomewhere', { thing: 't_bubble' }),
    rule(0.7, 'copy.createSomewhere', { thing: 'g_baddies', where: 'theView' }),
    rule(0.3, 'copy.moveSomewhere', { who }),
    rule(1.1, 'copy.moveSomewhere', { who: R('t_bubble'), where: 'theView' }),
    rule(2, 'camera.zoom', { zoom: f('random(50, 250)'), seconds: 1 }),
  ]
  return project
}
/** With the camera, which is part of the traits. */
const withCamera = () =>
  phases().map((phase) =>
    phase.name === 'finishMoving'
      ? { ...phase, run: standardPhases().find((p) => p.name === phase.name)?.run ?? nothing }
      : phase,
  )

export const rules: Scenario[] = [
  { name: 'flat, Looks at many speeds', project: showing(), seed: 15, steps: 900, phases: withCamera },
  { name: 'flat, zooming', project: zooming(false), seed: 13, steps: 900, phases: withCamera },
  { name: 'isometric, zooming', project: zooming(true), seed: 14, steps: 900, phases: withCamera },
  { name: 'flat, all kinds of rules', project: makeProject(false), seed: 11, steps: 1500, phases },
  { name: 'isometric, all kinds of rules', project: makeProject(true), seed: 12, steps: 1500, phases },
  { name: 'flat, somewhere', project: somewhere(false), seed: 16, steps: 600 },
  { name: 'isometric, somewhere', project: somewhere(true), seed: 17, steps: 600 },
]
