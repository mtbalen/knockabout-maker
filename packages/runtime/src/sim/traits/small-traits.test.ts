// Screen Wrap, Fades, checkTraits, and what holds for every trait.
import { TRAIT_TYPES, type TraitType } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { askTrait, launch, moveTo, setProperty, setSetting, setTrait } from '../core/index.ts'
import { checkTraits } from './check.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

describe('Screen Wrap', () => {
  const ring = (
    settings: NonNullable<ThingPlan['traits']>['screenWrap'] = {},
    more: Partial<RoomPlan> = {},
  ) =>
    new Play(
      room({
        width: 1000,
        height: 800,
        things: { Bee: { traits: { bouncer: BEE, screenWrap: settings ?? {} } } },
        copies: [['Bee', 500, 400]],
        ...more,
      }),
    )
  const BEE = { edgeEast: false, edgeSouth: false, edgeWest: false, edgeNorth: false, speed: 60 }
  const send = (play: Play, x: number, y: number, degrees: number) =>
    play.rule((w, p) => {
      moveTo(w, p.one('Bee'), x, y)
      launch(w, p.one('Bee'), degrees, 60)
    })
  it.each([
    [0, 1007, 400, -8, 400],
    [90, 500, 807, 500, -8],
    [180, -7, 400, 1008, 400],
    [270, 500, -7, 500, 808],
  ])(
    'going %d degrees it leaves wholly, and comes in just outside the other side',
    (degrees, x, y, toX, toY) => {
      const play = send(ring(), x, y, degrees)
      expect(play.steps('screenWrap.wraps')).toEqual([])
      play.step()
      expect(play.one('Bee')).toMatchObject({ x: toX, y: toY, snap: true })
      expect(play.step(30).steps('screenWrap.wraps')).toHaveLength(1)
    },
  )
  it('only in its direction', () => {
    expect(
      send(ring({ direction: 'upDown' }), 1007, 400, 0)
        .step(30)
        .one('Bee').x,
    ).toBeGreaterThan(1030)
    expect(
      send(ring({ direction: 'leftRight' }), 500, 807, 90)
        .step(30)
        .one('Bee').y,
    ).toBeGreaterThan(830)
  })
  it('one that waits at the edge, or turns back there, does not jump to and fro', () => {
    const play = send(ring(), 1007, 400, 0)
    play.rule((w, p) => launch(w, p.one('Bee'), 0, 0)).step(20)
    expect(play.one('Bee').x).toBe(-8)
    expect(play.steps('screenWrap.wraps')).toHaveLength(1)
    play.rule((w, p) => launch(w, p.one('Bee'), 180, 60)).step(20)
    expect(play.steps('screenWrap.wraps')).toHaveLength(2)
  })
  it('one that is put exactly at the edge, and stays, does not wrap', () => {
    for (const [x, y] of [
      [1008, 400],
      [-8, 400],
      [500, 808],
      [500, -8],
    ] as const) {
      const play = ring()
        .step()
        .rule((w, p) => {
          moveTo(w, p.one('Bee'), x, y)
          launch(w, p.one('Bee'), 0, 0)
        })
      expect(play.step(5).one('Bee')).toMatchObject({ x, y })
    }
  })
  it('a shape of "none" counts as its anchor', () => {
    const things = { Bee: { traits: { bouncer: BEE, screenWrap: {} }, shape: 'none' } as ThingPlan }
    const play = send(ring({}, { things }), 999, 400, 0).step(3)
    expect(play.one('Bee').x).toBe(2) // At 1000 it is at 0 again.
  })
  it('round the view instead, wherever the camera is', () => {
    const play = send(ring({ edge: 'view' }, { camera: { x: 500, y: 400 } }), 827, 400, 0).step()
    expect(play.one('Bee').x).toBe(172)
    // The view shows y from 220 to 580.
    expect(send(play, 500, 587, 90).step().one('Bee').y).toBe(212)
  })
  it('inside the view it goes on undisturbed, and out to the west it comes in from the east', () => {
    const play = ring({ edge: 'view' }, { camera: { x: 500, y: 400 } })
    expect(play.step(60).steps('screenWrap.wraps')).toEqual([])
    expect(send(play, 173, 400, 180).step().one('Bee').x).toBe(828)
  })
  it('on a fixed layer the scene is the view', () => {
    const play = ring({}, { copies: [['Bee', 500, 100, { layer: 'l_fixed' }]] })
    expect(send(play, 647, 100, 0).step().one('Bee').x).toBe(-8)
  })
  it('on the slanted ground, at its edges', () => {
    expect(
      send(ring({}, { view: 'isometric' }), 1007, 400, 0)
        .step()
        .one('Bee').x,
    ).toBe(-8)
    const refused = ring({ edge: 'view' }, { view: 'isometric' })
    expect([refused.trait('Bee', 'screenWrap').on, refused.codes]).toEqual([false, ['traitRefused']])
  })
  it('the view edge is refused to a rule on the slanted ground, and would wrap nothing', () => {
    const play = ring({}, { view: 'isometric' })
    play.rule((w, p) => setSetting(w, p.one('Bee'), 'screenWrap', 'edge', 'view'))
    expect(play.codes).toEqual(['traitRefused'])
    expect(send(play, 5000, 400, 0).step(5).steps('screenWrap.wraps')).toHaveLength(1)
    const forced = ring({}, { view: 'isometric' })
    const trait = forced.one('Bee').traits.find(({ type }) => type === 'screenWrap')
    if (trait) trait.settings.edge = 'view'
    expect(send(forced, 5000, 400, 0).step(5).steps('screenWrap.wraps')).toEqual([])
  })
})

describe('Fades', () => {
  const puff = (fades: NonNullable<ThingPlan['traits']>['fades'], more = {}) =>
    new Play(
      room({ things: { Puff: { traits: { fades: fades ?? {} } } }, copies: [['Puff', 100, 100, more]] }),
    )
  const seen = (play: Play, steps: number) =>
    Array.from({ length: steps }, () => play.step().one('Puff').opacity)
  it('fades in evenly to its own opacity', () => {
    const play = puff({ fadeIn: 0.1 }, { opacity: 60 })
    expect(play.one('Puff').opacity).toBe(0)
    expect(seen(play, 8).map(Math.round)).toEqual([10, 20, 30, 40, 50, 60, 60, 60])
    expect(puff({}).one('Puff').opacity).toBe(100)
  })
  it('a rule that sets the opacity meanwhile wins, and switching off ends the fade', () => {
    const play = puff({ fadeIn: 1 }).step(10)
    play.rule((w, p) => setProperty(w, p.one('Puff'), 'opacity', 70)).step(20)
    expect(play.one('Puff').opacity).toBe(70)
    const off = puff({ fadeIn: 1 })
      .step(10)
      .rule((w, p) => setTrait(w, p.one('Puff'), 'fades', false))
    expect(off.one('Puff').opacity).toBe(100)
  })
  it('its time is up before the rules, which still see it, and then its picture fades', () => {
    const play = puff({ start: 'afterTime', after: 0.5, fadeOut: 0.1 })
    let there = 0
    play.rules = (w) => {
      if (w.moments.some(({ id }) => id === 'fades.timeUp')) there = w.copies.length
    }
    play.step(29)
    expect(play.all('Puff')).toHaveLength(1)
    play.step()
    expect([play.steps('fades.timeUp'), there, play.all('Puff').length, play.world.ghosts.length]).toEqual([
      [30],
      1,
      0,
      1,
    ])
  })
  it('never by itself when it starts with removal', () => {
    expect(puff({ after: 0.1 }).step(60).steps('fades.timeUp')).toEqual([])
  })
  it('a rule saves it by starting its time again or switching it off', () => {
    const save = (how: (w: Play['world'], p: Play) => void) => {
      const play = puff({ start: 'afterTime', after: 0.5 })
      play.rules = (w, p) => {
        if (w.step === 30) how(w, p)
      }
      return play.step(100).steps('fades.timeUp')
    }
    expect(save((w, p) => askTrait(w, p.one('Puff'), 'fades', 'restart'))).toEqual([30, 60])
    expect(save((w, p) => setTrait(w, p.one('Puff'), 'fades', false))).toEqual([30])
  })
})

describe('checkTraits', () => {
  const flat = { kind: 'flat', tile: { width: 32, height: 32 } } as const
  const iso = { ...flat, kind: 'isometric' } as const
  const on = (type: TraitType, settings = {}) => ({ type, on: true, settings })
  const refused = (a: TraitType, b: TraitType, view: typeof flat | typeof iso = flat) =>
    checkTraits([on(a), on(b)], view).map((problem) => [problem.trait, problem.with, problem.reason])
  // Spec 03 section 6, written out a second time.
  const movers = ['platformWalker', 'topDownMover', 'projectile', 'bouncer', 'pathFollower', 'chaser', 'car']
  const blocked = ['platformWalker', 'bouncer', 'chaser', 'projectile', 'car']
  const expected = (a: string, b: string): boolean => {
    const pair = (one: string[], two: string[]) =>
      (one.includes(a) && two.includes(b)) || (one.includes(b) && two.includes(a))
    return (
      (movers.includes(a) && movers.includes(b)) ||
      pair(['solid'], ['oneWayLedge', ...blocked]) ||
      pair(['oneWayLedge'], [...blocked, 'topDownMover', 'draggable']) ||
      pair(['screenWrap'], ['solid', 'oneWayLedge', 'pathFollower']) ||
      pair(['projectile'], ['draggable'])
    )
  }
  it('refuses these pairs and no others, in either order, and always the later one', () => {
    for (const a of TRAIT_TYPES) {
      for (const b of TRAIT_TYPES) {
        if (a === b) continue
        const found = refused(a, b)
        expect([a, b, found.length]).toEqual([a, b, expected(a, b) ? 1 : 0])
        if (found[0]) expect(found[0].slice(0, 2)).toEqual([b, a])
      }
    }
  })
  it('says why, in words the editor knows', () => {
    expect(refused('solid', 'oneWayLedge')[0]?.[2]).toBe('contradictory')
    expect(refused('solid', 'chaser')[0]?.[2]).toBe('pushesUnclear')
    expect(checkTraits([on('screenWrap', { edge: 'view' })], iso)).toEqual([
      { trait: 'screenWrap', with: null, reason: 'viewEdge' },
    ])
    expect(checkTraits([on('screenWrap', { edge: 'view' })], flat)).toEqual([])
  })
  it('ignores what is off, resting or unknown, and a refused trait refuses nothing else', () => {
    expect(checkTraits([on('solid'), { ...on('chaser'), on: false }], flat)).toEqual([])
    expect(refused('solid', 'platformWalker', iso)).toEqual([])
    expect(checkTraits([on('solid'), on('nonsense' as TraitType)], flat)).toEqual([])
    const three = checkTraits([on('solid'), on('bouncer'), on('topDownMover')], flat)
    expect(three.map(({ trait }) => trait)).toEqual(['bouncer'])
  })
})

describe('every trait', () => {
  const plan = (traits: NonNullable<ThingPlan['traits']>, off: TraitType[] = []) =>
    new Play(room({ things: { Ant: { traits, off } }, copies: [['Ant', 300, 200]] }))
  it('switching keeps velocity, and the new mover starts afresh', () => {
    const play = plan({ platformWalker: {}, topDownMover: { slowDown: 60 } }, ['topDownMover']).step(20, [
      'right',
    ])
    const { vx, vy } = play.one('Ant')
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'topDownMover', true), ['right'])
    expect([play.one('Ant').vx, play.one('Ant').vy > vy]).toEqual([vx, true])
    play.step(1)
    expect(play.one('Ant').vy).toBeGreaterThan(390)
    expect(play.one('Ant').movedBy).toBe('topDownMover')
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'platformWalker', true)).step()
    expect(play.trait('Ant', 'platformWalker').memory.air).toBeGreaterThan(1000)
  })
  it('without a mover it stands still, and forgets its velocity', () => {
    const play = plan({ topDownMover: {} }).step(20, ['right'])
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'topDownMover', false), ['right'])
    const { x } = play.one('Ant')
    play.step(1, ['right'])
    expect(play.one('Ant')).toMatchObject({ x, vx: 0, wishX: 0, movedBy: null })
    play.rule((w, p) => launch(w, p.one('Ant'), 0, 100)).step(3)
    expect(play.one('Ant').x).toBe(x)
  })
  it('after two switches an extra jump is there again', () => {
    const play = plan({ platformWalker: { extraJumps: 1 }, topDownMover: {} }, ['topDownMover'])
    const jumps = () => play.step(1).step(1, ['action1']).steps('platformWalker.jumps').length
    expect([jumps(), jumps()]).toEqual([1, 1])
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'topDownMover', true)).step(2)
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'platformWalker', true)).step(2)
    expect(jumps()).toBe(2)
  })
  it('off and on again starts a mover afresh', () => {
    const play = plan({ projectile: { speed: 0, lifetime: 1 } }).step(40)
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'projectile', false)).step(1)
    play.rule((w, p) => setTrait(w, p.one('Ant'), 'projectile', true)).step(40)
    expect(play.all('Ant')).toHaveLength(1)
  })
  it('a fault in one never stops the game, and switches it off after three steps running', () => {
    const play = plan({ topDownMover: {} })
    const { settings } = play.trait('Ant', 'topDownMover')
    Object.defineProperty(settings, 'topSpeed', {
      enumerable: true,
      get: () => {
        throw new Error('broken')
      },
    })
    play.step(2)
    expect([play.codes, play.trait('Ant', 'topDownMover').on]).toEqual([['traitFailed', 'traitFailed'], true])
    play.step(5)
    expect([play.codes.length, play.trait('Ant', 'topDownMover').on]).toEqual([3, false])
  })
  it('two faults, then a good step, start the count again', () => {
    const play = plan({ topDownMover: {} })
    const { settings } = play.trait('Ant', 'topDownMover')
    Object.defineProperty(settings, 'topSpeed', {
      enumerable: true,
      get: () => {
        if (play.world.step % 3 !== 0) throw new Error('broken')
        return 100
      },
    })
    play.step(30, ['right'])
    expect(play.trait('Ant', 'topDownMover').on).toBe(true)
  })
})
