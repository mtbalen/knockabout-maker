// Somebody who plays The Ninth Loaf with the keys, or with nothing but a pointer, for the tests and the films. It sees what the engine sees.
import type { ProjectDoc } from '@knockabout/model'
import { play } from '../shared/testing.ts'

type Point = { x: number; y: number }
const ARROWS = ['i_left', 'i_right', 'i_up', 'i_down'] as const
const GRID = 8
/** Juno is a circle of this radius, and wants a little room. */
const ROOM = 10

export type Player = Awaited<ReturnType<typeof newPlayer>>
export async function newPlayer(
  project: ProjectDoc,
  options: NonNullable<Parameters<typeof play>[1]> & {
    reads?: number
    isRecorded?: boolean
    hand?: 'keys' | 'pointer'
  } = {},
) {
  const game = await play(project, options)
  /** How many steps they look at each letter. */
  const reads = options.reads ?? 0
  if (options.isRecorded) {
    game.runtime.startRecording()
    game.runtime.start({ seed: 1, ...(options.sceneId ? { sceneId: options.sceneId } : {}) })
    game.runtime.step(1)
  }
  /** What was held in every step, for the films. */
  const said: string[] = []
  const answers: string[] = []
  let box = -1
  const hear = () => {
    const speech = game.runtime.inspect().speech
    if (!speech || speech.box === box) return
    box = speech.box
    said.push(`${speech.speaker}: ${speech.text}`)
  }
  const byPointer = options.hand === 'pointer'
  /** Where something of the scene is on the screen, in sixteenths of a pixel. */
  const onScreen = ({ x, y }: Point) => {
    const { camera, scene } = game.runtime.inspect()
    const zoom = scene === 's_room' ? 1.35 : 1.2
    return {
      x: Math.round((320 + (x - camera.x) * zoom) * 16),
      y: Math.round((180 + (y - camera.y) * zoom) * 16),
    }
  }
  const touch = (at: Point, state: 'down' | 'up') =>
    game.runtime.step(1, { pointers: [{ id: 1, state, ...onScreen(at) }] })
  let last: Point | null = null
  /** The same wishes, by a pointer alone: held a little ahead of Juno to walk, on a Murk or on Juno to swing. */
  function point(names: readonly string[]) {
    const at = game.one('t_juno')
    if (names.includes('i_swing')) {
      if (last) touch(last, 'up')
      last = null
      const [murk] = game
        .all('t_murk')
        .filter(({ x, y }) => Math.hypot(x - at.x, y - at.y) < 100)
        .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
      const target = { x: (murk ?? at).x, y: (murk ?? at).y - 14 }
      touch(target, 'down')
      touch(target, 'up')
      return
    }
    const ahead = (far: number) => ({
      x: at.x + (names.includes('i_right') ? far : 0) - (names.includes('i_left') ? far : 0),
      y: at.y - 12 + (names.includes('i_down') ? far : 0) - (names.includes('i_up') ? far : 0),
    })
    // A press on somebody is a wish to talk, so whoever wants to walk presses beside them.
    const isFree = (to: Point) =>
      !game.all('t_reach').some((r) => Math.abs(r.x - to.x) < 18 && to.y > r.y - 67 && to.y < r.y + 11)
    const { x, y } = ahead(last ? 46 : ([46, 60, 30, 80, 100].find((far) => isFree(ahead(far))) ?? 46))
    if (x !== at.x || y !== at.y - 12) {
      last = { x, y }
      touch(last, 'down')
    } else if (last) {
      touch(last, 'up')
      last = null
    } else game.runtime.step(1)
  }
  function hold(names: readonly string[], steps = 1) {
    for (let i = 0; i < steps; i++) {
      if (byPointer && !game.scene().match(/s_title|s_board|s_morning/)) point(names)
      else game.hold(names)
      hear()
    }
  }
  const speech = () => game.runtime.inspect().speech
  const juno = () => game.one('t_juno')
  const value = (id: string) => game.values()[`v_${id}`]

  /** Reads what is said as fast as a quick reader, and takes the choice that begins with one of these words. */
  function talk(...choose: string[]) {
    for (let guard = 0; guard < 60; guard++) {
      const open = speech()
      if (!open) {
        hold([], 3)
        if (!speech()) return
        continue
      }
      hold([], Math.max(12, Math.round(reads * open.text.length) + (reads > 0 ? 24 : 0)))
      if (open.choices.length > 0) {
        const at = open.choices.findIndex((choice) =>
          choose.some((words) => choice.replaceAll('’', "'").startsWith(words)),
        )
        if (at < 0) throw new Error(`Nothing to answer to "${open.text}" ${open.choices.join(' / ')}`)
        answers.push(open.choices[at] as string)
        if (byPointer) {
          game.runtime.step(1, { reply: { box: open.box, reply: (at + 1) as 1 | 2 | 3 | 4 } })
          hold([], 3)
          continue
        }
        for (let i = 0; i < at; i++) {
          hold(['i_down'], 2)
          hold([], reads > 0 ? 24 : 2)
        }
      }
      if (byPointer) game.runtime.step(1, { reply: { box: open.box, reply: 'continue' } })
      else hold(['i_talk'], 2)
      hold([], 2)
    }
    throw new Error('They never stop talking.')
  }

  /** The squares of a grid that Juno cannot stand on. */
  function blocked() {
    const scene = project.scenes.find(({ id }) => id === game.scene())
    if (!scene) throw new Error('No scene.')
    const [columns, rows] = [Math.ceil(scene.width / GRID), Math.ceil(scene.height / GRID)]
    const grid = new Uint8Array(columns * rows)
    for (const thing of project.things) {
      if (thing.id === 't_juno' || !thing.traits.some(({ type }) => type === 'solid')) continue
      for (const copy of game.all(thing.id)) {
        const shape = thing.looks.find(({ id }) => id === copy.look)?.shape
        if (!copy.visible || !shape || shape.kind === 'none') continue
        const [x, y, w, h] =
          shape.kind === 'circle'
            ? [copy.x - shape.r, copy.y - shape.r, 2 * shape.r, 2 * shape.r]
            : shape.kind === 'box'
              ? [copy.x + shape.x, copy.y + shape.y, shape.w, shape.h]
              : [copy.x, copy.y, 0, 0]
        for (let r = Math.max(0, Math.floor((y - ROOM) / GRID)); r <= (y + h + ROOM) / GRID && r < rows; r++)
          for (
            let c = Math.max(0, Math.floor((x - ROOM) / GRID));
            c <= (x + w + ROOM) / GRID && c < columns;
            c++
          ) {
            const [px, py] = [c * GRID + GRID / 2, r * GRID + GRID / 2]
            const [dx, dy] = [Math.max(x - px, 0, px - x - w), Math.max(y - py, 0, py - y - h)]
            if (Math.hypot(dx, dy) < ROOM) grid[r * columns + c] = 1
          }
      }
    }
    return { grid, columns, rows }
  }
  /** The way there, as points, or null if there is none. */
  function wayTo(to: Point, near: number): Point[] | null {
    const { grid, columns, rows } = blocked()
    const from = juno()
    const cell = ({ x, y }: Point) => [Math.floor(x / GRID), Math.floor(y / GRID)] as const
    const [fc, fr] = cell(from)
    const start = fr * columns + fc
    const before = new Int32Array(columns * rows).fill(-1)
    before[start] = start
    let queue = [start]
    while (queue.length > 0) {
      const next: number[] = []
      for (const at of queue) {
        const [c, r] = [at % columns, Math.floor(at / columns)]
        if (Math.hypot(c * GRID + 4 - to.x, r * GRID + 4 - to.y) <= near) {
          const way: Point[] = []
          for (let p = at; p !== start; p = before[p] as number)
            way.unshift({ x: (p % columns) * GRID + 4, y: Math.floor(p / columns) * GRID + 4 })
          return way
        }
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const) {
          const [nc, nr] = [c + dc, r + dr]
          if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue
          const n = nr * columns + nc
          if (before[n] !== -1) continue
          // Whoever has slid close to a wall may step out along it.
          const isClose = grid[at] && Math.hypot(nc - fc, nr - fr) < 2.3
          if (grid[n] && !isClose) continue
          if (dc && dr && !isClose && (grid[r * columns + nc] || grid[nr * columns + c])) continue
          before[n] = at
          next.push(n)
        }
      }
      queue = next
    }
    return null
  }
  /** Walks there round everything solid. `also` may add buttons, such as the lantern. Stops when a box or a scene opens. */
  function walk(to: Point | (() => Point), { near = 12, also = () => [] as string[], seconds = 40 } = {}) {
    const scene = game.scene()
    let way: Point[] = []
    for (let step = 0; step < seconds * 60; step++) {
      const goal = typeof to === 'function' ? to() : to
      const at = juno()
      if (Math.hypot(at.x - goal.x, at.y - goal.y) <= near) break
      if (step % 20 === 0) {
        const found = wayTo(goal, Math.max(near - 4, 6))
        if (!found)
          throw new Error(
            `No way from ${Math.round(at.x)},${Math.round(at.y)} to ${goal.x},${goal.y} in ${scene}`,
          )
        way = found
      }
      while (way.length > 1 && Math.hypot((way[0] as Point).x - at.x, (way[0] as Point).y - at.y) < 7)
        way.shift()
      hold([...game.towards(at, way[0] ?? goal, ARROWS, 2), ...also()])
      if (game.scene() !== scene || speech()) break
    }
    hold([])
  }
  /** Presses Talk, or clicks on them, a little above their feet. */
  function call(thing: string) {
    const { x, y } = game.one(`t_${thing}`)
    if (byPointer) for (const state of ['down', 'up'] as const) touch({ x, y: y - 16 }, state)
    else hold(['i_talk'], 2)
  }
  /** Swings at a firefly. */
  function reach(at: Point) {
    if (byPointer) for (const state of ['down', 'up'] as const) touch(at, state)
    else hold(['i_swing'], 2)
  }
  /** Goes to somebody and talks. */
  function meet(thing: string, ...choose: string[]) {
    walk(() => game.one(`t_${thing}`), { near: 34 })
    hold([], 8)
    if (!speech()) {
      call(thing)
      hold([], 6)
    }
    if (!speech()) throw new Error(`${thing} says nothing.`)
    talk(...choose)
  }
  /** Waits for a scene, through the curtain. */
  function until(scene: string, seconds = 6) {
    for (let i = 0; i < seconds * 60; i++) {
      if (game.scene() === scene) {
        hold([], 30)
        return
      }
      hold([])
    }
    throw new Error(`Never came to ${scene}, still in ${game.scene()}.`)
  }
  const press = (thing: string) => {
    game.click(game.one(`t_${thing}`))
    hold([], 2)
  }
  return {
    game,
    said,
    answers,
    hold,
    speech,
    juno,
    value,
    talk,
    walk,
    wayTo,
    meet,
    until,
    press,
    call,
    reach,
    touch,
    blocked,
  }
}

export interface Tale {
  bram: 'Somebody hungry' | 'Somebody with'
  orla: ['The thief' | "I'm mostly", 'Why no' | 'Leave it']
  loaf: 'Is it' | 'What if'
  ansel: 'Are you' | 'Relief' | 'I brought'
  ending: 1 | 2 | 3
  chat: boolean
}
export const PLAIN: Tale = {
  ...{ bram: 'Somebody hungry', orla: ['The thief', 'Why no'], loaf: 'Is it', ansel: 'Relief', ending: 1 },
  chat: false,
}

/** Goes to the nearest firefly that still sleeps, and swings until it wakes. */
function flies(player: Player, count = 3) {
  const { game, walk, juno } = player
  const asleep = () => game.all('t_firefly').filter(({ values }) => values.v_lit === 0)
  const [before, far] = [asleep().length, (at: Point) => Math.hypot(at.x - juno().x, at.y - juno().y)]
  for (let tries = 0; asleep().length > before - count; tries++) {
    if (tries > 30) throw new Error('A firefly will not wake.')
    const [next] = asleep().sort((a, b) => far(a) - far(b))
    if (!next) return
    walk(next, { near: 22, seconds: 6 })
    player.reach(next)
    player.hold([], 30)
  }
}
/** From the title to the cellar steps. */
export function village(player: Player, tale: Tale) {
  const { meet, press, until, walk, game } = player
  press('new')
  until('s_village')
  if (tale.chat) {
    for (let i = 0; i < 2; i++) meet('dog')
    flies(player)
  }
  meet('bram', tale.bram)
  if (tale.chat) {
    meet('bram')
    meet('bin')
    meet('bin')
    meet('pip', 'Here where', 'Turns')
    meet('pip')
    meet('pip')
    meet('wilf', 'What')
    meet('wilf')
    meet('signpost')
    meet('signpost')
    meet('bell')
    meet('bell')
    meet('notice_board')
    meet('notice_board')
    meet('dot', 'What noise')
    meet('dot')
  }
  meet('orla', ...tale.orla)
  if (tale.chat) {
    meet('orla')
    meet('orla')
  }
  walk({ x: 704, y: 452 }, { near: 8 })
  for (let i = 0; i < 60 && !player.speech(); i++) player.hold(['i_up'])
  player.hold([], 5)
  player.talk(tale.loaf)
  walk({ x: 704, y: 470 }, { near: 6 })
  if (tale.chat) {
    meet('bram')
    meet('pip')
  }
  if (game.scene() === 's_village') walk({ x: 704, y: 452 }, { near: 8 })
  down(player)
}
export function down(player: Player) {
  for (let i = 0; i < 90 && player.game.scene() === 's_village'; i++) player.hold(['i_up'])
  player.until('s_cellar')
}
/** Swings at any Murk that comes near. */
export const guard = ({ game, juno }: Player) => {
  let wait = 0
  return () => {
    const at = juno()
    const near = game
      .all('t_murk')
      .some(({ x, y, look }) => look !== 'k_murk_scared' && Math.hypot(x - at.x, y - at.y) < 60)
    if (wait-- > 0 || !near) return []
    wait = 24
    return ['i_swing']
  }
}
/** Three gears, the board, the gate. */
export function cellar(player: Player, also = guard(player)) {
  const { game, walk, hold, until, value } = player
  for (const gear of ['1', '2', '3']) {
    for (let tries = 0; !String(value('gears')).includes(gear); tries++) {
      if (tries > 20) throw new Error(`Never got gear ${gear}.`)
      const copy = game.all('t_gear_loose').find(({ values }) => values.v_gear === gear)
      if (copy) walk(copy, { near: 10, also, seconds: 25 })
      hold([], 4)
    }
  }
  for (let tries = 0; game.scene() !== 's_board'; tries++) {
    if (tries > 20) throw new Error('Never got to the panel.')
    walk({ x: 680, y: 92 }, { near: 14, also })
    player.call('panel')
    hold([], 40)
  }
  board(player)
  walk({ x: 608, y: 92 }, { near: 8 })
  for (let i = 0; i < 90 && game.scene() === 's_cellar'; i++) hold(['i_up'])
  until('s_room')
}
export function drag(player: Player, from: Point, to: Point) {
  const { runtime } = player.game
  const at = (state: 'down' | 'up', { x, y }: Point) =>
    runtime.step(1, { pointers: [{ id: 1, state, x: Math.round(x * 16), y: Math.round(y * 16) }] })
  at('down', from)
  for (let i = 1; i <= 24; i++)
    at('down', { x: from.x + ((to.x - from.x) * i) / 24, y: from.y + ((to.y - from.y) * i) / 24 })
  for (let i = 0; i < 6; i++) at('down', to)
  at('up', to)
  runtime.step(20)
}
/** The same with the highlight: arrows to choose, Action 1 to take, arrows to move, Action 1 to put down. */
export function boardByKeys(player: Player) {
  const { game, hold, until } = player
  hold([], 30)
  const press = (control: string) => {
    hold([control], 2)
    hold([], 2)
  }
  const pegs = game.all('t_peg')
  for (const [i, id] of ['t_gear_small', 't_gear_large', 't_gear_middle'].entries()) {
    const peg = pegs.find(({ values }) => values.v_peg_place === i + 1) as Point
    const isTaken = () => game.one(id).y < 298
    for (let tries = 0; !isTaken(); tries++) {
      if (tries > 20) throw new Error(`Never took ${id}.`)
      press('i_talk')
      hold([], 10)
      if (isTaken()) break
      press('i_talk')
      hold([], 40)
      press(tries % 6 < 3 ? 'i_right' : 'i_left')
    }
    hold([], 20)
    for (let tries = 0; Math.abs(game.one(id).x - peg.x) > 5; tries++) {
      if (tries > 4) throw new Error(`${id} never comes over its peg.`)
      press(game.one(id).x < peg.x ? 'i_right' : 'i_left')
      hold([], 20)
    }
    press('i_talk')
    hold([], 30)
    if (game.one(id).x !== peg.x) throw new Error(`${id} does not stay on its peg.`)
  }
  until('s_cellar')
}
export function board(player: Player) {
  const { game, until, hold } = player
  hold([], 30)
  const pegs = [...game.all('t_peg')].sort(
    (a, b) => Number(a.values.v_peg_place) - Number(b.values.v_peg_place),
  )
  for (const [i, id] of ['t_gear_small', 't_gear_large', 't_gear_middle'].entries()) {
    const peg = pegs[i]
    if (peg) drag(player, game.one(id), peg)
  }
  until('s_cellar')
}
export function room(player: Player, tale: Tale) {
  const { meet, value } = player
  if (tale.chat) meet('rota')
  const now = { 1: 'Give me', 2: "I'll talk", 3: "I'll ring" }[tale.ending]
  meet('ansel', tale.ansel)
  if (value('told') !== true) throw new Error('Ansel has not told.')
  if (tale.chat) meet('ansel')
  meet('rota', now, "I'm sure")
}
export function leaveRoom(player: Player, way: 'ladder' | 'gate' = 'ladder') {
  const { game, walk, hold, until } = player
  if (way === 'ladder') {
    walk({ x: 319, y: 134 }, { near: 8 })
    for (let i = 0; i < 90 && game.scene() === 's_room'; i++) hold(['i_up'])
    until('s_village')
    hold([], 60)
    return
  }
  walk({ x: 320, y: 296 }, { near: 8 })
  for (let i = 0; i < 90 && game.scene() === 's_room'; i++) hold(['i_down'])
  until('s_cellar')
  walk({ x: 128, y: 92 }, { near: 8, also: guard(player), seconds: 60 })
  for (let i = 0; i < 90 && game.scene() === 's_cellar'; i++) hold(['i_up'])
  until('s_village')
}
/** The last part, from the answer to the rota to the last line of the morning. */
export function ending(player: Player, tale: Tale) {
  const { meet, until, talk, walk, hold, game } = player
  if (tale.ending !== 1) {
    leaveRoom(player, tale.chat ? 'gate' : 'ladder')
    if (tale.chat) {
      meet('bram', 'Look in')
      meet('bram')
      meet('bin')
      meet('bin')
      meet('pip', 'Holding', 'The river')
      meet('pip')
      meet('wilf')
      meet('dot')
      meet('orla', "Ansel's", 'Not yet')
      meet('orla', 'Not yet')
    }
    if (tale.ending === 3) meet('bell', 'Ring')
    else {
      if (game.one('t_orla').values.v_talks === 0) meet('orla', 'You were', 'Come on')
      else meet('orla', 'Walk down')
      walk({ x: 704, y: 452 }, { near: 8 })
      for (let i = 0; i < 300 && !player.speech(); i++) hold(['i_up'])
      talk()
    }
  }
  until('s_morning', 12)
  hold([], 120)
  talk()
  hold([], 30)
}
/** Whatever has happened so far, on to the end. It asks nobody anything that the story does not need. */
export function onward(player: Player, tale: Tale) {
  const { game, value, talk, hold, press, walk, meet, until, speech } = player
  const say = [
    tale.bram,
    ...tale.orla,
    tale.loaf,
    tale.ansel,
    "I'm sure",
    'You were',
    'Come on',
    'Walk down',
    'Ring',
  ]
  const now = { 1: 'Give me', 2: "I'll talk", 3: "I'll ring" }[tale.ending]
  const other = ['The bread', 'What', 'Fair', 'Here where', 'Turns', 'Look in', 'Holding', 'The river']
  for (let turn = 0; turn < 80; turn++) {
    hold([], 45)
    const [scene, chapter] = [game.scene(), Number(value('chapter'))]
    if (scene !== 's_title' && scene !== 's_morning' && value('ending') !== 0 && !speech()) hold([], 60)
    else if (speech()) {
      talk(now, ...say, ...other)
      if (scene === 's_morning') return
    } else if (scene === 's_title')
      press(game.one('t_continue').visible ? 'continue' : game.one('t_choice').visible ? 'choice' : 'new')
    else if (scene === 's_morning') hold([], 60)
    else if (scene === 's_board') board(player)
    else if (scene === 's_room') {
      if (chapter === 4 && value('told') !== true) meet('ansel', ...say)
      else if (chapter === 4) meet('rota', now, ...say)
      else if (tale.ending === 1) meet('ansel', now, ...say)
      else leaveRoom(player)
    } else if (scene === 's_cellar') {
      if (chapter === 3) cellar(player)
      else if (chapter === 4 || tale.ending === 1) {
        walk({ x: 608, y: 92 }, { near: 8, seconds: 60 })
        for (let i = 0; i < 90 && game.scene() === 's_cellar'; i++) hold(['i_up'])
        until('s_room')
      } else {
        walk({ x: 128, y: 92 }, { near: 8, seconds: 60 })
        for (let i = 0; i < 90 && game.scene() === 's_cellar'; i++) hold(['i_up'])
        until('s_village')
      }
    } else if (chapter === 1) meet('orla', ...say)
    else if (chapter === 2) meet('bram', ...say)
    else if (chapter < 5 || (chapter === 5 && tale.ending === 1)) {
      walk({ x: 704, y: 452 }, { near: 8 })
      hold(['i_up'], 60)
    } else if (chapter === 5 && tale.ending === 3) meet('bell', ...say)
    else if (chapter === 5) meet('orla', ...say)
    else {
      walk({ x: 704, y: 452 }, { near: 8 })
      for (let i = 0; i < 300 && !speech(); i++) hold(['i_up'])
    }
  }
  throw new Error(`No end from here: ${JSON.stringify(game.values())} in ${game.scene()}`)
}
export async function wholeTale(
  project: ProjectDoc,
  tale: Tale,
  options: Parameters<typeof newPlayer>[1] = {},
) {
  const player = await newPlayer(project, options)
  player.hold([], 20)
  village(player, tale)
  cellar(player)
  room(player, tale)
  ending(player, tale)
  return player
}
