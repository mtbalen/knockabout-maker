import { validate } from '@knockabout/model'
import { createRuntime, type InputFrame, pictureMemory, type Runtime } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { act, of, rule, when } from '../shared/parts.ts'
import { type Person, tryRoom } from './person.ts'
import { blockedSquares, inView, newPlayer, type Way } from './player.ts'
import { makeProject } from './project.ts'

const project = makeProject()
const BITS = new Map(project.controls.map(({ id }, i) => [id, 1 << i]))
const bits = (...controls: string[]) => controls.reduce((all, id) => all | BITS.get(id)!, 0)
const wayBits = (ways: Way[]) => bits(...ways.map((way) => `i_${way}`))

async function yard(seed = 1, game = project, sceneId = 's_yard'): Promise<Runtime> {
  const runtime = createRuntime({ headless: true })
  expect((await runtime.load(game, { get: async () => new Blob() })).ok).toBe(true)
  runtime.on('diagnostic', (diagnostic) => {
    throw new Error(JSON.stringify(diagnostic))
  })
  runtime.start({ seed, sceneId })
  runtime.step(1)
  return runtime
}
const all = (runtime: Runtime, thing: string) => runtime.inspect({ things: [thing] }).copies
const one = (runtime: Runtime, thing: string) => all(runtime, thing)[0]!
const values = (runtime: Runtime) => runtime.inspect().projectValues
/** In the hopper, flying, lying, or in a beak: always six. */
const bolts = (runtime: Runtime) =>
  Number(values(runtime).v_bolts) +
  all(runtime, 't_bolt').length +
  all(runtime, 't_loose').length +
  all(runtime, 't_magpie').filter((copy) => copy.values.v_carrying === true).length

/** Plays until `until`, or for a minute. Gives back whether it got there. */
function playOn(runtime: Runtime, until: () => boolean): boolean {
  const play = newPlayer(project)
  let held = 0
  for (let step = 0; step < 3600; step++) {
    if (until()) return true
    const wish = play(runtime.inspect())
    const next = wayBits(wish.ways) | (wish.hop ? bits('i_hop') : 0)
    const pointers: InputFrame['pointers'] = wish.click
      ? [{ id: 1, state: 'down', x: wish.click.x * 16, y: wish.click.y * 16 }]
      : []
    runtime.step(1, { held: next, pressed: next & ~held, pointers })
    held = next
    if (/yard|hall|press/.test(runtime.inspect().scene)) expect(bolts(runtime), `step ${step}`).toBe(6)
  }
  return false
}

describe('the project', () => {
  test('has nothing the model would complain of, and its pictures fit in memory', () => {
    expect(validate(JSON.parse(JSON.stringify(project))).findings).toEqual([])
    for (const { id } of project.scenes) expect(pictureMemory(project, id)).toBeLessThan(128)
  })
  test('says where every picture and sound came from', () => {
    for (const { author, licence } of project.assets) {
      expect(author).not.toBe('')
      expect(licence).toBe('CC0-1.0')
    }
  })
})
describe('the Yard', () => {
  test.each([
    ['walls', ['i_left'], { x: 42, y: 406 }],
    ['the wall in the north-west', ['i_up'], { x: 42, y: 74 }],
    ['crates', ['i_right', 'i_down'], { x: 278, y: 336 }],
  ])('Tansy is stopped by %s', async (_, ways, end) => {
    const runtime = await yard()
    runtime.step(180, { held: bits(...ways) })
    expect(one(runtime, 't_tansy')).toMatchObject(end)
  })
  test('one press fires one bolt, and it is fetched again', async () => {
    const runtime = await yard()
    runtime.step(40, { held: bits('i_right', 'i_down') })
    runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
    expect([values(runtime).v_bolts, all(runtime, 't_bolt').length]).toEqual([5, 1])
    expect(one(runtime, 't_bolt')).toMatchObject({ height: 14, look: 'k_bolt' })
    expect(one(runtime, 't_tansy').look).toBe('k_tansy_fire')
    for (let i = 0; i < 60 && all(runtime, 't_loose').length === 0; i++) runtime.step(1)
    expect([all(runtime, 't_bolt').length, all(runtime, 't_loose').length]).toEqual([0, 1])
    // As it falls it can be seen, however near it is.
    runtime.step(15)
    expect(all(runtime, 't_loose')).toHaveLength(1)
    runtime.step(15)
    if (all(runtime, 't_loose')[0]) {
      const { x, y } = one(runtime, 't_loose')
      runtime.placeCopy(one(runtime, 't_tansy').serial, { x: x - 24, y: y - 22 })
    }
    runtime.step(2)
    expect([values(runtime).v_bolts, all(runtime, 't_loose').length]).toEqual([6, 0])
  })
  test.each([
    ['caught on the edge of a stack', { x: 390, y: 227, height: 64 }],
    ['in the middle of the top of one', { x: 352, y: 240, height: 64 }],
  ])('a bolt %s can be fetched, once, from the floor beside it', async (_, at) => {
    const game = structuredClone(project)
    const room = game.scenes.find(({ id }) => id === 's_yard')!
    room.copies.push({ id: 'c_high', thing: 't_loose', layer: 'l_yard_yard', ...at })
    const runtime = await yard(1, game)
    runtime.step(10)
    expect(all(runtime, 't_loose')).toMatchObject([at])
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 395, y: at.y })
    runtime.step(5)
    expect(all(runtime, 't_loose')).toHaveLength(0)
    expect(values(runtime).v_bolts).toBe(7)
  })
  test('a hopper with nothing in it fires nothing', async () => {
    const runtime = await yard()
    for (let i = 0; i < 9; i++) {
      runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
      runtime.step(1)
    }
    expect(values(runtime).v_bolts).toBe(0)
    expect(all(runtime, 't_bolt').length + all(runtime, 't_loose').length).toBe(6)
    runtime.step(30)
    expect(one(runtime, 't_tansy').look).toMatch(/empty$/)
  })
  test('a click on the floor sends the bolt there', async () => {
    const runtime = await yard()
    const { camera } = runtime.inspect()
    const target = { x: 110, y: 275 }
    const x = 240 + (target.x - target.y) - (camera.x - camera.y)
    const y = 135 + (target.x + target.y) / 2 - (camera.x + camera.y) / 2
    runtime.step(1, { pointers: [{ id: 1, state: 'down', x: x * 16, y: y * 16 }] })
    const bolt = one(runtime, 't_bolt')
    const wanted = (Math.atan2(target.y - bolt.y, target.x - bolt.x) * 180) / Math.PI
    expect(bolt.direction - 360).toBeCloseTo(wanted, 0)
    expect(one(runtime, 't_tansy').facing).toBe(315)
  })
  test('left alone, the machines win: the battery goes flat and Tansy is back at the start', async () => {
    const runtime = await yard()
    let flat = false
    for (let i = 0; i < 60 * 60 && !flat; i++) {
      // Along the north of the west half, where a Sweeper goes to and fro.
      runtime.step(1, { held: i < 45 ? bits('i_up', 'i_right') : 0 })
      flat = values(runtime).v_charge === 0
    }
    expect(flat).toBe(true)
    runtime.step(125)
    expect(values(runtime)).toMatchObject({ v_charge: 5, v_bolts: 6 })
    // Losing costs a room, and the time it took.
    expect(values(runtime).v_time).toBeGreaterThan(0)
    expect(one(runtime, 't_tansy')).toMatchObject({ x: 48, y: 336 })
  })
  test('a new player has time: ten seconds of standing, or of going right, cost at most one Charge', async () => {
    const still = await yard()
    still.step(600)
    expect(values(still).v_charge).toBe(5)
    const right = await yard()
    right.step(240, { held: bits('i_right') })
    expect(Number(values(right).v_charge)).toBeGreaterThanOrEqual(4)
  })
  test('the display loses its cell in the step of the hit', async () => {
    const runtime = await yard()
    for (let i = 0; i < 3600 && values(runtime).v_charge === 5; i++)
      runtime.step(1, { held: i < 40 ? bits('i_right') : 0 })
    expect(values(runtime).v_charge).toBe(4)
    const icon = all(runtime, 't_charge_icon').find((copy) => copy.values.v_cell_number === 5)
    expect(icon?.look).toBe('k_display_no_cell')
    expect(one(runtime, 't_tansy').look).toBe('k_tansy_hurt')
  })
  test('a shot from the floor stops at a Pallet, which says why; one from a hop clears it', async () => {
    const fireAt = async (hop: boolean) => {
      const runtime = await yard()
      // Beside the Pallets, and facing them.
      const pallet = all(runtime, 't_pallet')[0]!
      const tansy = one(runtime, 't_tansy')
      runtime.placeCopy(tansy.serial, { x: pallet.x - 40, y: pallet.y })
      runtime.step(1)
      if (hop) runtime.step(12, { held: bits('i_hop'), pressed: bits('i_hop') })
      runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
      runtime.step(12)
      return runtime
    }
    const low = await fireAt(false)
    expect(all(low, 't_bolt')).toHaveLength(0)
    expect(one(low, 't_message_panel').visible).toBe(true)
    const high = await fireAt(true)
    expect(one(high, 't_bolt').x).toBeGreaterThan(all(high, 't_pallet')[0]!.x + 32)
  })
  test('a shot into a crate close by sparks at the crate, and the bolt comes back', async () => {
    const runtime = await yard()
    runtime.step(120, { held: bits('i_right', 'i_down') })
    runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
    let sparks = 0
    for (let i = 0; i < 12; i++) {
      sparks = Math.max(sparks, all(runtime, 't_spark').length)
      runtime.step(1)
    }
    expect(sparks).toBe(1)
    // It lies there long enough to be seen, and the game says what stopped it.
    expect([values(runtime).v_bolts, all(runtime, 't_loose').length]).toEqual([5, 1])
    expect(one(runtime, 't_message')).toMatchObject({ lastRule: 'r_crate_large' })
    runtime.step(30)
    expect(values(runtime).v_bolts).toBe(6)
  })
  describe('the second group', () => {
    /** The room with only the first `left` machines, and Tansy put somewhere. Weak ones go off as they come. */
    const called = async (at: { x: number; y: number }, { most = 5, left = 0, isWeak = false } = {}) => {
      const game = structuredClone(project)
      const room = game.scenes.find(({ id }) => id === 's_yard')!
      const placed = room.copies.filter(({ thing }) => MACHINES.includes(thing))
      room.copies = room.copies.filter((copy) => !placed.slice(left).includes(copy))
      game.values.find(({ id }) => id === 'v_most')!.start = most
      if (isWeak) for (const thing of game.things) if (thing.groupValues?.v_grit) thing.groupValues.v_grit = 0
      const runtime = await yard(1, game)
      runtime.placeCopy(one(runtime, 't_tansy').serial, at)
      runtime.step(1)
      return runtime
    }
    const middle = { x: 208, y: 336 }
    test('is not called while one machine of the first is left', async () => {
      const runtime = await called(middle, { left: 1 })
      runtime.step(300)
      expect(machines(runtime)).toBe(1)
      expect(values(runtime).v_wave).toBe(0)
    })
    test('comes once, four seconds after the whistle, with a Cell and a count of its own', async () => {
      const runtime = await called(middle)
      runtime.step(1)
      expect([one(runtime, 't_message_panel').visible, one(runtime, 't_shift_sign').visible]).toEqual([
        true,
        true,
      ])
      const cells = all(runtime, 't_cell').length
      runtime.step(230)
      expect(machines(runtime)).toBe(0)
      expect(one(runtime, 't_left').lastRule).not.toBe('r_second_left')
      runtime.step(20)
      expect(machines(runtime)).toBe(3)
      expect(one(runtime, 't_shift_sign').visible).toBe(false)
      expect(one(runtime, 't_left').lastRule).toBe('r_second_left')
      expect(all(runtime, 't_cell')).toHaveLength(cells + 1)
      runtime.step(150)
      expect(machines(runtime)).toBe(3)
    })
    test('has one Sweeper fewer in the gentle game, and it is slower', async () => {
      const count = async (most: number) => {
        const runtime = await called(middle, { most })
        runtime.step(245)
        return [all(runtime, 't_sweeper').length, all(runtime, 't_magpie').length]
      }
      expect(await count(5)).toEqual([2, 1])
      expect(await count(8)).toEqual([1, 1])
    })
    test('keeps the door shut until it has come and gone', async () => {
      const runtime = await called(middle, { isWeak: true })
      runtime.step(190)
      expect(one(runtime, 't_shutter').look).toBe('k_shutter_closed')
      runtime.step(60)
      runtime.step(2)
      expect(one(runtime, 't_shutter').look).toBe('k_shutter_opening')
    })
    test('comes up in view, and not on top of Tansy, wherever Tansy is', async () => {
      const { columns, rows, blocked } = blockedSquares(project)
      const unseen: string[] = []
      for (let square = 0; square < columns * rows; square++) {
        const [x, y] = [((square % columns) + 0.5) * 32, (Math.floor(square / columns) + 0.5) * 32]
        if (blocked.has(square) || y < 64) continue
        const runtime = await called({ x, y })
        for (let i = 0; i < 500 && machines(runtime) === 0; i++) runtime.step(1)
        const { camera } = runtime.inspect()
        const tansy = one(runtime, 't_tansy')
        for (const each of all(runtime, 't_sweeper')) {
          expect(Math.hypot(each.x - tansy.x, each.y - tansy.y), `${x}, ${y}`).toBeGreaterThan(80)
          const across = each.x - each.y - (camera.x - camera.y)
          const down = (each.x + each.y - camera.x - camera.y) / 2
          if (Math.abs(across) > 235 || Math.abs(down) > 130) unseen.push(`${x / 32 - 0.5},${y / 32 - 0.5}`)
        }
        const at = all(runtime, 't_sweeper').map((each) => [each.x, each.y])
        runtime.step(50)
        expect(all(runtime, 't_sweeper').map((each) => [each.x, each.y])).toEqual(at)
      }
      expect(unseen).toEqual([])
    }, 60_000)
  })
  test('the door opens when the last machine is off, and leads out', async () => {
    const runtime = await yard()
    const isOpening = () => one(runtime, 't_shutter').look === 'k_shutter_opening'
    expect(playOn(runtime, isOpening)).toBe(true)
    expect(machines(runtime)).toBe(0)
    expect(all(runtime, 't_arrow').every(({ visible }) => visible)).toBe(true)
    expect(playOn(runtime, () => runtime.inspect().scene === 's_hall')).toBe(true)
  })
})
test('a Sweeper that has bumped Tansy stands for two and a half seconds, harmless, and gives chase again', async () => {
  const game = structuredClone(project)
  const room = game.scenes.find(({ id }) => id === 's_yard')!
  room.copies = room.copies.filter(({ thing }) => thing !== 't_flinger' && thing !== 't_magpie')
  const runtime = await yard(1, game)
  const [sweeper] = all(runtime, 't_sweeper')
  runtime.placeCopy(one(runtime, 't_tansy').serial, { x: sweeper!.x, y: sweeper!.y })
  runtime.step(3)
  expect(values(runtime).v_charge).toBe(4)
  const at = () => all(runtime, 't_sweeper').find(({ serial }) => serial === sweeper!.serial)!
  const stood = at()
  runtime.step(140)
  expect(at()).toMatchObject({ x: stood.x, y: stood.y })
  expect(values(runtime).v_charge).toBe(4)
  runtime.step(20)
  expect(values(runtime).v_charge).toBe(3)
})
describe('hop shots', () => {
  /** Only Tansy and one Magpie, `far` away in a direction. No crates, because they stop a bolt. */
  const withMagpie = async (far: number, degrees = 0) => {
    const game = structuredClone(project)
    const room = game.scenes.find(({ id }) => id === 's_yard')!
    room.copies = room.copies.filter(
      ({ id, thing }) => id === magpieId || (!MACHINES.includes(thing) && thing !== 't_pallet'),
    )
    room.layers.find(({ id }) => id.startsWith('l_crates'))!.tiles!.blocks = []
    const angle = (degrees * Math.PI) / 180
    const placed = room.copies.find(({ id }) => id === magpieId)!
    Object.assign(placed, { x: 290 + far * Math.cos(angle), y: 180 + far * Math.sin(angle) })
    const runtime = await yard(1, game)
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 290, y: 180 })
    runtime.step(20)
    return runtime
  }
  const magpieId = project.scenes
    .find(({ id }) => id === 's_yard')!
    .copies.find(({ thing }) => thing === 't_magpie')!.id
  /** Hops at step 20 and fires `after` steps from then. Gives back whether the Magpie went off. */
  const tryAt = (runtime: Runtime, after: number, clicks: boolean) => {
    for (let i = 0; i < 100; i++) {
      const hop = i === 20 ? bits('i_hop') : 0
      const isShot = i === 20 + after
      const now = runtime.inspect()
      const magpie = now.copies.find(({ thing }) => thing === 't_magpie')
      if (!magpie) return true
      const at = inView(now, magpie, 8)
      const fire = isShot && !clicks ? bits('i_fire') : 0
      runtime.step(1, {
        ...{ held: hop | fire, pressed: hop | fire },
        pointers: isShot && clicks ? [{ id: 1, state: 'down', x: at.x * 16, y: at.y * 16 }] : [],
      })
    }
    return all(runtime, 't_magpie').length === 0
  }
  test.each([-10, -5, 0, 1, 5, 12, 20, 24, 30, 36])(
    'fire %d steps after the hop, and the Magpie is hit, wherever it is',
    async (after) => {
      const missed: string[] = []
      for (const far of [40, 90, 130])
        for (const degrees of [0, 90, 200, 300]) {
          const runtime = await withMagpie(far, degrees)
          if (!tryAt(runtime, after, true)) missed.push(`${far} away at ${degrees}`)
        }
      expect(missed).toEqual([])
    },
  )
  test('without a pointer too, when Tansy faces it', async () => {
    for (const after of [-5, 0, 10, 30]) {
      const runtime = await withMagpie(80)
      runtime.step(3, { held: bits('i_right', 'i_down') })
      expect(tryAt(runtime, after, false), `${after}`).toBe(true)
    }
  })
  test('without a hop it passes underneath, and the game says so: twice large, then small', async () => {
    const runtime = await withMagpie(80)
    const said: (string | null)[] = []
    for (let i = 0; i < 4; i++) {
      const now = runtime.inspect()
      const at = inView(now, now.copies.find(({ thing }) => thing === 't_magpie')!, 8)
      runtime.step(1, { pointers: [{ id: 1, state: 'down', x: at.x * 16, y: at.y * 16 }] })
      runtime.step(20)
      said.push(`${one(runtime, 't_message').lastRule} ${one(runtime, 't_hint').lastRule}`)
      runtime.step(240)
      expect(one(runtime, 't_message_panel').visible).toBe(false)
    }
    expect(all(runtime, 't_magpie')).toHaveLength(1)
    expect(said.slice(0, 2).every((said) => said!.startsWith('r_bird_large'))).toBe(true)
    expect(said.slice(2).every((said) => said!.endsWith('r_bird_small'))).toBe(true)
    expect(values(runtime).v_told_low).toBe(2)
  })
  test('a hop shot with no Magpie that way flies on as it was aimed', async () => {
    const runtime = await withMagpie(130, 180)
    runtime.step(3, { held: bits('i_right', 'i_down') })
    runtime.step(1, { held: bits('i_hop', 'i_fire'), pressed: bits('i_hop', 'i_fire') })
    runtime.step(4)
    expect(one(runtime, 't_bolt')).toMatchObject({ values: { v_high: false } })
    expect(one(runtime, 't_bolt').height).toBeLessThan(30)
  })
})
test('a shot at a Sweeper that touches Tansy counts', async () => {
  for (const [dx, dy] of [
    [16, 0],
    [0, 16],
    [-16, 0],
    [0, -16],
    [2, 2],
  ] as const) {
    const runtime = await yard()
    const [sweeper] = all(runtime, 't_sweeper')
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: sweeper!.x + dx, y: sweeper!.y + dy })
    runtime.step(1)
    const now = runtime.inspect()
    const at = inView(now, now.copies.find(({ serial }) => serial === sweeper!.serial)!, 8)
    runtime.step(1, { pointers: [{ id: 1, state: 'down', x: at.x * 16, y: at.y * 16 }] })
    runtime.step(6)
    const its = all(runtime, 't_sweeper').find(({ serial }) => serial === sweeper!.serial)!
    expect(its.values.v_grit, `${dx}, ${dy}`).toBe(1)
  }
})
describe('losing', () => {
  /** Hurt until the battery is flat, in the middle of a room where some machines are off already. */
  const lose = async (sceneId: string, most: number, change?: (runtime: Runtime) => void) => {
    const game = structuredClone(project)
    for (const each of game.values) if (each.id === 'v_most') each.start = most
    game.values.find(({ id }) => id === 'v_charge')!.start = 1
    const room = game.scenes.find(({ id }) => id === sceneId)!
    const [gone] = room.copies.filter(({ thing }) => thing === 't_flinger')
    room.copies = room.copies.filter((copy) => copy !== gone)
    const runtime = await yard(1, game, sceneId)
    change?.(runtime)
    for (let i = 0; i < 4000 && values(runtime).v_charge !== 0; i++) {
      const [by] = [...all(runtime, 't_sweeper'), ...all(runtime, 't_washer')]
      if (by) runtime.placeCopy(one(runtime, 't_tansy').serial, { x: by.x, y: by.y })
      runtime.step(1)
    }
    expect(values(runtime).v_charge).toBe(0)
    return runtime
  }
  test.each([
    ['s_yard', 5],
    ['s_yard', 8],
    ['s_hall', 5],
    ['s_hall', 8],
  ])('in %s with %d Charge, what is off stays off', async (scene, most) => {
    const fired = (runtime: Runtime) => {
      runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
      runtime.step(1)
      runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
    }
    const runtime = await lose(scene, most, fired)
    expect(one(runtime, 't_message').lastRule).toBe('r_flat')
    // Until the bolts that were on their way have come down.
    runtime.step(40)
    const left = machines(runtime)
    expect(left).toBeLessThan(scene === 's_yard' ? 5 : 8)
    runtime.step(82)
    expect(one(runtime, 't_message').lastRule).toBe('r_charged_up')
    expect(machines(runtime)).toBe(left)
    expect(values(runtime)).toMatchObject({ v_charge: most, v_bolts: 6 })
    expect(bolts(runtime)).toBe(6)
    const home = one(runtime, 't_home')
    expect(one(runtime, 't_tansy')).toMatchObject({ x: home.x, y: home.y })
    // Whoever stands still is left alone for four seconds, and then plays on.
    runtime.step(230)
    expect(values(runtime).v_charge).toBe(most)
    runtime.step(30, { held: bits('i_up') })
    expect(one(runtime, 't_tansy').y).toBeLessThan(home.y - 5)
  })
  test('a Magpie gives back the bolt it carries', async () => {
    const game = structuredClone(project)
    game.values.find(({ id }) => id === 'v_charge')!.start = 0
    game.values.find(({ id }) => id === 'v_bolts')!.start = 5
    game.things
      .find(({ id }) => id === 't_magpie')!
      .values.find(({ id }) => id === 'v_carrying')!.start = true
    const runtime = await yard(1, game)
    runtime.step(125)
    expect(bolts(runtime)).toBe(6)
    expect(one(runtime, 't_magpie').look).toBe('k_magpie_fly')
  })
  test.each([
    [5, 12],
    [8, 7],
  ])('in the Press Room with %d Charge, the Baler then has %d Grit', async (most, grit) => {
    const game = structuredClone(project)
    for (const each of game.values)
      if (/most|charge/.test(each.id)) each.start = each.id === 'v_most' ? most : 1
    // As if five good shots had been fired.
    const start = game.scenes.find(({ id }) => id === 's_press')!.rules!.items
    start.push(
      rule(
        'harm',
        '',
        [when('timer.finishes', { name: 'Look round' })],
        [act('value.set', { value: of('v_baler_grit', 't_baler'), to: 7 })],
      ),
    )
    const runtime = await yard(1, game, 's_press')
    for (let i = 0; i < 4000 && values(runtime).v_charge !== 0; i++) runtime.step(1)
    runtime.step(125)
    expect(values(runtime)).toMatchObject({ v_charge: most, v_bolts: 6 })
    expect(one(runtime, 't_baler').values.v_baler_grit).toBe(grit)
  })
})
describe('nothing lies over Tansy', () => {
  /** What lies over the game: the display, and on a phone of 844 x 390 the thumb on the left and the two buttons. */
  const OVER: [string, number, number, number, number][] = [
    ['message', 177, 303, 0, 46],
    ['Charge and bolts', 0, 114, 0, 43],
    ['shift sign', 115, 175, 0, 46],
    ['count or Grit', 340, 448, 0, 43],
    ['small hint', 130, 350, 248, 264],
    ['thumb', -52, 75, 150, 250],
    ['Hop and Fire', 337, 440, 210, 260],
  ]
  test.each(['s_yard', 's_hall', 's_press'])(
    'wherever Tansy goes in %s, hopping or not',
    async (scene) => {
      const game = structuredClone(project)
      const room = game.scenes.find(({ id }) => id === scene)!
      room.copies = room.copies.filter(({ thing }) => !MACHINES.includes(thing))
      for (const each of game.values) if (each.id === 'v_charge') each.start = 9999
      const runtime = await yard(1, game, scene)
      runtime.step(240)
      const zoom = scene === 's_press' ? 0.8 : 1
      const { columns, rows, blocked } = blockedSquares(project, scene)
      const covered: string[] = []
      let looked = 0
      // Every other square is enough, and every edge is among them.
      for (let square = 0; square < columns * rows; square++) {
        const [column, row] = [square % columns, Math.floor(square / columns)]
        if (blocked.has(square) || (column + row) % 2 === 1) continue
        // Through the door is out of the room.
        if (row < 2 && scene !== 's_press') continue
        const at = { x: (column + 0.5) * 32, y: (row + 0.5) * 32 }
        for (let i = 0; i < 90; i++) {
          runtime.placeCopy(one(runtime, 't_tansy').serial, at)
          runtime.step(1)
        }
        const now = runtime.inspect()
        if (now.scene !== scene) break
        looked++
        const { x, y } = inView(now, { ...at, height: 0 }, 0)
        // The picture is 17 to each side, 40 up and 6 down; a hop is 24 more.
        const its = [x - 17 * zoom, x + 17 * zoom, y - 64 * zoom, y + 6 * zoom] as const
        for (const [name, left, right, top, bottom] of OVER)
          if (its[1] > left && its[0] < right && its[3] > top && its[2] < bottom)
            covered.push(`${name} at ${column},${row}`)
      }
      expect(covered).toEqual([])
      expect(looked).toBeGreaterThan(50)
    },
    60_000,
  )
  test('the display is where this test thinks it is', () => {
    const { copies } = project.scenes.find(({ id }) => id === 's_yard')!
    const at = (thing: string) => copies.find((copy) => copy.thing === thing)
    expect(at('t_message_panel')).toMatchObject({ x: 240, y: 25, size: 118 })
    expect(at('t_shift_sign')).toMatchObject({ x: 145, y: 25, size: 50 })
    expect(at('t_hint')).toMatchObject({ x: 240, y: 256 })
  })
})
describe('how many hits are still needed', () => {
  const withGrit = async (thing: string, grit: number) => {
    const game = structuredClone(project)
    game.things.find(({ id }) => id === thing)!.groupValues!.v_grit = grit
    const runtime = await yard(1, game)
    runtime.trace({ level: 'rules' })
    runtime.step(90)
    const rules = new Set(
      runtime.readTrace(0).flatMap(({ rules }) => rules.filter(({ fired }) => fired).map(({ rule }) => rule)),
    )
    return { rules, runtime }
  }
  test('a Sweeper with one left is slow', async () => {
    const speed = async (grit: number) => {
      const { runtime } = await withGrit('t_sweeper', grit)
      const [, sweeper] = all(runtime, 't_sweeper')
      return Math.hypot(sweeper!.vx, sweeper!.vy)
    }
    expect(await speed(2)).toBeCloseTo(60, 0)
    expect(await speed(1)).toBeCloseTo(30, 0)
  })
  test.each([
    ['t_sweeper', 1, 'r_smokes'],
    ['t_sweeper', 2, null],
    ['t_flinger', 3, null],
    ['t_flinger', 2, 'r_flinger_smokes'],
    ['t_flinger', 1, 'r_flinger_shakes'],
  ])('%s with %d left shows it', async (thing, grit, rule) => {
    const { rules } = await withGrit(thing, grit)
    const smoke = ['r_smokes', 'r_flinger_smokes', 'r_flinger_shakes'].filter((id) => rules.has(id))
    expect(smoke).toEqual(rule ? [rule] : [])
  })
})
describe('what is out of view', () => {
  const edge = (runtime: Runtime) => one(runtime, 't_edge')
  const only = async (thing: string, at: { x: number; y: number }, boltsHeld = 6) => {
    const game = structuredClone(project)
    const room = game.scenes.find(({ id }) => id === 's_hall')!
    room.copies = room.copies.filter((copy) => !MACHINES.includes(copy.thing))
    room.copies.push({ id: 'c_far', thing, layer: 'l_yard_hall', ...at })
    game.values.find(({ id }) => id === 'v_bolts')!.start = boltsHeld
    const runtime = await yard(1, game, 's_hall')
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 400, y: 260 })
    runtime.step(60)
    return runtime
  }
  // Right on the screen is south-east on the ground.
  test.each([
    ['right', { x: 700, y: 60 }],
    ['left', { x: 48, y: 440 }],
  ])('the last machine is to the %s, and an arrow at that edge points there', async (_, at) => {
    const runtime = await only('t_flinger', at)
    const tansy = one(runtime, 't_tansy')
    const [dx, dy] = [at.x - tansy.x - (at.y - tansy.y), (at.x - tansy.x + at.y - tansy.y) / 2]
    const arrow = edge(runtime)
    expect(arrow).toMatchObject({ visible: true, look: 'k_edge_machine' })
    expect(Math.atan2((arrow.y - 148) / 92, (arrow.x - 240) / 215)).toBeCloseTo(Math.atan2(dy, dx), 1)
  })
  test('nothing points at what can be seen, or while many are left', async () => {
    expect(edge(await only('t_flinger', { x: 430, y: 200 })).visible).toBe(false)
    expect(edge(await yard(1, project, 's_hall')).visible).toBe(false)
  })
  test('the Baler, from the far corner of the Press Room, but not from in front of it', async () => {
    const runtime = await yard(1, project, 's_press')
    runtime.step(200)
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 60, y: 430 })
    runtime.step(90)
    expect(edge(runtime)).toMatchObject({ visible: true, look: 'k_edge_machine' })
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 240, y: 200 })
    runtime.step(90)
    expect(edge(runtime).visible).toBe(false)
  })
  test('an empty hopper points to a bolt, and says so', async () => {
    const runtime = await only('t_loose', { x: 700, y: 60 }, 0)
    expect(edge(runtime)).toMatchObject({ visible: true, look: 'k_edge_bolt' })
    runtime.step(1, { held: bits('i_fire'), pressed: bits('i_fire') })
    expect(one(runtime, 't_message').lastRule).toBe('r_dry_large')
  })
})
describe('Continue', () => {
  const title = async (saved: Record<string, number>) => {
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed: 1, saved })
    runtime.step(2)
    return runtime
  }
  const press = (runtime: Runtime, thing: string) => {
    const { x, y } = one(runtime, thing)
    runtime.step(1, { pointers: [{ id: 1, state: 'down', x: x * 16, y: y * 16 }] })
    runtime.step(1, { pointers: [{ id: 1, state: 'up', x: x * 16, y: y * 16 }] })
    runtime.step(2)
  }
  test('is not offered to whoever has not played', async () => {
    expect(one(await title({}), 't_continue').visible).toBe(false)
  })
  test.each([
    [1, 's_yard'],
    [2, 's_hall'],
    [3, 's_press'],
  ])('goes back to room %d, with its time, in the gentle game too', async (room, scene) => {
    const runtime = await title({ v_room: room, v_most: 8, v_kept_time: 42 })
    expect(one(runtime, 't_continue').visible).toBe(true)
    press(runtime, 't_continue')
    expect(runtime.inspect().scene).toBe(scene)
    expect(values(runtime)).toMatchObject({ v_charge: 8, v_most: 8, v_bolts: 6, v_time: 42 })
  })
  test('each room is remembered as it begins, and none after the last', async () => {
    for (const [scene, room] of [
      ['s_yard', 1],
      ['s_hall', 2],
      ['s_press', 3],
      ['s_end', 0],
    ] as const) {
      const game = structuredClone(project)
      const runtime = createRuntime({ headless: true })
      await runtime.load(game, { get: async () => new Blob() })
      let kept: Record<string, unknown> = {}
      runtime.on('savedValuesChanged', (values) => {
        kept = values
      })
      runtime.start({ seed: 1, sceneId: scene, saved: { v_room: 9 } })
      runtime.step(2)
      expect(kept.v_room, scene).toBe(room)
    }
  })
  test('Start begins anew all the same', async () => {
    const runtime = await title({ v_room: 3, v_most: 8, v_kept_time: 42 })
    press(runtime, 't_start')
    expect(runtime.inspect().scene).toBe('s_yard')
    expect(values(runtime)).toMatchObject({ v_most: 5, v_time: 0, v_room: 1 })
  })
})
describe('how hard it is, for players who never get out of the way', () => {
  const lost = async (scene: string, person: Person, isGentle = false) => {
    let count = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { won, charge } = await tryRoom(project, scene, person, seed, isGentle)
      if (!won && charge <= 0) count++
    }
    return count
  }
  // Of 12. An ordinary player loses the Press Room now and then; in the gentle game even a new one hardly ever does.
  // The Press Room is hard on whoever never dodges; there, the gentle game keeps the harm done to the Baler.
  test.each([
    ['s_yard', 0, 1, 1],
    ['s_hall', 0, 3, 2],
    ['s_press', 1, 4, 5],
  ])(
    '%s',
    async (scene, least, most, gentle) => {
      const usual = await lost(scene, 'ordinary')
      expect(usual).toBeGreaterThanOrEqual(least)
      expect(usual).toBeLessThanOrEqual(most)
      expect(await lost(scene, 'new', true)).toBeLessThanOrEqual(gentle)
    },
    60_000,
  )
})
describe('the Sorting Hall', () => {
  const inHall = () => yard(1, project, 's_hall')
  test('whoever loses it is back at its start, and not in the Yard', async () => {
    const runtime = await inHall()
    const scenes = new Set<string>()
    let losses = 0
    for (let i = 0, before = 5; i < 7200 && losses < 2; i++) {
      // Into the west half, and there it stays.
      runtime.step(1, { held: i % 1200 < 90 ? bits('i_up') : 0 })
      const now = values(runtime)
      if (now.v_charge === 0 && before > 0) losses++
      before = Number(now.v_charge)
      scenes.add(runtime.inspect().scene)
    }
    expect(losses).toBeGreaterThan(0)
    runtime.step(125)
    expect([...scenes, runtime.inspect().scene]).toEqual(['s_hall', 's_hall'])
    expect(values(runtime)).toMatchObject({ v_charge: 5, v_bolts: 6 })
    expect(machines(runtime)).toBe(8)
    expect(one(runtime, 't_tansy')).toMatchObject({ x: 48, y: 432 })
  })
  test('is played after the Yard, with the Charge that is left and all six bolts', async () => {
    const runtime = await yard()
    expect(playOn(runtime, () => runtime.inspect().scene === 's_hall')).toBe(true)
    const [{ v_charge, v_time }, end] = [values(runtime), values(runtime)]
    runtime.step(1)
    expect(end.v_bolts).toBe(6)
    expect(values(runtime)).toMatchObject({ v_time, v_bolts: 6 })
    expect(values(runtime).v_charge).toBe(v_charge)
    expect(machines(runtime)).toBe(8)
    expect(playOn(runtime, () => runtime.inspect().scene === 's_press')).toBe(true)
    expect(playOn(runtime, () => runtime.inspect().scene === 's_end')).toBe(true)
    runtime.step(2)
    expect(values(runtime).v_best).toBe(values(runtime).v_time)
  }, 30_000)
  test('begins with at least three Charge, and those lost before are gone without a jump', async () => {
    for (const [left, then] of [
      [1, 3],
      [4, 4],
    ] as const) {
      const game = structuredClone(project)
      game.values.find(({ id }) => id === 'v_charge')!.start = left
      const room = game.scenes.find(({ id }) => id === 's_yard')!
      room.copies = room.copies.filter(({ thing }) => !MACHINES.includes(thing))
      game.values.find(({ id }) => id === 'v_wave')!.start = 2
      const runtime = await yard(1, game)
      runtime.step(60)
      const door = one(runtime, 't_exit')
      runtime.placeCopy(one(runtime, 't_tansy').serial, { x: door.x, y: door.y + 24 })
      runtime.step(2)
      expect(runtime.inspect().scene).toBe('s_hall')
      expect(values(runtime).v_charge).toBe(then)
      const full = all(runtime, 't_charge_icon').filter(({ look }) => look === 'k_display_cell')
      expect(full).toHaveLength(then)
    }
  })
  test('has no second group', async () => {
    const game = structuredClone(project)
    const room = game.scenes.find(({ id }) => id === 's_hall')!
    room.copies = room.copies.filter(({ thing }) => !MACHINES.includes(thing))
    const runtime = await yard(1, game, 's_hall')
    runtime.step(2)
    expect(one(runtime, 't_shutter').look).toBe('k_shutter_opening')
    runtime.step(600)
    expect(machines(runtime)).toBe(0)
  })
  test('leaves a new player alone for ten seconds', async () => {
    const runtime = await inHall()
    runtime.step(600)
    expect(values(runtime).v_charge).toBe(5)
  })
})
describe('the Press Room', () => {
  test('nothing fades for the unseen Lookout: it stands behind the Baler, which would never be solid', () => {
    for (const { fadeFor } of project.scenes) expect(fadeFor ?? []).not.toContain('player')
  })
  /** Tansy stands still in front of the Baler, which has `grit` left. */
  const fight = async ({ grit = 12, most = 5, at = { x: 240, y: 240 } } = {}) => {
    const game = structuredClone(project)
    game.things.find(({ id }) => id === 't_baler')!.values.find(({ id }) => id === 'v_baler_grit')!.start =
      grit
    for (const { id } of game.values.filter(({ id }) => /most|charge/.test(id)))
      game.values.find((each) => each.id === id)!.start = most
    const runtime = await yard(1, game, 's_press')
    runtime.placeCopy(one(runtime, 't_tansy').serial, at)
    return runtime
  }
  const baler = (runtime: Runtime) => one(runtime, 't_baler').values
  const until = (runtime: Runtime, done: () => boolean, most = 1200) => {
    for (let i = 0; i < most && !done(); i++) runtime.step(1)
    expect(done()).toBe(true)
  }
  const shoot = (runtime: Runtime) => {
    const { x } = one(runtime, 't_baler')
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x, y: 170 })
    const now = runtime.inspect()
    const at = inView(now, now.copies.find(({ thing }) => thing === 't_baler')!, 20)
    runtime.step(1, { pointers: [{ id: 1, state: 'down', x: at.x * 16, y: at.y * 16 }] })
    runtime.step(16)
  }
  test('a bolt at the shut door does no harm, and is told why; each falls where it can be fetched', async () => {
    const runtime = await fight()
    runtime.step(180)
    shoot(runtime)
    expect(baler(runtime)).toMatchObject({ v_open: false, v_baler_grit: 12 })
    expect(one(runtime, 't_message_panel').visible).toBe(true)
    const [loose] = all(runtime, 't_loose')
    expect(loose!.y).toBeGreaterThan(76 + 9)
    expect(bolts(runtime)).toBe(6)
  })
  test('the door opens with three Washers, takes three shots, and slams; then a Sweeper comes', async () => {
    const runtime = await fight()
    until(runtime, () => baler(runtime).v_open === true)
    expect(all(runtime, 't_washer')).toHaveLength(3)
    expect(one(runtime, 't_baler').look).toBe('k_baler_open')
    for (const left of [11, 10, 9]) {
      shoot(runtime)
      expect(baler(runtime).v_baler_grit).toBe(left)
    }
    expect(baler(runtime).v_open).toBe(false)
    expect(one(runtime, 't_baler').look).toBe('k_baler_shut')
    expect(all(runtime, 't_sweeper')).toHaveLength(1)
    shoot(runtime)
    expect(baler(runtime).v_baler_grit).toBe(9)
    const gone = all(runtime, 't_grit_icon').filter(({ look }) => look === 'k_grit_gone')
    expect(gone).toHaveLength(3)
  })
  test.each([
    [12, 5, 1],
    [6, 5, 2],
    [6, 8, 1],
    [4, 5, 1],
  ])('with %d Grit left and %d Charge, never more than %d Sweepers', async (grit, most, count) => {
    const runtime = await fight({ grit, most, at: { x: 48, y: 470 } })
    let seen = 0
    for (let i = 0; i < 2400; i++) {
      runtime.placeCopy(one(runtime, 't_tansy').serial, { x: 48, y: 470 })
      runtime.step(1)
      if (i % 20 === 0) seen = Math.max(seen, all(runtime, 't_sweeper').length)
    }
    expect(seen).toBe(count)
  })
  test('half its Grit gone, it is faster, gives a Cell and sends crates down; the light warns', async () => {
    const runtime = await fight({ grit: 6 })
    runtime.step(2)
    expect(all(runtime, 't_cell')).toHaveLength(3)
    until(runtime, () => all(runtime, 't_hatch').length === 1)
    const light = one(runtime, 't_hatch')
    expect(all(runtime, 't_falling')).toHaveLength(0)
    const [before, start] = [Number(values(runtime).v_charge), runtime.inspect().step]
    // Out of the light in time, and nothing happens.
    runtime.placeCopy(one(runtime, 't_tansy').serial, { x: light.x + 60, y: light.y })
    until(runtime, () => all(runtime, 't_falling').length === 1)
    until(runtime, () => all(runtime, 't_falling').length === 0)
    expect((runtime.inspect().step - start) / 60).toBeGreaterThan(0.8)
    expect(values(runtime).v_charge).toBe(before)
    expect(all(runtime, 't_hatch')).toHaveLength(0)
    // Who stays in it is hurt.
    until(runtime, () => all(runtime, 't_hatch').length === 1)
    const { x, y } = one(runtime, 't_hatch')
    let hurt = false
    for (let i = 0; i < 120; i++) {
      runtime.placeCopy(one(runtime, 't_tansy').serial, { x, y })
      runtime.step(1)
      hurt ||= one(runtime, 't_tansy').look === 'k_tansy_hurt'
    }
    expect(hurt).toBe(true)
  })
  test('whoever loses starts the Press Room again, with a whole Baler', async () => {
    const runtime = await fight()
    until(runtime, () => values(runtime).v_charge === 0, 3600)
    runtime.step(125)
    expect(runtime.inspect().scene).toBe('s_press')
    expect(values(runtime)).toMatchObject({ v_charge: 5, v_bolts: 6 })
    expect(baler(runtime).v_baler_grit).toBe(12)
  })
  test('its last Grit stops everything, and then it is morning', async () => {
    const game = await fight({ grit: 1 })
    until(game, () => baler(game).v_open === true)
    shoot(game)
    expect(baler(game).v_baler_grit).toBe(0)
    expect(all(game, 't_washer').length + all(game, 't_sweeper').length).toBe(0)
    const { x } = one(game, 't_baler')
    game.step(60)
    expect(one(game, 't_baler').x).toBe(x)
    until(game, () => game.inspect().scene === 's_end', 300)
  })
})
// Two rules that show different Looks on the same Copy in one step used to start each other's again, and then a rolling
// robot slid like a chess piece. Looked at as a film of 10 pictures a second would show it.
describe('whatever moves, moves its parts', () => {
  const looks = new Map(project.things.flatMap(({ looks }) => looks.map((look) => [look.id, look])))
  test.each(['s_yard', 's_hall', 's_press'])(
    '%s',
    async (scene) => {
      const frozen: string[] = []
      const seen = new Set<string>()
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const runtime = await yard(seed, project, scene)
        // One seed may give the same fight as another, but a slower hand does not.
        const play = newPlayer(project, 0.5 + seed * 0.3)
        /** By serial: the pictures shown while it has been moving with the same Look. */
        const film = new Map<number, { look: string; pictures: number[] }>()
        let held = 0
        let wish = play(runtime.inspect())
        for (let step = 0; step < 2400; step++) {
          const now = runtime.inspect()
          if (now.scene !== scene) break
          if (step % 6 === 0) {
            for (const { serial, thing, look, lookStep, vx, vy } of now.copies) {
              const { fps, repeats, facings } = looks.get(look ?? '') ?? {
                fps: 0,
                repeats: 'once',
                facings: [],
              }
              const [facing] = facings.filter((each) => each !== null)
              const count = facing && 'frames' in facing ? facing.frames.length : 1
              if (Math.hypot(vx, vy) < 10 || count < 2 || repeats === 'once') {
                film.delete(serial)
                continue
              }
              const before = film.get(serial)
              const pictures = before?.look === look ? before.pictures : []
              pictures.push(Math.floor((lookStep * fps) / 60 + 1e-9) % count)
              film.set(serial, { look: look!, pictures })
              // Half a second is long enough to see a change, whatever its speed.
              if (pictures.length < 6) continue
              seen.add(thing)
              if (new Set(pictures).size < 2) frozen.push(`${thing} ${look} at step ${step}`)
              pictures.length = 0
            }
          }
          // A hand holds a key for a while. Tapping ten times a second would rightly start the roll again each time.
          const wanted = play(now)
          wish = step % 12 === 0 ? wanted : { ...wanted, ways: wish.ways }
          const next = wayBits(wish.ways) | (wish.hop ? bits('i_hop') : 0)
          const pointers: InputFrame['pointers'] = wish.click
            ? [{ id: 1, state: 'down', x: wish.click.x * 16, y: wish.click.y * 16 }]
            : []
          runtime.step(1, { held: next, pressed: next & ~held, pointers })
          held = next
        }
      }
      expect(frozen).toEqual([])
      const machines = { s_yard: ['t_magpie'], s_hall: ['t_magpie'], s_press: ['t_baler'] }[scene]!
      expect([...seen]).toEqual(expect.arrayContaining(['t_tansy', 't_sweeper', ...machines]))
    },
    30_000,
  )
})
test.each(['s_yard', 's_hall'])('in %s nothing on a path goes through a crate or a wall', async (scene) => {
  const { columns, rows, blocked } = blockedSquares(project, scene)
  const pallets = project.scenes
    .find(({ id }) => id === scene)!
    .copies.filter(({ thing }) => thing === 't_pallet')
  const isPallet = (x: number, y: number) =>
    pallets.some((pallet) => Math.floor(pallet.x / 32) === x && Math.floor(pallet.y / 32) === y)
  const runtime = await yard(1, project, scene)
  for (let i = 0; i < 900; i++) {
    runtime.step(1)
    for (const { thing, x, y } of runtime.inspect({ things: ['t_sweeper', 't_magpie'] }).copies) {
      for (const [dx, dy] of [
        [-12, -12],
        [12, -12],
        [-12, 12],
        [12, 12],
      ] as const) {
        const [column, row] = [Math.floor((x + dx) / 32), Math.floor((y + dy) / 32)]
        const isFree = column < columns && row < rows && !blocked.has(row * columns + column)
        // A Magpie flies over Pallets.
        expect(isFree || (thing === 't_magpie' && isPallet(column, row)), `${thing} at ${x}, ${y}`).toBe(true)
      }
    }
  }
})
const MACHINES = ['t_sweeper', 't_magpie', 't_flinger']
const machines = (runtime: Runtime) => runtime.inspect({ things: MACHINES }).copies.length
