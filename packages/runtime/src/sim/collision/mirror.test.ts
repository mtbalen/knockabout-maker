// Hit shapes follow their pictures, and what tiles stop: as a game sees them, through the public runtime.
import type { Block, Look, ProjectDoc, Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { noAssets } from '../../../../../tests/replays/scenarios.ts'
import { act, rule, when } from '../../../../model/src/testing.ts'
import { controlBits, createRuntime, type InputFrame, noInput, type Runtime } from '../../index.ts'
import { toScreen } from '../../view/isometric.ts'
import { roomProject, type TestRoom } from './testing.ts'

async function open(project: ProjectDoc): Promise<Runtime> {
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(project, noAssets)
  expect(report.ok).toBe(true)
  runtime.start({ paused: true })
  return runtime
}

describe('the hit shape follows the picture', () => {
  // Uneven on each side: 10 behind, 40 before, 8 above and 24 below.
  const things: TestRoom['things'] = {
    sword: { box: [-10, -8, 50, 32], tall: 1 },
    enemy: { box: [-1, -1, 2, 2], tall: 1 },
  }
  type Way = 'east' | 'west' | 'south' | 'north'
  const AT: Record<Way, [number, number]> = { east: [30, 0], west: [-30, 0], south: [0, 30], north: [0, -30] }
  const FLAT: typeof AT = { ...AT, south: [0, 16], north: [0, -16] }
  interface Case {
    flipX?: true
    flipY?: true
    facing?: 180
  }
  const project = (view: 'flat' | 'isometric', { facing = 180, ...flips }: Case, layer = 'l_main') => {
    const spots = Object.values(view === 'flat' || layer === 'l_hud' ? FLAT : AT)
    const at = { layer }
    const out = roomProject({
      view,
      things,
      copies: [
        ['sword', 100, 100, { ...at, facing, ...flips }],
        ...spots.map(([x, y]): TestRoom['copies'][number] => ['enemy', 100 + x, 100 + y, at]),
      ],
      asks: [['copy.isTouching', 't_sword', 't_enemy']],
    })
    const drawn = { frames: [{ image: 'a_none', x: 0, y: 0, w: 50, h: 32 }] }
    const look = out.things[0]!.looks[0] as Look
    look.facings = [drawn, null, { mirrorOf: 0 }, null]
    return out
  }
  const WAYS = Object.keys(AT) as Way[]
  /** Which of the four it touches, and at which of the four places it can be picked. */
  async function found(doc: ProjectDoc, flat: boolean) {
    const runtime = await open(doc)
    runtime.step()
    const { copies, camera } = runtime.inspect()
    const touched = WAYS.filter((_, i) => copies[0]!.touching.includes(copies[i + 1]!.serial))
    const { width, height } = doc.viewSize
    const picked = WAYS.filter((_, i) => {
      const spot = copies[i + 1]!
      const [p, c] = flat ? [spot, camera] : [toScreen(spot, 0), toScreen(camera, 0)]
      const hits = runtime.pick({ x: p.x - c.x + width / 2, y: p.y - c.y + height / 2 })
      return hits.some((hit) => hit.kind === 'copy' && hit.serial === copies[0]!.serial)
    })
    expect(picked).toEqual(touched)
    return touched
  }
  // `facing: 180` is drawn by mirroring 0. Facing 0 is drawn as it is.
  const right = { facing: 0 as unknown as 180 }
  it.each([
    [right, ['east', 'south']],
    [{ ...right, flipX: true }, ['west', 'south']],
    [{ ...right, flipY: true }, ['east', 'north']],
    [{ ...right, flipX: true, flipY: true }, ['west', 'north']],
    [{}, ['west', 'south']],
    [{ flipX: true }, ['east', 'south']],
    [{ flipY: true }, ['west', 'north']],
    [{ flipX: true, flipY: true }, ['east', 'north']],
  ] as [Case, Way[]][])('in a flat scene: %j', async (how, ways) => {
    expect(await found(project('flat', how), true)).toEqual(ways)
    // A layer fixed to the screen is flat in both.
    const fixed = await open(project('isometric', how, 'l_hud'))
    fixed.step()
    const { copies } = fixed.inspect()
    expect(WAYS.filter((_, i) => copies[0]!.touching.includes(copies[i + 1]!.serial))).toEqual(ways)
  })
  // On isometric ground the mirror of a direction A is 90 - A: east becomes south, and upside down it is north.
  it.each([
    [right, ['east']],
    [{ ...right, flipX: true }, ['south']],
    [{ ...right, flipY: true }, ['north']],
    [{ ...right, flipX: true, flipY: true }, ['west']],
    [{}, ['south']],
    [{ flipX: true }, ['east']],
    [{ flipY: true }, ['west']],
    [{ flipX: true, flipY: true }, ['north']],
  ] as [Case, Way[]][])('in an isometric scene: %j', async (how, ways) => {
    expect(await found(project('isometric', how), false)).toEqual(ways)
  })
  it('one step after a rule turns or flips it', async () => {
    const doc = project('flat', right)
    const scene = doc.scenes[0]!
    const who = { ref: 't_sword' } as const
    scene.rules.items.push({
      ...{ kind: 'rule', id: 'r_flip', when: [when('x_start', 'scene.starts')] },
      do: [{ id: 'x_flip', act: 'copy.setProperty', with: { who, property: 'flipX', to: true } }],
    })
    const runtime = await open(doc)
    const touching = () => {
      runtime.step()
      const { copies } = runtime.inspect()
      return WAYS.filter((_, i) => copies[0]!.touching.includes(copies[i + 1]!.serial))
    }
    expect([touching(), touching()]).toEqual([
      ['east', 'south'],
      ['west', 'south'],
    ])
  })
  it('a box of words stays as it is', async () => {
    for (const view of ['flat', 'isometric'] as const) {
      const touched = async (flipX: boolean) => {
        const doc = project(view, flipX ? { ...right, flipX } : right)
        doc.things[0]!.kind = 'text'
        doc.things[0]!.text = {
          content: 'Hi',
          size: 12,
          colour: '#000000',
          align: 'left',
          width: 80,
          height: 10,
        }
        const runtime = await open(doc)
        runtime.step()
        return runtime.inspect().copies[0]!.touching
      }
      expect(await touched(true)).toEqual(await touched(false))
      expect(await touched(true)).toHaveLength(2)
    }
  })
})

describe('raised ledge blocks', () => {
  /** A walker stands on a ledge at row 3, over a floor at row 8. */
  async function stand(blocks: Block[], cells = '.'): Promise<{ runtime: Runtime; keys: InputFrame }> {
    const row = (letter: string) => letter.repeat(12)
    const doc = roomProject({
      things: { hero: { box: [-6, -12, 12, 12], tall: 12, traits: { platformWalker: {} } } },
      map: [...Array(3).fill(row('.')), row(cells), ...Array(4).fill(row('.')), row('#')],
      blocks,
      copies: [['hero', 88, 48]],
    })
    doc.controls = (['down', 'action1'] as const).map((role) => ({
      ...{ id: `i_${role}`, name: role, player: 1, role, keys: [], gamepad: [] },
    }))
    const runtime = await open(doc)
    let held = 0
    for (const bit of controlBits(doc.controls).values()) held |= bit
    runtime.step(5)
    expect(runtime.inspect().copies[0]).toMatchObject({ y: 48 })
    return { runtime, keys: { ...noInput(), held, pressed: held } }
  }
  const across = (row: number, at: number): Block[] => [3, 4, 5, 6, 7].map((column) => [column, row, at, 1])
  it.each([
    ['at 24', across(3, 24), '.'],
    ['two in a stack', [...across(3, 16), ...across(3, 40)], '.'],
    ['over a ledge in the cells', across(3, 24), '-'],
  ])('can be dropped through: %s', async (_, blocks, cells) => {
    const { runtime, keys } = await stand(blocks, cells)
    runtime.step(1, keys)
    runtime.step(60)
    expect(runtime.inspect().copies[0]).toMatchObject({ y: 128 })
  })
  it('stop it again at the next row, and hold it if a full one is in the same cell', async () => {
    const { runtime, keys } = await stand([...across(3, 24), ...across(5, 24)])
    runtime.step(1, keys)
    runtime.step(60)
    expect(runtime.inspect().copies[0]).toMatchObject({ y: 80 })
    const full = across(3, 40).map(([c, r, at]): Block => [c, r, at, 0])
    const held = await stand([...across(3, 24), ...full])
    held.runtime.step(1, held.keys)
    held.runtime.step(90)
    expect(held.runtime.inspect().copies[0]).toMatchObject({ y: 48 })
  })
})

it('a rule makes a shot whose muzzle is in a crate, or beyond a thin wall: neither lets it through', async () => {
  const shoot = async (crate: [number, number, number, number], ahead: number) => {
    const doc = roomProject({
      things: {
        gun: { box: [-8, -8, 16, 16], tall: 16 },
        shot: { box: [-2, -2, 4, 4], tall: 4, traits: { projectile: {} } },
        crate: { box: crate, tall: 16, traits: { solid: {} } },
        foe: { box: [-8, -8, 16, 16], tall: 16 },
      },
      copies: [
        ['gun', 100, 100],
        ['crate', 110, 100],
        ['foe', 200, 100],
      ],
      asks: [['copy.touches', 't_shot', 't_foe']],
    })
    doc.scenes[0]!.values = [{ id: 'v_hits', name: 'Hits', type: 'number', start: 0 }]
    const [touch] = doc.scenes[0]!.rules.items as Rule[]
    touch!.do = [act('x_count', 'value.add', { value: { value: 'v_hits' }, amount: 1 })]
    const make = act('x_make', 'copy.create', { thing: 't_shot', at: { ref: 't_gun' }, ahead })
    doc.scenes[0]!.rules.items.push(rule('r_fire', [when('x_start', 'scene.starts')], [make]))
    const runtime = await open(doc)
    runtime.step(60)
    return runtime.inspect().sceneValues.v_hits
  }
  expect(await shoot([0, -8, 16, 16], 18)).toBe(0)
  expect(await shoot([0, -8, 2, 16], 18)).toBe(0)
  expect(await shoot([0, 20, 16, 16], 18)).toBe(1)
})

describe('a bolt inside the edge of a stack of crates', () => {
  const crates: Block[] = [10, 11].flatMap((column) =>
    [6, 7, 8].flatMap((row): Block[] => [
      [column, row, 0, 0],
      [column, row, 32, 0],
    ]),
  )
  const drop = async (x: number, height: number, dropped = true, steps = 60) => {
    const doc = roomProject({
      ...{ view: 'isometric', tile: 32, tileTall: 32, blocks: crates },
      things: { bolt: { circle: [0, 0, 9], tall: 6 } },
      copies: [['bolt', x, 227, { height }]],
    })
    const let_go = act('x_drop', 'copy.drop', { who: { ref: 't_bolt' } })
    if (dropped) doc.scenes[0]!.rules.items = [rule('r_go', [when('x_start', 'scene.starts')], [let_go])]
    const runtime = await open(doc)
    runtime.step(steps)
    return runtime.inspect().copies[0]!.height
  }
  it('falls past the covered crate to the floor', async () => {
    expect(await drop(390, 34)).toBe(0)
    expect(await drop(390, 32)).toBe(0)
  })
  it('lies on top of the stack if it falls from above', async () => {
    expect(await drop(390, 80)).toBe(64)
  })
  it('hovers if it is only placed there', async () => {
    expect(await drop(390, 32, false)).toBe(32)
  })
})
