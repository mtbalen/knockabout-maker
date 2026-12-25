import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hashWorld } from '../core/hash.ts'
import {
  bodyOf,
  hop,
  launch,
  sendHome,
  setLookSpeed,
  setProperty,
  setTrait,
  showLook,
  turnTo,
} from '../core/index.ts'
import type { Copy } from './common.ts'
import { stepsOf } from './late.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

const world = (settings: NonNullable<ThingPlan['traits']>['cameraTarget'], more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      width: 3000,
      height: 2000,
      things: {
        Tansy: {
          traits: {
            topDownMover: { arrowsFollow: 'tiles', keepInside: false },
            ...(settings ? { cameraTarget: settings } : {}),
          },
        },
      },
      copies: [['Tansy', 1000, 1000]],
      camera: { x: 500, y: 500 },
      ...more,
    }),
  )
const jump = (x: number, y: number) => (play: Play) =>
  play.rule((w, p) => {
    setProperty(w, p.one('Tansy'), 'x', x)
    setProperty(w, p.one('Tansy'), 'y', y)
  })

describe('the camera', () => {
  it('stays at its start without a target', () => {
    const play = world(undefined).step(20, ['right'])
    expect(play.world.camera).toEqual({ x: 500, y: 500 })
  })
  it('jumps to its target in the first step, after the rules', () => {
    expect(world({}).world.camera).toEqual({ x: 1000, y: 1000 })
  })
  it('rests while the target is in the dead zone, then keeps it at the edge of it', () => {
    const play = jump(1032, 976)(world({}))
    expect(play.step(30).world.camera).toEqual({ x: 1000, y: 1000 })
    jump(1050, 1040)(play).step(200)
    expect(play.world.camera.x).toBeCloseTo(1018, 1)
    expect(play.world.camera.y).toBeCloseTo(1016, 1)
    const none = jump(1010, 1005)(world({ deadZoneWidth: 0, deadZoneHeight: 0 })).step(200)
    expect(none.world.camera.x).toBeCloseTo(1010, 1)
    expect(none.world.camera.y).toBeCloseTo(1005, 1)
  })
  it('and the same going back', () => {
    const play = jump(950, 960)(world({ smoothing: 1 }))
    expect(play.world.camera).toEqual({ x: 982, y: 984 })
    // It rests while the target comes back through the zone.
    expect(jump(1010, 1005)(play).world.camera).toEqual({ x: 982, y: 984 })
    expect(jump(1015, 1009)(play).world.camera).toEqual({ x: 983, y: 985 })
  })
  it('goes 0.15 of the way each step, or as its setting says', () => {
    const after = (smoothing?: number) => {
      const settings = smoothing === undefined ? { deadZoneWidth: 0 } : { deadZoneWidth: 0, smoothing }
      return jump(1100, 1000)(world(settings)).world.camera.x
    }
    expect([after(), after(0.5), after(1), after(0)]).toEqual([expect.closeTo(1015, 1), 1050, 1100, 1100])
  })
  it('looks ahead the way it goes', () => {
    const settings = { lookAhead: 80, smoothing: 1, deadZoneWidth: 0, deadZoneHeight: 0 }
    const play = world(settings).step(10, ['left'])
    expect(play.world.camera.x).toBeCloseTo(play.one('Tansy').x - 80, 1)
    play.step(10, ['down'])
    expect(play.world.camera.y).toBeCloseTo(play.one('Tansy').y + 80, 1)
  })
  it('shows nothing beyond the scene, unless that is off', () => {
    const at = (x: number, y: number, keepInside: boolean) =>
      world({ keepInside }, { copies: [['Tansy', x, y]] }).world.camera
    expect([at(10, 10, true), at(2990, 1990, true), at(10, 10, false)]).toEqual([
      { x: 320, y: 180 },
      { x: 2680, y: 1820 },
      { x: 10, y: 10 },
    ])
    expect(world({}, { width: 400, height: 1000, copies: [['Tansy', 10, 500]] }).world.camera).toEqual({
      x: 200,
      y: 500,
    })
  })
  it('follows the middle of several targets, and none on a fixed layer', () => {
    const copies: RoomPlan['copies'] = [
      ['Tansy', 1000, 1000],
      ['Tansy', 1400, 1200],
      ['Tansy', 10, 10, { layer: 'l_fixed' }],
    ]
    expect(world({}, { copies }).world.camera).toEqual({ x: 1200, y: 1100 })
  })
  it('jumps with a target that wraps', () => {
    const things = {
      Tansy: { traits: { topDownMover: {}, screenWrap: {}, cameraTarget: {} } } as ThingPlan,
    }
    const play = world({}, { things, copies: [['Tansy', 2990, 1000]] })
    while (play.steps('screenWrap.wraps').length === 0) play.step(1, ['right'])
    expect([play.world.camera.x, play.world.cameraSnap]).toEqual([320, true])
    expect(play.step(1, ['right']).world.cameraSnap).toBe(false)
  })
  it('in an isometric scene it follows the picture, but not a hop', () => {
    const play = world(
      { deadZoneWidth: 0, deadZoneHeight: 0 },
      { view: 'isometric', copies: [['Tansy', 1200, 1000]] },
    )
    expect(play.world.camera).toEqual({ x: 200, y: 1100 })
    play.rule((w, p) => hop(w, p.one('Tansy'), 40))
    for (let i = 0; i < 30; i++) expect(play.step().world.camera).toEqual({ x: 200, y: 1100 })
    const high = world({}, { view: 'isometric', copies: [['Tansy', 1200, 1000, { height: 50 }]] })
    expect(high.world.camera).toEqual({ x: 200, y: 1050 })
  })
  it('and stays over the ground', () => {
    const play = world({}, { view: 'isometric', copies: [['Tansy', -100, 400]] })
    expect(play.world.camera).toEqual({ x: -400, y: 200 })
  })
})

describe('facing', () => {
  const facing = (facings: 1 | 4 | 8 | 16, more: Partial<ThingPlan> = {}) =>
    new Play(
      room({
        width: 2000,
        height: 2000,
        things: { Tansy: { traits: { topDownMover: { controlledBy: 'rules' } }, facings, ...more } },
        copies: [['Tansy', 1000, 1000]],
      }),
    )
  /** Launches it that way for a few steps, and tells its facing. */
  const go = (play: Play, degrees: number) => {
    for (let i = 0; i < 3; i++) play.rule((w, p) => launch(w, p.one('Tansy'), degrees, 100))
    return play.step().one('Tansy').facing
  }
  it('is the nearest of those it has; a Look with one tracks eight', () => {
    expect([1, 8].map((n) => go(facing(n as 1 | 8), 130))).toEqual([135, 135])
    expect([go(facing(4), 130), go(facing(16), 115)]).toEqual([90, 112.5])
  })
  it('changes only when another is 5 degrees nearer, or 2.5 with sixteen', () => {
    const play = facing(8)
    expect([24, 25.1, 22, 20.1, 19.9].map((d) => go(play, d))).toEqual([0, 45, 45, 45, 0])
    const fine = facing(16)
    expect([12, 12.6, 11, 10.1, 9.9].map((d) => go(fine, d))).toEqual([0, 22.5, 22.5, 22.5, 0])
  })
  it('does not flicker while two rules launch it to and fro', () => {
    const play = facing(8)
    play.rules = (w, p) => {
      launch(w, p.one('Tansy'), 20, 100)
      launch(w, p.one('Tansy'), 24, 100)
    }
    for (let i = 0; i < 20; i++) expect(play.step().one('Tansy').facing).toBe(0)
  })
  it('a launch faces at once, and the end of that step does not undo it', () => {
    const play = facing(8)
    go(play, 0)
    play.rule((w, p) => launch(w, p.one('Tansy'), 180, 100))
    expect([play.one('Tansy').facing, play.one('Tansy').direction]).toEqual([180, 180])
  })
  it('holds below 5 px/s and at rest', () => {
    const play = facing(8)
    go(play, 90)
    play.rule((w, p) => launch(w, p.one('Tansy'), 180, 4.9)).step(20)
    expect([play.one('Tansy').facing, play.one('Tansy').direction]).toEqual([90, 90])
  })
  it('a turn by rule holds until it moves again', () => {
    const play = facing(8)
    go(play, 90)
    play
      .step(20)
      .rule((w, p) => turnTo(w, p.one('Tansy'), 270))
      .step(5)
    expect([play.one('Tansy').facing, play.one('Tansy').direction]).toEqual([270, 90])
    expect(go(play, 0)).toBe(0)
  })
  it('a turn while it moves holds for that step', () => {
    const play = facing(8, { traits: { topDownMover: {} } }).step(20, ['right'])
    play.rule((w, p) => turnTo(w, p.one('Tansy'), 90), ['right'])
    expect(play.one('Tansy').facing).toBe(90)
    expect(play.step(1, ['right']).one('Tansy').facing).toBe(0)
  })
  it('a rule that turns it the same way in every step wins in every step', () => {
    const play = facing(8, { traits: { topDownMover: {} } }).step(20, ['right'])
    play.rules = (w, p) => turnTo(w, p.one('Tansy'), 90)
    const seen = Array.from({ length: 6 }, () => play.step(1, ['right']).one('Tansy').facing)
    expect(seen).toEqual([90, 90, 90, 90, 90, 90])
  })
  it('a launch at 5 px/s while it moves still faces that way', () => {
    const play = facing(8, { traits: { topDownMover: {} } }).step(20, ['right'])
    play.rule((w, p) => launch(w, p.one('Tansy'), 180, 5), ['right'])
    expect(play.one('Tansy').facing).toBe(180)
  })
  it('a Car faces its heading', () => {
    const play = facing(16, { traits: { car: {} } })
    play.rule((w, p) => launch(w, p.one('Tansy'), 90, 100)).step(2)
    expect(play.one('Tansy').facing).toBe(0)
    play.rule((w, p) => turnTo(w, p.one('Tansy'), 45)).step()
    expect(play.one('Tansy').facing).toBe(45)
  })
  it('a Car turned by rule to a half-step keeps the facing the turn gave it', () => {
    const play = facing(8, { traits: { car: {} } })
    play.rule((w, p) => turnTo(w, p.one('Tansy'), 24))
    expect(play.one('Tansy').facing).toBe(45)
  })
})

describe('Looks', () => {
  const show = (frames: number, fps: number, repeats: 'loop' | 'once' = 'once') => {
    const project = room({ things: { Flag: { frames, fps, repeats } }, copies: [['Flag', 100, 100]] })
    const [thing] = project.things
    thing!.looks.push({ ...thing!.looks[0]!, id: 'k_other', name: 'Other' })
    return new Play(project)
  }
  it('one that plays once finishes after its last frame, once, and says which', () => {
    const play = show(3, 6).step(29)
    expect([play.steps('look.finishes'), play.one('Flag').lookDone]).toEqual([[], true])
    expect(play.step(60).steps('look.finishes')).toEqual([30])
  })
  it('a loop never does, nor one that stands still', () => {
    expect(show(3, 6, 'loop').step(100).steps('look.finishes')).toEqual([])
    expect(show(3, 0).step(100).steps('look.finishes')).toEqual([])
  })
  it('one shown by a rule is drawn from its beginning and lasts as long', () => {
    const play = show(3, 6).step(5)
    play.rule((w, p) => showLook(w, p.one('Flag'), 'k_other'))
    expect(play.one('Flag').lookStep).toBe(0)
    const { step } = play.world
    expect(play.step(60).steps('look.finishes')).toEqual([step + 30])
  })
  it('counts longer frames, mirrored facings, and the nearest drawn one, clockwise first', () => {
    const frame = (hold?: number) => ({ image: 'a_none', x: 0, y: 0, w: 1, h: 1, ...(hold ? { hold } : {}) })
    const look = room({ things: { Flag: {} }, copies: [] }).things[0]!.looks[0]!
    look.fps = 60
    look.facings = [{ frames: [frame(3), frame()] }, null, { mirrorOf: 0 }, { frames: [frame(9)] }]
    expect([0, 90, 180, 270].map((facing) => stepsOf(look, facing))).toEqual([4, 4, 4, 9])
    look.facings = [{ frames: [frame(5)] }, null, { frames: [frame(7)] }, null]
    expect([90, 270].map((facing) => stepsOf(look, facing))).toEqual([7, 5])
    // Of eight, only the first and the sixth are drawn.
    look.facings = [{ frames: [frame(5)] }, null, null, null, null, { frames: [frame(7)] }, null, null]
    expect([45, 90, 180, 270, 315].map((facing) => stepsOf(look, facing))).toEqual([5, 5, 7, 7, 5])
  })
  it('a frame that ends within a step shows until the step is over', () => {
    const frame = () => ({ image: 'a_none', x: 0, y: 0, w: 1, h: 1 })
    const look = room({ things: { Flag: {} }, copies: [] }).things[0]!.looks[0]!
    look.fps = 14
    look.facings = [{ frames: [frame()] }]
    expect(stepsOf(look, 0)).toBe(5)
  })
  it('finishing says which Look finished', () => {
    const play = show(3, 6)
    const seen: string[] = []
    play.rules = (world) => {
      for (const moment of world.moments) if (moment.id === 'look.finishes') seen.push(moment.name)
    }
    play.step(30)
    expect(seen).toEqual(['k_flag'])
  })
})

describe('several Looks in one step', () => {
  /** Usual has 8 facings and plays once in 30 steps. Its shape is 10 wide, and Four's is 40. */
  const flag = (repeats: 'loop' | 'once' = 'once', traits = {}) => {
    const project = room({
      things: { Flag: { frames: 3, fps: 6, repeats, facings: 8, traits } },
      copies: [['Flag', 100, 100]],
    })
    const [thing] = project.things
    const [usual] = thing!.looks
    const more = (id: string, facings: number) => {
      const drawn = Array.from({ length: facings }, () => usual!.facings[0]!)
      thing!.looks.push({ ...usual!, id, name: id, facings: drawn })
    }
    usual!.shape = { kind: 'box', x: -5, y: -5, w: 10, h: 10 }
    more('k_four', 4)
    more('k_eight', 8)
    more('k_sixteen', 16)
    thing!.looks[1]!.shape = { kind: 'box', x: -20, y: -5, w: 40, h: 10 }
    return { play: new Play(project), usual: usual!.id }
  }
  const showing = ({ look, lookStep, lookDone, facing }: Copy) => ({ look, lookStep, lookDone, facing })
  const one = (play: Play) => play.one('Flag')

  it('the one it began with goes on, whatever was shown between', () => {
    const { play, usual } = flag()
    play.step(12)
    play.rule((w, p) => turnTo(w, p.one('Flag'), 45)).step()
    const before = showing(play.one('Flag'))
    expect(before).toMatchObject({ look: usual, facing: 45, lookDone: false })
    play.rule((w, p) => {
      const copy = p.one('Flag')
      const body = bodyOf(w, copy)
      showLook(w, copy, 'k_four')
      expect(showing(copy)).toEqual({ look: 'k_four', lookStep: 0, lookDone: false, facing: 90 })
      // What it takes up does not change while rules run, whatever it shows.
      expect(bodyOf(w, copy)).toEqual(body)
      showLook(w, copy, 'k_sixteen')
      showLook(w, copy, usual)
      expect(bodyOf(w, copy)).toEqual(body)
    })
    expect(showing(play.one('Flag'))).toEqual({ ...before, lookStep: before.lookStep + 1 })
  })
  it('in every step, one that plays once still ends on time, and only once', () => {
    const { play, usual } = flag()
    for (let i = 0; i < 80; i++) {
      play.rule((w, p) => {
        showLook(w, p.one('Flag'), 'k_four')
        showLook(w, p.one('Flag'), usual)
      })
    }
    const { play: calm } = flag()
    for (let i = 0; i < 80; i++) calm.rule(() => {})
    expect(calm.steps('look.finishes')).toHaveLength(1)
    expect(play.steps('look.finishes')).toEqual(calm.steps('look.finishes'))
    expect(showing(play.one('Flag'))).toEqual(showing(calm.one('Flag')))
  })
  it('one shown after another had finished has not finished itself', () => {
    const { play, usual } = flag()
    play.step(40)
    expect(play.one('Flag').lookDone).toBe(true)
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      showLook(w, p.one('Flag'), usual)
      showLook(w, p.one('Flag'), 'k_eight')
    })
    expect(play.one('Flag').lookDone).toBe(false)
    const { step } = play.world
    expect(play.step(60).steps('look.finishes')).toHaveLength(2)
    expect(play.steps('look.finishes')[1]).toBe(step + 30)
  })
  it('another one starts at its beginning, and turns from where it faced, not from the one between', () => {
    const { play, usual } = flag('loop')
    play.step(7)
    play.rule((w, p) => turnTo(w, p.one('Flag'), 45))
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      showLook(w, p.one('Flag'), usual)
      showLook(w, p.one('Flag'), 'k_eight')
    })
    expect(showing(play.one('Flag'))).toEqual({ look: 'k_eight', lookStep: 0, lookDone: false, facing: 45 })
    // In the next step, that is the one it began with. The first one now starts again.
    play.step(4)
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), usual)
      showLook(w, p.one('Flag'), 'k_eight')
    })
    expect(play.one('Flag').lookStep).toBe(5)
    play.rule((w, p) => showLook(w, p.one('Flag'), usual))
    expect(play.one('Flag').lookStep).toBe(0)
  })
  it('a turn made between two of them is not lost, nor made coarser by the first', () => {
    const { play } = flag('loop')
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      turnTo(w, p.one('Flag'), 22.5)
      expect(p.one('Flag').facing).toBe(0)
      showLook(w, p.one('Flag'), 'k_sixteen')
    })
    expect(play.one('Flag').facing).toBe(22.5)
  })
  it('the shape follows only the last, in the step after', () => {
    const { play, usual } = flag('loop')
    const width = () => {
      const body = bodyOf(play.world, play.one('Flag'))
      return body ? body.x1 - body.x0 : 0
    }
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      showLook(w, p.one('Flag'), usual)
    })
    play.step()
    expect(width()).toBe(10)
    play.rule((w, p) => showLook(w, p.one('Flag'), 'k_four')).step()
    expect(width()).toBe(40)
  })
  it('from the beginning: again, though it already shows, and it finishes again', () => {
    const { play, usual } = flag()
    play.step(12)
    play.rule((w, p) => {
      turnTo(w, p.one('Flag'), 45)
      setLookSpeed(w, p.one('Flag'), 50)
      showLook(w, p.one('Flag'), usual, true)
    })
    expect(showing(one(play))).toEqual({ look: usual, lookStep: 0, lookDone: false, facing: 45 })
    expect(one(play).lookSpeed).toBeNull()
    const { step } = play.world
    play.step(60)
    play.rule((w, p) => showLook(w, p.one('Flag'), usual, true))
    play.step(60)
    expect(play.steps('look.finishes')).toEqual([step + 30, step + 61 + 30])
  })
  it('from the beginning: also if another is shown for a moment after that, but not if it is only passed by', () => {
    const { play, usual } = flag()
    play.step(12)
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), usual, true)
      showLook(w, p.one('Flag'), 'k_four')
      showLook(w, p.one('Flag'), usual)
    })
    expect(one(play).lookStep).toBe(0)
    play.step(5)
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four', true)
      showLook(w, p.one('Flag'), usual)
    })
    expect(one(play).lookStep).toBe(6)
  })
  it('from the beginning: it keeps its facing', () => {
    const { play } = flag()
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_eight')
      // Nearer to 45, but not by enough to turn.
      launch(w, p.one('Flag'), 24, 80)
      expect(p.one('Flag').facing).toBe(0)
      showLook(w, p.one('Flag'), 'k_eight', true)
      expect(p.one('Flag').facing).toBe(0)
    })
  })
  it('its speed: held, it does not finish, even if it turns to a side with fewer pictures', () => {
    const { play, usual } = flag()
    const look = play.world.game.index.looks.get(usual)!.look
    const [first] = look.facings
    const frames = first && 'frames' in first ? first.frames.slice(0, 1) : []
    look.facings = look.facings.map((facing, i) => (i === 4 ? { frames } : facing))
    play.step(20)
    play.rule((w, p) => {
      setLookSpeed(w, p.one('Flag'), 0)
      turnTo(w, p.one('Flag'), 180)
    })
    expect(play.step(5).steps('look.finishes')).toEqual([])
    play.rule((w, p) => setLookSpeed(w, p.one('Flag'), 1))
    expect(play.step(2).steps('look.finishes')).toHaveLength(1)
  })
  it('its speed: twice as fast, half as fast or held, without starting again', () => {
    const { play } = flag()
    const pace = (percent: number) => play.rule((w, p) => setLookSpeed(w, p.one('Flag'), percent))
    play.step(4)
    const from = one(play).lookStep
    pace(200)
    // The step in which a rule says so still counted as before.
    expect(one(play).lookStep).toBe(from + 1)
    play.step(2)
    expect(one(play).lookStep).toBe(from + 5)
    pace(50).step(2)
    expect(one(play).lookStep).toBe(from + 8)
    pace(0).step(100)
    expect([one(play).lookStep, one(play).lookDone]).toEqual([from + 8.5, false])
    pace(-30)
    expect(one(play).lookSpeed).toBe(0)
    pace(5000)
    expect(one(play).lookSpeed).toBe(1000)
    pace(100)
    expect(one(play).lookSpeed).toBeNull()
  })
  it.each([
    [100, 30],
    [200, 15],
    [50, 60],
    [120, 25],
    [10, 300],
    [1000, 3],
  ])('at %s %% one that plays once finishes after %s steps, once', (percent, steps) => {
    const { play, usual } = flag()
    play.step(3)
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), usual, true)
      setLookSpeed(w, p.one('Flag'), percent)
    })
    const { step } = play.world
    // Drawn for that many steps, counting the one it was shown in.
    expect(play.step(400).steps('look.finishes')).toEqual([step + steps])
  })
  it('its speed lasts until a Look starts, whatever is shown in passing', () => {
    const { play, usual } = flag('loop')
    play.rule((w, p) => setLookSpeed(w, p.one('Flag'), 170))
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      expect(p.one('Flag').lookSpeed).toBeNull()
      showLook(w, p.one('Flag'), usual)
    })
    expect(one(play).lookSpeed).toBe(170)
    // Set while the other shows: it counts for the one that comes back, or that would stay at its old speed for good.
    play.rule((w, p) => {
      showLook(w, p.one('Flag'), 'k_four')
      setLookSpeed(w, p.one('Flag'), 130)
      showLook(w, p.one('Flag'), usual)
    })
    expect(one(play).lookSpeed).toBe(130)
    play.rule((w, p) => showLook(w, p.one('Flag'), usual))
    expect(one(play).lookSpeed).toBe(130)
    play.rule((w, p) => showLook(w, p.one('Flag'), 'k_eight'))
    expect(one(play).lookSpeed).toBeNull()
  })
  it('whatever else is done: as if nothing had been shown, if the first comes back', async () => {
    const turn = fc.integer({ min: 0, max: 31 }).map((k) => k * 11.25)
    const deed = fc.oneof(
      fc
        .constantFrom('k_four', 'k_eight', 'k_sixteen', 'usual')
        .map((look) => ({ kind: 'show' as const, look })),
      turn.map((to) => ({ kind: 'turn' as const, to })),
      fc.tuple(turn, fc.constantFrom(-80, 80)).map(([to, speed]) => ({ kind: 'launch' as const, to, speed })),
      fc.constant({ kind: 'home' as const }),
      fc.constantFrom(0, 70, 100, 250).map((speed) => ({ kind: 'speed' as const, speed })),
    )
    await fc.assert(
      fc.property(fc.array(fc.array(deed, { maxLength: 6 }), { minLength: 1, maxLength: 5 }), (steps) => {
        const [shown, plain] = [flag(), flag()]
        for (const { play, usual } of [shown, plain]) {
          for (const deeds of steps) {
            play.rule((w, p) => {
              const copy = p.one('Flag')
              for (const it of deeds) {
                if (it.kind === 'turn') turnTo(w, copy, it.to)
                else if (it.kind === 'launch') launch(w, copy, it.to, it.speed)
                else if (it.kind === 'home') sendHome(w, copy)
                else if (it.kind === 'speed') setLookSpeed(w, copy, it.speed)
                else if (play === shown.play) showLook(w, copy, it.look === 'usual' ? usual : it.look)
              }
              if (play === shown.play) showLook(w, copy, usual)
            })
          }
        }
        expect(hashWorld(shown.play.world)).toBe(hashWorld(plain.play.world))
      }),
    )
  })
})

describe('traits that are switched off', () => {
  it('the camera forgets a target whose trait is off', () => {
    const play = world({ smoothing: 1 }).rule((w, p) => setTrait(w, p.one('Tansy'), 'cameraTarget', false))
    expect(play.step(30, ['right']).world.camera).toEqual({ x: 1000, y: 1000 })
  })
})
