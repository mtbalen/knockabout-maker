import type { Asset, Juice, LookSound, ProjectDoc } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { corePhases } from '../../../../../tests/replays/exerciser.ts'
import { beach } from '../../../../model/src/testing.ts'
import { hashWorld } from '../../sim/core/hash.ts'
import { noInput } from '../../sim/core/input.ts'
import { newGame, newWorld, stepWorld } from '../../sim/core/step.ts'
import type { CopyState, World } from '../../sim/core/world.ts'
import { makeAudio } from './output.ts'
import { fakeAudioPage } from './testing.ts'

const asset = (
  n: number,
  id: string,
  kind: 'sound' | 'music',
  seconds: number,
  more: Partial<Asset> = {},
): Asset => ({
  id,
  name: id,
  kind,
  file: `assets/${String(n).repeat(64)}.${kind === 'music' ? 'mp3' : 'wav'}`,
  bytes: seconds * 10,
  author: '',
  sourceUrl: '',
  licence: 'CC0-1.0',
  origin: 'drawn',
  seconds,
  ...more,
})
const ASSETS = [
  asset(1, 'a_pop', 'sound', 1),
  asset(2, 'a_hum', 'sound', 2),
  asset(3, 'a_step', 'sound', 0.2),
  asset(4, 'a_tune', 'music', 20, { loopStart: 0.25, loopEnd: 19.75 }),
  asset(5, 'a_song', 'music', 30),
  asset(6, 'a_long', 'music', 120, { loopStart: 1, loopEnd: 119 }),
]
/** Crabs have the sound, and so has another Look. */
const doc = (sound?: LookSound, music?: string): ProjectDoc => {
  const project = beach()
  project.assets.push(...ASSETS)
  const [bubble, crab] = project.things
  if (sound && crab?.looks[0]) crab.looks[0].sound = sound
  if (sound && bubble?.looks[0])
    bubble.looks.push({ ...bubble.looks[0], id: 'k_other', name: 'Other', sound })
  if (music && project.scenes[0]) project.scenes[0].music = music
  return project
}
const source = (missing: string[] = []) => ({
  get: async (id: string) => {
    if (missing.includes(id)) throw new Error('Not there')
    const found = ASSETS.find((one) => one.id === id)
    return new Blob([new Uint8Array(Math.round((found?.seconds ?? 0) * 10)).fill(1)])
  },
})
async function playing(project = doc(), { start = true, allowed = true } = {}) {
  const all = fakeAudioPage()
  all.context.allowed = allowed
  const audio = makeAudio(all.page)
  const told: boolean[] = []
  audio.onBlocked((blocked) => void told.push(blocked))
  const missing = await audio.load(project, source())
  const world = newWorld(newGame(project), { seed: 1 })
  if (start) audio.resume()
  await all.settle()
  /** Steps of 1/60 s. `change` is what each step did. Sound never changes the world. */
  const step = async (change: (world: World) => void = () => {}, count = 1) => {
    for (let i = 0; i < count; i++) {
      stepWorld(world, noInput(), corePhases())
      change(world)
      const before = [hashWorld(world), JSON.stringify(world.randomVisuals)]
      audio.play(world)
      expect([hashWorld(world), JSON.stringify(world.randomVisuals)]).toEqual(before)
      await all.pass(1000 / 60)
    }
  }
  const pop = (world: World) => void world.cues.push({ kind: 'sound', sound: 'a_pop', volume: 100 })
  const lengths = () => all.sounding().map((sound) => sound.buffer?.duration)
  const loud = () => all.sounding().map((sound) => sound.loudness(all.context.currentTime))
  return { ...all, audio, told, missing, world, step, pop, lengths, loud }
}
const volumes = (master: number, music = 100, effects = 100) =>
  ({
    reducedMotion: 'device',
    keys: {},
    swapGamepads: false,
    volume: { master, music, effects },
  }) as const

describe('sounds of rules', () => {
  it('play as loud as asked, and once for each step', async () => {
    const { step, loud, sounding } = await playing()
    await step((world) => {
      world.cues.push({ kind: 'sound', sound: 'a_pop', volume: 20 })
      world.cues.push({ kind: 'sound', sound: 'a_pop', volume: 60 })
      world.cues.push({ kind: 'sound', sound: 'a_pop', volume: 10 })
      world.cues.push({ kind: 'sound', sound: 'a_hum', volume: 50 })
      world.cues.push({ kind: 'sound', sound: 'a_nowhere', volume: 50 })
    })
    expect(loud()).toEqual([expect.closeTo(0.6), expect.closeTo(0.5)])
    await step(undefined, 130)
    expect(sounding()).toHaveLength(0)
  })
  it('stop when a rule says so, except those asked for after it', async () => {
    const { step, pop, lengths } = await playing()
    await step((world) => void world.cues.push({ kind: 'sound', sound: 'a_hum', volume: 100 }))
    await step((world) => {
      pop(world)
      world.cues.push({ kind: 'stopSounds' }, { kind: 'sound', sound: 'a_step', volume: 100 })
    })
    expect(lengths()).toEqual([0.2])
  })
})

describe('music', () => {
  it('starts with the scene, from its beginning, and goes on', async () => {
    const { step, context, lengths } = await playing(doc(undefined, 'a_tune'))
    await step(undefined, 300)
    expect(context.sources).toHaveLength(1)
    const wanted = { offset: 0.25, loop: true, loopStart: 0.25, loopEnd: 19.75 }
    expect(context.sources[0]).toMatchObject(wanted)
    expect(lengths()).toEqual([20])
  })
  it('crosses to another, which is decoded when asked for', async () => {
    const { step, context, lengths, world, settle } = await playing(doc(undefined, 'a_tune'))
    await step(undefined, 10)
    const before = context.decodes
    world.music = { track: 'a_song', since: 10, volume: 100 }
    await step()
    await settle()
    await step(undefined, 30)
    expect(context.decodes).toBe(before + 1)
    expect(lengths()).toEqual([20, 30])
    await step(undefined, 40)
    expect(lengths()).toEqual([30])
    world.music = { track: null, since: 80, volume: 100 }
    await step(undefined, 70)
    expect(lengths()).toEqual([])
  })
  it('plays only the last one asked for, when they come while decoding', async () => {
    const { step, lengths, world, settle, context } = await playing()
    const slowly = async (tracks: (string | null)[]) => {
      let open: (value: unknown) => void = () => {}
      context.gate = new Promise((done) => {
        open = done
      })
      for (const track of tracks) {
        world.music = { track, since: world.step, volume: 100 }
        await step()
      }
      await settle()
      open(null)
      await settle()
      await step(undefined, 5)
    }
    await slowly(['a_song', 'a_tune', null])
    expect(context.sources).toHaveLength(0)
    await slowly(['a_song', 'a_tune'])
    expect(lengths()).toEqual([20])
  })
  it('starts again if a rule stopped it and started it', async () => {
    const { step, world, context } = await playing(doc(undefined, 'a_tune'))
    await step(undefined, 5)
    world.music.since = 5
    await step(undefined, 70)
    expect(context.sources).toHaveLength(2)
  })
  it('follows the volume that rules set, without a jump', async () => {
    const { step, loud, world } = await playing(doc(undefined, 'a_tune'))
    await step(undefined, 5)
    world.music.volume = 40
    await step()
    expect(loud()[0]).toBeGreaterThan(0.41)
    await step(undefined, 10)
    expect(loud()).toEqual([expect.closeTo(0.4)])
  })
  it('has the right place after a rewind, and nothing else sounds', async () => {
    const { step, pop, context, audio, world, sounding, pass } = await playing(doc(undefined, 'a_tune'))
    await step(undefined, 5)
    await step(pop)
    audio.pause()
    world.step = 90
    world.music.since = 0
    pop(world)
    const before = context.sources.length
    audio.resumeAt(world)
    await pass(100)
    expect(sounding()).toHaveLength(0)
    expect(context.sources).toHaveLength(before + 1)
    expect(context.sources.at(-1)?.offset).toBeCloseTo(1.75)
    audio.resume()
    await step(undefined, 5)
    expect(sounding().map((sound) => sound.offset)).toEqual([expect.closeTo(1.75)])
  })
  it('of more than 90 seconds streams, and is turned at its loop point', async () => {
    const { step, elements, context, audio, pass, world, settle } = await playing(doc(undefined, 'a_long'))
    await step()
    await settle()
    await step(undefined, 3)
    expect(context.sources).toHaveLength(0)
    const [element] = elements
    expect(element).toMatchObject({ playing: true, loop: true, currentTime: 0 })
    if (!element) return
    element.currentTime = 119.5
    await step()
    expect(element.currentTime).toBeCloseTo(1.5)
    audio.pause()
    await pass(100)
    expect(element.playing).toBe(false)
    audio.resume()
    expect(element.playing).toBe(true)
    await pass(10)
    world.music = { track: null, since: 5, volume: 100 }
    await step(undefined, 5)
    expect(element.playing).toBe(true)
    await step(undefined, 70)
    expect(element.playing).toBe(false)
  })
})

describe('after the end of the game', () => {
  it('loops stop, what has begun finishes, and the music goes on quietly', async () => {
    const all = await playing(doc({ sound: 'a_hum', plays: { kind: 'steady' } }, 'a_tune'))
    await all.step(undefined, 30)
    await all.step(all.pop)
    expect(all.lengths().sort()).toEqual([1, 2, 2, 20])
    const music = () => {
      const at = all.sounding().findIndex((sound) => sound.buffer?.duration === 20)
      return all.loud()[at]
    }
    const before = music() ?? 0
    expect(before).toBeGreaterThan(0)
    const rest = async (count: number) => {
      for (let i = 0; i < count; i++) {
        all.audio.rest(all.world)
        await all.pass(1000 / 60)
      }
    }
    await rest(20)
    expect(all.lengths().sort()).toEqual([1, 20])
    expect(music()).toBeCloseTo(before * 0.4)
    await rest(60)
    expect(all.lengths()).toEqual([20])
    // A pause and a rewind find it again: the second at its usual volume.
    all.audio.pause()
    await all.pass(200)
    all.audio.resume()
    await rest(20)
    expect(music()).toBeCloseTo(before * 0.4)
    all.audio.resumeAt(all.world)
    await all.step(undefined, 60)
    expect(music()).toBeCloseTo(before)
  })
  it('sound turned off and on again brings the music back, still quiet', async () => {
    const all = await playing(doc(undefined, 'a_tune'))
    await all.step(undefined, 30)
    const [before = 0] = all.loud()
    all.audio.rest(all.world)
    all.audio.setPreferences(volumes(0))
    await all.pass(200)
    all.audio.setPreferences(volumes(100))
    await all.settle()
    for (let i = 0; i < 20; i++) {
      all.audio.rest(all.world)
      await all.pass(1000 / 60)
    }
    expect(all.loud()).toEqual([expect.closeTo(before * 0.4)])
  })
  it('a new run has its music as before', async () => {
    const all = await playing(doc(undefined, 'a_tune'))
    await all.step(undefined, 10)
    const before = all.loud()
    all.audio.rest(all.world)
    await all.pass(200)
    all.audio.stop()
    await all.step(undefined, 20)
    expect(all.loud().at(-1)).toBeCloseTo(before[0] ?? 0)
  })
  it('long music is still turned at its loop point', async () => {
    const all = await playing(doc(undefined, 'a_long'))
    await all.step(undefined, 10)
    const [element] = all.elements
    if (!element) throw new Error('nothing streams')
    element.currentTime = 119.5
    all.audio.rest(all.world)
    expect(element.currentTime).toBeCloseTo(1.5)
  })
})
describe('starting', () => {
  it('waits for the player where the browser does, says so once, and piles nothing up', async () => {
    const project = doc({ sound: 'a_hum', plays: { kind: 'steady' } }, 'a_tune')
    const it = await playing(project, { allowed: false })
    // Two and a half seconds.
    await it.step(it.pop, 150)
    expect(it.told).toEqual([true])
    it.context.allowed = true
    const before = it.context.sources.length
    it.window.dispatchEvent(new Event('touchend'))
    await it.pass(50)
    expect(it.told).toEqual([true, false])
    expect(it.sounding()).toEqual([])
    await it.step(undefined, 10)
    // The tune, from the place it would have reached, and two Crabs.
    expect(it.lengths().sort()).toEqual([2, 2, 20])
    const tune = it.context.sources.slice(before).find((sound) => sound.buffer?.duration === 20)
    expect(tune?.offset).toBeCloseTo(2.5 + 0.25, 1)
  })
  it.each(['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])(
    'tries again at each %s',
    async (name) => {
      const it = await playing(doc(), { allowed: false })
      it.window.dispatchEvent(new Event(name))
      await it.pass(1100)
      expect(it.told).toEqual([true])
      it.context.allowed = true
      it.window.dispatchEvent(new Event(name))
      await it.pass(1)
      expect(it.context.state).toBe('running')
    },
  )
  it('does not say it is blocked when the browser only takes a moment', async () => {
    const it = await playing(doc(), { allowed: false })
    await it.pass(800)
    it.context.allowed = true
    await it.context.resume()
    await it.pass(1000)
    expect(it.told).toEqual([])
  })
  it('that takes a while drops the effects of that while, but for the first', async () => {
    const it = await playing(doc(), { allowed: false })
    await it.step(it.pop, 55)
    it.context.allowed = true
    await it.context.resume()
    expect(it.told).toEqual([])
    expect(it.context.sources).toHaveLength(18)
  })
  it('comes back after a phone call, at the next touch', async () => {
    const it = await playing(doc(undefined, 'a_tune'))
    await it.step(undefined, 5)
    it.context.allowed = false
    it.context.interrupt()
    await it.pass(1000)
    expect(it.told).toEqual([true])
    it.context.allowed = true
    it.window.dispatchEvent(new Event('pointerup'))
    await it.pass(1)
    expect(it.told).toEqual([true, false])
    await it.step(undefined, 5)
    expect(it.lengths()).toEqual([20])
  })
  it('leaves the sound card asleep until the game runs', async () => {
    const it = await playing(doc(), { start: false })
    it.window.dispatchEvent(new Event('click'))
    await it.pass(1000)
    expect(it.context.state).toBe('suspended')
    expect(it.told).toEqual([])
  })
  it('sends a sound card that wakes by itself to sleep until then', async () => {
    const { page, context, settle } = fakeAudioPage()
    context.state = 'running'
    await makeAudio(page).load(doc(), source())
    await settle()
    expect(context.state).toBe('suspended')
  })
  it('leaves the sound card alone until the game has a sound', async () => {
    const { page, context, settle } = fakeAudioPage()
    let opened = 0
    const audio = makeAudio({
      ...page,
      createContext: () => {
        opened++
        return page.createContext()
      },
    })
    await audio.load({ ...doc(), assets: [] }, source())
    audio.resume()
    await settle()
    expect(opened).toBe(0)
    await audio.load(doc(), source())
    await settle()
    expect(opened).toBe(1)
    expect(context.state).toBe('running')
  })
  it('claims the sound of the phone only while there is something to hear', async () => {
    const { page, settle, pass } = fakeAudioPage()
    const claims: boolean[] = []
    const audio = makeAudio({ ...page, claim: (sounding) => void claims.push(sounding) })
    const last = () => claims.at(-1) ?? null
    await audio.load(doc(), source())
    await settle()
    expect(last()).not.toBe(true)
    audio.resume()
    expect(last()).toBe(true)
    audio.setPreferences(volumes(0))
    expect(last()).toBe(false)
    audio.setPreferences(volumes(50))
    expect(last()).toBe(true)
    audio.pause()
    await pass(100)
    expect(last()).toBe(false)
    audio.resume()
    audio.destroy()
    expect(last()).toBe(false)
    // One that starts muted never takes it.
    claims.length = 0
    const quiet = makeAudio({ ...page, claim: (sounding) => void claims.push(sounding) })
    quiet.setPreferences(volumes(0))
    await quiet.load(doc(), source())
    quiet.resume()
    await settle()
    expect(claims).not.toContain(true)
  })
  it('goes on without sound where there is none', async () => {
    const { page } = fakeAudioPage()
    const audio = makeAudio({ ...page, createContext: () => null })
    expect(await audio.load(doc(), source())).toEqual([])
    const world = newWorld(newGame(doc()), { seed: 1 })
    stepWorld(world, noInput(), corePhases())
    expect(() => {
      audio.resume()
      audio.play(world)
      audio.resumeAt(world)
      audio.setPreferences(volumes(50))
      audio.pause()
      audio.stop()
      audio.destroy()
    }).not.toThrow()
  })
})

describe('pausing', () => {
  it('fades quickly, puts the sound card to sleep, and carries on from there', async () => {
    const it = await playing(doc(undefined, 'a_tune'))
    await it.step()
    await it.step(it.pop, 1)
    it.audio.pause()
    await it.pass(10)
    expect(it.loud()[0]).toBeCloseTo(0.5, 1)
    expect(it.context.state).toBe('running')
    await it.pass(50)
    expect(it.context.state).toBe('suspended')
    const at = it.context.currentTime
    // The editor steps while paused: nothing is heard, then or later.
    const before = it.context.sources.length
    it.audio.play(it.world)
    await it.pass(5000)
    expect(it.context.currentTime).toBe(at)
    it.audio.resume()
    await it.pass(30)
    expect(it.context.sources).toHaveLength(before)
    expect(it.lengths()).toEqual([20, 1])
    expect(it.loud()[0]).toBeCloseTo(1)
  })
  it('for an instant does not stop anything', async () => {
    const it = await playing()
    it.audio.pause()
    await it.pass(5)
    it.audio.resume()
    await it.pass(500)
    expect(it.context.state).toBe('running')
  })
  it('and stopping leaves nothing for the next run', async () => {
    const it = await playing(doc(undefined, 'a_tune'))
    await it.step(it.pop, 2)
    it.audio.stop()
    await it.pass(50)
    expect(it.sounding()).toEqual([])
    // The same music, from its start.
    it.world.step = 0
    it.world.music.since = 0
    await it.step(undefined, 2)
    expect(it.sounding().map((sound) => sound.offset)).toEqual([0.25])
  })
})

describe('sound turned off', () => {
  it('costs nothing: no sound card, nothing decoded, nothing looked at', async () => {
    const all = fakeAudioPage()
    const audio = makeAudio(all.page)
    audio.setPreferences(volumes(0))
    // What is missing is still told.
    expect(await audio.load(doc(undefined, 'a_tune'), source(['a_pop']))).toEqual(['a_pop'])
    audio.resume()
    const untouchable = new Proxy({} as World, {
      get() {
        throw new Error('The world was looked at.')
      },
    })
    audio.play(untouchable)
    audio.resumeAt(untouchable)
    all.window.dispatchEvent(new Event('click'))
    await all.pass(1000)
    expect(all.contexts()).toBe(0)
  })
  it('in the middle of a game stops everything, and turned on again finds its place', async () => {
    const it = await playing(doc({ sound: 'a_hum', plays: { kind: 'steady' } }, 'a_tune'))
    await it.step(undefined, 60)
    it.audio.setPreferences(volumes(0))
    await it.pass(1)
    expect(it.context.state).toBe('suspended')
    const [decodes, sources] = [it.context.decodes, it.context.sources.length]
    await it.step(it.pop, 120)
    expect([it.context.decodes, it.context.sources.length]).toEqual([decodes, sources])
    it.audio.setPreferences(volumes(50))
    await it.settle()
    expect(it.context.decodes).toBeGreaterThan(decodes)
    await it.step(undefined, 10)
    expect(it.lengths().sort()).toEqual([2, 2, 20])
    const tune = it.context.sources.slice(sources).find((sound) => sound.buffer?.duration === 20)
    expect(tune?.offset).toBeCloseTo(3.25, 1)
    expect(Math.max(...it.loud())).toBeCloseTo(0.5)
    expect(it.told).toEqual([])
  })
  it('for music only or for effects only leaves the other', async () => {
    const it = await playing(doc({ sound: 'a_hum', plays: { kind: 'steady' } }, 'a_tune'))
    await it.step(undefined, 20)
    it.audio.setPreferences(volumes(100, 0, 100))
    await it.step(it.pop, 20)
    expect(it.lengths()).not.toContain(20)
    expect(it.lengths()).toContain(1)
    it.audio.setPreferences(volumes(100, 100, 0))
    await it.step(it.pop, 20)
    expect(it.lengths()).toEqual([20])
  })
})

describe('finding sounds', () => {
  it('names those that are not there or cannot be read, and decodes music only when needed', async () => {
    const all = fakeAudioPage()
    const audio = makeAudio(all.page)
    const files = source(['a_song'])
    const get = async (id: string) => (id === 'a_hum' ? new Blob([new Uint8Array(3)]) : files.get(id))
    const missing = await audio.load(doc(undefined, 'a_tune'), { get })
    expect(missing.sort()).toEqual(['a_hum', 'a_song'])
    // Three effects and the first tune.
    expect(all.context.decodes).toBe(4)
  })
  it('keeps what is decoded through a live edit', async () => {
    const it = await playing()
    const before = it.context.decodes
    await it.audio.load(doc(undefined, 'a_tune'), source())
    expect(it.context.decodes).toBe(before + 1)
    await it.step(it.pop)
    expect(it.lengths()).toContain(1)
  })
  it('stops listening when destroyed', async () => {
    const it = await playing(doc(), { allowed: false })
    it.audio.destroy()
    it.context.allowed = true
    it.window.dispatchEvent(new Event('click'))
    await it.pass(1000)
    expect(it.context).toMatchObject({ closed: true, state: 'suspended' })
    expect(it.told).toEqual([])
  })
})

describe('sounds of Looks', () => {
  const steady: LookSound = { sound: 'a_hum', plays: { kind: 'steady' } }
  /** Two Crabs, at x 40 and 80. The view is 640 wide. */
  const crab = (world: World, n = 0) => world.copies.filter((copy) => copy.thing === 't_crab')[n] as CopyState
  const follow = (copy: CopyState) => {
    const rest = { resting: false, settings: {}, requests: [], memory: {}, readings: {} }
    copy.traits.push({ type: 'cameraTarget', on: true, ...rest })
  }
  const only = (world: World) => {
    crab(world, 1).visible = false
  }
  it('loop while the Look shows, at 70% unless the camera follows', async () => {
    const it = await playing(doc({ ...steady, volume: 50 }))
    await it.step((world) => {
      if (world.step === 0) follow(crab(world))
    }, 20)
    expect(it.loud()).toEqual([expect.closeTo(0.5), expect.closeTo(0.35)])
    expect(it.context.sources).toHaveLength(2)
    expect(it.sounding()[0]?.playbackRate.at(0.3)).toBe(1)
  })
  it.each<[string, (world: World) => void]>([
    [
      'hidden',
      (world) => {
        crab(world).visible = false
      },
    ],
    [
      'removed',
      (world) => {
        crab(world).removed = true
      },
    ],
    [
      'showing another Look',
      (world) => {
        crab(world).look = null
      },
    ],
    [
      'on a hidden layer',
      (world) => {
        const layer = world.game.project.scenes[0]?.layers[0]
        if (layer) layer.visible = false
      },
    ],
    [
      'frozen',
      (world) => {
        world.frozen = true
      },
    ],
  ])('fall silent in 0.1 s when %s', async (_, change) => {
    const it = await playing(doc(steady))
    await it.step(only, 20)
    stepWorld(it.world, noInput(), corePhases())
    only(it.world)
    change(it.world)
    it.audio.play(it.world)
    await it.pass(50)
    expect(it.loud()).toEqual([expect.closeTo(0.35, 1)])
    await it.pass(60)
    expect(it.loud()).toEqual([])
  })
  it('carry on when another Look has the same sound', async () => {
    const it = await playing(doc(steady))
    await it.step(only, 5)
    crab(it.world).look = 'k_other'
    await it.step(only, 5)
    expect(it.context.sources).toHaveLength(1)
  })
  it('go up and get louder with speed, along the ground only', async () => {
    const it = await playing(doc({ sound: 'a_hum', plays: { kind: 'bySpeed', fullSpeed: 100 } }))
    const at = async (vx: number, vy: number, vh = 0) => {
      await it.step((world) => {
        only(world)
        Object.assign(crab(world), { vx, vy, vh })
      }, 15)
      const [sound] = it.sounding()
      return [sound?.playbackRate.at(it.context.currentTime), (it.loud()[0] ?? 0) / 0.7]
    }
    expect(await at(0, 0, 500)).toEqual([expect.closeTo(0.7), expect.closeTo(0.3)])
    expect(await at(30, 40)).toEqual([expect.closeTo(1.05), expect.closeTo(0.65)])
    expect(await at(-100, 0)).toEqual([expect.closeTo(1.4), expect.closeTo(1)])
    expect(await at(400, 0)).toEqual([expect.closeTo(1.75), expect.closeTo(1)])
    expect(it.context.sources).toHaveLength(1)
  })
  it('play once for each distance, the first after half of it, and never in the air', async () => {
    const it = await playing(doc({ sound: 'a_step', plays: { kind: 'everyDistance', distance: 30 } }))
    const walk = async (steps: number, more: Partial<CopyState> = {}) => {
      const before = it.context.sources.length
      await it.step((world) => {
        crab(world, 1).look = null
        Object.assign(crab(world), { vx: 0, vy: 60, falling: false, ...more })
      }, steps)
      return it.context.sources.length - before
    }
    expect(await walk(14)).toBe(0)
    expect(await walk(2)).toBe(1)
    expect(await walk(28)).toBe(0)
    expect(await walk(62)).toBe(3)
    expect(await walk(90, { falling: true })).toBe(0)
    expect(await walk(90, { vy: 0 })).toBe(0)
    const walker = (isOnGround: boolean) => {
      const rest = { resting: false, settings: {}, requests: [], memory: {} }
      return { traits: [{ type: 'platformWalker' as const, on: true, ...rest, readings: { isOnGround } }] }
    }
    expect(await walk(90, walker(false))).toBe(0)
    expect(await walk(90, walker(true))).toBe(3)
    // Up to 5% higher or lower.
    expect(it.context.sources.at(-1)?.playbackRate.at(99)).toBeCloseTo(1.025)
  })
  it('get quieter outside the view, down to nothing half a view away', async () => {
    const it = await playing(doc(steady))
    const at = async (x: number) => {
      await it.step((world) => {
        only(world)
        crab(world).x = x
      }, 15)
      return (it.loud()[0] ?? 0) / 0.7
    }
    expect(await at(640)).toBeCloseTo(1)
    expect(await at(800)).toBeCloseTo(0.5)
    expect(await at(-240)).toBeCloseTo(0.25)
    expect(await at(960)).toBe(0)
  })
  it('are four of one sound at most: the camera’s own, then the nearest to the middle', async () => {
    const project = doc(steady)
    const [scene] = project.scenes
    if (scene) {
      scene.copies = [0, 100, 200, 300, 400, 500, 600].map((x, i) => ({
        id: `c_${i}`,
        thing: 't_crab',
        layer: 'l_main',
        x,
        y: 180,
      }))
    }
    const it = await playing(project)
    await it.step((world) => {
      if (world.step === 0) follow(crab(world, 6))
    }, 15)
    const levels = it.loud().map((n) => Math.round(n * 100))
    expect(levels.sort()).toEqual([100, 70, 70, 70])
    // 200, 300 and 400 are the nearest. Moving 300 away lets another in, and restarts none of the rest.
    const before = it.context.sources.length
    await it.step((world) => {
      crab(world, 3).x = 5000
    }, 15)
    expect(it.sounding()).toHaveLength(4)
    expect(it.context.sources).toHaveLength(before + 1)
  })
  it('do not change places over a small difference', async () => {
    const project = doc(steady)
    const [scene] = project.scenes
    if (scene) {
      scene.copies = [320, 320, 320, 220, 421].map((x, i) => ({
        id: `c_${i}`,
        thing: 't_crab',
        layer: 'l_main',
        x,
        y: 180,
      }))
    }
    const it = await playing(project)
    await it.step(undefined, 10)
    // The fifth is now a little nearer than the fourth, then clearly.
    await it.step((world) => {
      crab(world, 4).x = 415
    }, 10)
    expect(it.context.sources).toHaveLength(4)
    await it.step((world) => {
      crab(world, 4).x = 400
    }, 10)
    expect(it.context.sources).toHaveLength(5)
  })
  it('are eight in all', async () => {
    const project = doc()
    const [scene] = project.scenes
    if (scene) scene.copies = []
    for (const [i, sound] of ['a_hum', 'a_pop', 'a_step'].entries()) {
      const thing = project.things[i]
      if (!thing?.looks[0] || !scene) continue
      thing.looks = [{ ...thing.looks[0], sound: { sound, plays: { kind: 'steady' } } }]
      for (let n = 0; n < 4; n++) {
        scene.copies.push({ id: `c_${i}${n}`, thing: thing.id, layer: 'l_main', x: 300, y: 180 })
      }
    }
    const it = await playing(project)
    await it.step(undefined, 10)
    expect(it.sounding()).toHaveLength(8)
  })
})

describe('sounds of juice', () => {
  const land = (world: World, copy: number | null, action = 'x_1', more: Partial<Juice> = {}) => {
    const juice: Juice = {
      preset: 'hit',
      strength: 3,
      parts: { sound: { sound: 'a_pop', volume: 60 } },
      ...more,
    }
    world.juiceCues.push({
      step: world.step,
      rule: 'r_1',
      action,
      copy,
      layer: 'l_main',
      x: 0,
      y: 0,
      height: 0,
      juice,
    })
  }
  it('are three when twenty land in one step', async () => {
    const it = await playing()
    await it.step((world) => {
      for (let i = 0; i < 20; i++) land(world, 1, `x_${i}`)
    })
    expect(it.loud()).toEqual([0.6, 0.6, 0.6].map((n) => expect.closeTo(n)))
    // Not exactly alike, or they would be one loud sound.
    expect(new Set(it.context.sources.map((sound) => sound.playbackRate.at(0))).size).toBeGreaterThan(1)
  })
  it('are counted for each preset, in each tenth of a second', async () => {
    const it = await playing()
    const steps = async (count: number) => {
      const before = it.context.sources.length
      await it.step((world) => {
        land(world, 1, `x_${world.step}`)
        land(world, 1, `x_${world.step}_win`, { preset: 'win' })
      }, count)
      return it.context.sources.length - before
    }
    expect(await steps(6)).toBe(6)
    // The seventh begins another tenth.
    expect(await steps(1)).toBe(2)
  })
  it('play once while an action lands every step, until it misses one', async () => {
    const it = await playing()
    await it.step((world) => land(world, 1), 30)
    expect(it.context.sources).toHaveLength(1)
    await it.step()
    await it.step((world) => land(world, 1), 5)
    expect(it.context.sources).toHaveLength(2)
  })
  it('are silent for a Copy off screen, and heard for one just removed, or for the screen', async () => {
    const it = await playing()
    await it.step()
    await it.step((world) => {
      const [first] = world.copies
      if (first) first.onScreen = false
      land(world, first?.serial ?? 0)
    })
    expect(it.context.sources).toHaveLength(0)
    await it.step((world) => {
      const gone = world.copies[1]?.serial ?? 0
      world.copies = world.copies.filter((copy) => copy.serial !== gone)
      land(world, gone, 'x_2')
    })
    expect(it.context.sources).toHaveLength(1)
    await it.step((world) => land(world, null, 'x_3'))
    expect(it.context.sources).toHaveLength(2)
  })
  it('of a Copy that is gone go by whether it was seen, or else by the place', async () => {
    const it = await playing()
    const after = async (serial: number, x: number, seen: boolean) => {
      const before = it.context.sources.length
      await it.step()
      await it.step((world) => {
        // As the step before left it.
        for (const copy of world.copies) copy.onScreen = seen
        world.copies = world.copies.filter((copy) => copy.serial !== serial)
        land(world, serial)
        Object.assign(world.juiceCues[0] ?? {}, { x })
      })
      return it.context.sources.length - before
    }
    expect(await after(1, 100, false)).toBe(0)
    expect(await after(2, 5000, true)).toBe(1)
    // Made and removed in one step, so never listed.
    expect(await after(998, 5000, true)).toBe(0)
    expect(await after(999, 100, false)).toBe(1)
  })
  it('of a Copy that is gone go by its layer too', async () => {
    const it = await playing()
    await it.step()
    await it.step((world) => {
      const layer = world.game.project.scenes[0]?.layers[0]
      if (layer) layer.fixed = true
      // Far from the camera on the ground, but in the corner of the screen on a fixed layer.
      Object.assign(world.camera, { x: 5000, y: 5000 })
      land(world, 999)
    })
    expect(it.context.sources).toHaveLength(1)
  })
  it('need a sound of their own', async () => {
    const it = await playing()
    await it.step((world) => {
      land(world, 1, 'x_1', { parts: { sound: null } })
      land(world, 2, 'x_1', { parts: {} })
    })
    expect(it.context.sources).toHaveLength(0)
  })
})
