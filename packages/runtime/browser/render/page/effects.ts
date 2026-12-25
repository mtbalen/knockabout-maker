// Bursts, shakes, juice, and the limits on them, as they reach the screen.
import type { Juice } from '@knockabout/model'
import type { CopyState } from '../../../src/sim/core/world.ts'
import { room, solid } from './room.ts'
import {
  BACK,
  bounds,
  count,
  far,
  type Game,
  GREEN,
  is,
  near,
  ok,
  play,
  RED,
  type Rgb,
  type Shot,
  shows,
  WHITE,
} from './shot.ts'

const GREY: Rgb = [96, 96, 96]
const box = async (more = {}) => {
  const { doc, files } = await room({
    pictures: { grey: solid(40, 40, GREY) },
    looks: { grey: { anchor: { x: 20, y: 40 } } },
    copies: [{ id: 'c_grey', x: 160, y: 110 }],
    ...more,
  })
  const game = await play(doc, files)
  game.draw()
  return game
}
const JUST: Juice = { preset: 'hit', strength: 3 }
const NONE = { shake: null, squash: null, flash: null, burst: null }
let action = 0
/** One step in which juice lands on these Copies, or on the screen. */
const land = (
  game: Game,
  juice: Juice,
  on: (CopyState | null)[] = [game.copy('c_grey')],
  name = `x${action++}`,
) =>
  game.step(1, (world) => {
    for (const copy of world.copies) copy.onScreen = true
    world.juiceCues = on.map((copy) => ({
      ...{ step: world.step, rule: 'r_1', action: name, copy: copy?.serial ?? null, juice },
      ...{ x: copy?.x ?? 0, y: copy?.y ?? 0, height: 0, layer: copy?.layer ?? null },
    }))
  })
const cue = (game: Game, ...cues: Game['world']['cues']) =>
  game.step(1, (world) => {
    world.cues = cues
  })
const light = (shot: Shot, x: number, y: number) => shot.at(x, y)[0]
/** Everything that is not the background or the grey box. */
const sparks = (shot: Shot) => shot.width * shot.height - count(shot, BACK, 6) - count(shot, GREY, 6)

export const effects = {
  'juice of a Copy that is out of view or invisible plays nothing': async () => {
    for (const hidden of [{ onScreen: false }, { visible: false }, null]) {
      const game = await box()
      game.step(1, (world) => {
        const copy = game.copy('c_grey')
        Object.assign(copy, { onScreen: true }, hidden)
        world.juiceCues = [
          {
            ...{ step: world.step, rule: 'r_1', action: 'x_seen', copy: copy.serial, juice: JUST },
            ...{ x: copy.x, y: copy.y, height: 0, layer: copy.layer },
          },
        ]
      })
      game.step(3)
      const much = sparks(game.draw())
      ok(`${JSON.stringify(hidden)}: ${much}`, hidden ? much === 0 : much > 0)
      game.end()
    }
  },
  'a flash covers the whole picture at once and fades within a tenth of a second': async () => {
    const game = await box()
    land(game, { ...JUST, parts: { ...NONE, flash: { colour: '#ffffff', seconds: 0.1 } } })
    is('not before its step', light(game.draw(0), 160, 90), GREY[0])
    const seen: number[] = []
    for (let i = 0; i < 8; i++) {
      seen.push(light(game.draw(1), 160, 90))
      game.step()
    }
    ok(`white at first: ${seen}`, (seen[0] as number) > 245)
    for (let i = 1; i < seen.length; i++)
      ok(`never brighter again: ${seen}`, (seen[i] as number) <= (seen[i - 1] as number))
    ok(`over in 6 steps: ${seen}`, (seen[6] as number) === GREY[0] && (seen[4] as number) > GREY[0])
    shows(game.draw(), 135, 90, BACK, 'beside it')
  },
  'a flash keeps to the shape of the picture and has its own colour': async () => {
    const { doc, files } = await room({
      pictures: {
        ring: [
          40,
          40,
          (pen) => {
            pen.fillStyle = '#606060'
            pen.fillRect(0, 0, 40, 40)
            pen.clearRect(10, 10, 20, 20)
          },
        ],
      },
      copies: [{ id: 'c_ring', x: 100, y: 50 }],
    })
    const game = await play(doc, files)
    game.draw()
    land(game, { ...JUST, parts: { ...NONE, flash: { colour: '#00c800', seconds: 0.2 } } }, [
      game.copy('c_ring'),
    ])
    const shot = game.draw(1)
    shows(shot, 104, 54, GREEN, 'the ring', 6)
    shows(shot, 120, 70, BACK, 'the hole')
  },
  'the whole screen never flashes more than twice a second': async () => {
    const { doc, files } = await room({
      pictures: { grey: solid(40, 40, GREY) },
      copies: Array.from({ length: 12 }, (_, i) => ({
        id: `c_grey_${i}`,
        x: (i % 6) * 50,
        y: i < 6 ? 20 : 80,
      })),
    })
    const game = await play(doc, files)
    game.draw()
    const spots = game.world.copies.map(({ x, y }) => [x + 20, y + 20] as const)
    const history: number[][] = []
    for (let step = 0; step < 180; step++) {
      // Something flashes in nearly every step, each time by another action.
      const which = game.world.copies[(step * 5) % 12] as CopyState
      if (step % 2 === 0)
        land(game, { ...JUST, parts: { ...NONE, flash: { colour: '#ffffff', seconds: 0.25 } } }, [which])
      else game.step()
      const shot = game.draw(1)
      history.push(spots.map(([x, y]) => light(shot, x, y)))
    }
    // A flash is a rise in brightness anywhere on the screen.
    const rises = history.flatMap((now, i) =>
      i > 0 && now.some((level, spot) => level > (history[i - 1]?.[spot] as number) + 20) ? [i] : [],
    )
    ok(`there are some: ${rises}`, rises.length >= 4)
    for (const from of rises) {
      const within = rises.filter((at) => at >= from && at < from + 60)
      ok(`${within.length} in the second from ${from}: ${rises}`, within.length <= 2)
    }
  },
  'a red flash is never shown, whoever asks for it': async () => {
    const game = await box()
    land(game, { ...JUST, parts: { ...NONE, flash: { colour: '#ff0000', seconds: 0.2 } } })
    is('no red', count(game.draw(1), RED, 90), 0)
  },
  'a squash holds the anchor and ends where it began': async () => {
    const game = await box()
    land(game, { ...JUST, parts: { ...NONE, squash: { percent: 20, seconds: 0.25, first: 'flat' } } })
    is('flat, on its feet', bounds(game.draw(1), GREY, 20), [136, 78, 184, 110])
    let tall = false
    for (let i = 0; i < 16; i++) {
      game.step()
      const at = bounds(game.draw(1), GREY, 20) as [number, number, number, number]
      is('its feet stay', at[3], 110)
      if (at[1] < 70) tall = true
    }
    ok('it swings past', tall)
    is('at the end', bounds(game.draw(1), GREY, 20), [140, 70, 180, 110])
  },
  'a shake moves the picture inside its bars, and dies away': async () => {
    const { doc, files } = await room({
      pictures: { grey: solid(40, 40, GREY) },
      copies: [{ id: 'c_grey', x: 140, y: 70 }],
      doc: { barColour: '#00c800' },
    })
    const game = await play(doc, files, { width: 400, height: 180 })
    game.draw()
    cue(game, { kind: 'shake', strength: 100, seconds: 0.5 })
    const places: [number, number][] = []
    for (let i = 0; i < 40; i++) {
      const shot = game.draw(1)
      const at = bounds(shot, GREY, 20) as [number, number, number, number]
      places.push([at[0] - 180, at[1] - 70])
      is('the bars stay', count(shot, GREEN, 0), 80 * 180)
      game.step()
    }
    const far = Math.max(...places.map(([x, y]) => Math.hypot(x, y)))
    // 12 px in a view 360 high is 6 in this one, however much is asked for.
    near('the farthest', far, 6, 1.1)
    is('at rest again', places[39], [0, 0])
    const turns = places.filter(
      ([x], i) => i > 0 && Math.sign(x) !== Math.sign(places[i - 1]?.[0] ?? 0) && x !== 0,
    )
    ok(`few swings: ${places.map(([x]) => x)}`, turns.length <= 3)
  },
  'fixed layers shake with the rest': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(20, 20, RED), grey: solid(40, 40, GREY) },
      layers: [
        { id: 'l_main', name: '', fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
        { id: 'l_hud', name: '', fixed: true, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
      ],
      copies: [
        { id: 'c_grey', x: 100, y: 100 },
        { id: 'c_red', layer: 'l_hud', x: 10, y: 10 },
      ],
    })
    const game = await play(doc, files)
    game.draw()
    cue(game, { kind: 'shake', strength: 12, seconds: 0.5 })
    for (let i = 0; i < 5; i++) game.step()
    const shot = game.draw(1)
    ok('the scene has moved', bounds(shot, GREY, 20)?.[0] !== 100)
    const [x, y] = bounds(shot, GREY, 20) as [number, number, number, number]
    is('the score as far', bounds(shot, RED)?.slice(0, 2), [x - 90, y - 90])
  },
  'every burst can be seen, spreads and ends': async () => {
    const game = await box()
    for (const preset of ['puff', 'spark', 'confetti', 'drip', 'dust', 'stars']) {
      const copy = game.copy('c_grey').serial
      cue(game, { kind: 'burst', preset, copy, x: 160, y: 110, height: 0 })
      game.step()
      const early = sparks(game.draw(1))
      ok(`${preset} shows: ${early}`, early > 8)
      for (let i = 0; i < 110; i++) game.step()
      is(`${preset} is over`, sparks(game.draw(1)), 0)
    }
    cue(game, { kind: 'burst', preset: 'unheard of', copy: 1, x: 0, y: 0, height: 0 })
    is('an unknown one is left out', sparks(game.draw(1)), 0)
  },
  'a burst from a large Copy starts at its edge, and dust at its feet': async () => {
    const { doc, files } = await room({
      pictures: { grey: solid(100, 100, GREY) },
      copies: [{ id: 'c_grey', x: 110, y: 40 }],
    })
    const game = await play(doc, files)
    is('where it is', bounds(game.draw(), GREY, 20), [110, 40, 210, 140])
    const burst = (preset: string) => {
      cue(game, { kind: 'burst', preset, copy: game.copy('c_grey').serial, x: 110, y: 40, height: 0 })
      return game.draw(1)
    }
    for (const preset of ['stars', 'spark']) {
      const shot = burst(preset)
      ok(`${preset} can be seen at once: ${sparks(shot)}`, sparks(shot) > 20)
      for (const [x, y] of [
        [160, 90],
        [154, 90],
        [166, 90],
        [160, 84],
        [160, 96],
      ] as const)
        shows(shot, x, y, GREY, `${preset}, the middle`, 6)
      game.step(110)
    }
    const shot = burst('dust')
    const heights: number[] = []
    for (let y = 0; y < shot.height; y++)
      for (let x = 0; x < shot.width; x++)
        if (![BACK, GREY].some((colour) => far(shot.at(x, y), colour) <= 20)) heights.push(y)
    ok(`dust: ${heights.length}`, heights.length > 20)
    near('the height of the dust', heights.reduce((sum, y) => sum + y, 0) / heights.length, 140, 6)
  },
  'a star glows, so that it shows beside its own colour': async () => {
    const { doc, files } = await room({
      pictures: { grey: solid(40, 40, GREY) },
      copies: [{ id: 'c_grey', x: 140, y: 70 }],
    })
    const game = await play(doc, files, { width: 1280, height: 720 })
    game.draw()
    cue(game, { kind: 'burst', preset: 'stars', copy: game.copy('c_grey').serial, x: 140, y: 70, height: 0 })
    game.step(12)
    const shot = game.draw(1)
    const own = (from: number, to: number) => count(shot, BACK, to) - count(shot, BACK, from)
    const [faint, full] = [own(5, 60), own(150, 255)]
    ok(`${faint} faint and ${full} full`, full > 200 && faint > full * 0.5)
  },
  'less motion: no flash, shake or squash, and a third of the pieces': async () => {
    const game = await box()
    const whole: Juice = {
      preset: 'win',
      strength: 5,
      parts: {
        shake: { pixels: 12, seconds: 0.5 },
        squash: { percent: 40, seconds: 0.5, first: 'tall' },
        flash: { colour: '#ffffff', seconds: 0.25 },
        burst: null,
      },
    }
    const still = () => {
      const shot = game.draw(1)
      return light(shot, 160, 90) === GREY[0] && String(bounds(shot, GREY, 20)) === '140,70,180,110'
    }
    game.prefer('on')
    land(game, whole)
    for (let i = 0; i < 20; i++) {
      ok(`nothing moves at step ${i}`, still())
      game.step()
    }
    const burst: Juice = {
      preset: 'win',
      strength: 3,
      parts: { ...NONE, burst: { preset: 'confetti', count: 60 } },
    }
    const area = async (motion: 'on' | 'off') => {
      game.prefer(motion)
      for (let i = 0; i < 130; i++) game.step()
      land(game, burst)
      for (let i = 0; i < 12; i++) game.step()
      return sparks(game.draw(1))
    }
    const [less, all] = [await area('on'), await area('off')]
    near(`a third: ${less} of ${all}`, less / all, 1 / 3, 0.12)
    land(game, whole)
    ok('with it off, all moves', !still())
    // Switched on halfway, it stops the shake that was already going.
    const shaking: Juice = {
      ...{ preset: 'win', strength: 5 },
      parts: { ...NONE, shake: { pixels: 12, seconds: 0.5 } },
    }
    for (let i = 0; i < 130; i++) game.step()
    land(game, shaking)
    // It starts from where the picture is.
    game.step(2)
    ok('it shakes', !still())
    game.prefer('on')
    ok('and stops at once', still())
  },
  'juice for something just removed plays where it was': async () => {
    const game = await box()
    const copy = game.copy('c_grey')
    copy.onScreen = true
    game.step()
    game.step(1, (world) => {
      world.copies = []
      world.juiceCues = [
        {
          ...{
            step: world.step,
            rule: 'r_1',
            action: 'gone',
            copy: copy.serial,
            layer: copy.layer,
            x: 160,
            y: 110,
            height: 0,
          },
          juice: { ...JUST, parts: { ...NONE, flash: { colour: '#ffffff', seconds: 0.1 } } },
        },
      ]
    })
    ok('it still shows', light(game.draw(1), 160, 90) > 200)
    for (let i = 0; i < 12; i++) game.step()
    is('and goes', count(game.draw(1), BACK, 0), 320 * 180)
  },
  'nothing is left over after a restore': async () => {
    const game = await box()
    land(game, {
      ...JUST,
      parts: { ...NONE, flash: { colour: '#ffffff', seconds: 0.25 }, burst: { preset: 'stars', count: 20 } },
    })
    ok('there was a flash', light(game.draw(1), 160, 90) > 200)
    game.world.step -= 3
    const shot = game.draw(1)
    shows(shot, 160, 90, GREY, 'no flash')
    is('no stars', sparks(shot), 0)
  },
  'paused, nothing moves on by itself': async () => {
    const game = await box()
    land(game, { ...JUST, parts: { ...NONE, burst: { preset: 'confetti', count: 30 } } })
    for (let i = 0; i < 10; i++) game.step()
    const [one, two] = [game.draw(1), game.draw(1)]
    is(
      'the same twice',
      one.data.every((n, i) => n === two.data[i]),
      true,
    )
    ok('and something is there', sparks(one) > 20)
  },
  'white stays white under a white flash': async () => {
    const game = await box({ pictures: { grey: solid(40, 40, WHITE) } })
    land(game, { ...JUST, parts: { ...NONE, flash: { colour: '#ffffff', seconds: 0.1 } } })
    shows(game.draw(1), 160, 90, WHITE, 'white', 0)
  },
}
