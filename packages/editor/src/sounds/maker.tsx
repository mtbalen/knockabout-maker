// The sound maker: spec 08. A kind of sound, more like it, six sliders, and its own Undo, which ends when it closes.
import {
  FAMILY_IDS,
  type FamilyId,
  familyName,
  LIMITS,
  moreLikeThis,
  NO_TWEAKS,
  newSound,
  type Recipe,
  type Tweaks,
} from '@knockabout/soundmaker'
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, TextField } from '../shell/ui/index.ts'
import { hush, listen } from './listen.ts'
import { chance, lengthOf, soundOf } from './ready.ts'

const seed = () => Math.floor(chance() * 2 ** 32)
const steps = (n: number, up: string, down: string) =>
  n === 0 ? 'as made' : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'step' : 'steps'} ${n > 0 ? up : down}`
interface Slider {
  key: keyof Tweaks
  name: string
  min: number
  max: number
  /** From the place of the slider to the number in the recipe, and back. */
  to(at: number): number
  from(value: number): number
  say(value: number): string
}
const share = {
  ...{ min: 0, max: 20 },
  to: (at: number) => at / 20,
  from: (value: number) => Math.round(value * 20),
  say: (value: number) => (value === 0 ? 'none' : `${Math.round(value * 100)}%`),
}
const SLIDERS: readonly Slider[] = [
  {
    ...{ key: 'pitch', name: 'Pitch', min: LIMITS.tweaks.pitch[0], max: LIMITS.tweaks.pitch[1] },
    to: (at) => at,
    from: (value) => value,
    say: (value) => steps(value, 'higher', 'lower'),
  },
  {
    ...{ key: 'length', name: 'Length', min: -10, max: 10 },
    to: (at) => Math.round(2 ** (at / 10) * 100) / 100,
    from: (value) => Math.round(Math.log2(value) * 10),
    say: (value) => (value === 1 ? 'as made' : `${value} times as long`),
  },
  {
    ...{ key: 'brightness', name: 'Brightness', min: -10, max: 10 },
    to: (at) => at / 10,
    from: (value) => Math.round(value * 10),
    say: (value) => steps(Math.round(value * 10), 'brighter', 'duller'),
  },
  { key: 'roughness', name: 'Roughness', ...share },
  { key: 'wobble', name: 'Wobble', ...share },
  { key: 'echo', name: 'Echo', ...share },
]

export interface Made {
  name: string
  recipe: Recipe
  /** In the place of the one it was made from. */
  replace: boolean
}
interface Track {
  past: readonly Recipe[]
  now: Recipe
  future: readonly Recipe[]
  /** The slider that is being moved: all of that is one step. */
  sliding: keyof Tweaks | null
}
const MOST_STEPS = 200

export function SoundMaker(props: {
  /** One that is being changed. Null: a new one. */
  from: { name: string; recipe: Recipe } | null
  /** The names that are taken, so that a new one gets a name of its own. */
  freeName(name: string): string
  /**
   * At every change, in the same moment: no way of leaving can lose it, and all of it is in the undo step that is open
   * now. Null: it is as it was at the start.
   */
  onMade(made: Omit<Made, 'replace'> | null): void
  onKeep(made: Made): void
  /** Esc: back to the list, with what was made. */
  onLeave(): void
  /** Back to the list, without it. */
  onCancel(): void
}) {
  const { from, freeName, onMade, onKeep, onLeave, onCancel } = props
  const [track, setTrack] = useState<Track>(() => ({
    ...{ past: [], future: [], sliding: null },
    now: from?.recipe ?? newSound('jump', seed()),
  }))
  const [name, setName] = useState<string | null>(from?.name ?? null)
  const [loops, setLoops] = useState(false)
  const { now, past, future } = track
  const sound = useMemo(() => soundOf(now), [now])
  const usual = freeName(familyName(now.family))
  const words = `${name?.trim() || usual}, ${lengthOf(sound.seconds)}`
  const first = useRef<HTMLDivElement>(null)
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined)
  const id = useId()
  useLayoutEffect(() => first.current?.querySelector('button')?.focus(), [])
  useEffect(
    () => () => {
      clearTimeout(soon.current)
      hush()
    },
    [],
  )
  /** Is it as it was at the start? A new one that was never heard or changed is nothing to keep. */
  const isAsBefore = (steps: number, called: string | null) => steps === 0 && called === (from?.name ?? null)
  const nameOf = (called: string | null, recipe: Recipe) =>
    called?.trim() || freeName(familyName(recipe.family))

  const play = (recipe: Recipe) => {
    clearTimeout(soon.current)
    const goesRound = recipe.loop !== null
    setLoops(goesRound)
    void listen(soundOf(recipe).bytes, { loops: goesRound })
  }
  const stop = () => {
    hush()
    setLoops(false)
  }
  const change = (next: Recipe) => {
    setTrack({ past: [...past, now].slice(-MOST_STEPS), now: next, future: [], sliding: null })
    onMade({ name: nameOf(name, next), recipe: next })
    play(next)
  }
  const slide = ({ key, to }: Slider, at: number) => {
    const next = { ...now, tweaks: { ...now.tweaks, [key]: to(at) } }
    setTrack({
      ...{ now: next, future: [], sliding: key },
      past: track.sliding === key ? past : [...past, now].slice(-MOST_STEPS),
    })
    onMade({ name: nameOf(name, next), recipe: next })
    // It is heard once the slider rests, not at every place on the way.
    clearTimeout(soon.current)
    soon.current = setTimeout(() => play(next), 180)
  }
  const rest = () => setTrack((before) => (before.sliding ? { ...before, sliding: null } : before))
  const undo = () => {
    const next = past.at(-1)
    if (!next) return
    setTrack({ past: past.slice(0, -1), now: next, future: [now, ...future], sliding: null })
    onMade(isAsBefore(past.length - 1, name) ? null : { name: nameOf(name, next), recipe: next })
    play(next)
  }
  const redo = () => {
    const [next, ...later] = future
    if (!next) return
    setTrack({ past: [...past, now], now: next, future: later, sliding: null })
    onMade({ name: nameOf(name, next), recipe: next })
    play(next)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      return onLeave()
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'z') return
    // Not the project's Undo.
    event.preventDefault()
    event.stopPropagation()
    if (event.shiftKey) redo()
    else undo()
  }
  const keep = (replace: boolean) => onKeep({ name: nameOf(name, now), recipe: now, replace })
  const call = (next: string) => {
    setName(next)
    onMade(isAsBefore(past.length, next) ? null : { name: nameOf(next, now), recipe: now })
  }
  const isChanged = past.length > 0
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only hears Esc and Undo from what is inside
    <div className="so-box" onKeyDown={onKeyDown}>
      <p className="quiet small">Press a kind for a new sound. Press it again for another.</p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser */}
      <div ref={first} className="so-kinds" role="group" aria-label="Kinds of sound">
        {FAMILY_IDS.map((family: FamilyId) => (
          <Button
            key={family}
            small
            className={family === now.family ? 'chosen' : ''}
            onPress={() => change(newSound(family, seed()))}
          >
            {familyName(family)}
          </Button>
        ))}
      </div>
      <Wave samples={sound.samples} words={words} />
      <p className="small" role="status">
        {words}
      </p>
      <div className="so-buttons">
        <Button
          small
          onPress={() => {
            if (loops) return stop()
            // A new one that is played is one that was made.
            if (!from) onMade({ name: nameOf(name, now), recipe: now })
            play(now)
          }}
        >
          {loops ? 'Stop' : 'Play'}
        </Button>
        <Button small onPress={() => change(moreLikeThis(now, seed()))}>
          More like this
        </Button>
        <IconButton small icon="undo" name="Undo this sound" isDisabled={past.length === 0} onPress={undo} />
        <IconButton
          small
          icon="redo"
          name="Redo this sound"
          isDisabled={future.length === 0}
          onPress={redo}
        />
      </div>
      <div className="so-sliders">
        {SLIDERS.map((slider) => {
          const value = now.tweaks[slider.key]
          return (
            <div key={slider.key}>
              <label htmlFor={`${id}${slider.key}`}>
                {slider.name} <span className="quiet small">{slider.say(value)}</span>
              </label>
              <input
                id={`${id}${slider.key}`}
                type="range"
                aria-label={slider.name}
                min={slider.min}
                max={slider.max}
                value={slider.from(value)}
                aria-valuetext={slider.say(value)}
                onChange={({ target }) => slide(slider, Number(target.value))}
                onPointerUp={rest}
                onBlur={rest}
              />
            </div>
          )
        })}
      </div>
      <Button
        small
        look="bare"
        className="link"
        isDisabled={SLIDERS.every(({ key }) => now.tweaks[key] === NO_TWEAKS[key])}
        onPress={() => change({ ...now, tweaks: { ...NO_TWEAKS } })}
      >
        Put the sliders back
      </Button>
      <TextField label="Its name" isName value={name ?? usual} onChange={call} maxLength={60} />
      <div className="so-buttons so-foot">
        {from ? (
          <>
            <Button
              look="main"
              small
              isDisabled={!isChanged && name === from.name}
              onPress={() => keep(true)}
            >
              Change it everywhere
            </Button>
            <Button small onPress={() => keep(false)}>
              Keep as a new one
            </Button>
          </>
        ) : (
          <Button look="main" small onPress={() => keep(false)}>
            Keep it
          </Button>
        )}
        <Button small onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** The shape of the sound over time. */
function Wave({ samples, words }: { samples: Float32Array; words: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const it = canvas.current
    if (!it) return
    const draw = () => {
      const scale = devicePixelRatio
      it.width = Math.max(1, Math.round(it.clientWidth * scale))
      it.height = Math.max(1, Math.round(it.clientHeight * scale))
      const pen = it.getContext('2d')
      if (!pen) return
      pen.fillStyle = getComputedStyle(it).color
      const middle = it.height / 2
      for (let x = 0; x < it.width; x++) {
        const start = Math.floor((x * samples.length) / it.width)
        const end = Math.max(start + 1, Math.floor(((x + 1) * samples.length) / it.width))
        let most = 0
        for (let i = start; i < end; i++) most = Math.max(most, Math.abs(samples[i] ?? 0))
        const high = Math.max(scale, most * 1.3 * middle)
        pen.fillRect(x, middle - high, 1, high * 2)
      }
    }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(it)
    return () => watch.disconnect()
  }, [samples])
  return <canvas ref={canvas} className="so-wave" role="img" aria-label={`The shape of ${words}`} />
}
